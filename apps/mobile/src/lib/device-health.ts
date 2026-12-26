import { appleHealthExtra, androidHealthExtra, type DeviceHealthExtra } from "./device-health-metrics";
import {
  MAX_HISTORY_IMPORT_WORKOUTS,
  activityFromSample,
  capHistoryWorkouts,
  extractHistoryHighlights,
  historyScanChunks,
  journalSampleFromUnmapped,
  routeMetadata,
  mapSportToCategory,
  sameWorkout,
  splitScanCandidates,
  syncWindow,
  type Activity,
  type ActivitySample,
  type CategorySlug,
  type ExtractedHistoryHighlights,
  type FitnessHistoryTicket,
  type HistoryImportMode,
  type HistoryImportProgress,
} from "@fitness-battle/shared";
import { NativeModules, Platform } from "react-native";
import {
  resolveAppleHealthKit,
  type AppleHealthKitNative,
  type AppleHealthKitPackageExport,
} from "./apple-health-kit";
import { mobileEnv } from "./env";
import { supabase } from "./supabase";

export interface DeviceSyncResult {
  ok: boolean;
  message: string;
  count: number;
  activities?: ActivitySample[];
  /** HealthKit / Health Connect permission was granted on this attempt. */
  authorized?: boolean;
  extracted?: ExtractedHistoryHighlights;
  kept?: ActivitySample[];
  truncated?: boolean;
  healthExtra?: DeviceHealthExtra;
  scannedCount?: number;
}

type WorkoutLike = {
  id?: string;
  activityId?: string | number;
  activityName?: string;
  start?: string;
  end?: string;
  distance?: number;
  duration?: number;
};

export type SyncAppleHealthDeps = {
  platform: string;
  nativeModule: AppleHealthKitNative | null | undefined;
  packageExport: AppleHealthKitPackageExport | null | undefined;
  apiUrl: string;
  getAccessToken: () => Promise<{ token?: string; userId?: string }>;
  fetchFn: typeof fetch;
  /** Demo accounts: keep workouts on-device; do not call the live ingest API. */
  localOnly?: boolean;
  /** Known latest workout timestamp for incremental sync windowing. */
  lastSyncAt?: string | null;
  syncRange?: { since: string; until: string };
  historyLease?: FitnessHistoryTicket["lease"];
  reviewHistory?: boolean;
  /** Extended highlight lookback floor and mode for PB/record imports. */
  highlightSince?: string | null;
  baselineSince?: string;
  historyMode?: HistoryImportMode;
  existingActivities?: readonly Pick<Activity, "id" | "bestEfforts">[];
  onProgress?: (progress: HistoryImportProgress) => void;
  shouldStopSplits?: () => boolean;
  /** Skip POST /api/fitness/ingest when a background pass finds no workouts or health readings. */
  skipIfEmpty?: boolean;
};

const APPLE_HEALTH_READS = ["Workout", "StepCount", "RestingHeartRate", "HeartRateVariability", "SleepAnalysis", "WorkoutRoute"];

function readReactNativeHealthPackage(): AppleHealthKitPackageExport | null {
  try {
    return require("react-native-health") as AppleHealthKitPackageExport;
  } catch {
    return null;
  }
}

function defaultAppleHealthDeps(): SyncAppleHealthDeps {
  return {
    platform: Platform.OS,
    nativeModule: NativeModules.AppleHealthKit as AppleHealthKitNative | undefined,
    packageExport: readReactNativeHealthPackage(),
    apiUrl: mobileEnv.apiUrl,
    getAccessToken: async () => {
      const { data } = await supabase.auth.getSession();
      return {
        token: data.session?.access_token,
        userId: data.session?.user.id,
      };
    },
    fetchFn: fetch,
    localOnly: false,
  };
}

/** Build deps for Apple Health sync, merging over platform defaults. */
export function createAppleHealthDeps(
  overrides: Partial<SyncAppleHealthDeps> = {},
): SyncAppleHealthDeps {
  return { ...defaultAppleHealthDeps(), ...overrides };
}

export function dedupeActivitySamples(samples: ActivitySample[]): ActivitySample[] {
  const unique: { sample: ActivitySample; activity: NonNullable<ReturnType<typeof activityFromSample>> }[] = [];
  for (const sample of samples) {
    const activity = activityFromSample(sample, "recorded");
    if (!activity || unique.some((u) => u.sample.id === sample.id || u.sample.externalId === sample.externalId || sameWorkout(u.activity, activity))) continue;
    unique.push({ sample, activity });
  }
  return unique.map((u) => u.sample);
}

