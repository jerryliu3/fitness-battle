import { stripWebProductPrefix } from "./product-routes";
import { shellTabFromPath, type ShellTabId } from "./shell";

/**
 * Platform-agnostic telemetry contract shared by web and mobile.
 * Plain TypeScript only — no React, DOM, Next, or Expo imports.
 */

export type TelemetryEnvironment = "development" | "preview" | "production";

export type TelemetryTrackerProvider =
  | "strava"
  | "garmin"
  | "whoop"
  | "oura"
  | "apple_health"
  | "health_connect";

export interface TelemetryEventMap {
  /** Fired once per cold start when the native launch cover opens (mobile). */
  app_launch_completed: {
    cover_opened_ms: number;
    root_mounted_ms?: number;
    fonts_ready_ms?: number;
    auth_ready_ms?: number;
    account_cache_hit?: boolean;
    gate_first_ready_ms?: number;
    home_laid_out_ms?: number;
    /** Latest boot `useBootLoading` pending mark, if any (ms from JS init). */
    boot_request_max_pending_ms?: number;
    stage_count?: number;
    /** Comma-separated subset of known stage keys present in the trace. */
    recorded_stages?: string;
    platform?: "ios" | "android" | "web";
  };
  screen_viewed: {
    screen: string;
    tab?: ShellTabId | null;
    previous_screen?: string | null;
    duration_ms?: number;
  };
  cta_clicked: {
    id: string;
    screen: string;
    label?: string;
  };
  onboarding_step_completed: {
    step: string;
    step_index?: number;
  };
  battle_joined: {
    battle_id?: string;
    source?: string;
  };
  tracker_connect_started: {
    provider: TelemetryTrackerProvider;
    surface: string;
  };
  tracker_connect_completed: {
    provider: TelemetryTrackerProvider;
    surface: string;
    stub?: boolean;
  };
  tracker_sync_failed: {
    provider: TelemetryTrackerProvider;
    reason?: string;
    status?: number;
  };
  workout_logged: {
    sport?: string;
    source?: string;
  };
  onboarding_screen_0_viewed: Record<string, never>;
  onboarding_screen_0_cta_tapped: {
    displayed_city: string;
    sport: string;
  };
  onboarding_screen_1_viewed: Record<string, never>;
  globe_manual_dragged: {
    screen: string;
  };
  globe_pin_tapped: {
    city: string;
    sport: string;
  };
  sport_card_selected: {
    city: string;
    sport: string;
    selected?: boolean;
    selected_count?: number;
  };
}

export type TelemetryEventName = keyof TelemetryEventMap;

export interface NormalizedTelemetryScreen {
  screen: string;
  tab: ShellTabId | null;
}

/**
 * Normalizes a Next.js or Expo Router pathname into a canonical product screen
 * (stripping `/app` prefix, query strings, hashes, and trailing slashes).
 */
export function normalizeTelemetryScreen(
  pathname: string | null | undefined,
): NormalizedTelemetryScreen {
  if (!pathname) return { screen: "/", tab: null };
  const withoutQuery = pathname.split("?")[0]?.split("#")[0] ?? "/";
  const stripped = stripWebProductPrefix(withoutQuery);
  const normalized =
    stripped.length > 1 && stripped.endsWith("/")
      ? stripped.slice(0, -1)
      : stripped || "/";
  const tab = shellTabFromPath(normalized);
  return {
    screen: normalized,
    tab: tab?.id ?? null,
  };
}

const IGNORED_ERROR_PATTERNS = [
  /aborterror/i,
  /the operation was aborted/i,
  /cancelled/i,
  /resizeobserver loop/i,
  /network request failed/i,
  /failed to fetch/i,
  /load failed/i,
  /non-error promise rejection/i,
  // @rnmapbox/maps: native calls can lose the view while navigating away from a map.
  /could not find view with tag/i,
  /view_not_found/i,
];

/** Minimal Sentry event shape for platform-specific beforeSend hooks. */
export type TelemetryBeforeSendEvent = {
  message?: string;
  exception?: {
    values?: Array<{
      type?: string;
      value?: string;
      mechanism?: { type?: string };
    }>;
  };
  contexts?: {
    device?: { simulator?: boolean; model_id?: string };
    app?: { build_type?: string };
  };
};

function isAppHangTelemetryEvent(event: TelemetryBeforeSendEvent): boolean {
  const values = event.exception?.values ?? [];
  for (const entry of values) {
    if (entry.mechanism?.type === "AppHang") return true;
    if (entry.type && /app hang/i.test(entry.type)) return true;
    if (entry.value && /app hang/i.test(entry.value)) return true;
  }
  if (event.message && /app hang/i.test(event.message)) return true;
  return false;
}

function isSimulatorTelemetryEvent(event: TelemetryBeforeSendEvent): boolean {
  const device = event.contexts?.device;
  const app = event.contexts?.app;
  return (
    device?.simulator === true ||
    device?.model_id === "simulator" ||
    app?.build_type === "simulator"
  );
}

/** Drop iOS simulator app-hang watchdog noise; keep hangs from physical devices. */
export function shouldDropSimulatorAppHangTelemetryEvent(
  event: TelemetryBeforeSendEvent,
): boolean {
  return isAppHangTelemetryEvent(event) && isSimulatorTelemetryEvent(event);
}

/**
 * Filters expected transient/offline/browser-noise errors so free-tier
 * crash quotas are reserved for actionable bugs.
 */
export function shouldDropTelemetryErrorMessage(
  message: string | null | undefined,
): boolean {
  if (!message) return false;
  return IGNORED_ERROR_PATTERNS.some((pattern) => pattern.test(message));
}

export function resolveTelemetryEnvironment(options: {
  isDev: boolean;
  explicitEnv?: string | null;
  useDemoData?: boolean;
}): {
  environment: TelemetryEnvironment;
  enabled: boolean;
} {
  const raw = options.explicitEnv?.trim().toLowerCase();
  const environment: TelemetryEnvironment =
    raw === "production" || raw === "preview" || raw === "development"
      ? raw
      : options.isDev
        ? "development"
        : "production";

  // Keep local dev and demo-data sessions out of production telemetry quotas.
  const enabled = environment !== "development" && !options.useDemoData;
  return { environment, enabled };
}

const BLOCKED_PROPERTY_KEYS = new Set([
  "email",
  "password",
  "token",
  "access_token",
  "refresh_token",
  "secret",
  "heart_rate",
  "hrv",
  "weight",
  "calories",
  "distance_meters",
  "gps",
  "polyline",
  "lat",
  "lng",
]);

/**
 * Removes PII, auth secrets, and raw biometric/HealthKit fields from event
 * properties before sending to third-party telemetry providers.
 */
export function sanitizeTelemetryProperties<
  T extends Record<string, unknown>,
>(props: T): Partial<T> {
  const clean: Partial<T> = {};
  for (const [key, value] of Object.entries(props)) {
    if (BLOCKED_PROPERTY_KEYS.has(key.toLowerCase())) continue;
    if (value !== undefined) {
      clean[key as keyof T] = value as T[keyof T];
    }
  }
  return clean;
}
