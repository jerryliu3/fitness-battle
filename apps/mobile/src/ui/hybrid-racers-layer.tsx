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

/** 16 frames / 0.71s running stride cycle ≈ 44 ms (~23 fps) for fluid motion. */
const STRIDE_TICK_CLOSE_MS = 44;
/** Slightly brisker sprint cadence (~28 fps) while an overtake replay is playing. */
const STRIDE_TICK_REPLAY_MS = 36;
/** Lighter cadence (~15 fps) near the minZoom threshold where figures are small. */
const STRIDE_TICK_FAR_MS = 66;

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
  /** True when zoomed in close (`cameraZoom >= 16.3`) for full ~23 fps stride cadence. */
  closeUp?: boolean;
  reduced: boolean;
  replayActive: boolean;
}

/**
 * Isolated native Mapbox `<Models>` + `<ModelLayer>` racer layer.
 * - Owns the 16-frame stride ticker locally so `CourseMap` and its markers/gestures
 *   never re-render while legs and arms pump smoothly in Metal.
 * - Uses `modelType: "location-indicator"` + `modelOpacity: 1` so racers stay 100%
 *   opaque (never hit by Mapbox Standard's translucent 3D building fade).
 * - Adds 180° heading offset so glTF `+Z` forward aligns with Mapbox North (`0°`).
 * - Only registers the preset `.glb` packs actually used by the active field.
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

  const tickMs = replayActive
    ? STRIDE_TICK_REPLAY_MS
    : closeUp
      ? STRIDE_TICK_CLOSE_MS
      : STRIDE_TICK_FAR_MS;
  const [strideTick, setStrideTick] = useState(0);
  useEffect(() => {
    if (!active || !visible || reduced) return;
    const id = setInterval(() => {
      setStrideTick((f) => (f + 1) % HYBRID_RACER_STRIDE_FRAMES);
    }, tickMs);
    return () => clearInterval(id);
  }, [active, visible, reduced, tickMs]);

  const customUris = getCustomRacerGlbUris(userId);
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
          ? (index * 5 + 2) % HYBRID_RACER_STRIDE_FRAMES
          : (strideTick + index * 5) % HYBRID_RACER_STRIDE_FRAMES;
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
            // Baked glTF faces +Z (South in Mapbox); +180° aligns with forward route heading.
            bearing: (courseForwardHeading(course, lane.metres) + 180) % 360,
          },
          geometry: {
            type: "Point" as const,
            coordinates: lane.coordinate,
          },
        };
      }),
    }),
    [callouts, course, customUris, reduced, strideTick],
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
            modelOpacity: 1 as never,
            modelType: "location-indicator" as never,
            modelCastShadows: true as never,
          }}
        />
      </ShapeSource>
    </>
  );
});