export function sampleFromWorkout(
  provider: "apple_health" | "google_health",
  raw: WorkoutLike,
  sportHint: string,
): ActivitySample | null {
  const sport: CategorySlug | null = mapSportToCategory(sportHint);
  if (!raw.start) return null;
  const start = new Date(raw.start);
  const end = raw.end ? new Date(raw.end) : start;
  if (Number.isNaN(start.getTime())) return null;
  const movingSec = Math.max(
    0,
    raw.duration != null && raw.duration > 0
      ? Math.round(raw.duration)
      : Math.round((end.getTime() - start.getTime()) / 1000),
  );
  const distance = Math.max(0, raw.distance ?? 0);
  const externalId = String(raw.id ?? raw.activityId ?? start.toISOString());
  if (!sport) {
    return journalSampleFromUnmapped({
      id: `${provider}-${externalId}`,
      provider,
      externalId,
      startedAt: start.toISOString(),
      movingSec,
      rawName: sportHint || raw.activityName || "Workout",
    });
  }
  const gps = sport !== "strength";
  return {
    id: `${provider}-${externalId}`,
    provider,
    externalId,
    categorySlug: sport,
    startedAt: start.toISOString(),
    metricValue: gps ? distance : movingSec,
    movingSec,
    avgHr: null,
    rawName: sportHint || sport,
  };
}

const lastHealthDigest = new Map<string, string>();

function healthDigestKey(provider: "apple_health" | "google_health", userId?: string): string | null {
  return userId ? `fb-health-digest-v1:${provider}:${userId}` : null;
}

function serializeHealthDigest(health?: DeviceHealthExtra): string {
  return JSON.stringify({
    dailyHealth: health?.dailyHealth ?? [],
    sleepNights: health?.sleepNights ?? [],
  });
}

async function readStoredHealthDigest(key: string): Promise<string | null> {
  const mem = lastHealthDigest.get(key);
  if (mem !== undefined) return mem;
  try {
    const { default: AsyncStorage } = await import("@react-native-async-storage/async-storage");
    const raw = await AsyncStorage.getItem(key);
    if (raw) lastHealthDigest.set(key, raw);
    return raw;
  } catch {
    return null;
  }
}

async function writeStoredHealthDigest(key: string, digest: string): Promise<void> {
  lastHealthDigest.set(key, digest);
  try {
    const { default: AsyncStorage } = await import("@react-native-async-storage/async-storage");
    await AsyncStorage.setItem(key, digest);
  } catch {
    // Best-effort cache; in-memory entry still prevents duplicate uploads in session.
  }
}

