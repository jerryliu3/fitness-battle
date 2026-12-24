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
  "strike-finished",
  "splash-ceiling",
  "shell-exit-normal",
  "shell-exit-timeout",
  "fade-started",
  "home-laid-out",
  "welcome-settled",
  "onboarding-ready",
  "cover-opened",
  "account-phase",
  "route-policy-target",
] as const;

function pickMark(marks: LaunchTimingMarks, key: string): number | undefined {
  const value = marks[key];
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

const ACCOUNT_PHASE_MARK_PREFIX = "account-phase-";

function accountPhaseFromMarks(marks: LaunchTimingMarks): string | undefined {
  for (const key of Object.keys(marks)) {
    if (!key.startsWith(ACCOUNT_PHASE_MARK_PREFIX)) continue;
    return key.slice(ACCOUNT_PHASE_MARK_PREFIX.length);
  }
  return undefined;
}

function recordedStageList(marks: LaunchTimingMarks): string {
  const keys = new Set<string>();
  for (const key of STAGE_KEYS) {
    if (marks[key] !== undefined) keys.add(key);
  }
  if (accountPhaseFromMarks(marks)) keys.add("account-phase");
  return [...keys].join(",");
}

export type LaunchTelemetryExtras = {
  route_policy_target?: string;
};

/** Collapse raw launch marks into one PostHog-friendly event payload. */
export function buildAppLaunchCompletedProps(
  marks: LaunchTimingMarks,
  extras?: LaunchTelemetryExtras,
): TelemetryEventMap["app_launch_completed"] {
  const cover_opened_ms = pickMark(marks, "cover-opened") ?? 0;
  const hadCacheReady = marks["account-cache-ready"] !== undefined;
  const hadCacheMiss = marks["account-cache-miss"] !== undefined;

  const shell_exit_reason = marks["shell-exit-timeout"] !== undefined
    ? "timeout"
    : marks["shell-exit-normal"] !== undefined
      ? "normal"
      : undefined;

  return {
    cover_opened_ms,
    root_mounted_ms: pickMark(marks, "root-mounted"),
    fonts_ready_ms: pickMark(marks, "fonts-ready"),
    auth_ready_ms: pickMark(marks, "auth-ready"),
    account_cache_hit:
      hadCacheReady ? true : hadCacheMiss ? false : undefined,
    home_laid_out_ms: pickMark(marks, "home-laid-out"),
    shell_exit_reason,
    account_phase: accountPhaseFromMarks(marks),
    route_policy_target: extras?.route_policy_target,
    stage_count: Object.keys(marks).length,
    recorded_stages: recordedStageList(marks),
  };
}