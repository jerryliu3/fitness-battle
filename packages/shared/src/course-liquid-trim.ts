/**
 * Normalized line-trim for the muted scrim on the not-yet-run portion of the route.
 * Mapbox paints the span between the two offsets with `lineTrimColor` (we set that to the scrim);
 * the full gold `fuel-painted` line shows through everywhere else.
 */
export function courseLiquidScrimTrim(tip: number, returning: boolean): readonly [number, number] {
  const t = Math.max(0, Math.min(1, tip));
  return returning ? [0, t] : [t, 1];
}

/** @deprecated Use {@link courseLiquidScrimTrim}; kept for call-site churn. */
export const courseLiquidPaintedTrim = courseLiquidScrimTrim;

/**
 * Normalized line-trim for bloom/body/core wake layers behind the athlete.
 * Applied via `lineTrimColor` on native clock, or `lineGradient` in JS when the bridge drives frames.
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