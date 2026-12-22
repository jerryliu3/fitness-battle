import { NextResponse } from "next/server";
import {
  dayKey,
  extractHistoryHighlights,
  isHistoryLookback,
  type ActivitySample,
  type FitnessProviderId,
  type ReadinessSample,
  type SleepNight,
  type SyncResult,
} from "@fitness-battle/shared";
import { resolveRequestUserId } from "@/lib/auth/request-user";
import { persistDailyHealth } from "@/lib/daily-health-store";
import { markRecoveryCheckedIn } from "@/lib/daily-digest-push";
import {
  beginFitnessHighlights,
  beginFitnessHistory,
  finishFitnessHistory,
  fitnessHistoryStatus,
  fitnessSyncWindow,
} from "@/lib/fitness-history";
import { persistSleepNight } from "@/lib/garmin-record-store";
import { sanitizeActivitySample } from "@/lib/activity-sanitize";
import {
  completeHistoryImport,
  createProviderStore,
  persistHighlightActivities,
  persistHistoryBatch,
  persistReadiness,
  serviceDb,
} from "@/lib/fitness-store";

const providers = new Set(["apple_health", "google_health", "strava", "whoop", "oura"]);

function failure(error: unknown) {
  const locked = error instanceof Error && error.message === "history_locked";
  return NextResponse.json(
    {
      error: locked ? "history_locked" : "history_unavailable",
      message: locked ? "History import is already complete or in progress." : "History import is unavailable. Please try again.",
    },
    { status: locked ? 409 : 503 },
  );
}

