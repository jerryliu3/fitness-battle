import { arenaValueDecimals } from "./compete-field-view";
import { METRES_PER_MILE, trainingXpForVolume } from "./compete/effort-score";
import { formatTrainingXp } from "./compete/training-xp";
import type { SportId } from "./compete/sports";
import type { CompetitionMoment } from "./competition-moments";
import { raceEffortMetres } from "./race-course";

/** Elevated chase pitch giving room ahead of the athlete above the bottom core. */
export const FLOATING_CORE_PITCH = 58;

/** Hold-to-advance sync replay speeds (material speed chip on the map). */
export const FLOATING_CORE_PLAYBACK_SPEEDS = [0.25, 0.5, 1, 2] as const;

/** Map labeled speed to the hold-to-advance clock (1× ≈ former 0.5×). */
export function floatingCorePlaybackRate(displaySpeed: number): number {
  if (!Number.isFinite(displaySpeed) || displaySpeed <= 0) return 0.5;
  return displaySpeed * 0.5;
}

/** Two locked VFX tiers resolved per session from distance or earned Training XP. */
export type EnergyTransferTier = "direct_shots" | "tesla_zap";

export interface SportTierThreshold {
  /** Minimum distance in miles to upgrade from Direct Shots → Tesla Zap. */
  teslaDistanceMiles: number;
  /** Minimum Training XP to upgrade from Direct Shots → Tesla Zap. */
  teslaXpThreshold: number;
}

export const FLOATING_CORE_VFX_THRESHOLDS: Record<SportId, SportTierThreshold> = {
  running: { teslaDistanceMiles: 5.0, teslaXpThreshold: 250 },
  cycling: { teslaDistanceMiles: 15.0, teslaXpThreshold: 250 },
  walking: { teslaDistanceMiles: 3.0, teslaXpThreshold: 250 },
  strength: { teslaDistanceMiles: 0, teslaXpThreshold: 250 },
};

/** Logarithmic pacing + acceleration ramp + overtake slow-mo configuration. */
export const FLOATING_CORE_PACING = {
  minDurationMs: 1800,
  maxDurationMs: 3800,
  logScaleSec: 0.85,
  logXpDivisor: 120,
  easeInRampSec: 0.35,
  easeInStartMultiplier: 0.35,
  autoDrainSpeedMultiplier: 1.4,
  overtakeSlowMoMs: 250,
  overtakeSlowMoScale: 0.35,
} as const;

export const DIRECT_SHOTS_SPEC = {
  maxConcurrent: 8,
  baseShotsPerSec: 11,
  maxShotsPerSec: 15,
  flightDurationSec: 0.24,
  launchSpreadPx: 14,
  tailLengthPx: 40,
  boltHeadSizePx: 15,
  impactBounceScale: 1.07,
  impactRippleMaxRadiusPx: 34,
  hapticEveryN: 2,
} as const;

export const TESLA_ZAP_SPEC = {
  /** Procedural midpoint-displacement regen interval (~26.3 Hz electric crackle). */
  regenIntervalMs: 38,
  segments: 14,
  primaryDisplacementPx: 26,
  secondaryDisplacementPx: 34,
  forkCount: 3,
  rimSparkCount: 6,
  hapticIntervalMs: 95,
} as const;

export interface Point2D {
  x: number;
  y: number;
}

export interface DirectShotProjectile {
  id: number;
  startX: number;
  startY: number;
  targetX: number;
  targetY: number;
  controlX: number;
  controlY: number;
  t: number; // 0 → 1
  duration: number;
  size: number;
}

export interface DirectShotRipple {
  id: number;
  x: number;
  y: number;
  t: number; // 0 → 1
  maxRadius: number;
}

export interface LightningStrokeSpec {
  color: string;
  width: number;
  opacity: number;
}

