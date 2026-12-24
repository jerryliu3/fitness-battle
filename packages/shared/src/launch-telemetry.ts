import type { TelemetryEventMap } from "./telemetry";

/** Known launch stages recorded by mobile `markLaunch`; values are ms from JS init. */
export type LaunchTimingMarks = Readonly<Record<string, number>>;

const STAGE_KEYS = [
  "root-module-initialized",
  "root-mounted",
  "fonts-ready",
  "splash-mounted",
  "auth-ready",
  "account-cache-ready",
  "account-cache-miss",
  "privacy-cache-ready",
  "privacy-remote-ready",
  "gate-first-ready",
  "destination-prepared",
  "strike-finished",
  "fade-started",
  "home-laid-out",
  "cover-opened",
] as const;

function pickMark(marks: LaunchTimingMarks, key: string): number | undefined {
  const value = marks[key];
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

/** Collapse raw launch marks into one PostHog-friendly event payload. */
export function buildAppLaunchCompletedProps(
  marks: LaunchTimingMarks,
): TelemetryEventMap["app_launch_completed"] {
  const cover_opened_ms = pickMark(marks, "cover-opened") ?? 0;
  const hadCacheReady = marks["account-cache-ready"] !== undefined;
  const hadCacheMiss = marks["account-cache-miss"] !== undefined;

  let boot_request_max_pending_ms: number | undefined;
  for (const [key, at] of Object.entries(marks)) {
    if (!key.includes(":pending")) continue;
    if (boot_request_max_pending_ms === undefined || at > boot_request_max_pending_ms) {
      boot_request_max_pending_ms = at;
    }
  }

  return {
    cover_opened_ms,
    root_mounted_ms: pickMark(marks, "root-mounted"),
    fonts_ready_ms: pickMark(marks, "fonts-ready"),
    auth_ready_ms: pickMark(marks, "auth-ready"),
    account_cache_hit:
      hadCacheReady ? true : hadCacheMiss ? false : undefined,
    gate_first_ready_ms: pickMark(marks, "gate-first-ready"),
    home_laid_out_ms: pickMark(marks, "home-laid-out"),
    boot_request_max_pending_ms,
    stage_count: Object.keys(marks).length,
    recorded_stages: STAGE_KEYS.filter((key) => marks[key] !== undefined).join(","),
  };
}