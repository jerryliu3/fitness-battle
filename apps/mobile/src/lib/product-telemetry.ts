import {
  resolveTelemetryEnvironment,
  sanitizeTelemetryProperties,
  type TelemetryEventMap,
  type TelemetryEventName,
  type TelemetryTrackerProvider,
} from "@fitness-battle/shared";
import { mobileEnv } from "./env";

function productTelemetryEnabled() {
  const { enabled } = resolveTelemetryEnvironment({
    isDev:
      typeof __DEV__ !== "undefined"
        ? __DEV__
        : process.env.NODE_ENV === "development",
    explicitEnv: mobileEnv.appEnv,
    useDemoData: mobileEnv.useDemoData,
  });
  return enabled && Boolean(mobileEnv.posthogKey);
}

type Capture = <K extends TelemetryEventName>(
  name: K,
  properties: TelemetryEventMap[K],
) => void;

let capture: Capture | null = null;

export function registerMobileProductTelemetry(next: Capture | null) {
  capture = next;
}

export function telemetryTrackerProvider(
  id: string,
): TelemetryTrackerProvider | null {
  if (id === "google_health") return "health_connect";
  switch (id) {
    case "strava":
    case "garmin":
    case "whoop":
    case "oura":
    case "apple_health":
    case "health_connect":
      return id;
    default:
      return null;
  }
}

export function trackProductEvent<K extends TelemetryEventName>(
  name: K,
  properties: TelemetryEventMap[K],
) {
  if (!productTelemetryEnabled() || !capture) return;
  capture(name, sanitizeTelemetryProperties(properties) as TelemetryEventMap[K]);
}