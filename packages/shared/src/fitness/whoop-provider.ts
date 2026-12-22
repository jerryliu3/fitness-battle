import { recordedSleep } from "./sleep";
import type { ActivitySample, ReadinessSample } from "../types";
import { journalSampleFromUnmapped } from "./journal-sample";
import { mapSportToCategory } from "./strava-provider";
import type { FitnessHttp } from "./http";
import { readJson } from "./http";
import { createOAuth2Provider, type OAuth2Env, type OAuth2Pull } from "./oauth2";

/**
 * WHOOP developer API v2.
 * https://developer.whoop.com/docs/developing/oauth
 * https://developer.whoop.com/api
 */
const WHOOP_API = "https://api.prod.whoop.com/developer/v2";

interface WhoopPage<T> {
  records?: T[];
  next_token?: string;
}

interface WhoopWorkout {
  id?: string | number;
  start?: string;
  end?: string;
  sport_name?: string;
  score_state?: string;
  score?: {
    average_heart_rate?: number;
    distance_meter?: number;
  };
}

interface WhoopRecovery {
  cycle_id?: number;
  created_at?: string;
  score_state?: string;
  score?: { recovery_score?: number; resting_heart_rate?:number; hrv_rmssd_milli?:number };
}

async function paged<T>(
  url: URL,
  accessToken: string,
  http: FitnessHttp,
): Promise<T[]> {
  const collected: T[] = [];
  let next: string | undefined;
  for (let page = 0; page < 100; page += 1) {
    if (next) url.searchParams.set("nextToken", next);
    const response = await http.fetch(url, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (response.status===403) throw new Error("whoop_reconnect_required");
    if (!response.ok) throw new Error(`whoop_pull_failed:${response.status}`);
    const body = (await readJson(response)) as WhoopPage<T>;
    collected.push(...(body.records ?? []));
    next = body.next_token;
    if (!next) return collected;
  }
  throw new Error("whoop_pagination_limit");
}

export function mapWhoopWorkout(raw: WhoopWorkout): ActivitySample | null {
  const sport = mapSportToCategory(raw.sport_name ?? "");
  if (!raw.id || !raw.start) return null;
  const start = new Date(raw.start);
  const end = raw.end ? new Date(raw.end) : start;
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return null;
  const movingSec = Math.max(0, Math.round((end.getTime() - start.getTime()) / 1000));
  if (!sport) {
    return journalSampleFromUnmapped({
      id: `whoop-${raw.id}`,
      provider: "whoop",
      externalId: String(raw.id),
      startedAt: start.toISOString(),
      movingSec,
      rawName: raw.sport_name ?? "Workout",
      avgHr: raw.score?.average_heart_rate ?? null,
    });
  }
  const distance = raw.score?.distance_meter ?? 0;
  const gps = sport !== "strength";
  return {
    id: `whoop-${raw.id}`,
    provider: "whoop",
    externalId: String(raw.id),
    categorySlug: sport,
    startedAt: start.toISOString(),
    metricValue: gps ? distance : movingSec,
    movingSec,
    avgHr: raw.score?.average_heart_rate ?? null,
    rawName: raw.sport_name ?? sport,
  };
}

export function mapWhoopRecovery(raw: WhoopRecovery): ReadinessSample | null {
  const score = raw.score?.recovery_score;
  if (raw.score_state && raw.score_state !== "SCORED") return null;
  if (score == null || !raw.created_at) return null;
  const day = raw.created_at.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  const id = raw.cycle_id != null ? String(raw.cycle_id) : day;
  return {
    id: `whoop-recovery-${id}`,
    provider: "whoop",
    externalId: id,
    day,
    score: Math.max(0, Math.min(100, score)),
  };
}

export async function pullWhoop(
  accessToken: string,
  since: string,
  until: string,
  http: FitnessHttp,
): Promise<OAuth2Pull> {
  const workoutsUrl = new URL(`${WHOOP_API}/activity/workout`);
  workoutsUrl.searchParams.set("start", since);
  workoutsUrl.searchParams.set("end", until);
  workoutsUrl.searchParams.set("limit", "25");
  const recoveryUrl = new URL(`${WHOOP_API}/recovery`);
  recoveryUrl.searchParams.set("start", since);
  recoveryUrl.searchParams.set("end", until);
  recoveryUrl.searchParams.set("limit", "25");
  interface WhoopSleep {
    id: string;
    end: string;
    nap: boolean;
    score_state: string;
    score?: {
      sleep_efficiency_percentage?: number;
      stage_summary: {
        total_light_sleep_time_milli: number;
        total_slow_wave_sleep_time_milli: number;
        total_rem_sleep_time_milli: number;
        total_awake_time_milli: number;
      };
    };
  }
  const sleepsUrl = new URL(`${WHOOP_API}/activity/sleep`);
  sleepsUrl.searchParams.set("start", since);
  sleepsUrl.searchParams.set("end", until);
  sleepsUrl.searchParams.set("limit", "25");
  const [workouts, recoveries, sleeps] = await Promise.all([
    paged<WhoopWorkout>(workoutsUrl, accessToken, http),
    paged<WhoopRecovery>(recoveryUrl, accessToken, http),
    paged<WhoopSleep>(sleepsUrl, accessToken, http),
  ]);
  return {
    dailyHealth: recoveries
      .filter((r) => r.score_state === "SCORED" && r.created_at)
      .map((r) => ({
        provider: "whoop" as const,
        day: r.created_at!.slice(0, 10),
        restingHr:
          typeof r.score?.resting_heart_rate === "number" && r.score.resting_heart_rate > 0
            ? r.score.resting_heart_rate
            : undefined,
        hrv:
          typeof r.score?.hrv_rmssd_milli === "number" && r.score.hrv_rmssd_milli >= 0
            ? r.score.hrv_rmssd_milli
            : undefined,
      })),
    sleepNights: sleeps
      .filter((r) => !r.nap && r.score_state === "SCORED" && r.score)
      .flatMap((r) => {
        const stages = r.score!.stage_summary;
        const night = recordedSleep("whoop", {
          id: r.id,
          end: r.end,
          durationSec:
            (stages.total_light_sleep_time_milli +
              stages.total_slow_wave_sleep_time_milli +
              stages.total_rem_sleep_time_milli) /
            1000,
          deepSec: stages.total_slow_wave_sleep_time_milli / 1000,
          remSec: stages.total_rem_sleep_time_milli / 1000,
          lightSec: stages.total_light_sleep_time_milli / 1000,
          awakeSec: stages.total_awake_time_milli / 1000,
          efficiency: r.score!.sleep_efficiency_percentage,
        });
        return night ? [night] : [];
      }),
    activities: workouts
      .map((item) => mapWhoopWorkout(item))
      .filter((item): item is ActivitySample => item != null),
    readiness: recoveries
      .map((item) => mapWhoopRecovery(item))
      .filter((item): item is ReadinessSample => item != null),
  };
}

export function createWhoopProvider(
  env: OAuth2Env = {},
  options: Parameters<typeof createOAuth2Provider>[2] = {},
) {
  return createOAuth2Provider(
    {
      id: "whoop",
      displayName: "WHOOP",
      authorizeUrl: "https://api.prod.whoop.com/oauth/oauth2/auth",
      tokenUrl: "https://api.prod.whoop.com/oauth/oauth2/token",
      scopes: "offline read:recovery read:workout read:sleep",
      missingCredentialsMessage: "This tracker is not connected.",
      pull: pullWhoop,
      async revoke(accessToken, http) {
        const response = await http.fetch(`${WHOOP_API}/user/access`, {
          method: "DELETE", headers: { Authorization: `Bearer ${accessToken}` },
        });
        if (!response.ok && response.status !== 404) throw new Error(`whoop_revoke_failed:${response.status}`);
      },
    },
    env,
    options,
  );
}
