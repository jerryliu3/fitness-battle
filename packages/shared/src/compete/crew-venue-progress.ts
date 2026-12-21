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