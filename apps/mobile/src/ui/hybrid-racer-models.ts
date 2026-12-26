import { Image } from "react-native";

/**
 * Pre-baked `.rmesh` morph-target packs (1 calm stand pose + 8 periodic run stride
 * keyframes per preset) for the native Metal `HybridRacersMetalLayer`.
 * Regenerate via `npx -y tsx scripts/bake-default-racers.ts`.
 */
export const HYBRID_RACER_PRESET_COUNT = 4;

export const DEFAULT_RACER_MESHES: Record<string, number> = {
  racer0: require("../../assets/racers/racer0.rmesh"),
  racer1: require("../../assets/racers/racer1.rmesh"),
  racer2: require("../../assets/racers/racer2.rmesh"),
  racer3: require("../../assets/racers/racer3.rmesh"),
};

export function defaultRacerMeshKeyForIndex(index: number): string {
  const preset =
    ((Math.floor(index) % HYBRID_RACER_PRESET_COUNT) + HYBRID_RACER_PRESET_COUNT) %
    HYBRID_RACER_PRESET_COUNT;
  return `racer${preset}`;
}

export function resolveRacerMeshUris(keys: Iterable<string>): Record<string, string> {
  const uris: Record<string, string> = {};
  for (const key of keys) {
    const asset = DEFAULT_RACER_MESHES[key];
    if (asset === undefined) continue;
    const resolved = Image.resolveAssetSource(asset);
    if (resolved?.uri) {
      uris[key] = resolved.uri;
    }
  }
  return uris;
}
