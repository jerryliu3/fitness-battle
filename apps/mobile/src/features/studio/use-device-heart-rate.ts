import { startOfZonedDay } from "@fitness-battle/shared";
import { useEffect, useMemo, useState } from "react";
import { Platform } from "react-native";
import { readDeviceHeartRate, type DeviceHeartRateSample } from "../../lib/device-heart-rate";

const EMPTY: readonly DeviceHeartRateSample[] = [];

export function useDeviceHeartRate(enabled: boolean, now: Date, zone: string, userId?: string) {
  const supported = Platform.OS === "ios" || Platform.OS === "android";
  const active = enabled && supported;
  const start = useMemo(() => active ? startOfZonedDay(now, zone).toISOString() : "", [active, now, zone]);
  const scope = JSON.stringify([userId, start, zone]);
  const [result, setResult] = useState<{ scope: string; samples: readonly DeviceHeartRateSample[] }>();
  useEffect(() => {
    if (!active) {
      setResult(undefined);
      return;
    }
    let cancelled = false;
    let running = false;
    const refresh = async () => {
      if (running) return;
      running = true;
      let samples: readonly DeviceHeartRateSample[] = EMPTY;
      try {
        samples = await readDeviceHeartRate(start, new Date().toISOString());
      } catch {
        // A missing health store or a revoked grant leaves the dial on its existing data.
      } finally {
        if (!cancelled) {
          setResult({ scope, samples });
        }
        running = false;
      }
    };
    void refresh();
    const timer = setInterval(() => { void refresh(); }, 5 * 60_000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [active, scope, start]);

  return active && result?.scope === scope ? result.samples : EMPTY;
}