async function postIngest(
  provider: "apple_health" | "google_health",
  activities: ActivitySample[],
  deps: Pick<SyncAppleHealthDeps, "apiUrl" | "getAccessToken" | "fetchFn" | "localOnly" | "historyLease" | "reviewHistory" | "skipIfEmpty">,
  health?:DeviceHealthExtra,
): Promise<DeviceSyncResult> {
  if (deps.localOnly) {
    return {
      ok: true,
      authorized: true,
      message:
        activities.length > 0
          ? `Connected on this phone. ${activities.length} workouts synced.`
          : "Connected on this phone.",
      count: activities.length,
      activities,
    };
  }
  const hasHealthExtra = (health?.dailyHealth.length ?? 0) > 0 || (health?.sleepNights.length ?? 0) > 0;
  if (deps.skipIfEmpty && !deps.reviewHistory && !deps.historyLease && activities.length === 0 && !hasHealthExtra) {
    return {
      ok: true,
      authorized: true,
      message: "Tracker connected. No new workouts found.",
      count: 0,
      activities: [],
    };
  }
  const auth = await deps.getAccessToken();
  if (!auth.token) {
    return {
      ok: false,
      authorized: true,
      message: "Sign in with a live account to upload workouts to the server.",
      count: 0,
    };
  }
  const digestKey = !deps.reviewHistory && !deps.historyLease ? healthDigestKey(provider, auth.userId) : null;
  const digest = hasHealthExtra && digestKey ? serializeHealthDigest(health) : null;
  if (deps.skipIfEmpty && digestKey && digest && activities.length === 0) {
    const previous = await readStoredHealthDigest(digestKey);
    if (previous === digest) {
      return {
        ok: true,
        authorized: true,
        message: "Tracker connected. No new workouts found.",
        count: 0,
        activities: [],
      };
    }
  }
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Authorization: `Bearer ${auth.token}`,
  };
  let response: Response;
  try {
    response = await deps.fetchFn(`${deps.apiUrl}/api/fitness/ingest`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        provider,
        activities,
        ...health,
        userId: auth.userId,
        historyLease: deps.historyLease,
        reviewHistory: deps.reviewHistory,
      }),
    });
  } catch (error) {
    const detail = error instanceof Error ? error.message : "Network request failed";
    return {
      ok: false,
      authorized: true,
      message: `Could not reach the server (${detail}). Check your connection and try again.`,
      count: 0,
    };
  }
  if (!response.ok) {
    const body = (await response.json().catch(() => ({}))) as { error?: string };
    const message =
      body.error === "authentication_required"
        ? "Sign in on the You tab to upload workouts to your account."
        : (body.error ?? "Ingest failed");
    return { ok: false, authorized: true, message, count: 0 };
  }
  const body = await response.json();
  if (body.persisted !== true && !(deps.reviewHistory && body.reviewHistory === true)) return { ok: false, authorized: true, message: "Workouts could not be saved. Please try again.", count: 0 };
  if (body.persisted === true && digestKey && digest) {
    await writeStoredHealthDigest(digestKey, digest);
  }
  return {
    ok: true,
    authorized: true,
    message: activities.length ? `Sent ${activities.length} workouts.` : "Tracker connected. No new workouts found.",
    count: activities.length,
    activities: body.activities ?? activities,
  };
}

async function deviceSyncRange(provider: "apple_health" | "google_health", deps: Pick<SyncAppleHealthDeps, "syncRange" | "localOnly" | "lastSyncAt" | "getAccessToken" | "fetchFn" | "apiUrl">) {
  if (deps.syncRange) return deps.syncRange;
  if (deps.localOnly) return syncWindow({ lastSyncAt: deps.lastSyncAt ?? new Date().toISOString() });
  const auth = await deps.getAccessToken();
  if (!auth.token) throw new Error("Sign in to sync your tracker.");
  const response = await deps.fetchFn(`${deps.apiUrl}/api/fitness/history?provider=${provider}`, { headers: { Authorization: `Bearer ${auth.token}` } });
  const body = await response.json();
  if (!response.ok || !body.window) throw new Error("Could not prepare sync. Please try again.");
  return body.window as { since: string; until: string };
}

function healthKitErrorMessage(error: unknown): string {
  if (typeof error === "string" && error.trim()) return error;
  if (error && typeof error === "object" && "message" in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === "string" && message.trim()) return message;
  }
  if (error instanceof Error && error.message.trim()) return error.message;
  return "Apple Health sync failed.";
}

