import { mapboxLightPresetForDate, type MapboxLightPreset } from "@fitness-battle/shared";
import { useEffect, useState } from "react";
import * as RN from "react-native";

/** Tracks device-local Mapbox Standard lighting preset across foreground resume and hour boundaries. */
export function useLocalLightPreset(): MapboxLightPreset {
  const [preset, setPreset] = useState<MapboxLightPreset>(() => mapboxLightPresetForDate());

  useEffect(() => {
    const sync = () => {
      const next = mapboxLightPresetForDate();
      setPreset((current) => (current === next ? current : next));
    };
    sync();
    const timer = setInterval(sync, 60_000);
    const appState = "AppState" in RN ? RN.AppState : undefined;
    const sub = appState?.addEventListener?.("change", (next) => {
      if (next === "active") sync();
    });
    return () => {
      clearInterval(timer);
      sub?.remove?.();
    };
  }, []);

  return preset;
}
