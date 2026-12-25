/**
 * Pre-baked 3D `.glb` racer presets for native Mapbox `<Models>` + `<ModelLayer>`.
 * Regenerate via `pnpm --filter @fitness-battle/pursuit test -- src/racer/bake-glb.test.ts`
 * or `node --import tsx scripts/bake-default-racers.mjs`.
 *
 * Runtime custom user recipes can additionally be registered via `file://` URIs
 * from `racer-glb-cache.ts`.
 */
export const DEFAULT_RACER_MODEL_IDS = [
  "racer0",
  "racer1",
  "racer2",
  "racer3",
  "racer4",
  "racer5",
] as const;

export type DefaultRacerModelId = (typeof DEFAULT_RACER_MODEL_IDS)[number];

export const DEFAULT_RACER_MODELS: Record<DefaultRacerModelId, number> = {
  racer0: require("../../assets/racers/racer0.glb"),
  racer1: require("../../assets/racers/racer1.glb"),
  racer2: require("../../assets/racers/racer2.glb"),
  racer3: require("../../assets/racers/racer3.glb"),
  racer4: require("../../assets/racers/racer4.glb"),
  racer5: require("../../assets/racers/racer5.glb"),
};

export function defaultRacerModelIdForIndex(index: number): DefaultRacerModelId {
  return DEFAULT_RACER_MODEL_IDS[Math.abs(Math.floor(index)) % DEFAULT_RACER_MODEL_IDS.length]!;
}
