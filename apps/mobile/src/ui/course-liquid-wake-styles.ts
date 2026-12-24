/**
 * Style contract for molten wake layers when sync replay uses the native fuel clock.
 * Native `trimFuelTrail` must be the only driver of wake trim on device; JS gradients fight the GL marker.
 */
export type WakeTrimTuple = readonly [number, number];

export function courseLiquidWakeLayerFields(nativeClock: boolean, wakeTrim: WakeTrimTuple) {
  return {
    lineTrimOffset: nativeClock ? undefined : wakeTrim,
    /** Gradients re-sync from React `tip` every render and desync from the native marker when `nativeClock` is on. */
    useLineGradient: !nativeClock,
  } as const;
}

export function courseLiquidPaintedTrimField(nativeClock: boolean, paintedTrim: WakeTrimTuple) {
  return nativeClock ? undefined : paintedTrim;
}