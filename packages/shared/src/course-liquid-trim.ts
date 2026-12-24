/**
 * Normalized line-trim for the gold surge ribbon.
 * Mapbox paints the span between the two offsets with `lineTrimColor` (default transparent);
 * `lineColor` shows on the remainder — completed route for forward sync is start → athlete.
 */
export function courseLiquidPaintedTrim(tip: number, returning: boolean): readonly [number, number] {
  const t = Math.max(0, Math.min(1, tip));
  return returning ? [0, t] : [t, 1];
}

/**
 * Normalized line-trim for bloom/body/core wake layers behind the athlete.
 * On native replay clock, applied via `lineTrimColor` + native `trimFuelTrail`; otherwise `lineGradient` in JS.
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