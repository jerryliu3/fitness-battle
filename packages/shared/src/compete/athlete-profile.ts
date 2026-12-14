import { accountTimeZone, APP_TIMEZONE, dayKey, getZonedWeekday } from "../period";
import { isSampleSleepNight } from "../home-health";
import { activityTrainingXp } from "./training-xp";
import { TRAINING_XP_PER_REFERENCE_WEEK, trainingXpForVolume } from "./effort-score";
import { countsForTraining, maxStepsOnDay } from "./journal";
import { scoreSleepNight } from "./health";
import { isSampleActivity, mergeActivities } from "./ledger";
import type { Activity, CompeteState } from "./sports";

export type AthleteProfileAxisId =
  | "consistency"
  | "volume"
  | "intensity"
  | "recovery"
  | "compete";

export interface AthleteProfileAxis {
  id: AthleteProfileAxisId;
  label: string;
  score: number;
  priorScore: number;
}

export interface ConsistencyCell {
  dayKey: string;
  active: boolean;
  future: boolean;
  xp: number;
  intensity: number;
}

export interface EffortRhythmBar {
  dayKey: string;
  xp: number;
  fraction: number;
}

export interface AthleteProfileSummary {
  axes: readonly AthleteProfileAxis[];
  hasPriorData: boolean;
  activeDays28: number;
  consistencyCells: readonly ConsistencyCell[];
  effortRhythmBars: readonly EffortRhythmBar[];
  peakDailyXp90: number;
}

function addDaysToDayKey(baseKey: string, deltaDays: number, timeZone: string): string {
  const [y, m, d] = baseKey.split("-").map(Number);
  return dayKey(new Date(Date.UTC(y!, m! - 1, d! + deltaDays, 12, 0, 0)), timeZone);
}

function scoreWindow(
  state: CompeteState,
  endDayKey: string,
  activities: readonly Activity[],
  timeZone: string,
  endMs: number,
  windowOffset: 0 | 28,
): {
  activeDays: number;
  scores: Record<AthleteProfileAxisId, number>;
  hasAnyData: boolean;
} {
  const dayStats = new Map<string, { xp: number; workoutXp: number; workoutSec: number; hasWorkout: boolean }>();
  const validKeys = new Set<string>();
  for (let i = 0; i < 28; i++) {
    validKeys.add(addDaysToDayKey(endDayKey, -(windowOffset + i), timeZone));
  }

  for (const act of activities) {
    if (isSampleActivity(act) || !countsForTraining(act)) continue;
    const ms = Date.parse(act.startedAt);
    if (!Number.isFinite(ms) || ms > endMs) continue;
    const key = dayKey(new Date(ms), timeZone);
    if (!validKeys.has(key)) continue;
    const cur = dayStats.get(key) ?? { xp: 0, workoutXp: 0, workoutSec: 0, hasWorkout: false };
    const xp = activityTrainingXp(act, activities);
    cur.xp += xp;
    cur.hasWorkout = true;
    if (act.sport !== "walking") {
      cur.workoutXp += xp;
      cur.workoutSec += Math.max(0, act.movingSec || 0);
    }
    dayStats.set(key, cur);
  }

  let activeDays = 0;
  let totalXp = 0;
  let totalWorkoutXp = 0;
  let totalWorkoutSec = 0;
  let hrvSum = 0;
  let hrvCount = 0;

  for (const key of validKeys) {
    const stat = dayStats.get(key);
    const steps = maxStepsOnDay(state.dailyHealth, key);
    const walkXp = steps > 0 ? trainingXpForVolume("walking", steps) : 0;
    const xp = (stat?.xp ?? 0) + walkXp;
    const isActive = Boolean(stat?.hasWorkout || steps >= 6000);
    if (isActive) activeDays += 1;
    totalXp += xp;
    totalWorkoutXp += stat?.workoutXp ?? 0;
    totalWorkoutSec += stat?.workoutSec ?? 0;

    for (const h of state.dailyHealth ?? []) {
      if (h.day !== key) continue;
      if (typeof h.hrv === "number" && h.hrv > 0) {
        hrvSum += Math.min(100, Math.round((h.hrv / 80) * 100));
        hrvCount += 1;
      }
    }
  }

  const realNights = (state.sleepNights ?? []).filter((night) => {
    if (isSampleSleepNight(state, night)) return false;
    return validKeys.has(night.day);
  });

  const consistency = Math.min(100, Math.round((activeDays / 24) * 100));
  const volume = Math.min(100, Math.round((totalXp / (TRAINING_XP_PER_REFERENCE_WEEK * 4)) * 100));
  const workoutHours = totalWorkoutSec / 3600;
  const intensity = workoutHours > 0
    ? Math.min(100, Math.round(((totalWorkoutXp / workoutHours) / 650) * 100))
    : 0;

  let recovery = 0;
  if (realNights.length > 0) {
    const avgNight = realNights.reduce((s, n) => s + (n.score || scoreSleepNight(n)), 0) / realNights.length;
    recovery = Math.min(100, Math.round(avgNight));
  } else if (hrvCount > 0) {
    recovery = Math.min(100, Math.round(hrvSum / hrvCount));
  } else if (activeDays > 0) {
    const restDays = 28 - activeDays;
    recovery = Math.min(95, Math.round(45 + (Math.min(restDays, 12) / 12) * 50));
  }

  const windowResults = [...state.periodResults, ...state.healthResults]
    .filter((r) => {
      const ms = Date.parse(r.periodEnd);
      if (!Number.isFinite(ms) || ms > endMs) return false;
      const diffDays = (endMs - ms) / 86_400_000;
      return diffDays >= windowOffset && diffDays < windowOffset + 56;
    });
  let compete = 0;
  if (windowResults.length > 0) {
    const avgPct = windowResults.reduce((sum, r) => {
      const pct = r.fieldSize > 1 ? 1 - (r.place - 1) / (r.fieldSize - 1) : 0.75;
      return sum + Math.max(0, Math.min(1, pct));
    }, 0) / windowResults.length;
    compete = Math.min(100, Math.round(25 + avgPct * 75));
  } else {
    const entered = state.ratings.filter((r) => r.optedIn).length + state.healthRatings.filter((r) => r.optedIn).length;
    if (entered > 0 && activeDays > 0) {
      compete = Math.min(85, 35 + entered * 15);
    }
  }

  const hasAnyData = activeDays > 0 || totalXp > 0 || realNights.length > 0 || windowResults.length > 0;
  return {
    activeDays,
    scores: { consistency, volume, intensity, recovery, compete },
    hasAnyData,
  };
}

