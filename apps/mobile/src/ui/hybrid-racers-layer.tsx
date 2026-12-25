import { memo, useEffect, useMemo, useState } from "react";
import { ModelLayer, Models, ShapeSource } from "@rnmapbox/maps";
import { courseForwardHeading, type RaceCourse } from "@fitness-battle/shared";
import {
  DEFAULT_RACER_MODELS,
  HYBRID_RACER_STRIDE_FRAMES,
  defaultRacerModelIdForIndex,
} from "./hybrid-racer-models";
import {
  getCustomRacerGlbUris,
  subscribeCustomRacerModels,
} from "../lib/racer-glb-cache";

/** Running stride length in metres (matches `STRIDE * LEG` in shared gait.js). */
const STRIDE_METRES = 1.4;
/** 8 frames / 0.71s running stride cycle ≈ 88 ms per frame (~11.3 Hz). */
const STRIDE_TICK_MS = 88;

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
 * Owns the lightweight stride-frame ticker locally so `CourseMap` and its
 * markers/gestures never re-render while legs and arms pump natively in Metal.
 */
export const HybridRacersLayer = memo(function HybridRacersLayer({
  course,
  callouts,
  userId,
  active,
  visible,
  reduced,
  replayActive,
}: HybridRacersLayerProps) {
  const [customTick, setCustomTick] = useState(0);
  useEffect(() => subscribeCustomRacerModels(() => setCustomTick((t) => t + 1)), []);

  const [strideTick, setStrideTick] = useState(0);
  useEffect(() => {
    if (!active || !visible || reduced || replayActive) return;
    const id = setInterval(() => {
      setStrideTick((f) => (f + 1) % HYBRID_RACER_STRIDE_FRAMES);
    }, STRIDE_TICK_MS);
    return () => clearInterval(id);
  }, [active, visible, reduced, replayActive]);

  const customUris = getCustomRacerGlbUris(userId);
  const models = useMemo<Record<string, string | number>>(() => {
    if (!customUris?.length) return DEFAULT_RACER_MODELS;
    const next: Record<string, string | number> = { ...DEFAULT_RACER_MODELS };
    customUris.forEach((uri, idx) => {
      next[`custom-self-f${idx}`] = uri;
    });
    return next;
  }, [customUris, customTick]);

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
