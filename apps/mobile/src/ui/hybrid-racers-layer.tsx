import { courseForwardHeading, type RaceCourse } from "@fitness-battle/shared";
import {
  defaultRacerMeshKeyForIndex,
  resolveRacerMeshUris,
} from "./hybrid-racer-models";

export interface HybridRacerCallout {
  id: string;
  coordinate: [number, number];
  metres: number;
  you?: boolean;
}

export interface HybridRacersNativePayload extends Record<string, unknown> {
  visible: boolean;
  minZoom: number;
  scale: number;
  lightPreset: string;
  meshes: Record<string, string>;
  racers: Array<{
    id: string;
    meshKey: string;
    lon: number;
    lat: number;
    metres: number;
    bearing: number;
    selected: boolean;
  }>;
}

export const HYBRID_RACER_MIN_ZOOM = 15.6;
export const HYBRID_RACER_SCALE = 2.4;

/**
 * Builds the `hybridRacers` prop payload consumed by the native iOS Metal
 * `HybridRacersMetalLayer` (`CustomLayerHost`), synced to `ReplayFollowCamera`'s
 * `CADisplayLink` for 120 Hz zero-jitter motion, distance-driven stride morphing
 * during both playback and scrubbing, and calm standing when stationary.
 */
export function buildHybridRacersPayload({
  course,
  callouts,
  selectedId,
  lightPreset,
  visible,
  scale = HYBRID_RACER_SCALE,
  minZoom = HYBRID_RACER_MIN_ZOOM,
}: {
  course: RaceCourse;
  callouts: readonly HybridRacerCallout[];
  selectedId?: string | null;
  lightPreset: string;
  visible: boolean;
  scale?: number;
  minZoom?: number;
}): HybridRacersNativePayload {
  const usedKeys = new Set<string>();
  const racers = callouts.map((lane, index) => {
    const meshKey = defaultRacerMeshKeyForIndex(index);
    usedKeys.add(meshKey);
    return {
      id: lane.id,
      meshKey,
      lon: lane.coordinate[0],
      lat: lane.coordinate[1],
      metres: lane.metres,
      bearing: courseForwardHeading(course, lane.metres),
      selected: lane.id === selectedId,
    };
  });

  return {
    visible,
    minZoom,
    scale,
    lightPreset,
    meshes: resolveRacerMeshUris(usedKeys),
    racers,
  };
}
