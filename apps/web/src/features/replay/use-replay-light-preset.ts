"use client";
import { useEffect, useRef, useState } from "react";
import {
  mapboxLightPresetForDate,
  REPLAY_LIGHT_PRESET_DWELL_MS,
  type MapboxLightPreset,
} from "@fitness-battle/shared";

/**
 * Maps historical replay timestamps to Mapbox Standard lighting, updating live while
 * scrubbing and debouncing automated fast playback so skipped days never strobe.
 */
export function useReplayLightPreset({
  active,
  timeMs,
  timeZone,
  scrubbing,
  playing,
}: {
  active: boolean;
  timeMs: number;
  timeZone?: string;
  scrubbing: boolean;
  playing: boolean;
}): MapboxLightPreset | undefined {
  const target: MapboxLightPreset | undefined =
    active && Number.isFinite(timeMs)
      ? mapboxLightPresetForDate(new Date(timeMs), timeZone)
      : undefined;
  const [displayed, setDisplayed] = useState<MapboxLightPreset | undefined>(target);
  const wasActive = useRef(active);

  useEffect(() => {
    const entered = active && !wasActive.current;
    wasActive.current = active;
    if (!active || !target) {
      setDisplayed(undefined);
      return;
    }
    if (entered || scrubbing || !playing) {
      setDisplayed(target);
      return;
    }
    if (target === displayed) return;
    const timer = globalThis.setTimeout(() => setDisplayed(target), REPLAY_LIGHT_PRESET_DWELL_MS);
    return () => globalThis.clearTimeout(timer);
  }, [active, target, scrubbing, playing, displayed]);

  return active ? (displayed ?? target) : undefined;
}
