import { NextResponse } from "next/server";
import {
  extractHistoryHighlights,
  isHistoryLookback,
  type ActivitySample,
  type FitnessProviderId,
} from "@fitness-battle/shared";
import { isProviderLive } from "@fitness-battle/shared";
import { providerUnavailableResponse } from "@/lib/fitness";
import { resolveRequestUserId } from "@/lib/auth/request-user";
import {
  beginFitnessHighlights,
  beginFitnessHistory,
  finishFitnessHistory,
  fitnessHistoryStatus,
  fitnessSyncWindow,
} from "@/lib/fitness-history";
import { sanitizeActivitySample } from "@/lib/activity-sanitize";
import { persistHighlightActivities } from "@/lib/fitness-store";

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
  if (provider && !isProviderLive(provider)) return providerUnavailableResponse(provider);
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
  if (!isProviderLive(body.provider)) return providerUnavailableResponse(body.provider);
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
  if (!isProviderLive(provider)) return providerUnavailableResponse(provider);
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