async function runExtendedDeviceSync(options: {
  provider: "apple_health" | "google_health";
  effectiveSince: string;
  baselineSince: string;
  endDate: string;
  deps: Pick<
    SyncAppleHealthDeps,
    "apiUrl" | "getAccessToken" | "fetchFn" | "localOnly" | "historyLease" | "reviewHistory" | "skipIfEmpty" | "historyMode" | "existingActivities" | "onProgress"
  >;
  readChunk: (since: string, until: string) => Promise<ActivitySample[]>;
  enrichRoutes?: (activities: ActivitySample[], emitHighlightsCount: () => number) => Promise<void>;
  readHealthExtra: (since: string, until: string) => Promise<DeviceHealthExtra | undefined>;
}): Promise<DeviceSyncResult> {
  const { provider, effectiveSince, baselineSince, endDate, deps } = options;
  const chunks = historyScanChunks(effectiveSince, endDate, 12);
  const scannedSamples: ActivitySample[] = [];
  let highlightsFound = 0;
  let hitCap = false;

  const countHighlights = (items: ActivitySample[]) =>
    extractHistoryHighlights(items, baselineSince, { existingActivities: deps.existingActivities }).summary.totalHighlights;

  for (let idx = 0; idx < chunks.length; idx++) {
    const chunk = chunks[idx]!;
    deps.onProgress?.({
      phase: "scanning",
      windowsDone: idx,
      windowsTotal: chunks.length,
      activitiesScanned: Math.min(scannedSamples.length, MAX_HISTORY_IMPORT_WORKOUTS),
      splitsAnalyzed: 0,
      splitsTotal: 0,
      highlightsFound,
      currentYear: chunk.year,
    });
    scannedSamples.push(...(await options.readChunk(chunk.since, chunk.until)));
    highlightsFound = countHighlights(scannedSamples);
    deps.onProgress?.({
      phase: "scanning",
      windowsDone: idx + 1,
      windowsTotal: chunks.length,
      activitiesScanned: Math.min(scannedSamples.length, MAX_HISTORY_IMPORT_WORKOUTS),
      splitsAnalyzed: 0,
      splitsTotal: 0,
      highlightsFound,
      currentYear: chunk.year,
    });
    if (scannedSamples.length >= MAX_HISTORY_IMPORT_WORKOUTS) {
      hitCap = true;
      break;
    }
  }

  const capped = capHistoryWorkouts(scannedSamples, MAX_HISTORY_IMPORT_WORKOUTS);
  const activities = capped.kept;
  const truncated = hitCap || capped.truncated;
  if (options.enrichRoutes) {
    await options.enrichRoutes(activities, () => countHighlights(activities));
  }

  const extracted = extractHistoryHighlights(activities, baselineSince, {
    existingActivities: deps.existingActivities,
  });
  deps.onProgress?.({
    phase: "finalizing",
    windowsDone: chunks.length,
    windowsTotal: chunks.length,
    activitiesScanned: activities.length,
    splitsAnalyzed: 0,
    splitsTotal: 0,
    highlightsFound: extracted.summary.totalHighlights,
  });

  if (deps.historyMode === "highlights") {
    return {
      ok: true,
      authorized: true,
      message: activities.length ? `Found ${activities.length} workouts.` : "No new workouts found.",
      count: activities.length,
      activities,
      kept: activities,
      truncated,
      extracted,
      scannedCount: activities.length,
    };
  }

  const healthExtra = await options.readHealthExtra(baselineSince, endDate);
  if (activities.length === 0) {
    return {
      ok: true,
      authorized: true,
      message: "No workouts found for that range.",
      count: 0,
      activities: [],
      kept: [],
      truncated: false,
      extracted,
      healthExtra,
      scannedCount: 0,
    };
  }
  if (deps.reviewHistory && deps.historyLease) {
    return {
      ok: true,
      authorized: true,
      message: `Found ${activities.length} workouts.`,
      count: activities.length,
      activities,
      kept: activities,
      truncated,
      extracted,
      healthExtra,
      scannedCount: activities.length,
    };
  }
  const res = await postIngest(provider, extracted.kept, deps, healthExtra);
  return { ...res, extracted, kept: activities, truncated, healthExtra, scannedCount: activities.length };
}

