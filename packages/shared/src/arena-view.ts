import { SHELL_COLORS } from "./shell";
import type { AvatarRecipe } from "./avatar-recipe";

/** Presentation only. A fixed distance window; never normalizes or changes standings. */
export interface ArenaViewWindow {
  center: number;
  span: number;
}
export interface ArenaSceneLane {
  mystery?: boolean;
  avatarUrl?: string | null;
  avatar?: AvatarRecipe | null;
  id: string;
  name: string;
  initials: string;
  value: number;
  rank?: number;
  leader?: boolean;
  you?: boolean;
  ghost?: boolean;
  lastUpdated?: string;
  lastActivityVolume?: number;
}
export function ordinalPlace(place: number): string {
  const lastTwo=place%100;
  return `${place}${lastTwo>=11&&lastTwo<=13?"th":place%10===1?"st":place%10===2?"nd":place%10===3?"rd":"th"}`;
}

export type CompeteCountdown =
  | { mode: "ended"; label: string }
  | { mode: "days"; days: number; label: string }
  | { mode: "clock"; hours: string; minutes: string; seconds: string; label: string };

/** Format competition remaining time; switches to an HH:MM:SS alarm-clock readout under 24h. */
export function formatCompeteCountdown(remainingMs: number): CompeteCountdown {
  if (!Number.isFinite(remainingMs) || remainingMs <= 0) {
    return { mode: "ended", label: "Ended" };
  }
  const days = Math.floor(remainingMs / 86_400_000);
  if (days >= 1) {
    return { mode: "days", days, label: `${days} day${days === 1 ? "" : "s"} left` };
  }
  const totalSeconds = Math.max(1, Math.ceil(remainingMs / 1000));
  const hours = String(Math.min(23, Math.floor(totalSeconds / 3600))).padStart(2, "0");
  const minutes = String(Math.floor((totalSeconds % 3600) / 60)).padStart(2, "0");
  const seconds = String(totalSeconds % 60).padStart(2, "0");
  return { mode: "clock", hours, minutes, seconds, label: `${hours}:${minutes}:${seconds}` };
}
/** Keep the selected rival's nameplate opposite yours when the two positions are close. */
export function athletePennantOffset(y:number,selfY:number,you:boolean,height:number):number {
  const own=selfY<112?24:-64;
  const proposed=!you&&Math.abs(y-selfY)<90?(own>0?-64:24):(y<112?24:-64);
  return Math.max(60-y,Math.min(height-60-y,proposed));
}
export function arenaWindow(center: number, span: number) {
  const safeCenter = Number.isFinite(center) ? Math.max(0, center) : 0;
  const safeSpan = Number.isFinite(span)
    ? Math.max(0.5, Math.min(5000, span))
    : 6;
  return {
    min: safeCenter - safeSpan / 2,
    max: safeCenter + safeSpan / 2,
    center: safeCenter,
    span: safeSpan,
  };
}

/** 2D lanes never center behind the start line, but athletes at 0 can still be centered. */
export function clampArenaLaneCenter(center: number): number {
  return Number.isFinite(center) ? Math.max(0, center) : 0;
}

/** Keep the viewport from scrolling far past the current field leader. */
export function clampArenaLaneCenterToField(
  center: number,
  span: number,
  fieldHigh: number,
  aheadPadding = 8,
): number {
  const safeSpan = Number.isFinite(span)
    ? Math.max(0.5, Math.min(5000, span))
    : 6;
  const safeHigh = Number.isFinite(fieldHigh) ? Math.max(0, fieldHigh) : 0;
  const pad = Number.isFinite(aheadPadding) ? Math.max(0, aheadPadding) : 8;
  return Math.min(clampArenaLaneCenter(center), Math.max(0, safeHigh + pad - safeSpan / 2));
}

