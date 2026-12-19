import type { CrewContractMetric } from "./crew-passport";
import { crewRelayScene } from "./crew-relay-scene";
import {
  crewRelayIsEmpty,
  crewRelayRosterFootnote,
  type CrewRelayModel,
  type crewWeekRelay,
} from "./compete/crew-relay";
import { formatVolume } from "./compete/engine";
import type { SportId, UnitSystem } from "./compete/sports";

export type CrewWeekRelayView = ReturnType<typeof crewWeekRelay>;

export function crewRelaySegmentKey(model: CrewRelayModel): string {
  return model.segments.map((segment) => segment.id).join(",");
}

export function formatCrewRelayVolume(
  sessions: boolean,
  sport: SportId,
  value: number,
  units?: UnitSystem,
  metric?: CrewContractMetric,
): string {
  if (metric === "moving_sec") return `${Number((value / 3600).toFixed(1))} h`;
  if (metric === "contributors") return `${Math.floor(value + 1e-9)} active`;
  return sessions
    ? `${value} sessions`
    : formatVolume(sport, value, 0, units);
}

export function crewRelaySelectedMember(
  model: CrewRelayModel,
  selected: string,
  userId?: string,
) {
  return (
    model.segments.find((segment) => segment.id === (selected || userId)) ??
    model.segments[0]
  );
}

export function crewRelayTrackWidth(
  containerWidth: number,
  model: CrewRelayModel,
): number {
  const laneMembers = Math.max(1, model.segments.length);
  return Math.max(containerWidth, laneMembers * 64 + 32);
}

export function buildCrewRelayViewState(
  relay: CrewWeekRelayView,
  options: {
    selected: string;
    userId?: string;
    containerWidth: number;
    scenePrefix: string;
    sport: SportId;
    units?: UnitSystem;
    compact?: boolean;
    collectiveGold?: boolean;
    dark?: boolean;
    highlightMemberId?: string | null;
  },
) {
  const { model, sessions, metric, kind, target, label, inactiveCount, rosterSize } =
    relay;
  const width = options.compact ? Math.max(220, options.containerWidth, model.segments.length * 44 + 52) : crewRelayTrackWidth(options.containerWidth, model);
  return {
    model,
    sessions,
    metric,
    kind,
    target,
    label,
    empty: crewRelayIsEmpty(model),
    rosterFootnote: crewRelayRosterFootnote(
      sessions,
      inactiveCount,
      rosterSize,
    ),
    segmentKey: crewRelaySegmentKey(model),
    width,
    scene: crewRelayScene(model, width, options.scenePrefix, options.compact, {
      collectiveGold: options.collectiveGold,
      dark: options.dark,
      highlightMemberId: options.highlightMemberId,
    }),
    member: crewRelaySelectedMember(
      model,
      options.selected,
      options.userId,
    ),
    volume: (value: number) =>
      formatCrewRelayVolume(sessions, options.sport, value, options.units, metric),
  };
}