export function athleteProfileSummary(
  state: CompeteState,
  now: Date = new Date(),
  timeZone: string = accountTimeZone(state) ?? APP_TIMEZONE,
): AthleteProfileSummary {
  const endMs = now.getTime();
  const todayKey = dayKey(now, timeZone);
  const activities = mergeActivities([], state.activities);

  // Build daily Training XP map across trailing 90 days for heatmap & 14d normalization
  const dailyXp90 = new Map<string, number>();
  const dailyWorkoutKeys = new Set<string>();
  const start90Key = addDaysToDayKey(todayKey, -89, timeZone);

  for (const act of activities) {
    if (isSampleActivity(act) || !countsForTraining(act)) continue;
    const ms = Date.parse(act.startedAt);
    if (!Number.isFinite(ms) || ms > endMs) continue;
    const key = dayKey(new Date(ms), timeZone);
    if (key < start90Key || key > todayKey) continue;
    const xp = activityTrainingXp(act, activities);
    dailyXp90.set(key, (dailyXp90.get(key) ?? 0) + xp);
    if (act.sport !== "walking") dailyWorkoutKeys.add(key);
  }
  for (let offset = 0; offset < 90; offset++) {
    const key = addDaysToDayKey(todayKey, -offset, timeZone);
    const steps = maxStepsOnDay(state.dailyHealth, key);
    if (steps > 0) {
      dailyXp90.set(key, (dailyXp90.get(key) ?? 0) + trainingXpForVolume("walking", steps));
    }
  }

  const peakDailyXp90 = Math.max(0, ...dailyXp90.values());
  const current = scoreWindow(state, todayKey, activities, timeZone, endMs, 0);
  const prior = scoreWindow(state, todayKey, activities, timeZone, endMs, 28);

  const axes: AthleteProfileAxis[] = [
    { id: "consistency", label: "Consistency", score: current.scores.consistency, priorScore: prior.scores.consistency },
    { id: "volume", label: "Volume", score: current.scores.volume, priorScore: prior.scores.volume },
    { id: "intensity", label: "Intensity", score: current.scores.intensity, priorScore: prior.scores.intensity },
    { id: "recovery", label: "Recovery", score: current.scores.recovery, priorScore: prior.scores.recovery },
    { id: "compete", label: "Compete", score: current.scores.compete, priorScore: prior.scores.compete },
  ];

  // Align 4-week consistency matrix Mon–Sun ending the current week (up to 35 cells: 5 weeks × 7 cols if needed to include 28 trailing days aligned by weekday)
  const weekday = getZonedWeekday(now, timeZone); // 0=Sun..6=Sat
  const daysSinceMonday = weekday === 0 ? 6 : weekday - 1;
  const gridStartKey = addDaysToDayKey(todayKey, -(daysSinceMonday + 21), timeZone);
  const consistencyCells: ConsistencyCell[] = [];
  const normPeak = Math.max(100, peakDailyXp90);
  for (let i = 0; i < 28; i++) {
    const key = addDaysToDayKey(gridStartKey, i, timeZone);
    const future = key > todayKey;
    const xp = future ? 0 : (dailyXp90.get(key) ?? 0);
    const steps = future ? 0 : maxStepsOnDay(state.dailyHealth, key);
    const active = !future && (dailyWorkoutKeys.has(key) || steps >= 6000);
    consistencyCells.push({
      dayKey: key,
      active,
      future,
      xp,
      intensity: active ? Math.max(0.28, Math.min(1, xp / normPeak)) : 0,
    });
  }

  // Last 14 chronological local days for Effort Rhythm
  const effortRhythmBars: EffortRhythmBar[] = [];
  for (let offset = 13; offset >= 0; offset--) {
    const key = addDaysToDayKey(todayKey, -offset, timeZone);
    const xp = dailyXp90.get(key) ?? 0;
    const fraction = xp <= 0 ? 0 : Math.max(0.14, Math.min(1, xp / normPeak));
    effortRhythmBars.push({ dayKey: key, xp, fraction });
  }

  return {
    axes,
    hasPriorData: prior.hasAnyData,
    activeDays28: current.activeDays,
    consistencyCells,
    effortRhythmBars,
    peakDailyXp90,
  };
}
