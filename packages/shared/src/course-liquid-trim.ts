/** Normalized line-trim for the gold surge ribbon (route start → athlete). */
export function courseLiquidPaintedTrim(tip: number): readonly [number, number] {
  const t = Math.max(0, Math.min(1, tip));
  return [0, t];
}

/**
 * Normalized line-trim for bloom/body/core wake layers behind the athlete.
 * `wakeReachFraction` is wake length in metres ÷ course length (see `LIQUID_SURGE_CONFIG.wakeLengthMeters`).
 */
export function courseLiquidWakeTrim(
  tip: number,
  returning: boolean,
  wakeReachFraction: number,
): readonly [number, number] {
  const t = Math.max(0, Math.min(1, tip));
  const reach = Math.max(0, wakeReachFraction);
  if (returning) return [t, Math.min(1, t + reach)];
  return [Math.max(0, t - reach), t];
}