export async function syncAppleHealth(
  depsInput: Partial<SyncAppleHealthDeps> = {},
): Promise<DeviceSyncResult> {
  const deps = createAppleHealthDeps(depsInput);
  const kit = resolveAppleHealthKit({
    platform: deps.platform,
    nativeModule: deps.nativeModule,
    packageExport: deps.packageExport,
  });

  if (kit === "unsupported") {
    return { ok: false, message: "Apple Health is only available on iOS.", count: 0 };
  }
  if (kit === "unavailable") {
    return {
      ok: false,
      message:
        "Apple Health needs a development or TestFlight build with HealthKit. It is not available in Expo Go.",
      count: 0,
    };
  }

  let range: { since: string; until: string };
  try { range = await deviceSyncRange("apple_health", deps); }
  catch (error) { return { ok: false, message: healthKitErrorMessage(error), count: 0 }; }
  const { since: startDate, until: endDate } = range;
  const extendedHistory = Boolean(deps.historyLease && (deps.highlightSince || deps.historyMode === "highlights"));
  const effectiveSince = extendedHistory ? (deps.highlightSince ?? startDate) : startDate;
  const baselineSince = deps.historyMode === "highlights" ? endDate : (deps.baselineSince ?? startDate);

  const initAppleHealth = () =>
    new Promise<void>((resolve, reject) => {
      kit.initHealthKit(
        {
          permissions: {
            read: [...APPLE_HEALTH_READS, ...(deps.skipIfEmpty ? [] : ["HeartRate"])]
              .map(key => kit.Constants.Permissions[key]).filter(Boolean),
            write: [],
          },
        },
        (error) => (error ? reject(new Error(healthKitErrorMessage(error))) : resolve()),
      );
    });

  const readWorkouts = (since: string, until: string) =>
    new Promise<WorkoutLike[]>((resolve, reject) => {
      if (since === until) { resolve([]); return; }
      kit.getAnchoredWorkouts(
        { startDate: since, endDate: until, type: "Workout" },
        (workoutError, results) => {
          if (workoutError) reject(new Error(healthKitErrorMessage(workoutError)));
          else resolve((results?.data ?? []) as WorkoutLike[]);
        },
      );
    });

  const toSamples = (items: WorkoutLike[]) =>
    dedupeActivitySamples(
      items
        .map((workout) =>
          sampleFromWorkout(
            "apple_health",
            // react-native-health reports workout distance in miles.
            { ...workout, distance: (workout.distance ?? 0) * 1609.344 },
            workout.activityName ?? "",
          ),
        )
        .filter((item): item is ActivitySample => item != null),
    );

  const routeReader = (kit as unknown as Record<string, unknown>).getWorkoutRouteSamples;
  const attachRoute = async (activity: ActivitySample) => {
    if (typeof routeReader !== "function") return;
    const locations = await new Promise<{ latitude: number; longitude: number; timestamp?: string; altitude?: number; speed?: number }[]>((resolve) =>
      routeReader.call(kit, { id: activity.externalId }, (error: unknown, result: { data?: { locations?: { latitude: number; longitude: number; timestamp?: string; altitude?: number; speed?: number }[] } }) =>
        resolve(error ? [] : (result?.data?.locations ?? [])),
      ),
    );
    Object.assign(
      activity,
      routeMetadata(
        locations.map((p) => ({ lat: p.latitude, lon: p.longitude, time: p.timestamp, elevation: p.altitude, speedMps: p.speed })),
        activity.categorySlug,
        activity.metricValue > 0 ? activity.metricValue : undefined,
      ),
    );
  };

  try {
    await initAppleHealth();
    if (extendedHistory) {
      return await runExtendedDeviceSync({
        provider: "apple_health",
        effectiveSince,
        baselineSince,
        endDate,
        deps,
        readChunk: async (since, until) => toSamples(await readWorkouts(since, until)),
        enrichRoutes: typeof routeReader === "function"
          ? async (activities, countHighlights) => {
              const baselineTargets = activities.filter((a) => a.startedAt >= baselineSince && !a.journalOnly);
              const splitCandidates = splitScanCandidates(activities, {
                cutoffIso: deps.historyMode === "highlights" ? null : baselineSince,
                maxCandidates: 48,
              });
              const targets = [...new Map([...baselineTargets, ...splitCandidates].map((a) => [a.id, a])).values()];
              for (let i = 0; i < targets.length; i++) {
                if (deps.shouldStopSplits?.()) break;
                await attachRoute(targets[i]!);
                if ((i + 1) % 3 === 0 || i === targets.length - 1) {
                  deps.onProgress?.({
                    phase: "analyzing_splits",
                    windowsDone: 1,
                    windowsTotal: 1,
                    activitiesScanned: activities.length,
                    splitsAnalyzed: i + 1,
                    splitsTotal: targets.length,
                    highlightsFound: countHighlights(),
                  });
                }
              }
            }
          : undefined,
        readHealthExtra: (since, until) =>
          since === until ? Promise.resolve(undefined) : appleHealthExtra(kit as unknown as Record<string, unknown>, since, until),
      });
    }

    const activities = toSamples(await readWorkouts(startDate, endDate));
    for (const activity of activities) await attachRoute(activity);
    const healthExtra = startDate === endDate ? undefined : await appleHealthExtra(kit as unknown as Record<string, unknown>, startDate, endDate);
    return postIngest("apple_health", activities, deps, healthExtra);
  } catch (error) {
    return { ok: false, message: healthKitErrorMessage(error), count: 0 };
  }
}

