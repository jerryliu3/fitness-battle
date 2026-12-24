/**
 * Style contract for molten wake layers when sync replay uses the native fuel clock.
 * Native `trimFuelTrail` must be the only driver of wake trim on device; JS gradients fight the GL marker.
 */
export type WakeTrimTuple = [number, number];

export function courseLiquidWakeLayerFields(nativeClock: boolean, wakeTrim: WakeTrimTuple) {
  const trim: [number, number] = [wakeTrim[0], wakeTrim[1]];
  return {
    lineTrimOffset: nativeClock ? undefined : trim,
    /** Gradients re-sync from React `tip` every render and desync from the native marker when `nativeClock` is on. */
    useLineGradient: !nativeClock,
  } as const;
}

export function courseLiquidPaintedTrimField(nativeClock: boolean, paintedTrim: WakeTrimTuple) {
  return nativeClock ? undefined : [paintedTrim[0], paintedTrim[1]] as [number, number];
}