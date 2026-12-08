import { NextResponse } from "next/server";
import {
  isCompeteState,
  migrateCompeteState,
  openEnrollmentRemoved,
  prepareCompeteStateForAccount,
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

export async function GET(request: Request): Promise<Response> {
  const userId = await resolveRequestUserId(request);
  if (!userId) {
    return NextResponse.json({ error: "authentication_required" }, { status: 401 });
  }
  const supabase = await createRequestClient(request);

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

  const now = new Date();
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
      return NextResponse.json({ state: competeAccountJsonState(state), updatedAt, settled: true });
    } catch (error) {
      console.error("GET /api/compete commit failed:", error instanceof Error ? error.message : "unknown");
      return NextResponse.json({ error: "account_not_saved" }, { status: 503 });
    }
  }

  return NextResponse.json({
    state: competeAccountJsonState(state),
    updatedAt: loaded.updatedAt,
    settled: false,
  });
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
  if (JSON.stringify(live).length > 500_000) {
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
