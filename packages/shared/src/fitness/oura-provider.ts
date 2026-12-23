import { recordedSleep } from "./sleep";
import type { ActivitySample, ReadinessSample } from "../types";
import type { FitnessHttp } from "./http";
import { readJson } from "./http";
import { createOAuth2Provider, type OAuth2Env, type OAuth2Pull } from "./oauth2";
import { journalSampleFromUnmapped } from "./journal-sample";
import { mapSportToCategory } from "./strava-provider";

/**
 * Oura Cloud API v2.
 * https://cloud.ouraring.com/docs/authentication
 * https://cloud.ouraring.com/v2/docs
 */
const OURA_API = "https://api.ouraring.com/v2/usercollection";

interface OuraList<T> {
  data?: T[];
  next_token?: string;
}

interface OuraWorkout {
  id?: string;
  activity?: string;
  start_datetime?: string;
  end_datetime?: string;
  distance?: number;
  label?: string;
}

interface OuraReadiness {
  id?: string;
  day?: string;
  score?: number;
}

async function ouraGet<T>(
  path: string,
  accessToken: string,
  sinceDay: string,
  untilDay: string,
  http: FitnessHttp,
): Promise<T[]> {
  const collected: T[] = [];
  let next: string | undefined;
  for (let page = 0; page < 100; page += 1) {
    const url = new URL(`${OURA_API}/${path}`);
    url.searchParams.set("start_date", sinceDay);
    url.searchParams.set("end_date", untilDay);
    if (next) url.searchParams.set("next_token", next);
    const response = await http.fetch(url, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!response.ok) throw new Error(`oura_pull_failed:${response.status}`);
    const body = (await readJson(response)) as OuraList<T>;
    collected.push(...(body.data ?? []));
    next = body.next_token;
    if (!next) return collected;
  }
  throw new Error("oura_pagination_limit");
}

export function mapOuraWorkout(raw: OuraWorkout): ActivitySample | null {
  const sport = mapSportToCategory(raw.activity ?? "");
  if (!raw.id || !raw.start_datetime) return null;
  const start = new Date(raw.start_datetime);
  const end = raw.end_datetime ? new Date(raw.end_datetime) : start;
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return null;
  const movingSec = Math.max(0, Math.round((end.getTime() - start.getTime()) / 1000));
  if (!sport) {
    return journalSampleFromUnmapped({
      id: `oura-${raw.id}`,
      provider: "oura",
      externalId: raw.id,
      startedAt: start.toISOString(),
      movingSec,
      rawName: raw.label || raw.activity || "Workout",
    });
  }
  const distance = raw.distance ?? 0;
  const gps = sport !== "strength";
  return {
    id: `oura-${raw.id}`,
    provider: "oura",
    externalId: raw.id,
    categorySlug: sport,
    startedAt: start.toISOString(),
    metricValue: gps ? distance : movingSec,
    movingSec,
    avgHr: null,
    rawName: raw.label || raw.activity || sport,
  };
}

export function mapOuraReadiness(raw: OuraReadiness): ReadinessSample | null {
  if (!raw.day || raw.score == null) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw.day)) return null;
  const externalId = raw.id || raw.day;
  return {
    id: `oura-readiness-${externalId}`,
    provider: "oura",
    externalId,
    day: raw.day,
    score: Math.max(0, Math.min(100, raw.score)),
  };
}

export async function pullOura(
  accessToken: string,
  since: string,
  until: string,
  http: FitnessHttp,
): Promise<OAuth2Pull> {
  const sinceDay = since.slice(0, 10);
  const untilDay = until.slice(0, 10);
  interface OuraSleep {
    day: string;
    average_hrv?: number;
    lowest_heart_rate?: number;
    id: string;
    type?: string;
    bedtime_end: string;
    total_sleep_duration: number;
    deep_sleep_duration?: number;
    rem_sleep_duration?: number;
    light_sleep_duration?: number;
    awake_time?: number;
    efficiency?: number;
  }
  const [workouts, readiness, sleeps, daily] = await Promise.all([
    ouraGet<OuraWorkout>("workout", accessToken, sinceDay, untilDay, http),
    ouraGet<OuraReadiness>("daily_readiness", accessToken, sinceDay, untilDay, http),
    ouraGet<OuraSleep>("sleep", accessToken, sinceDay, untilDay, http),
    ouraGet<{ day: string; steps?: number }>("daily_activity", accessToken, sinceDay, untilDay, http),
  ]);

  const dailyHealthMap = new Map<string, { provider: "oura"; day: string; steps?: number | null; hrv?: number | null }>();
  for (const d of daily) {
    if (d.day && typeof d.steps === "number" && Number.isFinite(d.steps) && d.steps >= 0) {
      dailyHealthMap.set(d.day, { provider: "oura", day: d.day, steps: d.steps });
    }
  }
  for (const s of sleeps.filter((r) => r.type === "long_sleep")) {
    if (s.day && typeof s.average_hrv === "number" && Number.isFinite(s.average_hrv) && s.average_hrv >= 0) {
      const existing = dailyHealthMap.get(s.day) ?? { provider: "oura", day: s.day };
      existing.hrv = s.average_hrv;
      dailyHealthMap.set(s.day, existing);
    }
  }

  return {
    dailyHealth: [...dailyHealthMap.values()].sort((a, b) => a.day.localeCompare(b.day)),
    sleepNights: sleeps
      .filter((r) => r.type === "long_sleep")
      .flatMap((r) => {
        const night = recordedSleep("oura", {
          id: r.id,
          end: r.bedtime_end,
          durationSec: r.total_sleep_duration,
          deepSec: r.deep_sleep_duration,
          remSec: r.rem_sleep_duration,
          lightSec: r.light_sleep_duration,
          awakeSec: r.awake_time,
          efficiency: r.efficiency,
        });
        return night ? [night] : [];
      }),
    activities: workouts
      .map((item) => mapOuraWorkout(item))
      .filter((item): item is ActivitySample => item != null),
    readiness: readiness
      .map((item) => mapOuraReadiness(item))
      .filter((item): item is ReadinessSample => item != null),
  };
}

export function createOuraProvider(
  env: OAuth2Env = {},
  options: Parameters<typeof createOAuth2Provider>[2] = {},
) {
  return createOAuth2Provider(
    {
      id: "oura",
      displayName: "Oura",
      authorizeUrl: "https://cloud.ouraring.com/oauth/authorize",
      tokenUrl: "https://api.ouraring.com/oauth/token",
      scopes: "daily workout",
      missingCredentialsMessage: "This tracker is not connected.",
      pull: pullOura,
    },
    env,
    options,
  );
}
