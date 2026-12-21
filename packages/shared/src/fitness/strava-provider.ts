import { extractBestEffortsFromSeries, routeMetadata } from "./activity-files";
import { journalSampleFromUnmapped } from "./journal-sample";
import type { ActivitySample, CategorySlug, FitnessConnection } from "../types";
import { mockFitnessProvider } from "./mock-provider";
import { syncWindow } from "./sync-window";
import type {
  FitnessAuthResult,
  FitnessProvider,
  SyncResult,
} from "./types";
import { isProviderLive } from "../compete/sports";
import { stravaAthleteId, stravaObjectId } from "./strava-ids";

export interface StravaEnv {
  clientId?: string;
  clientSecret?: string;
  redirectUri?: string;
}

export interface StravaTokenSet {
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
  /** Strava athlete id (always stored as decimal digits). */
  athleteId?: string;
}

export interface StravaActivityRaw {
  id: number;
  id_str?: string;
  name: string;
  sport_type?: string;
  type?: string;
  start_date: string;
  distance: number;
  moving_time: number;
  average_heartrate?: number | null;
  total_elevation_gain?: number | null;
  map?: {
    id?: string;
    summary_polyline?: string | null;
    polyline?: string | null;
  } | null;
}

/**
 * In-memory fallback when a durable store is not injected (dev / tests).
 * Next can bundle this module once per route, so the maps live on globalThis.
 */
type StravaMemory = {
  connections: Map<string, FitnessConnection>;
  tokens: Map<string, StravaTokenSet>;
};

const memory = ((globalThis as { __fbStravaMemory?: StravaMemory }).__fbStravaMemory ??= {
  connections: new Map<string, FitnessConnection>(),
  tokens: new Map<string, StravaTokenSet>(),
});
const memoryConnections = memory.connections;
const memoryTokens = memory.tokens;

function hasCredentials(env: StravaEnv): boolean {
  return Boolean(env.clientId && env.clientSecret && env.redirectUri);
}

/** Map a tracker sport label. Unknown sports return null so they are not scored as runs. */
export function mapSportToCategory(sportType: string): CategorySlug | null {
  const normalized = sportType.toLowerCase().replace(/[\s-]+/g, "_");
  const exact: Record<string, CategorySlug> = {
    cycling: "cycling",
    biking: "cycling",
    ride: "cycling",
    running: "running",
    run: "running",
    walking: "walking",
    walk: "walking",
    hiking: "walking",
    hike: "walking",
    strength: "strength",
    strength_training: "strength",
    traditional_strength_training: "strength",
    functional_strength_training: "strength",
    weightlifting: "strength",
    weight_training: "strength",
    workout: "strength",
    training: "strength",
  };
  if (exact[normalized]) return exact[normalized];
  if (
    normalized.includes("ride") ||
    normalized.includes("cycle") ||
    normalized.includes("bike")
  ) {
    return "cycling";
  }
  if (
    normalized.includes("walk") ||
    normalized.includes("hike") ||
    normalized.includes("hiking")
  ) {
    return "walking";
  }
  if (
    normalized.includes("weight") ||
    normalized.includes("strength") ||
    normalized.includes("crossfit") ||
    normalized.includes("hiit") ||
    normalized === "workout" ||
    normalized === "training"
  ) {
    return "strength";
  }
  if (normalized.includes("run")) return "running";
  return null;
}

export function mapStravaActivity(raw: StravaActivityRaw): ActivitySample | null {
  const sport = raw.sport_type ?? raw.type ?? "";
  const slug = mapSportToCategory(sport);
  const movingSec = Math.max(0, raw.moving_time ?? 0);
  let externalId: string;
  try {
    externalId = stravaObjectId(raw);
  } catch {
    return null;
  }
  if (!slug) {
    if (!raw.start_date) return null;
    return journalSampleFromUnmapped({
      id: `strava-${externalId}`,
      provider: "strava",
      externalId,
      startedAt: raw.start_date,
      movingSec,
      rawName: raw.name || `${sport} activity`,
      summaryPolyline: raw.map?.summary_polyline ?? null,
      detailedPolyline: raw.map?.polyline ?? null,
      elevationGainM: raw.total_elevation_gain ?? null,
      avgHr: raw.average_heartrate ?? null,
    });
  }
  const metricValue = slug === "strength" ? movingSec : Math.max(0, raw.distance);
  return {
    id: `strava-${externalId}`,
    provider: "strava",
    externalId,
    categorySlug: slug,
    startedAt: raw.start_date,
    metricValue,
    movingSec,
    avgHr: raw.average_heartrate ?? null,
    rawName: raw.name || `${sport} activity`,
    summaryPolyline: raw.map?.summary_polyline ?? null,
    detailedPolyline: raw.map?.polyline ?? null,
    elevationGainM: raw.total_elevation_gain ?? null,
  };
}

