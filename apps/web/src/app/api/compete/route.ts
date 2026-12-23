import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  dayKey,
  isCompeteState,
  migrateCompeteState,
  openEnrollmentRemoved,
  prepareCompeteStateForAccount,
  SPORT_IDS,
  weeklyPeriodBounds,
  weeklyWaveWindowAt,
  withDerivedPendingReveals,
  type CompeteState,
} from "@fitness-battle/shared";
import { resolveRequestUserId } from "@/lib/auth/request-user";
import {
  settleAccountFields,
  overtakeSnapshotChanged,
  loadCompeteAccount,
  persistCompeteAccount,
} from "@/lib/compete-persist";
import { applyCompetitionActivityIntents, deriveCompetitionIntents } from "@/lib/competition-intents";
import { competitionAuthorityDatabase } from "@/lib/competition-authority";
import { createRequestClient } from "@/lib/supabase/request";
import { committedScoreHistory, competeAccountJsonState } from "@/lib/compete-save-route";

function deepEqual(left: unknown, right: unknown): boolean {
  if (Object.is(left, right)) return true;
  if (left == null || right == null || typeof left !== typeof right) return false;
  if (typeof left !== "object") return false;
  if (Array.isArray(left) !== Array.isArray(right)) return false;
  if (Array.isArray(left)) {
    const other = right as unknown[];
    if (left.length !== other.length) return false;
    for (let i = 0; i < left.length; i += 1) {
      if (!deepEqual(left[i], other[i])) return false;
    }
    return true;
  }
  const a = left as Record<string, unknown>;
  const b = right as Record<string, unknown>;
  const keysA = Object.keys(a).filter((key) => a[key] !== undefined);
  const keysB = Object.keys(b).filter((key) => b[key] !== undefined);
  if (keysA.length !== keysB.length) return false;
  for (const key of keysA) {
    if (!Object.prototype.hasOwnProperty.call(b, key)) return false;
    if (!deepEqual(a[key], b[key])) return false;
  }
  return true;
}

function sameLiveDocument(left: CompeteState, right: CompeteState): boolean {
  return deepEqual(
    prepareCompeteStateForAccount(left),
    prepareCompeteStateForAccount(right),
  );
}

function etagMatches(header: string | null, etag: string): boolean {
  if (!header) return false;
  return header
    .split(",")
    .map((part) => part.trim())
    .some((part) => part === "*" || part === etag || part === `W/${etag}`);
}

async function computeCompeteEtag(
  supabase: SupabaseClient,
  userId: string,
  now: Date,
): Promise<string | null> {
  if (typeof supabase.from !== "function") return null;
  try {
    const [
      { data: prefs, error: prefsError },
      revision,
      { data: enrollments, error: enrollError },
      { data: sleepRating, error: sleepError },
      { data: profile, error: profileError },
      { data: connections, error: connError },
      { data: historyImport, error: historyError },
    ] = await Promise.all([
      supabase.from("athlete_prefs").select("updated_at, effort_accounts, clock_period_start").eq("user_id", userId).maybeSingle(),
      supabase.rpc("competition_input_revision"),
      supabase.from("wave_enrollments").select("sport, wave_start, week_end, field_id, auto_enroll_next, crew_id").eq("user_id", userId),
      supabase.from("health_ratings").select("opted_in, lock_period, auto_enroll_next, elo").eq("user_id", userId).eq("metric", "sleep").maybeSingle(),
      supabase.from("profiles").select("display_name, city, primary_sport, avatar_url, lifetime_overtakes, gender, country_code, timezone").eq("id", userId).maybeSingle(),
      supabase.from("fitness_connections").select("provider, status, last_sync_at, updated_at").eq("user_id", userId),
      supabase.from("fitness_history_imports").select("effort_boost").eq("user_id", userId).maybeSingle(),
    ]);

    if (
      prefsError ||
      revision.error ||
      enrollError ||
      sleepError ||
      profileError ||
      connError ||
      historyError ||
      !prefs
    ) {
      return null;
    }

    const effortAccounts = prefs.effort_accounts as Record<string, { nextWeek?: string } | undefined> | null;
    const currentWeek = dayKey(weeklyPeriodBounds(now).startsAt);
    if (
      !effortAccounts ||
      SPORT_IDS.some((sport) => !effortAccounts[sport]?.nextWeek || effortAccounts[sport]!.nextWeek! < currentWeek)
    ) {
      return null; // Effort account initialization or weekly settlement required.
    }
    if ((enrollments ?? []).length === 0 && prefs.clock_period_start !== weeklyWaveWindowAt(now).waveStart.toISOString()) {
      return null; // Clock rollover required.
    }

    const nowMs = now.getTime();
    const activeFieldIds: string[] = [];
    for (const row of enrollments ?? []) {
      const endMs = Date.parse(String(row.week_end));
      if (!Number.isFinite(endMs) || endMs <= nowMs) {
        return null; // Closing wave requires full settlement check.
      }
      if (row.field_id && Date.parse(String(row.wave_start)) <= nowMs) {
        activeFieldIds.push(String(row.field_id));
      }
    }

    if (sleepRating?.opted_in && sleepRating.lock_period) {
      const { weekEndAfter } = await import("@fitness-battle/shared");
      if (weekEndAfter(new Date(String(sleepRating.lock_period))).getTime() <= nowMs) {
        return null; // Closing sleep wave requires settlement.
      }
    }

    const rosters = await Promise.all(
      activeFieldIds.sort().map(async (fieldId) => {
        const { data, error } = await supabase.rpc("week_field_roster", { p_field_id: fieldId });
        if (error) throw error;
        return [fieldId, data ?? []] as const;
      }),
    );

    const fingerprint = createHash("sha256")
      .update(
        JSON.stringify({
          updatedAt: prefs.updated_at,
          receipts: Number(revision.data),
          enrollments: enrollments ?? [],
          sleepRating: sleepRating ?? null,
          profile: profile ?? null,
          connections: (connections ?? []).sort((a, b) => String(a.provider).localeCompare(String(b.provider))),
          effortBoost: historyImport?.effort_boost ?? null,
          rosters,
        }),
      )
      .digest("base64url");
    return `"${fingerprint}"`;
  } catch {
    return null;
  }
}

