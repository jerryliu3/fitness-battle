import { randomUUID } from "node:crypto";
import {
  historyLookbackSince,
  syncWindow,
  trackerSyncWindow,
  type FitnessHistoryStatus,
  type FitnessHistoryTicket,
  type FitnessProviderId,
  type HistoryImportMode,
  type HistoryLookback,
  type SyncResult,
} from "@fitness-battle/shared";
import { createProviderStore, serviceDb } from "./fitness-store";

export async function fitnessHistoryStatus(userId: string): Promise<FitnessHistoryStatus> {
  const db = serviceDb();
  if (!db) throw new Error("store_unavailable");
  const { data, error } = await db
    .from("fitness_history_imports")
    .select("completed_at, provider, days, last_highlight_sync_at")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw new Error("history_unavailable");
  return {
    completed: Boolean(data?.completed_at),
    provider: data?.provider ?? null,
    days: data?.days ?? null,
    lastHighlightSyncAt: data?.last_highlight_sync_at ?? null,
  };
}

export async function beginFitnessHistory(
  userId: string,
  provider: FitnessProviderId,
  days: number,
  lookback: HistoryLookback = "all",
): Promise<FitnessHistoryTicket> {
  const db = serviceDb();
  if (!db) throw new Error("store_unavailable");
  const lease = randomUUID();
  const { data, error } = await db.rpc("claim_fitness_history", { p_user: userId, p_provider: provider, p_days: days, p_lease: lease });
  if (error) throw new Error("history_unavailable");
  if (!data) throw new Error("history_locked");
  const baseWindow = await fitnessSyncWindow(userId, provider, lease);
  const highlightSince = historyLookbackSince(lookback, new Date(baseWindow.until));
  const effectiveHighlightSince = highlightSince < baseWindow.since ? highlightSince : baseWindow.since;
  await db.rpc("set_fitness_history_highlight_since", {
    p_user: userId,
    p_lease: lease,
    p_highlight_since: effectiveHighlightSince,
  });
  return {
    lease,
    since: baseWindow.since,
    until: baseWindow.until,
    mode: "initial",
    lookback,
    baselineSince: baseWindow.since,
    highlightSince: effectiveHighlightSince,
  };
}

export async function beginFitnessHighlights(
  userId: string,
  provider: FitnessProviderId,
  lookback: HistoryLookback = "all",
): Promise<FitnessHistoryTicket> {
  const db = serviceDb();
  if (!db) throw new Error("store_unavailable");
  const lease = randomUUID();
  const now = new Date();
  const highlightSince = historyLookbackSince(lookback, now);
  const { data, error } = await db.rpc("claim_fitness_history_highlights", {
    p_user: userId,
    p_provider: provider,
    p_since: highlightSince,
    p_lease: lease,
  });
  if (error) throw new Error("history_unavailable");
  if (!data) throw new Error("history_locked");
  return {
    lease,
    since: highlightSince,
    until: now.toISOString(),
    mode: "highlights",
    lookback,
    highlightSince,
  };
}

export interface ResolvedHistoryWindow {
  since: string;
  until: string;
  mode?: HistoryImportMode;
  baselineSince?: string;
  highlightSince?: string;
}

export async function fitnessSyncWindow(
  userId: string,
  provider: FitnessProviderId,
  lease?: string,
  options: { incremental?: boolean } = {},
): Promise<ResolvedHistoryWindow> {
  if (!lease) {
    const connection = await createProviderStore(provider)?.getConnection(userId);
    // Uploads can overlap another sync. Validate against connection time, not
    // a cursor that may have advanced since the device started reading.
    return trackerSyncWindow(options.incremental === false
      ? { connectedAt: connection?.connectedAt ?? connection?.lastSyncAt }
      : connection ?? {});
  }
  const db = serviceDb();
  if (!db) throw new Error("store_unavailable");
  const { data, error } = await db
    .from("fitness_history_imports")
    .select(
      "provider, days, started_at, completed_at, lease, lease_until, highlight_since, highlight_lease, highlight_lease_until, highlight_provider, highlight_started_at",
    )
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw new Error("history_unavailable");
  if (!data) throw new Error("history_locked");

  if (
    data.provider === provider &&
    !data.completed_at &&
    data.lease === lease &&
    Date.parse(data.lease_until) > Date.now()
  ) {
    const base = syncWindow({ now: new Date(data.started_at), backfillDays: data.days });
    return {
      since: base.since,
      until: base.until,
      mode: "initial",
      baselineSince: base.since,
      highlightSince: data.highlight_since ?? base.since,
    };
  }

  if (
    data.highlight_provider === provider &&
    data.highlight_lease === lease &&
    Date.parse(data.highlight_lease_until) > Date.now()
  ) {
    const until = new Date(data.highlight_started_at ?? Date.now()).toISOString();
    const since = data.highlight_since ?? until;
    return {
      since,
      until,
      mode: "highlights",
      highlightSince: since,
    };
  }

  throw new Error("history_locked");
}

export async function finishFitnessHistory(userId: string, lease: string, success: boolean): Promise<void> {
  const db = serviceDb();
  if (!db) throw new Error("store_unavailable");
  const { data, error } = await db.rpc("finish_fitness_history", { p_user: userId, p_lease: lease, p_success: success });
  if (error) throw new Error("history_unavailable");
  if (data) return;
  const { data: hlData, error: hlError } = await db.rpc("finish_fitness_history_highlights", {
    p_user: userId,
    p_lease: lease,
    p_success: success,
  });
  if (hlError || (success && !hlData)) throw new Error("history_unavailable");
}

type HistoryReviewSamples = Pick<SyncResult, "activities" | "readiness" | "dailyHealth" | "sleepNights">;

export async function stageFitnessHistoryReview(
  userId: string, provider: FitnessProviderId, lease: string, samples: HistoryReviewSamples,
): Promise<boolean> {
  if (!samples.activities.length) return false;
  const db = serviceDb();
  if (!db) throw new Error("store_unavailable");
  const { data, error } = await db.from("fitness_history_imports")
    .update({ review_samples: samples })
    .eq("user_id", userId).eq("provider", provider).eq("lease", lease)
    .gt("lease_until", new Date().toISOString())
    .select("user_id").maybeSingle();
  if (error || !data) throw new Error("history_unavailable");
  return true;
}

export async function readFitnessHistoryReview(userId: string, lease: string): Promise<HistoryReviewSamples | null> {
  const db = serviceDb();
  if (!db) throw new Error("store_unavailable");
  const { data, error } = await db.from("fitness_history_imports").select("review_samples")
    .eq("user_id", userId).eq("lease", lease)
    .gt("lease_until", new Date().toISOString()).maybeSingle();
  if (error) throw error;
  return data?.review_samples ?? null;
}
