import type { CompeteLoadStatus } from "./load-status";

/**
 * Compete boot is ready once we are not stuck on the initial loading empty state.
 * Local cache may still be shown while `loading` until the remote fetch settles.
 */
export function isCompeteDataReady(loadStatus: CompeteLoadStatus, state: unknown): boolean {
  return !(loadStatus === "loading" && !state);
}

/** Legacy boot splash gate (logo-race / ember). Launch cover uses interruptible strike + fade. */
export function shouldShowBootSplash(dataReady: boolean, animationDone: boolean): boolean {
  return !dataReady || !animationDone;
}