export function arenaFieldHigh(
  lanes: readonly { value: number; ghost?: boolean }[],
): number {
  const values = lanes.filter((lane) => !lane.ghost).map((lane) => lane.value);
  return values.length ? Math.max(...values) : 0;
}
export function arenaPosition(value: number, view: ArenaViewWindow) {
  const bounds = arenaWindow(view.center, view.span);
  return {
    fraction: Math.max(0, Math.min(1, (bounds.max - value) / bounds.span)),
    distanceOutside: Math.max(0, value - bounds.max, bounds.min - value),
    edge:
      value > bounds.max
        ? ("ahead" as const)
        : value < bounds.min
          ? ("behind" as const)
          : null,
  };
}
export function orderedArenaLanes<
  T extends { id: string; you?: boolean; ghost?: boolean },
>(lanes: readonly T[]) {
  const you = lanes.find((l) => l.you);
  const others = lanes
    .filter((l) => !l.you && !l.ghost)
    .slice()
    .sort((a, b) => a.id.localeCompare(b.id));
  const middle = Math.floor(others.length / 2);
  return you
    ? [...others.slice(0, middle), you, ...others.slice(middle)]
    : others;
}
export function fitArenaWindow(
  lanes: readonly ArenaSceneLane[],
): ArenaViewWindow {
  const values = lanes.filter((l) => !l.ghost).map((l) => l.value);
  const low = Math.min(0, ...values),
    high = Math.max(1, ...values);
  return { center: (low + high) / 2, span: Math.max(6, (high - low) * 1.15) };
}

export interface ArenaOvertakeRival {
  id: string;
  name?: string;
  startValue: number;
  endValue: number;
  moved: boolean;
  overtaken: boolean;
  passedYou?: boolean;
}

export interface ArenaOvertakePlan {
  youId: string;
  youBefore: number;
  youAfter: number;
  rankBefore: number;
  rankAfter: number;
  hasOvertake: boolean;
  anyRivalMoved: boolean;
  overtakenIds: string[];
  passedByIds?: string[];
  passedByNames?: string[];
  /**
   * Normalized progress [0, 1] where Beat 1 (rival slide) ends and Beat 2
   * (your move) begins. 0 when no overtake occurs or no rivals moved.
   */
  rivalSlideEnd: number;
  durationMs: number;
  rivals: Record<string, ArenaOvertakeRival>;
}

export interface ArenaRivalPassEffect {
  isPassed: boolean;
  ripple: number;
  impact: number;
  joltX: number;
}

export interface ArenaOvertakeFrame {
  progress: number;
  phase: "rival-slide" | "charge" | "overtake" | "settle" | "done";
  youValue: number;
  viewCenter: number;
  speed: number;
  charging: number;
  finish: number;
  currentRank: number;
  passedCount: number;
  laneValues: Record<string, number>;
  rivalEffects: Record<string, ArenaRivalPassEffect>;
}

export interface ArenaBaselineSnapshot {
  version: 1;
  periodStart: string;
  unit?: string;
  values: Record<string, number>;
}

const EPSILON = 1e-6;
const MIN_MOVEMENT = 0.01;

function clamp01(n: number): number {
  return Math.max(0, Math.min(1, n));
}

function between01(x: number, a: number, b: number): number {
  if (b <= a) return x >= b ? 1 : 0;
  return clamp01((x - a) / (b - a));
}

