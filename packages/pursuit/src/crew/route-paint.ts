import {
  crewRelay,
  crewVenueRouteProgress,
  crewVenueRouteSegments,
} from "@fitness-battle/shared";
import type { CrewSceneModel } from "./scene";

/** Recompute route-space progress + segments on the web bundle (source of truth for 3D paint). */
export function hydrateCrewSceneRoutePaint(model: CrewSceneModel): CrewSceneModel {
  const target = model.routeTarget;
  if (target == null || !Number.isFinite(target) || target <= 0) return model;
  let rows = model.members
    .map((member) => ({
      id: member.id,
      name: member.name,
      value: Number.isFinite(member.routeValue) ? Math.max(0, member.routeValue!) : 0,
      sessions: 0,
    }))
    .filter((row) => row.value > 0);
  const crewTotal = model.crewTotal;
  if (
    !rows.length &&
    crewTotal != null &&
    Number.isFinite(crewTotal) &&
    crewTotal > 0
  ) {
    rows = [{ id: "__crew__", name: "Crew", value: crewTotal, sessions: 0 }];
  }
  if (!rows.length) {
    return { ...model, progress: 0, trackSegments: [] };
  }
  const relay = crewRelay(rows, target);
  relay.segments = relay.segments.filter((segment) => segment.value > 0);
  return {
    ...model,
    progress: crewVenueRouteProgress(relay),
    trackSegments: crewVenueRouteSegments(relay),
  };
}