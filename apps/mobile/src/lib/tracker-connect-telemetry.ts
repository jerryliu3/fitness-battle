import type { TelemetryTrackerProvider } from "@fitness-battle/shared";
import {
  trackProductEvent,
  telemetryTrackerProvider,
} from "./product-telemetry";
import {
  type CloudConnectResult,
  type CloudOAuthProvider,
  type StartCloudTrackerConnectDeps,
  startCloudTrackerConnect,
} from "./tracker-connect";

export async function connectCloudTrackerWithTelemetry(
  provider: CloudOAuthProvider,
  surface: string,
  deps?: StartCloudTrackerConnectDeps,
): Promise<CloudConnectResult> {
  const telemetryProvider = telemetryTrackerProvider(provider);
  if (telemetryProvider) {
    trackProductEvent("tracker_connect_started", {
      provider: telemetryProvider,
      surface,
    });
  }
  const result = await startCloudTrackerConnect(provider, deps);
  if (telemetryProvider && !result.cancelled) {
    if (
      result.ok &&
      (result.tracker === "connected" ||
        result.tracker === "stub" ||
        result.stub)
    ) {
      trackProductEvent("tracker_connect_completed", {
        provider: telemetryProvider,
        surface,
        stub: Boolean(result.stub || result.tracker === "stub"),
      });
    } else if (!result.ok) {
      trackProductEvent("tracker_sync_failed", {
        provider: telemetryProvider,
        reason: result.tracker ?? "connect",
      });
    }
  }
  return result;
}