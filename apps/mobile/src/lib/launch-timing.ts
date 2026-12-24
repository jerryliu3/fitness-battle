import { mobileEnv } from "./env";

const start = performance.now();
const marks = new Map<string, number>();
let written = false;

/** Record each milestone once per process, without identifiers or payloads. */
export function markLaunch(stage: string) {
  if (written || marks.has(stage)) return;
  marks.set(stage, Math.round(performance.now() - start));
}

let requestEvent = 0;
export function markBootRequest(label: string, pending: boolean) {
  if (written) return;
  markLaunch(`request-${++requestEvent}:${label}:${pending ? "pending" : "cleared"}`);
}

/** Finalize marks for optional disk trace and PostHog. Idempotent. */
export function finishLaunchTiming(): Record<string, number> | null {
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
  return snapshot;
}

/** @deprecated Use finishLaunchTiming */
export function writeLaunchTiming() {
  finishLaunchTiming();
}