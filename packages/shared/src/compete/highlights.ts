import { activityFromSample } from "../fitness/samples";
import { formatDistanceM } from "./engine";
import { formatClockTime } from "./pace";
import type { ActivitySample } from "../types";
import type { HistoryImportMode } from "../fitness/sync-window";
import {
  LONGEST_DISTANCE_ID,
  LONGEST_DURATION_ID,
  RECORD_DISTANCES,
  RECORD_SCALE_MAX_RATIO,
  isIncreasingRecord,
  recordAttemptValue,
  recordAttemptsForActivity,
} from "./progress";
import { sportById, type Activity, type UnitSystem } from "./sports";

export interface HistoryImportProgress {
  phase: "scanning" | "analyzing_splits" | "finalizing";
  windowsDone: number;
  windowsTotal: number;
  activitiesScanned: number;
  splitsAnalyzed: number;
  splitsTotal: number;
  highlightsFound: number;
  currentYear?: number;
}

export interface HistoryScanChunk {
  since: string;
  until: string;
  year: number;
}

export interface HistoryHighlightSummary {
  pbCount: number;
  distanceCount: number;
  durationCount: number;
  totalHighlights: number;
}

export interface ExtractedHistoryHighlights {
  baseline: ActivitySample[];
  highlights: ActivitySample[];
  kept: ActivitySample[];
  summary: HistoryHighlightSummary;
}

/** Earliest default year when scanning "all time" history in bounded windows. */
export const DEFAULT_ALL_TIME_START_ISO = "2008-01-01T00:00:00.000Z";

/** Split [sinceIso, untilIso) into newest-first calendar chunks for bounded scanning. */
export function historyScanChunks(
  sinceIso: string,
  untilIso: string,
  chunkMonths = 12,
): HistoryScanChunk[] {
  const startMs = Date.parse(sinceIso);
  const endMs = Date.parse(untilIso);
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) return [];
  const chunks: HistoryScanChunk[] = [];
  let cursorEnd = new Date(endMs);
  while (cursorEnd.getTime() > startMs) {
    const cursorStart = new Date(cursorEnd.getTime());
    cursorStart.setUTCMonth(cursorStart.getUTCMonth() - Math.max(1, chunkMonths));
    const boundedStart = new Date(Math.max(startMs, cursorStart.getTime()));
    chunks.push({
      since: boundedStart.toISOString(),
      until: cursorEnd.toISOString(),
      year: boundedStart.getUTCFullYear(),
    });
    cursorEnd = boundedStart;
  }
  return chunks;
}

export function historyProgressViewModel(p: HistoryImportProgress) {
  const fraction =
    p.phase === "finalizing"
      ? 0.96
      : p.phase === "analyzing_splits"
        ? 0.65 + (p.splitsTotal > 0 ? p.splitsAnalyzed / p.splitsTotal : 1) * 0.3
        : Math.max(0.06, (p.windowsTotal > 0 ? p.windowsDone / p.windowsTotal : 0) * 0.65);
  const phaseTitle =
    p.phase === "scanning"
      ? p.currentYear
        ? `Scanning ${p.currentYear} workouts…`
        : "Scanning workout history…"
      : p.phase === "analyzing_splits"
        ? `Analyzing splits (${p.splitsAnalyzed} of ${p.splitsTotal})…`
        : "Preparing your records…";
  return {
    fraction,
    percent: Math.round(fraction * 100),
    phaseTitle,
    scannedLabel: `${p.activitiesScanned.toLocaleString("en-US")} workouts scanned`,
    foundLabel: `${p.highlightsFound.toLocaleString("en-US")} records found`,
  };
}

export function historyImportResultCopy(input: {
  pending: boolean;
  mode: HistoryImportMode;
  boostLabel?: string | null;
  headStart?: number;
  highlightCount?: number;
  importedCount?: number;
  truncated?: boolean;
}): { title: string; body: string } {
  const isHighlights = input.mode === "highlights";
  if (input.pending) {
    return isHighlights
      ? { title: "Saving your records…", body: "Updating your personal records archive." }
      : { title: "Importing your workout history…", body: "Saving your workouts and calibrating your Effort Boost." };
  }
  if (isHighlights) {
    const count = input.importedCount ?? input.highlightCount ?? 0;
    const truncatedNote = input.truncated
      ? " Imported your most recent 3,000 workouts — contact support if you'd like to import older history."
      : "";
    return {
      title: "History synced",
      body: `Synced ${count.toLocaleString("en-US")} ${count === 1 ? "workout" : "workouts"} and personal records without changing your Effort Score.${truncatedNote}`,
    };
  }
  const truncatedNote = input.truncated
    ? " Imported your most recent 3,000 workouts — contact support if you'd like to import older history."
    : "";
  if (input.boostLabel) {
    const headStart = input.headStart ?? 0;
    const creditLine =
      headStart > 0
        ? ` Your history supports ${headStart.toLocaleString("en-US")} starting Effort in your primary sport.`
        : "";
    return {
      title: "You earned an Effort Boost",
      body: `Your training history earned you a 30-day head start across all sports.${creditLine} Eligible training advances your Effort progression faster.${truncatedNote}`,
    };
  }
  const count = input.importedCount ?? 0;
  return {
    title: "History imported",
    body: count > 0
      ? `Imported ${count.toLocaleString("en-US")} ${count === 1 ? "workout" : "workouts"} and personal records.${truncatedNote}`
      : `Your selected workouts and records are ready to view.${truncatedNote}`,
  };
}

