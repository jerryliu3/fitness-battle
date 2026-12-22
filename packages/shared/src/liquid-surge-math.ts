/**
 * Overtaek — Dependency-Free Math Engine for Lead the Turn + Liquid Surge
 * Ported directly from Liquid-Surge-Lead-the-Turn.html for React Native / Mapbox / Skia.
 */

import { LEAD_THE_TURN_CAMERA, LIQUID_SURGE_CONFIG, MOTION_PACING } from './camera-and-surge-config';

export function clamp(x: number, minVal: number, maxVal: number): number {
  return Math.max(minVal, Math.min(maxVal, x));
}

export function smoothstep(x: number): number {
  const t = clamp(x, 0, 1);
  return t * t * (3 - 2 * t);
}

/**
 * Symmetric ease-in / ease-out curve (w = 0.10) from the finalized prototype.
 * Ensures smooth acceleration from rest and a gentle glide into arrival.
 */
export function easeMotionProgress(clock: number, enabled = true, w: number = MOTION_PACING.easeWindow): number {
  const t = clamp(clock, 0, 1);
  if (!enabled) return t;
  const num =
    t < w
      ? (t * t) / (2 * w)
      : t > 1 - w
        ? 1 - w - ((1 - t) * (1 - t)) / (2 * w)
        : t - w / 2;
  return num / (1 - w);
}

/**
 * Binary-search inverse of easeMotionProgress so resuming from any scrubbed/paused progress
 * preserves exact velocity continuity.
 */
export function invertMotionProgress(progress: number, enabled = true): number {
  if (!enabled || progress <= 0 || progress >= 1) return clamp(progress, 0, 1);
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) / 2;
    if (easeMotionProgress(mid, true) < progress) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

/**
 * Computes the continuous 0..1 `power` envelope while holding/playing.
 * Ramps in over 650ms and rolls off cleanly during the final 10.5% before arrival.
 */
export function computeActivePower(params: {
  elapsedSinceHoldStartMs: number;
  fromPower: number;
  clock: number;
}): number {
  const rampIn =
    params.fromPower +
    (1 - params.fromPower) * smoothstep(params.elapsedSinceHoldStartMs / LEAD_THE_TURN_CAMERA.rampInMs);
  const arrivalRollOff = smoothstep((1 - params.clock) / LEAD_THE_TURN_CAMERA.arrivalPowerRollOffWindow);
  return clamp(rampIn * arrivalRollOff, 0, 1);
}

/**
 * Computes the 380ms settle decay back to 0 when the user releases or pauses.
 * Guarantees zero idle shimmer or wake swell once settled.
 */
export function computeSettlePower(prevPower: number, elapsedSinceStopMs: number): number {
  const p = prevPower * (1 - smoothstep(elapsedSinceStopMs / LEAD_THE_TURN_CAMERA.settleOutMs));
  return p <= LIQUID_SURGE_CONFIG.zeroIdleEpsilon ? 0 : p;
}

export interface LeadTheTurnCameraOutput {
  pitchDeg: number;
  zoomMultiplier: number;
  bearingOffsetDeg: number;
  anchorYRatio: number;
}

/**
 * Computes the Lead the Turn 3D Mapbox camera deltas for the current frame.
 * `upcomingTurnAngleDeg` is the signed angle difference (degrees) between North (or current track)
 * and the look-ahead vector ~240m down the route.
 */
export function computeLeadTheTurnCamera(params: {
  power: number;
  upcomingTurnAngleDeg: number;
  isWideOverview?: boolean;
}): LeadTheTurnCameraOutput {
  const blend = params.isWideOverview ? 0 : clamp(params.power, 0, 1);
  return {
    pitchDeg: LEAD_THE_TURN_CAMERA.restPitchDeg + LEAD_THE_TURN_CAMERA.boostPitchDeltaDeg * blend,
    zoomMultiplier: 1 + LEAD_THE_TURN_CAMERA.boostZoomFactor * blend,
    bearingOffsetDeg: params.upcomingTurnAngleDeg * LEAD_THE_TURN_CAMERA.turnLeadFactor * blend,
    anchorYRatio:
      LEAD_THE_TURN_CAMERA.restAnchorYRatio + LEAD_THE_TURN_CAMERA.boostAnchorYDeltaRatio * blend,
  };
}