export interface StravaStore {
  getConnection(userId: string): Promise<FitnessConnection | null>;
  setConnection(connection: FitnessConnection): Promise<void>;
  deleteConnection(userId: string): Promise<void>;
  getTokens(userId: string): Promise<StravaTokenSet | null>;
  setTokens(userId: string, tokens: StravaTokenSet): Promise<void>;
  deleteTokens(userId: string): Promise<void>;
}

function memoryStore(): StravaStore {
  return {
    async getConnection(userId) {
      return memoryConnections.get(userId) ?? null;
    },
    async setConnection(connection) {
      memoryConnections.set(connection.userId, connection);
    },
    async deleteConnection(userId) {
      memoryConnections.delete(userId);
    },
    async getTokens(userId) {
      return memoryTokens.get(userId) ?? null;
    },
    async setTokens(userId, tokens) {
      memoryTokens.set(userId, tokens);
    },
    async deleteTokens(userId) {
      memoryTokens.delete(userId);
    },
  };
}

export interface StravaHttp {
  fetch: (
    input: string | URL,
    init?: RequestInit,
  ) => Promise<Response>;
}

async function exchangeToken(
  env: StravaEnv,
  code: string,
  http: StravaHttp,
): Promise<StravaTokenSet> {
  const response = await http.fetch("https://www.strava.com/oauth/token", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      client_id: env.clientId,
      client_secret: env.clientSecret,
      code,
      grant_type: "authorization_code",
    }),
  });
  if (!response.ok) {
    throw new Error(`strava_token_exchange_failed:${response.status}`);
  }
  const body = (await response.json()) as {
    access_token: string;
    refresh_token: string;
    expires_at: number;
    athlete?: { id?: number; id_str?: string };
  };
  return {
    accessToken: body.access_token,
    refreshToken: body.refresh_token,
    expiresAt: body.expires_at,
    athleteId: stravaAthleteId(body.athlete),
  };
}

async function refreshAccessToken(
  env: StravaEnv,
  refreshToken: string,
  http: StravaHttp,
): Promise<StravaTokenSet> {
  const response = await http.fetch("https://www.strava.com/oauth/token", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      client_id: env.clientId,
      client_secret: env.clientSecret,
      refresh_token: refreshToken,
      grant_type: "refresh_token",
    }),
  });
  if (!response.ok) {
    throw new Error(`strava_token_refresh_failed:${response.status}`);
  }
  const body = (await response.json()) as {
    access_token: string;
    refresh_token: string;
    expires_at: number;
    athlete?: { id?: number; id_str?: string };
  };
  return {
    accessToken: body.access_token,
    refreshToken: body.refresh_token,
    expiresAt: body.expires_at,
    athleteId: stravaAthleteId(body.athlete),
  };
}

async function ensureAccessToken(
  env: StravaEnv,
  userId: string,
  store: StravaStore,
  http: StravaHttp,
): Promise<StravaTokenSet> {
  const existing = await store.getTokens(userId);
  if (!existing) throw new Error("strava_not_connected");
  const nowSec = Math.floor(Date.now() / 1000);
  if (existing.expiresAt > nowSec + 60) return existing;
  const refreshed = await refreshAccessToken(env, existing.refreshToken, http);
  await store.setTokens(userId, refreshed);
  return refreshed;
}