const HEALTH_CONNECT_SPORTS: Record<string, string> = {
  RUNNING: "running",
  RUNNING_TREADMILL: "running",
  BIKING: "cycling",
  BIKING_STATIONARY: "cycling",
  WALKING: "walking",
  HIKING: "walking",
  STRENGTH_TRAINING: "strength",
  WEIGHTLIFTING: "strength",
  CALISTHENICS: "strength",
};

type HealthConnectPermission = { accessType?: string; recordType?: string };

type HealthConnectModule = {
  initialize: () => Promise<boolean>;
  requestPermission: (
    permissions: { accessType: string; recordType: string }[],
  ) => Promise<HealthConnectPermission[]>;
  readRecords: (
    type: string,
    options: { timeRangeFilter: { operator: string; startTime: string; endTime: string }; pageToken?: string },
  ) => Promise<{
    pageToken?: string;
    records?: {
      metadata?: { id?: string };
      startTime?: string;
      endTime?: string;
      title?: string;
      exerciseType?: number | string;
      distance?: { inMeters?: number };
      exerciseRoute?:{route?:{latitude:number;longitude:number;time?:string;altitude?:{inMeters?:number}}[]};
    }[];
  }>;
  ExerciseType?: Record<string, number>;
};

function healthConnectGrantedExerciseRead(granted: HealthConnectPermission[]): boolean {
  return granted.some(
    (permission) =>
      permission.recordType === "ExerciseSession" && permission.accessType === "read",
  );
}

export type SyncHealthConnectDeps = Pick<
  SyncAppleHealthDeps,
  | "apiUrl"
  | "getAccessToken"
  | "fetchFn"
  | "localOnly"
  | "lastSyncAt"
  | "syncRange"
  | "historyLease"
  | "reviewHistory"
  | "highlightSince"
  | "baselineSince"
  | "historyMode"
  | "existingActivities"
  | "onProgress"
  | "shouldStopSplits"
  | "skipIfEmpty"
> & {
  platform?: string;
  /** Injectable for tests; defaults to require("react-native-health-connect"). */
  healthModule?: HealthConnectModule | null;
};

function defaultLoadHealthConnect(): HealthConnectModule | null {
  try {
    return require("react-native-health-connect") as HealthConnectModule;
  } catch {
    return null;
  }
}

/** Build ingest deps for Health Connect, merging over platform defaults. */
export function createHealthConnectDeps(
  overrides: Partial<SyncHealthConnectDeps> = {},
): SyncHealthConnectDeps {
  const base = createAppleHealthDeps(overrides);
  return {
    apiUrl: base.apiUrl,
    getAccessToken: base.getAccessToken,
    fetchFn: base.fetchFn,
    localOnly: base.localOnly,
    lastSyncAt: base.lastSyncAt,
    syncRange: base.syncRange,
    historyLease: base.historyLease,
    reviewHistory: base.reviewHistory,
    highlightSince: base.highlightSince,
    baselineSince: base.baselineSince,
    historyMode: base.historyMode,
    existingActivities: base.existingActivities,
    onProgress: base.onProgress,
    shouldStopSplits: base.shouldStopSplits,
    skipIfEmpty: base.skipIfEmpty,
    platform: overrides.platform ?? Platform.OS,
    healthModule: overrides.healthModule,
  };
}