/** 3-pass amber-cased strokes legible over both pale daytime maps and dark terrain. */
export function teslaArcStrokes(mode: "light" | "dark"): readonly LightningStrokeSpec[] {
  return [
    { color: "#ea580c", width: 11, opacity: mode === "light" ? 0.38 : 0.45 },
    { color: mode === "light" ? "#f59e0b" : "#ffd43b", width: 4.5, opacity: 0.95 },
    { color: "#fffbeb", width: 1.8, opacity: 1 },
  ];
}

export function directShotPalette(mode: "light" | "dark") {
  return {
    casing: mode === "light" ? "#c2410c" : "#ea580c",
    body: mode === "light" ? "#facc15" : "#fde047",
    core: "#fffbeb",
    impactRing: mode === "light" ? "#d97706" : "#facc15",
  };
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

function unitToCanonicalVolume(sport: SportId, value: number, unit: string): number {
  const safeValue = Math.max(0, Number.isFinite(value) ? value : 0);
  if (sport === "strength") {
    if (unit === "hrs") return safeValue * 3600;
    if (unit === "min") return safeValue * 60;
    return safeValue;
  }
  if (sport === "walking") return safeValue;
  return raceEffortMetres(safeValue, unit) ?? 0;
}

function deltaInMiles(sport: SportId, deltaValue: number, unit: string): number {
  if (sport === "strength" || sport === "walking") return 0;
  return unitToCanonicalVolume(sport, deltaValue, unit) / METRES_PER_MILE;
}

/**
 * Derive total charge (and permanent Training XP) using the app's actual scoring rules.
 * Uses the receipt's exact intensity-adjusted XP when provided; otherwise derives base XP
 * via `trainingXpForVolume`. Never hard-codes a demo conversion rate.
 */
export function floatingCoreChargeTotal({
  sport,
  deltaValue,
  unit,
  earnedXp,
}: {
  sport: SportId;
  deltaValue: number;
  unit: string;
  earnedXp?: number;
}): number {
  if (earnedXp !== undefined && Number.isFinite(earnedXp) && earnedXp >= 0) {
    return earnedXp;
  }
  return trainingXpForVolume(sport, unitToCanonicalVolume(sport, deltaValue, unit));
}

/** Lock the VFX tier for a transfer session: Direct Shots for small efforts, Tesla Zap for larger. */
export function resolveEnergyTransferTier({
  sport,
  deltaValue,
  unit,
  totalCharge,
}: {
  sport: SportId;
  deltaValue: number;
  unit: string;
  totalCharge: number;
}): EnergyTransferTier {
  const rule = FLOATING_CORE_VFX_THRESHOLDS[sport];
  if (totalCharge >= rule.teslaXpThreshold) return "tesla_zap";
  if (rule.teslaDistanceMiles > 0 && deltaInMiles(sport, deltaValue, unit) >= rule.teslaDistanceMiles) {
    return "tesla_zap";
  }
  return "direct_shots";
}

/**
 * Logarithmic full-drain duration clamped to 1.8s–3.8s so long runs feel intense
 * via VFX/haptic energy rather than dragging slowly.
 */
export function computeFloatingCoreDurationMs(totalCharge: number): number {
  const safeXp = Math.max(10, Number.isFinite(totalCharge) ? totalCharge : 10);
  const rawSec =
    FLOATING_CORE_PACING.minDurationMs / 1000 +
    FLOATING_CORE_PACING.logScaleSec * Math.log(1 + safeXp / FLOATING_CORE_PACING.logXpDivisor);
  return Math.round(
    Math.min(FLOATING_CORE_PACING.maxDurationMs, Math.max(FLOATING_CORE_PACING.minDurationMs, rawSec * 1000)),
  );
}

/**
 * Smooth ease-in acceleration multiplier over the first `rampSec` of a hold/play
 * so the runner accelerates physically off the line instead of snapping to top speed.
 */
export function evaluateHoldRampMultiplier(
  holdElapsedSec: number,
  rampSec: number = FLOATING_CORE_PACING.easeInRampSec,
): number {
  if (!Number.isFinite(holdElapsedSec) || holdElapsedSec <= 0) {
    return FLOATING_CORE_PACING.easeInStartMultiplier;
  }
  if (holdElapsedSec >= rampSec) return 1.0;
  const u = Math.max(0, holdElapsedSec / rampSec);
  const smooth = u * u * (3 - 2 * u);
  return (
    FLOATING_CORE_PACING.easeInStartMultiplier +
    (1 - FLOATING_CORE_PACING.easeInStartMultiplier) * smooth
  );
}

/** Remaining charge rounded up cleanly so halfway of 500 shows 250 and completion shows 0. */
export function floatingCoreRemainingCharge(totalCharge: number, progress: number): number {
  const p = clamp01(progress);
  if (p >= 1 || !Number.isFinite(totalCharge) || totalCharge <= 0) return 0;
  return Math.ceil((1 - p) * totalCharge);
}

/** Circular floating core diameter (~24% of screen width, bounded for small/large devices). */
export function floatingCoreOrbSize(screenWidth: number): number {
  if (!Number.isFinite(screenWidth) || screenWidth <= 0) return 96;
  return Math.round(Math.max(84, Math.min(116, screenWidth * 0.24)));
}

/**
 * Advance a Floating Core transfer linearly from one normalized `progress` value in [0, 1].
 * Drives remaining charge, distance added, avatar course position, and illuminated trail together.
 */
export function floatingCoreScene(moment: CompetitionMoment, progress: number) {
  const p = clamp01(progress);
  const { plan } = moment;
  const delta = Math.max(0, plan.youAfter - plan.youBefore);
  const added = p >= 1 ? delta : delta * p;
  const youValue =
    p >= 1 ? plan.youAfter : p <= 0 ? plan.youBefore : plan.youBefore + (plan.youAfter - plan.youBefore) * p;
  const passedBy = !plan.hasOvertake && Boolean(plan.passedByIds?.length);
  const values: Record<string, number> = { [plan.youId]: youValue };
  for (const rival of Object.values(plan.rivals)) {
    values[rival.id] =
      passedBy && p < 1
        ? rival.startValue + (rival.endValue - rival.startValue) * p
        : rival.endValue;
  }
  const lanes = moment.lanes.map((lane) => ({ ...lane, value: values[lane.id] ?? lane.value }));
  const ranked = [...lanes]
    .sort((a, b) => b.value - a.value)
    .map((lane) => ({
      ...lane,
      place: 1 + lanes.filter((peer) => peer.value > lane.value).length,
    }));
  const overtakeCount = plan.hasOvertake
    ? p >= 1
      ? plan.overtakenIds.length
      : plan.overtakenIds.filter((id) => {
          const rivalValue = values[id];
          return rivalValue !== undefined && youValue > rivalValue;
        }).length
    : 0;
  const rank =
    p >= 1
      ? plan.rankAfter
      : 1 + Object.values(plan.rivals).filter((rival) => values[rival.id] > youValue).length;

  return {
    progress: p,
    travel: p,
    youValue,
    added,
    delta,
    values,
    lanes,
    ranked,
    rank,
    count: overtakeCount,
    overtakeCount,
    focus: 0,
    zoomBoost: 0,
    nearestId: undefined as string | undefined,
    replayFocusIds: [plan.youId],
    passEffects: [] as { id: string; strength: number; kind?: "gain" | "loss"; seq?: number }[],
    done: p >= 1,
  };
}

export interface FloatingCorePillCopy {
  text: string;
  overtakeLabel: string | null;
}

function floatingCoreDecimals(unit: string): number {
  return unit === "steps" ? 0 : Math.min(1, arenaValueDecimals(unit));
}

/** Single top-center pill copy: ready before movement, cumulative added during/after, overtake only if positive. */
export function floatingCoreDistancePill(
  moment: CompetitionMoment,
  scene: Pick<ReturnType<typeof floatingCoreScene>, "progress" | "delta" | "added" | "overtakeCount">,
): FloatingCorePillCopy {
  const decimals = floatingCoreDecimals(moment.unit);
  const text =
    scene.progress <= 0
      ? `${scene.delta.toFixed(decimals)} ${moment.unit} ready`
      : `+${scene.added.toFixed(decimals)} ${moment.unit} added`;
  const overtakeLabel =
    moment.plan.hasOvertake && scene.overtakeCount > 0
      ? `${scene.overtakeCount} ${scene.overtakeCount === 1 ? "overtake" : "overtakes"}`
      : null;
  return { text, overtakeLabel };
}

/** Receipt line shown inside the arrival results sheet. */
export function floatingCoreReceiptText(moment: CompetitionMoment, earnedXp: number): string {
  const decimals = floatingCoreDecimals(moment.unit);
  const delta = Math.max(0, moment.plan.youAfter - moment.plan.youBefore);
  const xpText = formatTrainingXp(Math.round(earnedXp * 10) / 10);
  return `+${delta.toFixed(decimals)} ${moment.unit} added  ·  +${xpText} XP`;
}

/** Quadratic Bezier evaluation for Direct Shot flight paths. */
export function evalQuadBezier(p0: Point2D, p1: Point2D, p2: Point2D, t: number): Point2D {
  const inv = 1 - t;
  return {
    x: inv * inv * p0.x + 2 * inv * t * p1.x + t * t * p2.x,
    y: inv * inv * p0.y + 2 * inv * t * p1.y + t * t * p2.y,
  };
}

/** Tangent angle (radians) along a quadratic Bezier so lightning heads aim forward. */
export function evalQuadBezierAngle(p0: Point2D, p1: Point2D, p2: Point2D, t: number): number {
  const dx = 2 * (1 - t) * (p1.x - p0.x) + 2 * t * (p2.x - p1.x);
  const dy = 2 * (1 - t) * (p1.y - p0.y) + 2 * t * (p2.y - p1.y);
  return Math.atan2(dy, dx);
}

const BOLT_HEAD_UNIT: readonly Point2D[] = [
  { x: 1.0, y: 0.0 },
  { x: -0.15, y: -0.42 },
  { x: 0.05, y: -0.08 },
  { x: -1.0, y: -0.18 },
  { x: 0.12, y: 0.42 },
  { x: -0.08, y: 0.08 },
];

/** Scaled polygon vertices for a sharp 6-point lightning bolt head pointing along +X. */
export function getLightningBoltPolygon(scale = 1): Point2D[] {
  return BOLT_HEAD_UNIT.map((p) => ({ x: p.x * scale, y: p.y * scale }));
}

export function isPointInViewport(
  x: number,
  y: number,
  viewportWidth: number,
  viewportHeight: number,
): boolean {
  return (
    Number.isFinite(x) &&
    Number.isFinite(y) &&
    Number.isFinite(viewportWidth) &&
    Number.isFinite(viewportHeight) &&
    viewportWidth > 0 &&
    viewportHeight > 0 &&
    x > 0 &&
    x < viewportWidth &&
    y > 0 &&
    y < viewportHeight
  );
}

export interface TeslaArcGeometry {
  primaryPath: string;
  secondaryPath: string;
  forkPaths: string[];
  primaryPoints: Point2D[];
  glowRadius: number;
  anchorX: number;
  anchorY: number;
  coreX: number;
  coreY: number;
}

function pointsToPath(points: readonly Point2D[]): string {
  return points
    .map((p, index) => `${index === 0 ? "M" : "L"}${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(" ");
}

/**
 * Procedural midpoint-displacement Tesla Zap arc between `(coreX, coreY)` and `(athleteX, athleteY)`.
 * Pins both endpoints exactly using a `sin(u * PI)` envelope and scales amplitude smoothly
 * when the core and portrait are close together. Returns `null` when offscreen.
 */
export function generateTeslaArcGeometry({
  coreX,
  coreY,
  athleteX,
  athleteY,
  viewportWidth,
  viewportHeight,
  progress = 0,
  segments = TESLA_ZAP_SPEC.segments,
  primaryDisplacement = TESLA_ZAP_SPEC.primaryDisplacementPx,
  secondaryDisplacement = TESLA_ZAP_SPEC.secondaryDisplacementPx,
  forkCount = TESLA_ZAP_SPEC.forkCount,
  rng = Math.random,
}: {
  coreX: number;
  coreY: number;
  athleteX: number;
  athleteY: number;
  viewportWidth: number;
  viewportHeight: number;
  progress?: number;
  segments?: number;
  primaryDisplacement?: number;
  secondaryDisplacement?: number;
  forkCount?: number;
  rng?: () => number;
}): TeslaArcGeometry | null {
  if (
    !Number.isFinite(coreX) ||
    !Number.isFinite(coreY) ||
    !isPointInViewport(athleteX, athleteY, viewportWidth, viewportHeight)
  ) {
    return null;
  }

  const dx = athleteX - coreX;
  const dy = athleteY - coreY;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;
  const ampScale = Math.min(1, len / 170);

  const buildChain = (maxDisp: number): Point2D[] => {
    const pts: Point2D[] = [];
    for (let i = 0; i <= segments; i++) {
      if (i === 0) {
        pts.push({ x: coreX, y: coreY });
        continue;
      }
      if (i === segments) {
        pts.push({ x: athleteX, y: athleteY });
        continue;
      }
      const u = i / segments;
      const envelope = Math.sin(u * Math.PI);
      const jitter = (rng() * 2 - 1) * maxDisp * envelope * ampScale;
      pts.push({
        x: coreX + dx * u + nx * jitter,
        y: coreY + dy * u + ny * jitter,
      });
    }
    return pts;
  };

  const primaryPoints = buildChain(primaryDisplacement);
  const secondaryPoints = buildChain(secondaryDisplacement);

  const forkPaths: string[] = [];
  for (let f = 0; f < forkCount; f++) {
    const idx = Math.max(1, Math.min(segments - 1, Math.floor(segments * (0.28 + rng() * 0.48))));
    const origin = primaryPoints[idx]!;
    const side = rng() > 0.5 ? 1 : -1;
    const forkLen = (24 + rng() * 30) * ampScale;
    const baseAngle = Math.atan2(dy, dx) + side * (0.38 + rng() * 0.45);
    const mid: Point2D = {
      x: origin.x + Math.cos(baseAngle) * (forkLen * 0.52) + (rng() - 0.5) * 10 * ampScale,
      y: origin.y + Math.sin(baseAngle) * (forkLen * 0.52) + (rng() - 0.5) * 10 * ampScale,
    };
    const tip: Point2D = {
      x: origin.x + Math.cos(baseAngle + side * 0.15) * forkLen,
      y: origin.y + Math.sin(baseAngle + side * 0.15) * forkLen,
    };
    forkPaths.push(pointsToPath([origin, mid, tip]));
  }

  const wave = (1 - Math.cos(2 * Math.PI * clamp01(progress) * 5.4 * 1.4)) / 2;

  return {
    primaryPath: pointsToPath(primaryPoints),
    secondaryPath: pointsToPath(secondaryPoints),
    forkPaths,
    primaryPoints,
    glowRadius: 52 + 8 * wave,
    anchorX: athleteX,
    anchorY: athleteY,
    coreX,
    coreY,
  };
}

export interface FloatingCoreVfxState {
  lastTeslaRegenMs: number;
  lastTeslaHapticMs: number;
  shotSpawnAccum: number;
  nextId: number;
  impactCount: number;
  projectiles: DirectShotProjectile[];
  ripples: DirectShotRipple[];
  teslaArc: TeslaArcGeometry | null;
}

export function createFloatingCoreVfxState(): FloatingCoreVfxState {
  return {
    lastTeslaRegenMs: 0,
    lastTeslaHapticMs: 0,
    shotSpawnAccum: 0,
    nextId: 0,
    impactCount: 0,
    projectiles: [],
    ripples: [],
    teslaArc: null,
  };
}

/**
 * Pure simulation step for both VFX tiers (`tesla_zap` and `direct_shots`).
 * Keeps all projectile pool, ripple lifetime, regen cadence, and haptic throttling out of React components.
 */
export function stepFloatingCoreVfx(
  prev: FloatingCoreVfxState,
  input: {
    tier: EnergyTransferTier;
    nowMs: number;
    dtSec: number;
    progress: number;
    coreX: number;
    coreY: number;
    orbSize: number;
    athleteX: number;
    athleteY: number;
    viewportWidth: number;
    viewportHeight: number;
    rng?: () => number;
  },
): { state: FloatingCoreVfxState; hapticLight: boolean } {
  const { tier, nowMs, dtSec, progress, coreX, coreY, orbSize, athleteX, athleteY, viewportWidth, viewportHeight, rng = Math.random } = input;

  if (!isPointInViewport(athleteX, athleteY, viewportWidth, viewportHeight)) {
    return { state: createFloatingCoreVfxState(), hapticLight: false };
  }

  if (tier === "tesla_zap") {
    const regen = !prev.teslaArc || nowMs - prev.lastTeslaRegenMs >= TESLA_ZAP_SPEC.regenIntervalMs;
    const teslaArc = regen
      ? generateTeslaArcGeometry({ coreX, coreY, athleteX, athleteY, viewportWidth, viewportHeight, progress, rng })
      : prev.teslaArc;
    const hapticLight = nowMs - prev.lastTeslaHapticMs >= TESLA_ZAP_SPEC.hapticIntervalMs;
    return {
      state: {
        ...prev,
        teslaArc,
        projectiles: [],
        ripples: [],
        lastTeslaRegenMs: regen ? nowMs : prev.lastTeslaRegenMs,
        lastTeslaHapticMs: hapticLight ? nowMs : prev.lastTeslaHapticMs,
      },
      hapticLight,
    };
  }

  let { shotSpawnAccum, nextId, impactCount } = prev;
  let hapticLight = false;
  const projectiles: DirectShotProjectile[] = [];
  const ripples: DirectShotRipple[] = [];

  shotSpawnAccum += dtSec * DIRECT_SHOTS_SPEC.baseShotsPerSec;
  while (shotSpawnAccum >= 1 && prev.projectiles.length + projectiles.length < DIRECT_SHOTS_SPEC.maxConcurrent) {
    shotSpawnAccum -= 1;
    const spread = (rng() * 2 - 1) * DIRECT_SHOTS_SPEC.launchSpreadPx;
    const startX = coreX + spread;
    const startY = coreY - orbSize * 0.25;
    projectiles.push({
      id: ++nextId,
      startX,
      startY,
      targetX: athleteX,
      targetY: athleteY,
      controlX: (startX + athleteX) / 2 + spread * 1.4,
      controlY: (startY + athleteY) / 2,
      t: 0,
      duration: DIRECT_SHOTS_SPEC.flightDurationSec,
      size: DIRECT_SHOTS_SPEC.boltHeadSizePx,
    });
  }

  for (const shot of prev.projectiles) {
    const nextT = shot.t + dtSec / shot.duration;
    if (nextT >= 1) {
      impactCount += 1;
      if (impactCount % DIRECT_SHOTS_SPEC.hapticEveryN === 0) hapticLight = true;
      ripples.push({ id: ++nextId, x: athleteX, y: athleteY, t: 0, maxRadius: DIRECT_SHOTS_SPEC.impactRippleMaxRadiusPx });
    } else {
      projectiles.push({ ...shot, t: nextT, targetX: athleteX, targetY: athleteY });
    }
  }

  for (const ripple of prev.ripples) {
    const nextT = ripple.t + dtSec / 0.26;
    if (nextT < 1) ripples.push({ ...ripple, t: nextT, x: athleteX, y: athleteY });
  }

  return {
    state: { ...prev, teslaArc: null, shotSpawnAccum, nextId, impactCount, projectiles, ripples },
    hapticLight,
  };
}
