import { mobileEnv } from "./env";

const start = performance.now();
const marks = new Map<string, number>();
let written = false;
let routePolicyTarget: string | undefined;

/** Record each milestone once per process, without identifiers or payloads. */
export function markLaunch(stage: string) {
  if (written || marks.has(stage)) return;
  marks.set(stage, Math.round(performance.now() - start));
}

export function markAccountPhaseAtOpen(phaseKind: string) {
  markLaunch(`account-phase-${phaseKind}`);
}

export function markRoutePolicyTarget(path: string) {
  if (written || routePolicyTarget) return;
  routePolicyTarget = path;
  markLaunch("route-policy-target");
}

/** Finalize marks for optional disk trace and PostHog. Idempotent. */
export function finishLaunchTiming(): {
  marks: Record<string, number>;
  route_policy_target?: string;
} | null {
  if (written) return null;
  markLaunch("cover-opened");
  written = true;
  const snapshot = Object.fromEntries(marks);
  if (mobileEnv.traceLaunch) {
    // File I/O and module loading happen after the interactive handoff.
    void import("expo-file-system/legacy").then(({ cacheDirectory, writeAsStringAsync }) => {
      if (cacheDirectory) {
        return writeAsStringAsync(
          `${cacheDirectory}launch-timing-${Date.now()}.json`,
          JSON.stringify(snapshot),
        );
      }
    }).catch(() => {});
  }
  return {
    marks: snapshot,
    route_policy_target: routePolicyTarget,
  };
}

/** @deprecated Use finishLaunchTiming */
export function writeLaunchTiming() {
  finishLaunchTiming();
}