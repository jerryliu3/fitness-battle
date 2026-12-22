/**
 * Overtaek — Finalized Motion Configuration
 * Camera: Lead the Turn
 * Route & Avatar VFX: Liquid Surge (Zero cross-screen particles, zero idle shimmer)
 */

export const LEAD_THE_TURN_CAMERA = {
  /** Resting follow pitch in degrees (when stopped/paused) */
  restPitchDeg: 34,
  /** Additional pitch blended in while actively fueling -> 50 deg peak */
  boostPitchDeltaDeg: 16,
  /** Multiplicative zoom push while actively fueling (+9% closer) */
  boostZoomFactor: 0.09,
  /** Fraction of upcoming road bearing to rotate camera yaw toward (0.62 = 62% turn anticipation) */
  turnLeadFactor: 0.62,
  /** Distance ahead vs behind (in meters) used to compute the upcoming turn tangent */
  lookAheadMeters: 240,
  lookBehindMeters: 60,
  /** Screen-space vertical anchor offset ratio shifting runner slightly lower to open the road ahead */
  restAnchorYRatio: 0.525,
  boostAnchorYDeltaRatio: 0.043,
  /** Smooth power ramp timings (ms) */
  rampInMs: 650,
  settleOutMs: 380,
  /** Soft power roll-off window near completion (fraction of total clock) */
  arrivalPowerRollOffWindow: 0.105,
} as const;

export const MOTION_PACING = {
  /** Smooth start/stop easing window (10% ease-in, 10% ease-out) */
  easeWindow: 0.10,
  /** Logarithmic hold duration clamp so short runs feel crisp and long runs never drag */
  minDrainDurationSec: 2.2,
  maxDrainDurationSec: 4.4,
  logScaleFactor: 0.95,
  logEnergyDivisor: 140,
  /** Speed presets for the playback speed toggle */
  playbackRates: [1, 0.5, 2] as const,
} as const;

export function computeDrainDurationSec(totalEnergy: number): number {
  const safe = Math.max(10, totalEnergy);
  const raw =
    MOTION_PACING.minDrainDurationSec +
    MOTION_PACING.logScaleFactor * Math.log(1 + safe / MOTION_PACING.logEnergyDivisor);
  return Math.min(MOTION_PACING.maxDrainDurationSec, Math.max(MOTION_PACING.minDrainDurationSec, raw));
}

export const LIQUID_SURGE_CONFIG = {
  /** Strict zero-idle threshold: below this power value, skip all surge rendering */
  zeroIdleEpsilon: 0.002,
  /** Resting filled ribbon stroke width (px / Mapbox line-width) */
  baseRibbonWidthPx: 7,
  /** Trailing length of the tapered wake behind the runner (meters on real Mapbox route) */
  wakeLengthMeters: 160,
  /** Number of discrete taper buckets for native Mapbox LineLayer / Skia path */
  taperSegments: 24,
  /** Peak wake swell widths at power === 1 (base 7px -> ~19.2px molten body, ~27px bloom) */
  outerBloomExtraWidthPx: 20,
  moltenBodyExtraWidthPx: 12.2,
  coreMaxWidthPx: 6.0,
  /** Nonlinear taper exponent (0 at tail -> 1 at avatar) */
  bloomTaperExponent: 1.55,
  bodyTaperExponent: 1.5,
  coreStartU: 0.22,
  /** Subtle forward-gliding internal liquid shimmer frequency (rad/sec) */
  flowWaveFrequency: 9.0,
  flowWaveSpeed: 7.2,
  /** Perspective-flattened molten ground cushion under avatar */
  groundCushionBaseRadiusPx: 16,
  groundCushionBoostRadiusPx: 15,
  groundCushionMinYScale: 0.36,
  /** Avatar lift & cushion halo at power === 1 */
  avatarBoostScale: 1.10,
  avatarBoostLiftCqw: -1.3,
  /** Overtake subtle swell accent */
  overtakeSwellBoost: 0.35,
  overtakePulseDecayPerSec: 2.2,
} as const;

export const HAPTIC_PRESETS = {
  holdStart: 'impact_medium',
  /** Soft continuous Core Haptics rumble (or subtle 140ms light tick fallback) while power > 0.2 */
  continuousSurgeSharpness: 0.22,
  continuousSurgeIntensityMin: 0.18,
  continuousSurgeIntensityMax: 0.48,
  mileMilestoneTick: 'impact_light',
  overtakeThump: 'impact_heavy',
  arrivalSuccess: 'notification_success',
} as const;
