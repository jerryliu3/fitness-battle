import { mobileEnv } from "./env";

const start = performance.now();
const trace = mobileEnv.traceLaunch ? new Map<string, number>() : null;
let written = false;

/** Record each milestone once per process, without identifiers or payloads. */
export function markLaunch(stage: string) {
  if (trace && !written && !trace.has(stage)) {
    trace.set(stage, Math.round(performance.now() - start));
  }
}

let requestEvent = 0;
export function markBootRequest(label: string, pending: boolean) {
  if (!trace || written) return;
  markLaunch(`request-${++requestEvent}:${label}:${pending ? "pending" : "cleared"}`);
}

export function writeLaunchTiming() {
  if (!trace || written) return;
  markLaunch("cover-opened");
  written = true;
  // File I/O and module loading happen after the interactive handoff.
  void import("expo-file-system/legacy").then(({ cacheDirectory, writeAsStringAsync }) => {
    if (cacheDirectory) {
      return writeAsStringAsync(`${cacheDirectory}launch-timing-${Date.now()}.json`, JSON.stringify(Object.fromEntries(trace)));
    }
  }).catch(() => {});
}
