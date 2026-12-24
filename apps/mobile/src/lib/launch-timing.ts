import { mobileEnv } from "./env";

const start = performance.now();
const marks = new Map<string, number>();
const markListeners = new Set<() => void>();
let sealed = false;
let routePolicyTarget: string | undefined;
let telemetryFlush: (() => void) | null = null;

/** Record each milestone once per process, without identifiers or payloads. */
export function markLaunch(stage: string) {
  if (sealed || marks.has(stage)) return;
  marks.set(stage, Math.round(performance.now() - start));
  for (const listener of markListeners) listener();
}

export function hasLaunchMark(stage: string) {
  return marks.has(stage);
}

export function subscribeLaunchMarks(listener: () => void) {
  markListeners.add(listener);
  return () => {
    markListeners.delete(listener);
  };
}

export function markAccountPhaseAtOpen(phaseKind: string) {
  markLaunch(`account-phase-${phaseKind}`);
}

export function markRoutePolicyTarget(path: string) {
  if (sealed || routePolicyTarget) return;
  routePolicyTarget = path;
  markLaunch("route-policy-target");
  const flush = telemetryFlush;
  telemetryFlush = null;
  flush?.();
}

/** Arm a one-shot flush (e.g. first route replace) before sealing telemetry. */
export function armLaunchTelemetryFlush(cb: () => void) {
  telemetryFlush = cb;
}

export function disarmLaunchTelemetryFlush() {
  telemetryFlush = null;
}

/** Snapshot marks for PostHog; does not seal (late marks still accepted). */
export function finishLaunchTiming(): {
  marks: Record<string, number>;
  route_policy_target?: string;
} | null {
  if (sealed) return null;
  markLaunch("cover-opened");
  return {
    marks: Object.fromEntries(marks),
    route_policy_target: routePolicyTarget,
  };
}

/** After telemetry is sent — no further launch marks or route target updates. */
export function sealLaunchTiming() {
  if (sealed) return;
  sealed = true;
  telemetryFlush = null;
  const snapshot = Object.fromEntries(marks);
  if (mobileEnv.traceLaunch) {
    void import("expo-file-system/legacy").then(({ cacheDirectory, writeAsStringAsync }) => {
      if (cacheDirectory) {
        return writeAsStringAsync(
          `${cacheDirectory}launch-timing-${Date.now()}.json`,
          JSON.stringify(snapshot),
        );
      }
    }).catch(() => {});
  }
}

/** @deprecated Use finishLaunchTiming */
export function writeLaunchTiming() {
  finishLaunchTiming();
  sealLaunchTiming();
}