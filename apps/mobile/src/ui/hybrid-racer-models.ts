/**
 * Pre-baked 8-frame running stride `.glb` presets for native Mapbox `<Models>` + `<ModelLayer>`.
 * Regenerate via `npx tsx scripts/bake-default-racers.ts`.
 *
 * Mapbox Maps SDK v11 renders static glTF geometry in Metal; pre-loading 8 evenly spaced
 * stride poses per preset lets `<HybridRacersLayer>` cycle `modelId` at ~11 Hz with O(1)
 * GPU model lookup so legs and arms pump smoothly on iOS/Android.
 */
export const HYBRID_RACER_PRESET_COUNT = 6;
export const HYBRID_RACER_STRIDE_FRAMES = 8;

export const DEFAULT_RACER_MODELS: Record<string, number> = {
  racer0_f0: require("../../assets/racers/racer0_f0.glb"),
  racer0_f1: require("../../assets/racers/racer0_f1.glb"),
  racer0_f2: require("../../assets/racers/racer0_f2.glb"),
  racer0_f3: require("../../assets/racers/racer0_f3.glb"),
  racer0_f4: require("../../assets/racers/racer0_f4.glb"),
  racer0_f5: require("../../assets/racers/racer0_f5.glb"),
  racer0_f6: require("../../assets/racers/racer0_f6.glb"),
  racer0_f7: require("../../assets/racers/racer0_f7.glb"),

  racer1_f0: require("../../assets/racers/racer1_f0.glb"),
  racer1_f1: require("../../assets/racers/racer1_f1.glb"),
  racer1_f2: require("../../assets/racers/racer1_f2.glb"),
  racer1_f3: require("../../assets/racers/racer1_f3.glb"),
  racer1_f4: require("../../assets/racers/racer1_f4.glb"),
  racer1_f5: require("../../assets/racers/racer1_f5.glb"),
  racer1_f6: require("../../assets/racers/racer1_f6.glb"),
  racer1_f7: require("../../assets/racers/racer1_f7.glb"),

  racer2_f0: require("../../assets/racers/racer2_f0.glb"),
  racer2_f1: require("../../assets/racers/racer2_f1.glb"),
  racer2_f2: require("../../assets/racers/racer2_f2.glb"),
  racer2_f3: require("../../assets/racers/racer2_f3.glb"),
  racer2_f4: require("../../assets/racers/racer2_f4.glb"),
  racer2_f5: require("../../assets/racers/racer2_f5.glb"),
  racer2_f6: require("../../assets/racers/racer2_f6.glb"),
  racer2_f7: require("../../assets/racers/racer2_f7.glb"),

  racer3_f0: require("../../assets/racers/racer3_f0.glb"),
  racer3_f1: require("../../assets/racers/racer3_f1.glb"),
  racer3_f2: require("../../assets/racers/racer3_f2.glb"),
  racer3_f3: require("../../assets/racers/racer3_f3.glb"),
  racer3_f4: require("../../assets/racers/racer3_f4.glb"),
  racer3_f5: require("../../assets/racers/racer3_f5.glb"),
  racer3_f6: require("../../assets/racers/racer3_f6.glb"),
  racer3_f7: require("../../assets/racers/racer3_f7.glb"),

  racer4_f0: require("../../assets/racers/racer4_f0.glb"),
  racer4_f1: require("../../assets/racers/racer4_f1.glb"),
  racer4_f2: require("../../assets/racers/racer4_f2.glb"),
  racer4_f3: require("../../assets/racers/racer4_f3.glb"),
  racer4_f4: require("../../assets/racers/racer4_f4.glb"),
  racer4_f5: require("../../assets/racers/racer4_f5.glb"),
  racer4_f6: require("../../assets/racers/racer4_f6.glb"),
  racer4_f7: require("../../assets/racers/racer4_f7.glb"),

  racer5_f0: require("../../assets/racers/racer5_f0.glb"),
  racer5_f1: require("../../assets/racers/racer5_f1.glb"),
  racer5_f2: require("../../assets/racers/racer5_f2.glb"),
  racer5_f3: require("../../assets/racers/racer5_f3.glb"),
  racer5_f4: require("../../assets/racers/racer5_f4.glb"),
  racer5_f5: require("../../assets/racers/racer5_f5.glb"),
  racer5_f6: require("../../assets/racers/racer5_f6.glb"),
  racer5_f7: require("../../assets/racers/racer5_f7.glb"),
};

export function defaultRacerModelIdForIndex(index: number, frame = 0): string {
  const preset = ((Math.floor(index) % HYBRID_RACER_PRESET_COUNT) + HYBRID_RACER_PRESET_COUNT) % HYBRID_RACER_PRESET_COUNT;
  const step = ((Math.floor(frame) % HYBRID_RACER_STRIDE_FRAMES) + HYBRID_RACER_STRIDE_FRAMES) % HYBRID_RACER_STRIDE_FRAMES;
  return `racer${preset}_f${step}`;
}