export async function syncHealthConnect(
  depsInput: Partial<SyncHealthConnectDeps> = {},
): Promise<DeviceSyncResult> {
  const deps = createHealthConnectDeps(depsInput);
  const platform = deps.platform ?? Platform.OS;
  if (platform !== "android") {
    return { ok: false, message: "Health Connect is only available on Android.", count: 0 };
  }

  const health =
    deps.healthModule === undefined ? defaultLoadHealthConnect() : deps.healthModule;
  if (!health) {
    return {
      ok: false,
      message: "Health Connect needs a development build. It is not available in Expo Go.",
      count: 0,
    };
  }
  if (typeof health.initialize !== "function" || typeof health.readRecords !== "function") {
    return {
      ok: false,
      message: "Health Connect native module is unavailable in this build.",
      count: 0,
    };
  }
  let ready = false;
  try {
    ready = await health.initialize();
  } catch {
    return {
      ok: false,
      message: "Health Connect is not available on this device.",
      count: 0,
    };
  }
  if (!ready) return { ok: false, message: "Health Connect is not available on this device.", count: 0 };
  const extendedHistory = Boolean(deps.historyLease && (deps.highlightSince || deps.historyMode === "highlights"));
  const effectiveSinceHint = deps.highlightSince ?? deps.syncRange?.since;
  const needsHistoryAccess = Boolean(
    deps.historyLease &&
      deps.syncRange &&
      effectiveSinceHint &&
      Date.parse(deps.syncRange.until) - Date.parse(effectiveSinceHint) > 30 * 86_400_000,
  );
  let granted: HealthConnectPermission[];
  try {
    granted = await health.requestPermission([
      { accessType: "read", recordType: "ExerciseSession" },
      { accessType: "read", recordType: "Distance" },
      { accessType: "read", recordType: "Steps" },
      { accessType: "read", recordType: "RestingHeartRate" },
      ...(deps.skipIfEmpty ? [] : [{ accessType: "read", recordType: "HeartRate" }]),
      { accessType: "read", recordType: "HeartRateVariabilityRmssd" },
      { accessType: "read", recordType: "SleepSession" },
      ...(needsHistoryAccess ? [{ accessType: "read", recordType: "ReadHealthDataHistory" }] : []),
    ]);
  } catch {
    return {
      ok: false,
      authorized: false,
      message: needsHistoryAccess ? "Allow history access in Health Connect, or choose 30 days or fewer." : "Health Connect permission was not granted. Allow workout access and try again.",
      count: 0,
    };
  }
  if (!healthConnectGrantedExerciseRead(granted ?? [])) {
    return {
      ok: false,
      authorized: false,
      message: "Health Connect permission was not granted. Allow workout access and try again.",
      count: 0,
    };
  }
  if (needsHistoryAccess && !granted.some(p => p.recordType === "ReadHealthDataHistory" && p.accessType === "read")) {
    return { ok: false, authorized: true, message: "Allow history access in Health Connect, or choose 30 days or fewer.", count: 0 };
  }
  let window: { since: string; until: string };
  try { window = await deviceSyncRange("google_health", deps); }
  catch (error) { return { ok: false, authorized: true, message: healthKitErrorMessage(error), count: 0 }; }
  const { since: startTime, until: endTime } = window;
  if (startTime === endTime && !extendedHistory) return postIngest("google_health", [], deps);
  const effectiveSince = extendedHistory ? (deps.highlightSince ?? startTime) : startTime;
  const baselineSince = deps.historyMode === "highlights" ? endTime : (deps.baselineSince ?? startTime);

  const typeNames = new Map<number, string>();
  for (const [name, value] of Object.entries(health.ExerciseType ?? {})) {
    if (typeof value === "number") typeNames.set(value, name);
  }

  async function readWindow(since: string, until: string): Promise<ActivitySample[]> {
    const range = { timeRangeFilter: { operator: "between", startTime: since, endTime: until } };
    async function readAll(type: string) {
      const records: NonNullable<Awaited<ReturnType<HealthConnectModule["readRecords"]>>["records"]> = [];
      let pageToken: string | undefined;
      do {
        const page = await health!.readRecords(type, { ...range, ...(pageToken ? { pageToken } : {}) });
        records.push(...(page.records ?? []));
        pageToken = page.pageToken;
      } while (pageToken);
      return records;
    }
    const [sessions, distances] = await Promise.all([readAll("ExerciseSession"), readAll("Distance")]);
    return dedupeActivitySamples(
      sessions
        .map((record) => {
          const typeName =
            typeof record.exerciseType === "string"
              ? record.exerciseType
              : typeNames.get(record.exerciseType ?? -1) ?? "";
          const sport = HEALTH_CONNECT_SPORTS[typeName] ?? typeName;
          const startMs = record.startTime ? new Date(record.startTime).getTime() : NaN;
          const endMs = record.endTime ? new Date(record.endTime).getTime() : startMs;
          const distance = distances.reduce((sum, item) => {
            const at = item.startTime ? new Date(item.startTime).getTime() : NaN;
            if (Number.isNaN(at) || Number.isNaN(startMs) || at < startMs || at > endMs) return sum;
            return sum + (item.distance?.inMeters ?? 0);
          }, 0);
          const sample = sampleFromWorkout(
            "google_health",
            {
              id: record.metadata?.id,
              start: record.startTime,
              end: record.endTime,
              activityName: record.title,
              distance,
            },
            sport,
          );
          if (sample) {
            Object.assign(
              sample,
              routeMetadata(
                (record.exerciseRoute?.route ?? []).map((p) => ({
                  lat: p.latitude,
                  lon: p.longitude,
                  time: p.time,
                  elevation: p.altitude?.inMeters,
                })),
                sample.categorySlug,
                sample.metricValue > 0 ? sample.metricValue : undefined,
              ),
            );
          }
          return sample;
        })
        .filter((item): item is ActivitySample => item != null),
    );
  }

  const readExtra = (since: string, until: string) =>
    androidHealthExtra(
      health as unknown as Record<string, unknown>,
      (granted ?? []).filter(
        (g): g is { recordType: string; accessType: string } =>
          typeof g.recordType === "string" && typeof g.accessType === "string",
      ),
      { since, until },
    );

  try {
    if (extendedHistory) {
      return await runExtendedDeviceSync({
        provider: "google_health",
        effectiveSince,
        baselineSince,
        endDate: endTime,
        deps,
        readChunk: readWindow,
        readHealthExtra: readExtra,
      });
    }
    const activities = await readWindow(startTime, endTime);
    return postIngest("google_health", activities, deps, await readExtra(startTime, endTime));
  } catch {
    return {
      ok: false,
      authorized: true,
      message: "Health Connect could not be read. You can keep using Overtaek without it.",
      count: 0,
    };
  }
}

