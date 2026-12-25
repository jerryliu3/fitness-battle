import { memo, useEffect, useMemo, useState } from "react";
import { ModelLayer, Models, ShapeSource } from "@rnmapbox/maps";
import { courseForwardHeading, type RaceCourse } from "@fitness-battle/shared";
import {
  DEFAULT_RACER_MODELS,
  HYBRID_RACER_PRESET_COUNT,
  HYBRID_RACER_STRIDE_FRAMES,
  defaultRacerModelIdForIndex,
} from "./hybrid-racer-models";
import {
  getCustomRacerGlbUris,
  subscribeCustomRacerModels,
} from "../lib/racer-glb-cache";

/** Running stride length in metres (matches `STRIDE * LEG` in shared gait.js). */
const STRIDE_METRES = 1.4;
/** 8 frames / 0.71s running stride cycle ≈ 88 ms close up (~11.3 Hz). */
const STRIDE_TICK_CLOSE_MS = 88;
/** Slower cadence (~7.5 Hz) near the minZoom threshold where figures are small. */
const STRIDE_TICK_FAR_MS = 132;

export interface HybridRacerCallout {
  id: string;
  coordinate: [number, number];
  metres: number;
  you?: boolean;
}

export interface HybridRacersLayerProps {
  course: RaceCourse;
  callouts: readonly HybridRacerCallout[];
  userId?: string | null;
  active: boolean;
  /** True when the 3D models are actually on-screen (`!flat && cameraZoom >= 15.6`). */
  visible: boolean;
  /** True when zoomed in close (`cameraZoom >= 16.3`) for full 11.3 Hz stride cadence. */
  closeUp?: boolean;
  reduced: boolean;
  replayActive: boolean;
}

export function strideFrameForDistance(
  metres: number,
  index: number,
  frameCount = HYBRID_RACER_STRIDE_FRAMES,
): number {
  const phase = (((metres / STRIDE_METRES) % 1) + 1) % 1;
  return (Math.floor(phase * frameCount) + index * 3) % frameCount;
}

/**
 * Isolated native Mapbox `<Models>` + `<ModelLayer>` racer layer.
 * - Owns the lightweight stride-frame ticker locally so `CourseMap` and its
 *   markers/gestures never re-render while legs and arms pump natively in Metal.
 * - Only registers the preset `.glb` packs actually used by the current field,
 *   cutting Metal VRAM by 50%+ on small battles.
 * - Adapts stride tick rate to zoom (`88 ms` close up, `132 ms` further out).
 */
export const HybridRacersLayer = memo(function HybridRacersLayer({
  course,
  callouts,
  userId,
  active,
  visible,
  closeUp = true,
  reduced,
  replayActive,
}: HybridRacersLayerProps) {
  const [customTick, setCustomTick] = useState(0);
  useEffect(() => subscribeCustomRacerModels(() => setCustomTick((t) => t + 1)), []);

  const tickMs = closeUp ? STRIDE_TICK_CLOSE_MS : STRIDE_TICK_FAR_MS;
  const [strideTick, setStrideTick] = useState(0);
  useEffect(() => {
    if (!active || !visible || reduced || replayActive) return;
    const id = setInterval(() => {
      setStrideTick((f) => (f + 1) % HYBRID_RACER_STRIDE_FRAMES);
    }, tickMs);
    return () => clearInterval(id);
  }, [active, visible, reduced, replayActive, tickMs]);

  const customUris = getCustomRacerGlbUris(userId);
  // Register only the preset packs referenced by the active field (saves Metal VRAM).
  const presetKey = useMemo(() => {
    const used = new Set<number>();
    callouts.forEach((lane, index) => {
      if (lane.you && customUris?.length) return;
      used.add(
        ((index % HYBRID_RACER_PRESET_COUNT) + HYBRID_RACER_PRESET_COUNT) %
          HYBRID_RACER_PRESET_COUNT,
      );
    });
    return [...used].sort((a, b) => a - b).join(",");
  }, [callouts, customUris]);

  const models = useMemo<Record<string, string | number>>(() => {
    const next: Record<string, string | number> = {};
    if (presetKey) {
      for (const part of presetKey.split(",")) {
        const preset = Number(part);
        for (let f = 0; f < HYBRID_RACER_STRIDE_FRAMES; f++) {
          const id = `racer${preset}_f${f}`;
          const asset = DEFAULT_RACER_MODELS[id];
          if (asset !== undefined) next[id] = asset;
        }
      }
    }
    if (customUris?.length) {
      customUris.forEach((uri, idx) => {
        next[`custom-self-f${idx}`] = uri;
      });
    }
    return next;
  }, [presetKey, customUris, customTick]);

  const geoJson = useMemo(
    () => ({
      type: "FeatureCollection" as const,
      features: callouts.map((lane, index) => {
        const frame = reduced
          ? (index * 3 + 1) % HYBRID_RACER_STRIDE_FRAMES
          : replayActive
            ? strideFrameForDistance(lane.metres, index)
            : (strideTick + index * 3) % HYBRID_RACER_STRIDE_FRAMES;
        const modelId =
          lane.you && customUris?.length
            ? `custom-self-f${frame % customUris.length}`
            : defaultRacerModelIdForIndex(index, frame);
        return {
          type: "Feature" as const,
          id: lane.id,
          properties: {
            id: lane.id,
            modelId,
            bearing: courseForwardHeading(course, lane.metres),
          },
          geometry: {
            type: "Point" as const,
            coordinates: lane.coordinate,
          },
        };
      }),
    }),
    [callouts, course, customUris, reduced, replayActive, strideTick],
  );

  return (
    <>
      <Models models={models} />
      <ShapeSource id="hybrid-racers" shape={geoJson}>
        <ModelLayer
          id="hybrid-racer-models"
          slot="top"
          minZoomLevel={15.6}
          style={{
            modelId: ["get", "modelId"] as never,
            modelRotation: [0, 0, ["get", "bearing"]] as never,
            modelScale: [7, 7, 7] as never,
            modelType: "common-3d" as never,
            modelCastShadows: true as never,
          }}
        />
      </ShapeSource>
    </>
  );
});