export interface WakeSegmentStyle {
  bloomWidthPx: number;
  bloomAlpha: number;
  bodyWidthPx: number;
  bodyAlpha: number;
  coreWidthPx: number;
  coreAlpha: number;
}

/**
 * Computes tapered Liquid Surge styling at normalized wake position `u` (0 = tail, 1 = runner).
 * Returns null when idle (`power <= zeroIdleEpsilon`).
 */
export function evaluateLiquidSurgeSegment(params: {
  u: number;
  power: number;
  flowPhase: number;
  overtakePulse?: number;
}): WakeSegmentStyle | null {
  if (params.power <= LIQUID_SURGE_CONFIG.zeroIdleEpsilon) return null;
  const u = clamp(params.u, 0, 1);
  const boost = Math.min(1.35, params.power * (1 + (params.overtakePulse ?? 0) * LIQUID_SURGE_CONFIG.overtakeSwellBoost));
  const bloomTaper = Math.pow(u, LIQUID_SURGE_CONFIG.bloomTaperExponent);
  const bodyTaper = Math.pow(u, LIQUID_SURGE_CONFIG.bodyTaperExponent);

  let coreWidthPx = 0;
  let coreAlpha = 0;
  if (u >= LIQUID_SURGE_CONFIG.coreStartU) {
    const localU = (u - LIQUID_SURGE_CONFIG.coreStartU) / (1 - LIQUID_SURGE_CONFIG.coreStartU);
    const coreTaper = Math.pow(localU, 1.4);
    const wave = Math.pow(
      Math.max(0, Math.sin(u * LIQUID_SURGE_CONFIG.flowWaveFrequency - params.flowPhase * LIQUID_SURGE_CONFIG.flowWaveSpeed)),
      3
    );
    coreWidthPx = (1.2 + 4.8 * coreTaper + 1.8 * wave * coreTaper) * Math.min(1.2, boost);
    coreAlpha = Math.min(0.96, (0.14 + 0.72 * coreTaper + 0.30 * wave * coreTaper) * Math.min(1, boost));
  }

  return {
    bloomWidthPx: LIQUID_SURGE_CONFIG.baseRibbonWidthPx + LIQUID_SURGE_CONFIG.outerBloomExtraWidthPx * bloomTaper * boost,
    bloomAlpha: (0.03 + 0.34 * bloomTaper) * boost,
    bodyWidthPx: LIQUID_SURGE_CONFIG.baseRibbonWidthPx + LIQUID_SURGE_CONFIG.moltenBodyExtraWidthPx * bodyTaper * boost,
    bodyAlpha: (0.25 + 0.75 * bodyTaper) * Math.min(1, boost),
    coreWidthPx,
    coreAlpha,
  };
}

/**
 * Perspective-flattened molten ground cushion radii directly beneath the avatar on the road plane.
 */
export function evaluateGroundCushion(params: {
  power: number;
  pitchDeg: number;
  flowPhase: number;
  overtakePulse?: number;
}): { rx: number; ry: number; opacity: number } | null {
  if (params.power <= LIQUID_SURGE_CONFIG.zeroIdleEpsilon) return null;
  const boost = Math.min(1.35, params.power * (1 + (params.overtakePulse ?? 0) * LIQUID_SURGE_CONFIG.overtakeSwellBoost));
  const ryRatio = Math.max(
    LIQUID_SURGE_CONFIG.groundCushionMinYScale,
    Math.cos((params.pitchDeg * Math.PI) / 180)
  );
  const breath = 1 + 0.055 * Math.sin(params.flowPhase * 5.4);
  const rx = (LIQUID_SURGE_CONFIG.groundCushionBaseRadiusPx + LIQUID_SURGE_CONFIG.groundCushionBoostRadiusPx * boost) * breath;
  return {
    rx,
    ry: rx * ryRatio,
    opacity: Math.min(1, boost),
  };
}