/** Trigger native HealthKit / Health Connect read permission immediately from Connect CTA. */
export async function requestDeviceHealthAuthorization(
  provider: "apple_health" | "google_health",
  overrides?: { apple?: Partial<SyncAppleHealthDeps>; google?: Partial<SyncHealthConnectDeps> },
): Promise<{ ok: boolean; message?: string }> {
  if (provider === "apple_health") {
    const deps = createAppleHealthDeps(overrides?.apple);
    const kit = resolveAppleHealthKit({
      platform: deps.platform,
      nativeModule: deps.nativeModule,
      packageExport: deps.packageExport,
    });
    if (kit === "unsupported") {
      return { ok: false, message: "Apple Health is only available on iOS." };
    }
    if (kit === "unavailable") {
      return {
        ok: false,
        message: "Apple Health needs a development or TestFlight build with HealthKit. It is not available in Expo Go.",
      };
    }
    return await new Promise((resolve) => {
      try {
        kit.initHealthKit(
          {
            permissions: {
              read: [...APPLE_HEALTH_READS, "HeartRate"]
                .map((key) => kit.Constants.Permissions[key])
                .filter(Boolean),
              write: [],
            },
          },
          (error) => (error ? resolve({ ok: false, message: healthKitErrorMessage(error) }) : resolve({ ok: true })),
        );
      } catch (err) {
        resolve({ ok: false, message: healthKitErrorMessage(err) });
      }
    });
  }

  const deps = createHealthConnectDeps(overrides?.google);
  const platform = deps.platform ?? Platform.OS;
  if (platform !== "android") return { ok: false, message: "Health Connect is only available on Android." };
  const health = deps.healthModule === undefined ? defaultLoadHealthConnect() : deps.healthModule;
  if (!health) {
    return { ok: false, message: "Health Connect needs a development build. It is not available in Expo Go." };
  }
  if (typeof health.initialize !== "function" || typeof health.requestPermission !== "function") {
    return { ok: false, message: "Health Connect native module is unavailable in this build." };
  }
  try {
    const ready = await health.initialize();
    if (!ready) return { ok: false, message: "Health Connect is not available on this device." };
    const granted = await health.requestPermission([
      { accessType: "read", recordType: "ExerciseSession" },
      { accessType: "read", recordType: "Distance" },
      { accessType: "read", recordType: "Steps" },
      { accessType: "read", recordType: "RestingHeartRate" },
      { accessType: "read", recordType: "HeartRate" },
      { accessType: "read", recordType: "HeartRateVariabilityRmssd" },
      { accessType: "read", recordType: "SleepSession" },
      { accessType: "read", recordType: "ReadHealthDataHistory" },
    ]);
    if (!healthConnectGrantedExerciseRead(granted ?? [])) {
      return { ok: false, message: "Health Connect permission was not granted. Allow workout access and try again." };
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, message: healthKitErrorMessage(err) };
  }
}