function easeInOutCubic(t: number): number {
  const x = clamp01(t);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

function easeOutCubic(t: number): number {
  const x = clamp01(t);
  return 1 - Math.pow(1 - x, 3);
}

function cosinePulse(x: number, center: number, radius: number): number {
  const d = Math.abs(x - center) / Math.max(EPSILON, radius);
  return d >= 1 ? 0 : (1 + Math.cos(d * Math.PI)) / 2;
}

/**
 * Reconciles previous vs. current lane positions when the user gains distance/effort.
 * - If the user overtakes at least one rival AND rivals also moved since last sync,
 *   schedules a two-beat stagger (Beat 1: rivals slide to new positions; Beat 2: you overtake).
 * - If the user does NOT overtake anyone, rivals start already at their updated positions
 *   and only the user's avatar animates from previous to new distance.
 */
export function reconcileArenaOvertake(
  lanes: readonly ArenaSceneLane[],
  previousValues: Readonly<Record<string, number>> | null | undefined,
): ArenaOvertakePlan | null {
  if (!previousValues) return null;
  const you = lanes.find((lane) => lane.you && !lane.ghost);
  if (!you) return null;
  const youBefore = previousValues[you.id];
  if (typeof youBefore !== "number" || !Number.isFinite(youBefore)) return null;
  const youAfter = you.value;
  const delta = youAfter - youBefore;

  const rivalLanes = lanes.filter((lane) => !lane.you && !lane.ghost);
  const rivals: Record<string, ArenaOvertakeRival> = {};
  const overtakenIds: string[] = [];
  const passedByIds: string[] = [];
  const passedByNames: string[] = [];
  let anyRivalMoved = false;

  for (const rival of rivalLanes) {
    const rawBefore = previousValues[rival.id];
    const validBefore =
      typeof rawBefore === "number" && Number.isFinite(rawBefore)
        ? rawBefore
        : rival.value;
    const overtaken =
      delta > MIN_MOVEMENT &&
      validBefore > youBefore + EPSILON &&
      rival.value >= youBefore - EPSILON &&
      youAfter > rival.value + EPSILON;
    const passedYou =
      validBefore < youBefore - EPSILON &&
      rival.value > youAfter + EPSILON &&
      rival.value - validBefore > MIN_MOVEMENT;
    if (overtaken) overtakenIds.push(rival.id);
    if (passedYou) {
      passedByIds.push(rival.id);
      passedByNames.push(rival.name);
    }
    const moved = Math.abs(rival.value - validBefore) > MIN_MOVEMENT;
    if (moved) anyRivalMoved = true;
    rivals[rival.id] = {
      id: rival.id,
      name: rival.name,
      startValue: validBefore,
      endValue: rival.value,
      moved,
      overtaken,
      passedYou,
    };
  }

  const hasOvertake = overtakenIds.length > 0;
  const hasPassedBy = !hasOvertake && passedByIds.length > 0;
  if (delta <= MIN_MOVEMENT && !hasPassedBy) return null;

  if (!hasOvertake && !hasPassedBy) {
    anyRivalMoved = false;
    for (const rival of Object.values(rivals)) {
      rival.startValue = rival.endValue;
      rival.moved = false;
    }
  }

  const rivalSlideEnd = hasPassedBy ? (delta > MIN_MOVEMENT ? 0.55 : 1) : hasOvertake && anyRivalMoved ? 0.22 : 0;
  const durationMs = hasPassedBy ? 2000 : hasOvertake && anyRivalMoved ? 2400 : hasOvertake ? 2000 : 1500;

  const rankBefore =
    1 +
    Object.values(rivals).filter(
      (rival) => rival.startValue > youBefore,
    ).length;
  const rankAfter =
    1 + Object.values(rivals).filter((rival) => rival.endValue > youAfter).length;

  return {
    youId: you.id,
    youBefore,
    youAfter,
    rankBefore,
    rankAfter,
    hasOvertake,
    anyRivalMoved,
    overtakenIds,
    ...(passedByIds.length > 0 ? { passedByIds, passedByNames } : {}),
    rivalSlideEnd,
    durationMs,
    rivals,
  };
}

/**
 * Evaluates a single frame of an ArenaOvertakePlan at normalized progress [0, 1].
 */
export function stepArenaOvertake(
  plan: ArenaOvertakePlan,
  progress: number,
  span: number,
): ArenaOvertakeFrame {
  const p = clamp01(progress);
  const safeSpan = Number.isFinite(span) ? Math.max(0.5, span) : 6;
  const delta = plan.youAfter - plan.youBefore;
  const hasPassedBy = !plan.hasOvertake && (plan.passedByIds?.length ?? 0) > 0;

  let rivalT = 1;
  let travelT = 0;
  let youValue = plan.youBefore;
  let speed = 0;
  let charging = 0;
  let finish = 0;
  let phase: ArenaOvertakeFrame["phase"] = "overtake";

  if (p < plan.rivalSlideEnd) {
    rivalT = easeInOutCubic(p / plan.rivalSlideEnd);
    charging = plan.hasOvertake ? Math.sin(between01(p, plan.rivalSlideEnd * 0.45, plan.rivalSlideEnd) * Math.PI) * 0.55 : 0;
    if (hasPassedBy) {
      speed = Math.sin((p / plan.rivalSlideEnd) * Math.PI);
      finish = easeOutCubic(between01(p / plan.rivalSlideEnd, 0.85, 1));
    }
    phase = "rival-slide";
  } else {
    const runP = between01(p, plan.rivalSlideEnd, 1);
    charging = Math.sin(between01(runP, 0, 0.14) * Math.PI);
    const rawRun = between01(runP, 0.08, 0.88);
    travelT = easeInOutCubic(rawRun);
    youValue = plan.youBefore + delta * travelT;
    speed = Math.sin(rawRun * Math.PI);
    finish = easeOutCubic(between01(runP, 0.86, 1));
    phase =
      p >= 1
        ? "done"
        : runP < 0.08
          ? "charge"
          : runP < 0.88
            ? "overtake"
            : "settle";
  }

  const passWindow = Math.max(0.15, Math.min(Math.max(Math.abs(delta) * 0.65, safeSpan * 0.12), safeSpan * 0.14));
  const laneValues: Record<string, number> = { [plan.youId]: youValue };
  const rivalEffects: Record<string, ArenaRivalPassEffect> = {};

  for (const rival of Object.values(plan.rivals)) {
    const rVal = rival.startValue + (rival.endValue - rival.startValue) * rivalT;
    laneValues[rival.id] = rVal;

    if (hasPassedBy && rival.passedYou) {
      const isPassed = rVal > youValue + EPSILON;
      const ripple = isPassed ? clamp01((rVal - youValue) / passWindow) : 0;
      const impact = cosinePulse(rVal, youValue + passWindow * 0.2, passWindow * 0.65) * (1 - finish);
      const joltX = Math.sin(impact * Math.PI * 3) * impact * 5;
      rivalEffects[rival.id] = { isPassed, ripple, impact: 0, joltX: 0 };
      const existingYou = rivalEffects[plan.youId];
      if (!existingYou || impact > existingYou.impact || ripple > existingYou.ripple) {
        rivalEffects[plan.youId] = { isPassed, ripple, impact, joltX };
      }
      continue;
    }

    if (!rival.overtaken || p < plan.rivalSlideEnd) {
      rivalEffects[rival.id] = { isPassed: false, ripple: 0, impact: 0, joltX: 0 };
      continue;
    }
    const passAt = Math.max(plan.youBefore, rival.endValue);
    const isPassed = youValue > passAt + EPSILON;
    const ripple = isPassed ? clamp01((youValue - passAt) / passWindow) : 0;
    const impact =
      cosinePulse(youValue, passAt + passWindow * 0.2, passWindow * 0.65) *
      (1 - finish);
    const joltX = Math.sin(impact * Math.PI * 3) * impact * 5;
    rivalEffects[rival.id] = { isPassed, ripple, impact, joltX };
  }

  const passedCount = plan.overtakenIds.filter(
    (id) =>
      youValue >
      Math.max(plan.youBefore, plan.rivals[id]?.endValue ?? Infinity) + EPSILON,
  ).length;
  const currentRank =
    1 +
    Object.values(plan.rivals).filter(
      (rival) => (laneValues[rival.id] ?? rival.endValue) > youValue + EPSILON,
    ).length;

  const leadOffset = hasPassedBy ? 0 : Math.min(delta, safeSpan * 0.33) * (1 - travelT);
  const viewCenter = clampArenaLaneCenter(youValue + leadOffset);

  return {
    progress: p,
    phase,
    youValue,
    viewCenter,
    speed,
    charging,
    finish,
    currentRank,
    passedCount,
    laneValues,
    rivalEffects,
  };
}

export function formatArenaOvertakeStatus(
  plan: ArenaOvertakePlan,
  frame: ArenaOvertakeFrame | null,
  unit: string,
): { headline: string; detail: string | null } {
  if (!plan.hasOvertake && (plan.passedByIds?.length ?? 0) > 0) {
    if (frame && frame.phase !== "done") return { headline: `${plan.passedByNames?.[0] ?? "Rival"} making a move…`, detail: null };
    const count = plan.passedByIds?.length ?? 1;
    const headline = plan.rankBefore !== plan.rankAfter ? `#${plan.rankBefore} → #${plan.rankAfter}` : `#${plan.rankAfter}`;
    const detail = count === 1 && plan.passedByNames?.[0] ? `passed by ${plan.passedByNames[0]}` : `${count} ${count === 1 ? "rival" : "rivals"} passed you`;
    return { headline, detail };
  }
  const gain = `+${(plan.youAfter - plan.youBefore).toFixed(1)} ${unit}`;
  if (frame && frame.phase !== "done") {
    if (frame.phase === "rival-slide") {
      return { headline: "Updating field positions…", detail: null };
    }
    return { headline: `Making your move · ${gain}`, detail: null };
  }
  if (plan.hasOvertake) {
    const count = plan.overtakenIds.length;
    const noun = count === 1 ? "overtake" : "overtakes";
    const rankLabel =
      plan.rankBefore !== plan.rankAfter
        ? `#${plan.rankBefore} → #${plan.rankAfter}`
        : `#${plan.rankAfter}`;
    return {
      headline: rankLabel,
      detail: `${count} ${noun}`,
    };
  }
  return {
    headline: gain,
    detail: "moved forward",
  };
}

export function arenaBaselineStorageKey(
  accountKey: string,
  sport: string,
  track: string,
): string {
  return `fb-arena-baseline:${accountKey}:${sport}:${track}`;
}

export function readArenaBaseline(
  raw: string | null,
  periodStart: string,
  unit?: string,
): Record<string, number> | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as ArenaBaselineSnapshot;
    if (
      parsed?.version !== 1 ||
      parsed.periodStart !== periodStart ||
      (unit && parsed.unit && parsed.unit !== unit) ||
      !parsed.values ||
      typeof parsed.values !== "object"
    ) {
      return null;
    }
    const result: Record<string, number> = {};
    for (const [key, val] of Object.entries(parsed.values)) {
      if (typeof val === "number" && Number.isFinite(val)) {
        result[key] = val;
      }
    }
    return result;
  } catch {
    return null;
  }
}

export function serializeArenaBaseline(
  periodStart: string,
  lanes: readonly { id: string; value: number; ghost?: boolean }[],
  unit?: string,
): string {
  const values: Record<string, number> = {};
  for (const lane of lanes) {
    if (lane.ghost) continue;
    values[lane.id] = Math.round(lane.value * 1000) / 1000;
  }
  const snapshot: ArenaBaselineSnapshot = {
    version: 1,
    periodStart,
    ...(unit ? { unit } : {}),
    values,
  };
  return JSON.stringify(snapshot);
}

/** Exact totals drive equal-width tracks; rank alone determines podium color. */
export function standingsBar(value: number, leader: number, place: number) {
  return {
    percent: leader > 0 ? Math.max(0, Math.min(100, value / leader * 100)) : 0,
    color: place === 1 ? SHELL_COLORS.podiumGold : place === 2 ? SHELL_COLORS.podiumSilver : place === 3 ? SHELL_COLORS.podiumGold : SHELL_COLORS.muted,
  };
}
