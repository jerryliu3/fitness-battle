import type { SleepNight } from "../compete/health";
import {
  capHistoryWorkouts,
  extractHistoryHighlights,
  historyScanChunks,
  splitScanCandidates,
  type ExtractedHistoryHighlights,
  type HistoryImportProgress,
} from "../compete/highlights";
import type { Activity } from "../compete/sports";
import type { ActivitySample, CategorySlug, FitnessProviderId, ReadinessSample } from "../types";
import {
  HISTORY_IMPORT_BATCH_SIZE,
  MAX_HISTORY_IMPORT_WORKOUTS,
  type FitnessHistoryTicket,
} from "./sync-window";
import type { DailyHealthSample } from "./types";

export interface CloudHistoryScanDeps {
  provider: FitnessProviderId;
  ticket: FitnessHistoryTicket;
  existingActivities?: readonly Pick<Activity, "id" | "bestEfforts">[];
  maxWorkouts?: number;
  postScanChunk: (body: {
    action: "scan";
    provider: FitnessProviderId;
    historyLease: string;
    since: string;
    until: string;
  }) => Promise<{
    activities: ActivitySample[];
    readiness?: ReadinessSample[];
    dailyHealth?: DailyHealthSample[];
    sleepNights?: SleepNight[];
  }>;
  postSplitBatch?: (body: {
    action: "splits";
    provider: FitnessProviderId;
    historyLease: string;
    items: { externalId: string; sport: CategorySlug; distanceM?: number }[];
  }) => Promise<{
    results: Record<string, Partial<ActivitySample>>;
    rateLimited?: boolean;
  }>;
  onProgress?: (progress: HistoryImportProgress) => void;
  shouldStopSplits?: () => boolean;
  isCancelled?: () => boolean;
}

export interface HistoryScanOutcome {
  extracted: ExtractedHistoryHighlights;
  kept: ActivitySample[];
  truncated: boolean;
  readiness: ReadinessSample[];
  dailyHealth: DailyHealthSample[];
  sleepNights: SleepNight[];
  scannedCount: number;
  rateLimited: boolean;
}

/** Upload an array of activities in bounded batches. */
export async function commitHistoryInBatches<T>(
  items: readonly T[],
  sendBatch: (batch: T[]) => Promise<void>,
  batchSize = HISTORY_IMPORT_BATCH_SIZE,
): Promise<void> {
  const size = Math.max(1, batchSize);
  for (let i = 0; i < items.length; i += size) {
    await sendBatch(items.slice(i, i + size));
  }
}

export async function runCloudHistoryScan(deps: CloudHistoryScanDeps): Promise<HistoryScanOutcome> {
  const { provider, ticket } = deps;
  const maxWorkouts = deps.maxWorkouts ?? MAX_HISTORY_IMPORT_WORKOUTS;
  const highlightSince = ticket.highlightSince ?? ticket.since;
  const baselineSince = ticket.mode === "highlights" ? ticket.until : (ticket.baselineSince ?? ticket.since);
  const chunkMonths = provider === "whoop" || provider === "oura" ? 6 : 12;
  const chunks = historyScanChunks(highlightSince, ticket.until, chunkMonths);
  const allSamples: ActivitySample[] = [];
  const readiness: ReadinessSample[] = [];
  const dailyHealth: DailyHealthSample[] = [];
  const sleepNights: SleepNight[] = [];
  const baselineMs = Date.parse(baselineSince);
  let lastHighlightsCount = 0;
  let hitCap = false;

  const emit = (patch: Partial<HistoryImportProgress>) => {
    deps.onProgress?.({
      phase: "scanning",
      windowsDone: chunks.length,
      windowsTotal: chunks.length,
      activitiesScanned: Math.min(allSamples.length, maxWorkouts),
      splitsAnalyzed: 0,
      splitsTotal: 0,
      highlightsFound: lastHighlightsCount,
      ...patch,
    });
  };

  for (let idx = 0; idx < chunks.length; idx++) {
    if (deps.isCancelled?.()) break;
    const chunk = chunks[idx]!;
    emit({ windowsDone: idx, currentYear: chunk.year });
    const res = await deps.postScanChunk({
      action: "scan",
      provider,
      historyLease: ticket.lease,
      since: chunk.since,
      until: chunk.until,
    });
    allSamples.push(...(res.activities ?? []));
    if (ticket.mode !== "highlights" && Date.parse(chunk.until) >= baselineMs) {
      readiness.push(...(res.readiness ?? []));
      dailyHealth.push(...(res.dailyHealth ?? []));
      sleepNights.push(...(res.sleepNights ?? []));
    }
    lastHighlightsCount = extractHistoryHighlights(allSamples, baselineSince, {
      existingActivities: deps.existingActivities,
    }).summary.totalHighlights;
    emit({ windowsDone: idx + 1, currentYear: chunk.year });
    if (ticket.mode !== "highlights" && allSamples.length >= maxWorkouts) {
      hitCap = true;
      break;
    }
  }

  const capped = ticket.mode === "highlights"
    ? { kept: allSamples, truncated: false }
    : capHistoryWorkouts(allSamples, maxWorkouts);
  const workingSamples = capped.kept;
  const truncated = hitCap || capped.truncated;

  let rateLimited = false;
  if (provider === "strava" && deps.postSplitBatch && !deps.isCancelled?.()) {
    const candidates = splitScanCandidates(workingSamples, {
      cutoffIso: ticket.mode === "highlights" ? null : baselineSince,
      maxCandidates: 48,
    });
    if (candidates.length > 0) {
      const sampleByExt = new Map(workingSamples.map((s) => [s.externalId, s]));
      const batchSize = 6;
      let analyzed = 0;
      for (let i = 0; i < candidates.length; i += batchSize) {
        if (deps.isCancelled?.() || deps.shouldStopSplits?.()) break;
        const batch = candidates.slice(i, i + batchSize);
        emit({ phase: "analyzing_splits", splitsAnalyzed: analyzed, splitsTotal: candidates.length });
        const splitRes = await deps.postSplitBatch({
          action: "splits",
          provider,
          historyLease: ticket.lease,
          items: batch.map((s) => ({
            externalId: s.externalId,
            sport: s.categorySlug,
            distanceM: s.metricValue,
          })),
        });
        for (const [extId, patch] of Object.entries(splitRes.results ?? {})) {
          const target = sampleByExt.get(extId);
          if (target && patch) {
            Object.assign(target, Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined)));
          }
        }
        analyzed += batch.length;
        lastHighlightsCount = extractHistoryHighlights(workingSamples, baselineSince, {
          existingActivities: deps.existingActivities,
        }).summary.totalHighlights;
        if (splitRes.rateLimited) {
          rateLimited = true;
          break;
        }
      }
      emit({ phase: "analyzing_splits", splitsAnalyzed: analyzed, splitsTotal: candidates.length });
    }
  }

  const extracted = extractHistoryHighlights(workingSamples, baselineSince, {
    existingActivities: deps.existingActivities,
  });
  lastHighlightsCount = extracted.summary.totalHighlights;
  emit({ phase: "finalizing" });

  return {
    extracted,
    kept: workingSamples,
    truncated,
    readiness,
    dailyHealth,
    sleepNights,
    scannedCount: workingSamples.length,
    rateLimited,
  };
}