export function formatHighlightMetric(item: Pick<ActivitySample, "categorySlug" | "metricValue" | "movingSec">, units: UnitSystem = "us"): string {
  if (item.categorySlug === "strength") return formatClockTime(item.movingSec ?? item.metricValue);
  return `${formatDistanceM(item.metricValue, units)} ${units === "metric" ? "km" : "mi"}`;
}

export function highlightReviewBody(summary: HistoryHighlightSummary): string {
  const n = summary.totalHighlights;
  return `Found ${n} highlight ${n === 1 ? "workout" : "workouts"} (${summary.pbCount} time PBs, ${summary.distanceCount} distance, ${summary.durationCount} duration).`;
}

/**
 * Dedupe scanned samples and keep at most `maxWorkouts` newest-first.
 * Used for full-history imports so recent workouts are always prioritized.
 */
export function capHistoryWorkouts(
  samples: readonly ActivitySample[],
  maxWorkouts = 3000,
): { kept: ActivitySample[]; truncated: boolean } {
  const unique = dedupeSamplesByIdentity(samples).sort(
    (a, b) => b.startedAt.localeCompare(a.startedAt) || b.id.localeCompare(a.id),
  );
  if (unique.length <= maxWorkouts) {
    return { kept: unique, truncated: false };
  }
  return { kept: unique.slice(0, maxWorkouts), truncated: true };
}

function dedupeSamplesByIdentity(samples: readonly ActivitySample[]): ActivitySample[] {
  const byKey = new Map<string, ActivitySample>();
  for (const sample of samples) {
    const key = `${sample.provider}:${sample.externalId || sample.id}`;
    const existing = byKey.get(key);
    if (!existing) {
      byKey.set(key, sample);
      continue;
    }
    if ((Boolean(sample.bestEfforts) && !existing.bestEfforts) || (Boolean(sample.detailedPolyline) && !existing.detailedPolyline)) {
      byKey.set(key, { ...existing, ...sample });
    }
  }
  return [...byKey.values()];
}

/**
 * Identify older running/cycling workouts lacking explicit `bestEfforts` splits
 * that are fast enough relative to standing/fastest observed pace to plausibly set a split PB.
 */