export async function GET(request: Request): Promise<Response> {
  const userId = await resolveRequestUserId(request);
  if (!userId) {
    return NextResponse.json({ error: "authentication_required" }, { status: 401 });
  }
  const supabase = await createRequestClient(request);
  const now = new Date();
  const ifNoneMatch = request.headers.get("if-none-match");
  if (ifNoneMatch) {
    const currentEtag = await computeCompeteEtag(supabase, userId, now);
    if (currentEtag && etagMatches(ifNoneMatch, currentEtag)) {
      return new NextResponse(null, {
        status: 304,
        headers: { ETag: currentEtag, "Cache-Control": "private, no-cache" },
      });
    }
  }

  let loaded: { state: CompeteState; updatedAt: string } | null;
  let receipts: number;
  try {
    const revision = await supabase.rpc("competition_input_revision");
    if (revision.error) throw new Error("revision_unavailable");
    receipts = Number(revision.data);
    loaded = await loadCompeteAccount(supabase, userId);
  } catch {
    return NextResponse.json({ error: "account_unavailable" }, { status: 500 });
  }
  if (!loaded) {
    return NextResponse.json({ state: null, updatedAt: null });
  }

  const hydrated = withDerivedPendingReveals(loaded.state);
  let state;
  try {
    state = withDerivedPendingReveals(await settleAccountFields(supabase, userId, hydrated, now, true));
  } catch {
    return NextResponse.json({ error: "field_unavailable" }, { status: 503 });
  }

  let snapshotChanged: boolean;
  try { snapshotChanged = await overtakeSnapshotChanged(competitionAuthorityDatabase(), userId, state); }
  catch { return NextResponse.json({ error: "account_unavailable" }, { status: 503 }); }
  const settled = !sameLiveDocument(hydrated, state) || snapshotChanged;
  if (settled) {
    try {
      const updatedAt = await persistCompeteAccount(
        supabase,
        userId,
        state,
        loaded.updatedAt,
        { db: competitionAuthorityDatabase(), receipts, computedAt: now, recordOvertakes: false },
      );
      state = await committedScoreHistory(supabase, userId, state);
      const etag = await computeCompeteEtag(supabase, userId, now);
      return NextResponse.json(
        { state: competeAccountJsonState(state), updatedAt, settled: true },
        { headers: { ...(etag ? { ETag: etag } : {}), "Cache-Control": "private, no-cache" } },
      );
    } catch (error) {
      console.error("GET /api/compete commit failed:", error instanceof Error ? error.message : "unknown");
      return NextResponse.json({ error: "account_not_saved" }, { status: 503 });
    }
  }

  const etag = await computeCompeteEtag(supabase, userId, now);
  return NextResponse.json(
    {
      state: competeAccountJsonState(state),
      updatedAt: loaded.updatedAt,
      settled: false,
    },
    { headers: { ...(etag ? { ETag: etag } : {}), "Cache-Control": "private, no-cache" } },
  );
}

