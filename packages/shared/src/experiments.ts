/**
 * Lightweight experiment gating shared across web and mobile.
 * Order of precedence:
 *   1. Explicit boolean override (e.g. from PostHog feature flag) when defined.
 *   2. Per-user DB enrollment (`athlete_prefs.experiments_enrolled`).
 *   3. Global env switch (`enabled`).
 *   4. Comma-separated user ID allowlist (`allowlist`).
 * Defaults to false so prototypes stay safely hidden from production users.
 */

export const EXPERIMENT_FLAGS = {
  mapbox3dAvatars: "mapbox_3d_avatars",
} as const;

export type ExperimentFlagKey =
  (typeof EXPERIMENT_FLAGS)[keyof typeof EXPERIMENT_FLAGS];

export interface ExperimentInput {
  /** Per-user DB opt-in from `athlete_prefs.experiments_enrolled`. */
  enrolled?: boolean | null;
  /** Global boolean from env var (e.g. `NEXT_PUBLIC_EXPERIMENT_MAPBOX_3D_AVATARS=true`). */
  enabled?: boolean;
  /** Comma-separated user IDs (or emails) from env var. */
  allowlist?: string;
  /** Current signed-in user ID (optional). */
  userId?: string | null;
  /** Remote flag evaluation (e.g. from PostHog `isFeatureEnabled`). */
  remoteFlag?: boolean | null;
}

export function parseAllowlist(raw?: string): Set<string> {
  if (!raw) return new Set();
  return new Set(
    raw
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean),
  );
}

export function isExperimentEnabled(input: ExperimentInput): boolean {
  if (typeof input.remoteFlag === "boolean") return input.remoteFlag;
  if (input.enrolled) return true;
  if (input.enabled) return true;
  if (input.userId && parseAllowlist(input.allowlist).has(input.userId.trim())) {
    return true;
  }
  return false;
}
