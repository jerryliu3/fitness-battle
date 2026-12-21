/** Group track fill: capped crew week total ÷ contract target (same units, e.g. moving_sec). */
export function crewVenueWeekRouteProgress(
  crewTotal: number,
  routeTarget: number | null | undefined,
): number {
  const total = Number.isFinite(crewTotal) ? Math.max(0, crewTotal) : 0;
  const target =
    routeTarget != null && Number.isFinite(routeTarget) && routeTarget > 0
      ? routeTarget
      : null;
  if (target == null) return 0;
  return Math.min(1, total / target);
}

/** Payload fields native sends into the crew arena WebView before paint. */
export type CrewSceneInjectPayload = {
  type?: string;
  lanes?: boolean;
  routeTarget?: number | null;
  crewTotal?: number | null;
  progress?: number;
  highlightMemberId?: string | null;
  trackSegments?: readonly unknown[];
  members?: ReadonlyArray<{ routeValue?: number | null }>;
};

/**
 * Source of truth for default Group lane paint on the native inject path.
 * Web hydrate should match; stale cached arena bundles must not regress fill.
 */
export function finalizeCrewSceneInjectModel<T extends CrewSceneInjectPayload>(model: T): T {
  if (model.type !== "crew-scene" || model.lanes) return model;
  const target = model.routeTarget;
  if (target == null || !Number.isFinite(target) || target <= 0) return model;

  let total = model.crewTotal;
  if (total == null || !Number.isFinite(total)) {
    total = (model.members ?? []).reduce((sum, member) => {
      const value = member.routeValue;
      return sum + (value != null && Number.isFinite(value) ? Math.max(0, value) : 0);
    }, 0);
  }

  const progress = crewVenueWeekRouteProgress(total, target);
  const groupGoldOnly = !model.highlightMemberId;
  return {
    ...model,
    progress,
    crewTotal: total,
    trackSegments: groupGoldOnly ? [] : model.trackSegments,
  };
}