async function fetchAthleteActivities(
  accessToken: string,
  sinceIso: string,
  http: StravaHttp,
  untilIso?: string,
): Promise<StravaActivityRaw[]> {
  const after = Math.floor(new Date(sinceIso).getTime() / 1000);
  const before = untilIso ? Math.ceil(new Date(untilIso).getTime() / 1000) : null;
  const collected: StravaActivityRaw[] = [];
  for (let page = 1; page <= 10; page += 1) {
    const url = new URL("https://www.strava.com/api/v3/athlete/activities");
    url.searchParams.set("after", String(after));
    if (before != null && Number.isFinite(before)) url.searchParams.set("before", String(before));
    url.searchParams.set("page", String(page));
    url.searchParams.set("per_page", "200");
    const response = await http.fetch(url.toString(), {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!response.ok) {
      throw new Error(`strava_activities_failed:${response.status}`);
    }
    const batch = (await response.json()) as StravaActivityRaw[];
    collected.push(...batch);
    if (batch.length < 200) break;
  }
  return collected;
}

/**
 * Strava OAuth + activity sync surface.
 * When client credentials are missing, connect/sync fall back to the mock provider
 * while keeping status=stub so the UI never claims a live connection.
 * Token exchange, refresh, and activity pull are implemented and used when keys exist.
 */
export function createStravaProvider(
  env: StravaEnv = {},
  options: { store?: StravaStore; http?: StravaHttp } = {},
): FitnessProvider & {
  completeOAuth(userId: string, code: string): Promise<FitnessAuthResult>;
  routeForActivity(userId:string,id:string,sport:CategorySlug,officialDistanceM?:number):Promise<Partial<ActivitySample>>;
} {
  const store = options.store ?? memoryStore();
  const http = options.http ?? { fetch };

  return {
    async routeForActivity(userId,id,sport,officialDistanceM) {
      if (!/^\d+$/.test(id)) throw new Error("invalid_strava_activity");
      const tokens=await ensureAccessToken(env,userId,store,http);
      const response=await http.fetch(`https://www.strava.com/api/v3/activities/${id}/streams?keys=latlng,time,distance,altitude,velocity_smooth,heartrate,cadence&key_by_type=true`,{headers:{Authorization:`Bearer ${tokens.accessToken}`}});
      if (!response.ok) throw new Error(`strava_streams_failed:${response.status}`);
      const streams=await response.json() as Record<string,{data?:unknown[]}>;
      const positions=streams.latlng?.data??[];
      const distData=streams.distance?.data??[];
      const timeData=streams.time?.data??[];
      if (positions.length>100000 || distData.length>100000) throw new Error("strava_streams_too_large");
      const number=(key:string,i:number)=>typeof streams[key]?.data?.[i]==="number" ? streams[key].data![i] as number : undefined;
      const meta = routeMetadata(positions.flatMap((position,i)=>{
        if (!Array.isArray(position)||position.length!==2||!position.every(n=>typeof n==="number"&&Number.isFinite(n))) return [];
        const seconds=number("time",i);
        return [{lat:position[0],lon:position[1],time:seconds==null?undefined:new Date(seconds*1000).toISOString(),elevation:number("altitude",i),speedMps:number("velocity_smooth",i),heartRate:number("heartrate",i),cadence:number("cadence",i),cadenceUnit:sport==="cycling"?"rpm" as const:"spm" as const}];
      }),sport,officialDistanceM);
      if (distData.length>=2 && distData.length===timeData.length) {
        const distancesM: number[] = [];
        const elapsedSec: number[] = [];
        for (let i=0;i<distData.length;i++) {
          const d=distData[i], t=timeData[i];
          if (typeof d==="number" && Number.isFinite(d) && typeof t==="number" && Number.isFinite(t)) {
            distancesM.push(d); elapsedSec.push(t);
          }
        }
        const streamEfforts = extractBestEffortsFromSeries(distancesM, elapsedSec, sport, officialDistanceM);
        if (streamEfforts) meta.bestEfforts = streamEfforts;
      }
      return meta;
    },
    id: "strava",
    displayName: "Strava",
    async connect(userId) {
      if (!isProviderLive("strava")) {
        return {
          provider: "strava",
          status: "disconnected",
          message: "Strava is not available yet.",
        };
      }
      if (!hasCredentials(env)) {
        await mockFitnessProvider.connect(userId);
        const connection: FitnessConnection = {
          userId,
          provider: "strava",
          connectedAt: new Date().toISOString(),
          status: "stub",
        };
        await store.setConnection(connection);
        return {
          provider: "strava",
          status: "stub",
          message: "This tracker is not connected.",
          authorizeUrl: undefined,
        };
      }

      const url = new URL("https://www.strava.com/oauth/authorize");
      url.searchParams.set("client_id", env.clientId!);
      url.searchParams.set("redirect_uri", env.redirectUri!);
      url.searchParams.set("response_type", "code");
      url.searchParams.set("approval_prompt", "auto");
      url.searchParams.set("scope", "read,activity:read_all");
      url.searchParams.set("state", userId);

      const result: FitnessAuthResult = {
        provider: "strava",
        status: "disconnected",
        authorizeUrl: url.toString(),
        message: "Open authorizeUrl to complete Strava OAuth.",
      };
      return result;
    },
    async completeOAuth(userId, code) {
      if (!isProviderLive("strava")) {
        throw new Error("provider_unavailable");
      }
      if (!hasCredentials(env)) {
        return this.connect(userId);
      }
      const tokens = await exchangeToken(env, code, http);
      await store.setTokens(userId, tokens);
      const connection: FitnessConnection = {
        userId,
        provider: "strava",
        connectedAt: new Date().toISOString(),
        status: "connected",
      };
      await store.setConnection(connection);
      return {
        provider: "strava",
        status: "connected",
        message: "Strava connected.",
      };
    },
    async disconnect(userId) {
      await store.deleteTokens(userId);
      await store.deleteConnection(userId);
    },
    async getConnection(userId) {
      return (
        (await store.getConnection(userId)) ?? {
          userId,
          provider: "strava",
          connectedAt: null,
          status: "disconnected",
        }
      );
    },
    async syncActivities(userId, options) {
      if (!isProviderLive("strava")) {
        throw new Error("provider_unavailable");
      }
      if (!hasCredentials(env)) {
        const mockSync = await mockFitnessProvider.syncActivities(
          userId,
          options,
        );
        const activities: ActivitySample[] = mockSync.activities.map((a) => ({
          ...a,
          provider: "strava",
          id: a.id.replace(/^mock-/, "strava-stub-"),
        }));
        const syncedAt = new Date().toISOString();
        const existing = await store.getConnection(userId);
        if (existing && options?.advanceCursor !== false) {
          await store.setConnection({
            ...existing,
            lastSyncAt: syncedAt,
            lastActivityAt: newestStartedAt(activities) ?? existing.lastActivityAt ?? null,
          });
        }
        const result: SyncResult = {
          provider: "strava",
          activities,
          syncedAt,
          usedMock: true,
        };
        return result;
      }

      const connection = await store.getConnection(userId);
      if (!connection || connection.status !== "connected") {
        return {
          provider: "strava",
          activities: [],
          syncedAt: new Date().toISOString(),
          usedMock: false,
        };
      }

      const since =
        options?.since ?? syncWindow({ forceBackfill: true }).since;
      const tokens = await ensureAccessToken(env, userId, store, http);
      const raw = await fetchAthleteActivities(tokens.accessToken, since, http, options?.until);
      let activities = raw
        .map((item) => mapStravaActivity(item))
        .filter((item): item is ActivitySample => item != null);
      if (options?.categorySlug) {
        activities = activities.filter(
          (item) => item.categorySlug === options.categorySlug,
        );
      }
      // Enrich incremental syncs with streams for explicit distance best efforts & replay.
      // Bulk history reviews skip per-activity stream calls to stay within Strava rate limits.
      if (options?.advanceCursor !== false && activities.length <= 15) {
        for (const activity of activities) {
          const minMeters = activity.categorySlug === "running" ? 1000 : activity.categorySlug === "cycling" ? 10000 : Infinity;
          if (activity.journalOnly || activity.metricValue < minMeters) continue;
          try {
            const route = await this.routeForActivity(userId, activity.externalId, activity.categorySlug, activity.metricValue);
            Object.assign(activity, Object.fromEntries(Object.entries(route).filter(([, v]) => v !== undefined)));
          } catch {
            // Streams are optional (e.g., indoor/manual sessions); keep summary activity.
          }
        }
      }
      const syncedAt = new Date().toISOString();
      const lastActivityAt = newestStartedAt(activities) ?? connection.lastActivityAt;
      if (options?.advanceCursor !== false) {
        await store.setConnection({
          ...connection,
          lastSyncAt: syncedAt,
          lastActivityAt: lastActivityAt ?? null,
        });
      }
      return {
        provider: "strava",
        activities,
        syncedAt,
        usedMock: false,
      };
    },
  };
}

function newestStartedAt(activities: ActivitySample[]): string | null {
  let newest: string | null = null;
  for (const activity of activities) {
    if (!newest || activity.startedAt > newest) newest = activity.startedAt;
  }
  return newest;
}