export async function GET(request: Request) {
  const userId = await resolveRequestUserId(request);
  if (!userId) return NextResponse.json({ error: "authentication_required" }, { status: 401 });
  const provider = new URL(request.url).searchParams.get("provider");
  if (provider && !providers.has(provider)) return NextResponse.json({ error: "unsupported_provider" }, { status: 400 });
  try {
    return NextResponse.json(
      {
        ...await fitnessHistoryStatus(userId),
        ...(provider ? { window: await fitnessSyncWindow(userId, provider as FitnessProviderId) } : {}),
      },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    return failure(error);
  }
}

export async function POST(request: Request) {
  const userId = await resolveRequestUserId(request);
  if (!userId) return NextResponse.json({ error: "authentication_required" }, { status: 401 });
  const body = await request.json().catch(() => ({}));
  if (!body || !providers.has(body.provider)) {
    return NextResponse.json({ error: "invalid_history_import" }, { status: 400 });
  }
  const lookback = body.lookback == null ? undefined : isHistoryLookback(body.lookback) ? body.lookback : null;
  if (lookback === null) return NextResponse.json({ error: "invalid_history_import" }, { status: 400 });

  if (body.mode === "highlights") {
    try {
      return NextResponse.json(await beginFitnessHighlights(userId, body.provider, lookback ?? "all"));
    } catch (error) {
      return failure(error);
    }
  }

  if (!Number.isInteger(body.days) || body.days < 1 || body.days > 90) {
    return NextResponse.json({ error: "invalid_history_import" }, { status: 400 });
  }
  try {
    return NextResponse.json(
      lookback
        ? await beginFitnessHistory(userId, body.provider, body.days, lookback)
        : await beginFitnessHistory(userId, body.provider, body.days),
    );
  } catch (error) {
    return failure(error);
  }
}

export async function PATCH(request: Request) {
  const userId = await resolveRequestUserId(request);
  if (!userId) return NextResponse.json({ error: "authentication_required" }, { status: 401 });
  const body = (await request.json().catch(() => null)) as {
    provider?: string;
    lease?: string;
    activities?: Partial<ActivitySample>[];
  } | null;
  if (!body || !providers.has(body.provider ?? "") || typeof body.lease !== "string" || !Array.isArray(body.activities)) {
    return NextResponse.json({ error: "invalid_history_import" }, { status: 400 });
  }
  if (body.activities.length > 500) {
    return NextResponse.json({ error: "too_many_activities" }, { status: 400 });
  }
  const provider = body.provider as FitnessProviderId;
  try {
    const window = await fitnessSyncWindow(userId, provider, body.lease);
    if (window.mode !== "highlights") {
      return NextResponse.json({ error: "invalid_history_import" }, { status: 400 });
    }
    const since = window.highlightSince ?? window.since;
    const sanitized = body.activities
      .map((item) => sanitizeActivitySample(provider, item))
      .filter((item): item is ActivitySample => item != null && item.startedAt >= since && item.startedAt <= window.until);
    const { highlights } = extractHistoryHighlights(sanitized, window.until);
    const persisted = await persistHighlightActivities(userId, provider, body.lease, highlights);
    if (!persisted) return NextResponse.json({ error: "history_locked" }, { status: 409 });
    return NextResponse.json({ persisted: true, count: highlights.length });
  } catch (error) {
    return failure(error);
  }
}

export async function PUT(request: Request) {
  const userId = await resolveRequestUserId(request);
  if (!userId) return NextResponse.json({ error: "authentication_required" }, { status: 401 });
  const body = (await request.json().catch(() => null)) as {
    action?: "batch" | "complete";
    provider?: string;
    lease?: string;
    activities?: Partial<ActivitySample>[];
    readiness?: Partial<ReadinessSample>[];
    dailyHealth?: SyncResult["dailyHealth"];
    sleepNights?: SleepNight[];
    lastActivityAt?: string | null;
  } | null;

  if (!body || !providers.has(body.provider ?? "") || typeof body.lease !== "string") {
    return NextResponse.json({ error: "invalid_history_import" }, { status: 400 });
  }
  const provider = body.provider as FitnessProviderId;

  try {
    const window = await fitnessSyncWindow(userId, provider, body.lease);

    if (body.action === "batch") {
      if (!Array.isArray(body.activities)) {
        return NextResponse.json({ error: "invalid_history_import" }, { status: 400 });
      }
      if (body.activities.length > 500) {
        return NextResponse.json({ error: "too_many_activities" }, { status: 400 });
      }
      const floor = window.highlightSince ?? window.since;
      const baselineFloor = window.mode === "highlights" ? window.until : (window.baselineSince ?? window.since);
      const sanitized = body.activities
        .map((item) => sanitizeActivitySample(provider, item))
        .filter((item): item is ActivitySample => item != null && item.startedAt >= floor && item.startedAt <= window.until);
      const persisted = await persistHistoryBatch(userId, provider, body.lease, sanitized, baselineFloor);
      if (!persisted) return NextResponse.json({ error: "history_locked" }, { status: 409 });
      return NextResponse.json({ persisted: true, count: sanitized.length });
    }

    if (body.action === "complete") {
      if (window.mode === "highlights") {
        await finishFitnessHistory(userId, body.lease, true);
        return NextResponse.json({ persisted: true });
      }
      const baselineFloor = window.baselineSince ?? window.since;
      const inDayWindow = (day: string) =>
        /^\d{4}-\d{2}-\d{2}$/.test(day) &&
        day >= dayKey(new Date(baselineFloor)) &&
        day <= dayKey(new Date(window.until));

      const dailyHealth = Array.isArray(body.dailyHealth)
        ? body.dailyHealth.slice(0, 200).filter((r) => inDayWindow(r.day)).map((r) => ({ ...r, provider }))
        : [];
      const readiness: ReadinessSample[] = (Array.isArray(body.readiness) ? body.readiness : [])
        .slice(0, 200)
        .flatMap((raw) => {
          if (!raw.day || raw.score == null || !inDayWindow(raw.day)) return [];
          const score = Number(raw.score);
          if (!Number.isFinite(score) || score < 0 || score > 100) return [];
          const externalId = String(raw.externalId ?? raw.day).slice(0, 200);
          return [{ id: `${provider}-ready-${externalId}`, provider, externalId, day: raw.day, score }];
        });
      const sleepNights = (Array.isArray(body.sleepNights) ? body.sleepNights : [])
        .slice(0, 200)
        .filter(
          (r) =>
            typeof r.id === "string" &&
            r.id.length < 200 &&
            inDayWindow(r.day) &&
            Number.isFinite(r.durationMin) &&
            r.durationMin > 0 &&
            r.durationMin <= 1440 &&
            Number.isFinite(r.score) &&
            r.score >= 0 &&
            r.score <= 100,
        );

      const boost = await completeHistoryImport(userId, body.lease, dailyHealth);
      if (!boost) return NextResponse.json({ error: "history_locked" }, { status: 409 });

      await Promise.allSettled([
        persistDailyHealth(userId, dailyHealth),
        persistReadiness(userId, readiness),
        ...sleepNights.map((night) => persistSleepNight(userId, night)),
      ]);
      if (sleepNights.length > 0 || readiness.length > 0) {
        const db = serviceDb();
        if (db) void markRecoveryCheckedIn(db, userId);
      }
      const store = createProviderStore(provider);
      if (store) {
        const existing = await store.getConnection(userId).catch(() => null);
        const safeLastActivityAt =
          typeof body.lastActivityAt === "string" && Number.isFinite(Date.parse(body.lastActivityAt))
            ? body.lastActivityAt
            : null;
        await store.setConnection({
          userId,
          provider,
          connectedAt: existing?.connectedAt ?? new Date().toISOString(),
          status: "connected",
          lastSyncAt: new Date().toISOString(),
          lastActivityAt: safeLastActivityAt ?? existing?.lastActivityAt ?? null,
        }).catch(() => {});
      }
      return NextResponse.json({ persisted: true, boost });
    }

    return NextResponse.json({ error: "invalid_history_import" }, { status: 400 });
  } catch (error) {
    return failure(error);
  }
}

export async function DELETE(request: Request) {
  const userId = await resolveRequestUserId(request);
  if (!userId) return NextResponse.json({ error: "authentication_required" }, { status: 401 });
  const body = await request.json().catch(() => ({}));
  if (!body || typeof body.lease !== "string") return NextResponse.json({ error: "invalid_history_import" }, { status: 400 });
  try {
    await finishFitnessHistory(userId, body.lease, false);
    return NextResponse.json({ released: true });
  } catch (error) {
    return failure(error);
  }
}
