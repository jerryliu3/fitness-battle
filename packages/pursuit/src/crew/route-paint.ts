import {
  crewRelay,
  crewVenueRouteSegments,
  finalizeCrewSceneInjectModel,
} from "@fitness-battle/shared";
import type { CrewSceneModel } from "./scene";

/** Recompute route-space progress + segments on the web bundle (matches native inject finalize). */
export function hydrateCrewSceneRoutePaint(model: CrewSceneModel): CrewSceneModel {
  const base = finalizeCrewSceneInjectModel(model);
  const target = base.routeTarget;
  if (target == null || !Number.isFinite(target) || target <= 0) return base;
  if (base.lanes || base.highlightMemberId) {
    const rows = base.members
      .map((member) => ({
        id: member.id,
        name: member.name,
        value: Number.isFinite(member.routeValue) ? Math.max(0, member.routeValue!) : 0,
        sessions: 0,
      }))
      .filter((row) => row.value > 0);
    if (!rows.length) return { ...base, trackSegments: [] };
    const relay = crewRelay(rows, target);
    relay.segments = relay.segments.filter((segment) => segment.value > 0);
    return {
      ...base,
      trackSegments: crewVenueRouteSegments(relay),
    };
  }
  return { ...base, trackSegments: [] };
}