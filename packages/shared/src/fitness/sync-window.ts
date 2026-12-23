/** Default historical pull when a user first connects or calibrates. */
export const BACKFILL_DAYS = 90;

/** Maximum number of historical workouts imported per full-history sync (newest first). */
export const MAX_HISTORY_IMPORT_WORKOUTS = 3000;

/** Number of activities sent per chunked history-import batch request. */
export const HISTORY_IMPORT_BATCH_SIZE = 300;

/**
 * Operator hint for how often a linked tracker should sync.
 * The fetch window is not capped at this value: it always covers back to the
 * previous sync (with one day of overlap), and never starts earlier than the
 * backfill horizon.
 */
export const INCREMENTAL_SYNC_DAYS = 14;

/** After this many hours without a new sample, UI shows "stale". */
export const SYNC_STALE_HOURS = 36;

export type HistoryLookback = "all" | "5y" | "1y" | "6m";

export type HistoryImportMode = "initial" | "highlights";

export const HISTORY_LOOKBACK_OPTIONS: readonly { value: HistoryLookback; label: string }[] = [
  { value: "all", label: "All time" },
  { value: "5y", label: "5 years" },
  { value: "1y", label: "1 year" },
  { value: "6m", label: "6 months" },
];

export function isHistoryLookback(value: unknown): value is HistoryLookback {
  return value === "all" || value === "5y" || value === "1y" || value === "6m";
}

export function historyLookbackSince(lookback: HistoryLookback, now = new Date()): string {
  const since = new Date(now.getTime());
  if (lookback === "5y") since.setUTCFullYear(since.getUTCFullYear() - 5);
  else if (lookback === "1y") since.setUTCFullYear(since.getUTCFullYear() - 1);
  else if (lookback === "6m") since.setUTCMonth(since.getUTCMonth() - 6);
  else return "2008-01-01T00:00:00.000Z";
  return since.toISOString();
}

export interface FitnessHistoryStatus {
  completed: boolean;
  provider: string | null;
  days: number | null;
  lastHighlightSyncAt?: string | null;
}

export interface FitnessHistoryTicket {
  lease: string;
  since: string;
  until: string;
  mode?: HistoryImportMode;
  lookback?: HistoryLookback;
  baselineSince?: string;
  highlightSince?: string;
}

export type SyncEvidence =
  | "never_asked"
  | "disconnected"
  | "stub"
  | "asked"
  | "receiving_data"
  | "stale";

export interface SyncWindow {
  since: string;
  until: string;
  kind: "backfill" | "incremental" | "recent";
  days: number;
}

export function syncWindow(
  options: {
    now?: Date;
    lastSyncAt?: string | null;
    forceBackfill?: boolean;
    backfillDays?: number;
  } = {},
): SyncWindow {
  const now = options.now ?? new Date();
  const until = now.toISOString();
  const backfillDays = options.backfillDays ?? BACKFILL_DAYS;

  if (options.forceBackfill || !options.lastSyncAt) {
    const since = new Date(now);
    since.setUTCDate(since.getUTCDate() - backfillDays);
    return {
      since: since.toISOString(),
      until,
      kind: "backfill",
      days: backfillDays,
    };
  }

  const last = new Date(options.lastSyncAt);
  const since = new Date(last);
  // Overlap a day so borderline activities are not missed; upserts dedupe.
  since.setUTCDate(since.getUTCDate() - 1);
  const earliest = new Date(now);
  earliest.setUTCDate(earliest.getUTCDate() - backfillDays);
  // A long gap must still be covered. Cap only at the backfill horizon.
  const effective = since < earliest ? earliest : since;
  return {
    since: effective.toISOString(),
    until,
    kind: "incremental",
    days: Math.max(
      1,
      Math.ceil((now.getTime() - effective.getTime()) / 86_400_000),
    ),
  };
}

/** Ordinary sync never imports data from before this tracker was connected. */
export function trackerSyncWindow(connection: {
  lastSyncAt?: string | null;
  connectedAt?: string | null;
}, now = new Date()): SyncWindow {
  const connectedAt = connection.connectedAt ?? connection.lastSyncAt ?? now.toISOString();
  const window = syncWindow({ now, lastSyncAt: connection.lastSyncAt ?? connectedAt });
  const since = new Date(Math.max(Date.parse(window.since), Date.parse(connectedAt))).toISOString();
  return { ...window, since, days: Math.ceil((now.getTime() - Date.parse(since)) / 86_400_000) };
}

export function evidenceFromConnection(input: {
  status: "connected" | "disconnected" | "stub";
  lastActivityAt?: string | null;
  lastSyncAt?: string | null;
  now?: Date;
}): SyncEvidence {
  if (input.status === "stub") return "stub";
  if (input.status === "disconnected") {
    return input.lastSyncAt ? "disconnected" : "never_asked";
  }
  const now = input.now ?? new Date();
  const sampleAt = input.lastActivityAt ?? input.lastSyncAt;
  if (!sampleAt) return "asked";
  const ageHours =
    (now.getTime() - new Date(sampleAt).getTime()) / (1000 * 60 * 60);
  return ageHours <= SYNC_STALE_HOURS ? "receiving_data" : "stale";
}

export function evidenceLabel(evidence: SyncEvidence): string {
  switch (evidence) {
    case "never_asked":
      return "Not linked";
    case "disconnected":
      return "Disconnected";
    case "stub":
      return "Not connected";
    case "asked":
      return "Linked · waiting for data";
    case "receiving_data":
      return "Syncing";
    case "stale":
      return "Linked · last sync is old";
  }
}

/** Minimum interval between automatic foreground pull-provider sync passes. */
export const PULL_SYNC_COOLDOWN_MS = 30 * 60_000;

/** True when a `/api/fitness/sync` response persisted at least one workout or health record. */
export function hasSyncUpdates(
  payload: {
    activities?: unknown[];
    readiness?: unknown[];
    dailyHealth?: unknown[];
    sleepNights?: unknown[];
  } | null | undefined,
): boolean {
  if (!payload) return false;
  return (
    (payload.activities?.length ?? 0) > 0 ||
    (payload.readiness?.length ?? 0) > 0 ||
    (payload.dailyHealth?.length ?? 0) > 0 ||
    (payload.sleepNights?.length ?? 0) > 0
  );
}