export async function PUT(request: Request): Promise<Response> {
  const body = (await request.json().catch(() => null)) as {
    state?: unknown;
    accountId?: unknown;
    updatedAt?: unknown;
  } | null;
  const userId = await resolveRequestUserId(request);
  if (!userId) {
    return NextResponse.json({ error: "authentication_required" }, { status: 401 });
  }
  if (body?.accountId !== userId) {
    return NextResponse.json({ error: "account_mismatch" }, { status: 409 });
  }
  if (!body || !isCompeteState(body.state)) {
    return NextResponse.json({ error: "invalid_state" }, { status: 400 });
  }

  if (body.updatedAt !== null && typeof body.updatedAt !== "string") {
    return NextResponse.json({ error: "account_version_required" }, { status: 409 });
  }

  const incoming = migrateCompeteState(body.state);
  let live = incoming;
  if (JSON.stringify(live).length > 4_000_000) {
    return NextResponse.json({ error: "state_too_large" }, { status: 413 });
  }

  const supabase = await createRequestClient(request);
  // A tracker can deliver more facts while this request is deriving scores.
  // Recompute once against those facts; keep the client's account revision so
  // this never overwrites a concurrent account edit.
  for (let attempt = 0; attempt < 2; attempt++) {
    const now = new Date();
    let receipts = 0;
    try {
      const revision = await supabase.rpc("competition_input_revision");
      if (revision.error) throw new Error("revision_unavailable");
      receipts = Number(revision.data);
      const existing = await loadCompeteAccount(supabase, userId);
      if (
        existing &&
        openEnrollmentRemoved(
          migrateCompeteState(existing.state),
          incoming,
          now,
        )
      ) {
        return NextResponse.json({ error: "week_still_open" }, { status: 409 });
      }
      const baseline = existing ? await settleAccountFields(supabase, userId,
        applyCompetitionActivityIntents(existing.state, incoming, now), now, true) : null;
      live = deriveCompetitionIntents(baseline, incoming, userId, now);
    } catch (error) {
      if (attempt === 0 && error instanceof Error && /competition_inputs_changed|competition_clock_changed/.test(error.message)) continue;
      if (error instanceof Error && error.message === "week_still_open") return NextResponse.json({ error: "week_still_open", persisted: false }, { status: 409 });
      if (error instanceof Error && /^invalid_/.test(error.message)) return NextResponse.json({ error: error.message }, { status: 400 });
      return NextResponse.json({ error: "account_unavailable" }, { status: 503 });
    }

    try {
      const updatedAt = await persistCompeteAccount(supabase, userId, live, body.updatedAt as string | null, { db: competitionAuthorityDatabase(), receipts, computedAt: now });
      live = await committedScoreHistory(supabase, userId, live);
      return NextResponse.json(
        { ok: true, persisted: true, updatedAt, state: competeAccountJsonState(live) },
        { headers: { Deprecation: "true" } },
      );
    } catch (error) {
      if (error instanceof Error && error.message.includes("account_changed_reload")) {
        return NextResponse.json({ error: "account_changed_reload", persisted: false }, { status: 409 });
      }
      if (attempt === 0 && error instanceof Error && /competition_inputs_changed|competition_clock_changed/.test(error.message)) continue;
      if (error instanceof Error && /competition_inputs_changed|competition_clock_changed/.test(error.message)) return NextResponse.json({ error: "competition_inputs_changed", persisted: false }, { status: 409 });
      if (error instanceof Error && /week_still_open|registration_window_changed/.test(error.message)) {
        return NextResponse.json({ error: error.message.includes("week_still_open") ? "week_still_open" : "registration_window_changed", persisted: false }, { status: 409 });
      }
      console.error("PUT /api/compete save failed:", error);
      return NextResponse.json(
        { error: "account_not_saved", persisted: false },
        { status: 500 },
      );
    }
  }
  return NextResponse.json({ error: "account_not_saved", persisted: false }, { status: 503 });
}
