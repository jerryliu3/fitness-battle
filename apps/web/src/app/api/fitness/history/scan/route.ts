import { NextResponse } from "next/server";
import {
  extractHistoryHighlights,
  type ActivitySample,
  type CategorySlug,
  type DailyHealthSample,
  type FitnessProviderId,
  type ReadinessSample,
  type SleepNight,
} from "@fitness-battle/shared";
import { resolveRequestUserId } from "@/lib/auth/request-user";
import { isProviderLive } from "@fitness-battle/shared";
import { getServerFitnessProvider, isOAuthProvider, providerUnavailableResponse } from "@/lib/fitness";
import { fitnessSyncWindow, stageFitnessHistoryReview } from "@/lib/fitness-history";
import { sanitizeActivitySample } from "@/lib/activity-sanitize";

const MAX_SPLIT_BATCH = 8;

export async function POST(request: Request) {
  const userId = await resolveRequestUserId(request);
  if (!userId) return NextResponse.json({ error: "authentication_required" }, { status: 401 });

  const body = (await request.json().catch(() => null)) as {
    action?: "scan" | "splits" | "stage";
    provider?: string;
    historyLease?: string;
    since?: string;
    until?: string;
    items?: { externalId?: string; sport?: CategorySlug; distanceM?: number }[];
    activities?: Partial<ActivitySample>[];
    readiness?: ReadinessSample[];
    dailyHealth?: DailyHealthSample[];
    sleepNights?: SleepNight[];
  } | null;

  if (!body || typeof body.historyLease !== "string" || !body.provider || !isOAuthProvider(body.provider) || body.provider === "garmin") {
    return NextResponse.json({ error: "invalid_history_import" }, { status: 400 });
  }
  if (!isProviderLive(body.provider)) return providerUnavailableResponse(body.provider);

  let window: Awaited<ReturnType<typeof fitnessSyncWindow>>;
  try {
    window = await fitnessSyncWindow(userId, body.provider, body.historyLease);
  } catch {
    return NextResponse.json({ error: "history_locked", message: "History import session expired." }, { status: 409 });
  }

  const provider = getServerFitnessProvider(body.provider);
  const connection = await provider.getConnection(userId);
  if (connection.status !== "connected") {
    return NextResponse.json({ error: "provider_not_connected" }, { status: 409 });
  }

  const floor = window.highlightSince ?? window.since;

  if (body.action === "scan") {
    if (typeof body.since !== "string" || typeof body.until !== "string") {
      return NextResponse.json({ error: "invalid_history_import" }, { status: 400 });
    }
    const reqSinceMs = Date.parse(body.since);
    const reqUntilMs = Date.parse(body.until);
    if (!Number.isFinite(reqSinceMs) || !Number.isFinite(reqUntilMs) || reqUntilMs <= reqSinceMs) {
      return NextResponse.json({ error: "invalid_history_import" }, { status: 400 });
    }
    const clampedSince = new Date(Math.max(reqSinceMs, Date.parse(floor))).toISOString();
    const clampedUntil = new Date(Math.min(reqUntilMs, Date.parse(window.until))).toISOString();
    if (Date.parse(clampedUntil) <= Date.parse(clampedSince)) {
      return NextResponse.json({ activities: [], readiness: [], dailyHealth: [], sleepNights: [] });
    }
    try {
      const result = await provider.syncActivities(userId, {
        since: clampedSince,
        until: clampedUntil,
        advanceCursor: false,
      });
      if (result.usedMock) {
        return NextResponse.json({ error: "provider_sync_failed" }, { status: 502 });
      }
      return NextResponse.json({
        activities: result.activities,
        readiness: result.readiness ?? [],
        dailyHealth: result.dailyHealth ?? [],
        sleepNights: result.sleepNights ?? [],
      });
    } catch (error) {
      if (error instanceof Error && error.message === "whoop_reconnect_required") {
        return NextResponse.json(
          { error: "provider_reconnect_required", message: "Reconnect WHOOP to approve sleep access." },
          { status: 409 },
        );
      }
      return NextResponse.json({ error: "provider_sync_failed" }, { status: 502 });
    }
  }

  if (body.action === "splits") {
    if (body.provider !== "strava" || !Array.isArray(body.items) || body.items.length > MAX_SPLIT_BATCH) {
      return NextResponse.json({ error: "invalid_history_import" }, { status: 400 });
    }
    const strava = provider as ReturnType<typeof import("@fitness-battle/shared").createStravaProvider>;
    const results: Record<string, Partial<ActivitySample>> = {};
    let rateLimited = false;
    for (const item of body.items) {
      if (!item.externalId || !item.sport) continue;
      try {
        const meta = await strava.routeForActivity(
          userId,
          String(item.externalId),
          item.sport,
          typeof item.distanceM === "number" && item.distanceM > 0 ? item.distanceM : undefined,
        );
        results[String(item.externalId)] = meta;
      } catch (err) {
        const msg = err instanceof Error ? err.message : "";
        if (msg.includes(":429")) {
          rateLimited = true;
          break;
        }
      }
    }
    return NextResponse.json({ results, rateLimited });
  }

  if (body.action === "stage") {
    if (window.mode !== "initial") {
      return NextResponse.json({ error: "invalid_history_import" }, { status: 400 });
    }
    const rawActivities = Array.isArray(body.activities) ? body.activities : [];
    if (rawActivities.length > 2000) {
      return NextResponse.json({ error: "too_many_activities" }, { status: 400 });
    }
    const baselineFloor = window.baselineSince ?? window.since;
    const sanitized = rawActivities
      .map((item) => sanitizeActivitySample(body.provider as FitnessProviderId, item))
      .filter((item): item is ActivitySample => item != null && item.startedAt >= floor && item.startedAt <= window.until);
    const { kept } = extractHistoryHighlights(sanitized, baselineFloor);
    const staged = await stageFitnessHistoryReview(userId, body.provider, body.historyLease, {
      activities: kept,
      readiness: Array.isArray(body.readiness) ? body.readiness.slice(0, 200) : [],
      dailyHealth: Array.isArray(body.dailyHealth) ? body.dailyHealth.slice(0, 200) : [],
      sleepNights: Array.isArray(body.sleepNights) ? body.sleepNights.slice(0, 200) : [],
    });
    return NextResponse.json({ staged, activities: kept });
  }

  return NextResponse.json({ error: "invalid_history_import" }, { status: 400 });
}