export function splitScanCandidates(
  samples: readonly ActivitySample[],
  options: {
    cutoffIso?: string | null;
    maxCandidates?: number;
    paceTolerance?: number;
    now?: Date;
  } = {},
): ActivitySample[] {
  const now = options.now ?? new Date();
  const cutoffMs = options.cutoffIso ? Date.parse(options.cutoffIso) : Infinity;
  const paceTolerance = options.paceTolerance ?? 1.45;
  const unique = dedupeSamplesByIdentity(samples).sort((a, b) =>
    a.startedAt.localeCompare(b.startedAt) || a.id.localeCompare(b.id),
  );

  const bestSec = new Map<string, number>();
  const bestAvgPace = new Map<string, number>();
  const candidates: { sample: ActivitySample; priority: number }[] = [];

  for (const sample of unique) {
    const startedMs = Date.parse(sample.startedAt);
    if (!Number.isFinite(startedMs) || startedMs > now.getTime()) continue;
    const activity = activityFromSample(sample, "recorded");
    if (!activity) continue;

    for (const attempt of recordAttemptsForActivity(activity, now)) {
      if (isIncreasingRecord(attempt.distanceId)) continue;
      const key = `${attempt.sport}:${attempt.distanceId}`;
      const val = recordAttemptValue(attempt);
      if (val < (bestSec.get(key) ?? Infinity)) bestSec.set(key, val);
    }

    if (sample.categorySlug !== "running" && sample.categorySlug !== "cycling") continue;
    const dist = Number(sample.metricValue ?? 0);
    const sec = Number(sample.movingSec ?? 0);
    const minDist = RECORD_DISTANCES[sample.categorySlug][0].meters;
    if (sample.journalOnly || !(dist >= minDist) || !(sec > 0)) continue;

    const avgPace = sec / dist;
    const priorBestPace = bestAvgPace.get(sample.categorySlug) ?? Infinity;
    if (avgPace < priorBestPace) bestAvgPace.set(sample.categorySlug, avgPace);

    if (startedMs >= cutoffMs) continue;
    if (sample.bestEfforts && Object.keys(sample.bestEfforts).length > 0) continue;

    let bestPriority = Infinity;
    for (const spec of RECORD_DISTANCES[sample.categorySlug]) {
      if (dist < spec.meters * 0.99 || (dist >= spec.meters && dist <= spec.meters * RECORD_SCALE_MAX_RATIO)) continue;
      const standing = bestSec.get(`${sample.categorySlug}:${spec.id}`);
      const refPace = standing != null ? standing / spec.meters : priorBestPace;
      if (!Number.isFinite(refPace)) {
        bestPriority = Math.min(bestPriority, avgPace);
      } else if (avgPace <= refPace * paceTolerance) {
        bestPriority = Math.min(bestPriority, avgPace / refPace);
      }
    }

    if (Number.isFinite(bestPriority)) {
      candidates.push({ sample, priority: bestPriority });
    }
  }

  if (options.maxCandidates == null || candidates.length <= options.maxCandidates) {
    return candidates.map((c) => c.sample);
  }
  return candidates
    .sort((a, b) => a.priority - b.priority || b.sample.startedAt.localeCompare(a.sample.startedAt))
    .slice(0, options.maxCandidates)
    .map((c) => c.sample);
}

/**
 * Partition scanned samples into full 90-day `baseline` workouts and chronological
 * pre-cutoff `highlights` (time PBs, longest distance, longest duration).
 */
export function extractHistoryHighlights(
  samples: readonly ActivitySample[],
  cutoffIso: string,
  options: {
    now?: Date;
    existingActivities?: readonly Pick<Activity, "id" | "bestEfforts">[];
  } = {},
): ExtractedHistoryHighlights {
  const now = options.now ?? new Date();
  const cutoffMs = Date.parse(cutoffIso);
  const unique = dedupeSamplesByIdentity(samples).sort((a, b) =>
    a.startedAt.localeCompare(b.startedAt) || a.id.localeCompare(b.id),
  );

  const existingById = new Map((options.existingActivities ?? []).map((a) => [a.id, a]));
  const baseline: ActivitySample[] = [];
  const highlights: ActivitySample[] = [];
  const best = new Map<string, number>();

  let pbCount = 0;
  let distanceCount = 0;
  let durationCount = 0;

  for (const sample of unique) {
    const startedMs = Date.parse(sample.startedAt);
    if (!Number.isFinite(startedMs) || startedMs > now.getTime()) continue;

    if (Number.isFinite(cutoffMs) && startedMs >= cutoffMs) {
      baseline.push({ ...sample, historyHighlight: false });
      continue;
    }

    const activity = activityFromSample(sample, "recorded");
    if (!activity) continue;
    const attempts = recordAttemptsForActivity(activity, now);
    if (attempts.length === 0) continue;

    let improvesPb = false;
    let improvesDistance = false;
    let improvesDuration = false;

    for (const attempt of attempts) {
      const key = `${attempt.sport}:${attempt.distanceId}`;
      const val = recordAttemptValue(attempt);
      if (isIncreasingRecord(attempt.distanceId)) {
        if (val > (best.get(key) ?? 0)) {
          best.set(key, val);
          if (attempt.distanceId === LONGEST_DISTANCE_ID) improvesDistance = true;
          else if (attempt.distanceId === LONGEST_DURATION_ID) improvesDuration = true;
        }
      } else if (val < (best.get(key) ?? Infinity)) {
        best.set(key, val);
        improvesPb = true;
      }
    }

    if (!improvesPb && !improvesDistance && !improvesDuration) continue;

    const existing = existingById.get(sample.id);
    if (existing != null && (!sample.bestEfforts || Boolean(existing.bestEfforts))) continue;

    if (improvesPb) pbCount += 1;
    if (improvesDistance) distanceCount += 1;
    if (improvesDuration) durationCount += 1;
    highlights.push({ ...sample, historyHighlight: true });
  }

  return {
    baseline,
    highlights,
    kept: [...highlights, ...baseline],
    summary: { pbCount, distanceCount, durationCount, totalHighlights: highlights.length },
  };
}
