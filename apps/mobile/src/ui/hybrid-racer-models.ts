/**
 * Pre-baked standing & mid-stride `.glb` presets for native Mapbox `<Models>` + `<ModelLayer>`.
 * Regenerate via `npx -y tsx scripts/bake-default-racers.ts`.
 *
 * Uses static per-pose models (zero high-frequency GeoJSON re-tiling jitter) —
 * standing pose when stationary, dynamic mid-stride pose while moving.
 */
export const HYBRID_RACER_PRESET_COUNT = 4;

export const DEFAULT_RACER_MODELS: Record<string, number> = {
  racer0_stand: require("../../assets/racers/racer0_stand.glb"),
  racer0_run: require("../../assets/racers/racer0_run.glb"),
  racer1_stand: require("../../assets/racers/racer1_stand.glb"),
  racer1_run: require("../../assets/racers/racer1_run.glb"),
  racer2_stand: require("../../assets/racers/racer2_stand.glb"),
  racer2_run: require("../../assets/racers/racer2_run.glb"),
  racer3_stand: require("../../assets/racers/racer3_stand.glb"),
  racer3_run: require("../../assets/racers/racer3_run.glb"),
};

export function defaultRacerModelIdForIndex(index: number, moving = false): string {
  const preset =
    ((Math.floor(index) % HYBRID_RACER_PRESET_COUNT) + HYBRID_RACER_PRESET_COUNT) %
    HYBRID_RACER_PRESET_COUNT;
  return `racer${preset}_${moving ? "run" : "stand"}`;
}
