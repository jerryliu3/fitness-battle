import { BRAND_SILVER, MEDAL_GOLD } from "./appearance";
import { ordinalPlace } from "./arena-view";
import { arenaValueDecimals } from "./compete-field-view";
import { initialsFromName } from "./compete/track";
import { resolveArenaSelectedId } from "./phone-views";

export const PARTICIPANT_SELECTED_GOLD = MEDAL_GOLD.srgb;
export const PARTICIPANT_UNSELECTED_SILVER = BRAND_SILVER;

export function resolveAthleteInitials(name: string, explicit?: string, mystery?: boolean): string {
  if (mystery) return "?";
  const candidate = (explicit && explicit.trim().toUpperCase() !== "YOU" ? explicit : initialsFromName(name)).trim().toUpperCase();
  if (!candidate || candidate === "YOU" || candidate === "YO") {
    const cleaned = name.replace(/\byou\b/gi, "").trim();
    return cleaned ? initialsFromName(cleaned).slice(0, 2).toUpperCase() : "AP";
  }
  return candidate.slice(0, 2);
}

/** Universal competitive color contract: gold identifies only the single selected subject; silver identifies everyone else. */
export function participantAccentColor(selected: boolean): string {
  return selected ? PARTICIPANT_SELECTED_GOLD : PARTICIPANT_UNSELECTED_SILVER;
}

/** Shared ground clearance (px) between contact shadow and avatar bottom edge for equal-elevation course markers. */
export const COURSE_MARKER_GROUND_CLEARANCE = 8;
export const COURSE_MARKER_SELECTED_SCALE = 1.18;

/** Bottom-anchored vertical offset so enlarging a selected avatar expands upward without lifting off the ground. */
export function courseMarkerCenterOffsetY(radius: number, scale = 1): number {
  return -(COURSE_MARKER_GROUND_CLEARANCE + radius * scale);
}

/** Format race primary values with tabular locale separators for integer metrics (e.g. steps) and fixed decimals otherwise. */
export function formatImmersiveScore(value: number, unit: string): string {
  if (!Number.isFinite(value)) return `— ${unit}`.trim();
  const decimals = arenaValueDecimals(unit);
  const formatted = decimals === 0
    ? Math.round(value).toLocaleString("en-US")
    : value.toLocaleString("en-US", {
        minimumFractionDigits: decimals,
        maximumFractionDigits: decimals,
      });
  return `${formatted} ${unit}`.trim();
}

/** Default focus: preserve valid explicit selection, else self for participant, else leader for spectator. */
export function resolveImmersiveFocusId<
  T extends { id: string; value: number; you?: boolean; ghost?: boolean; mystery?: boolean },
>(lanes: readonly T[], selectedId?: string | null): string | null {
  const selectable = lanes.filter((lane) => !lane.ghost && !lane.mystery);
  if (!selectable.length) return null;
  const resolved = resolveArenaSelectedId(selectedId, selectable, false);
  if (resolved && selectable.some((lane) => lane.id === resolved)) return resolved;
  return selectable.reduce(
    (best, lane) => ((Number.isFinite(lane.value) ? lane.value : -Infinity) > (Number.isFinite(best.value) ? best.value : -Infinity) ? lane : best),
    selectable[0]!,
  ).id;
}

export interface ImmersiveHeaderSummary {
  title: string;
  subtitle: string;
  rankText: string;
  valueText: string;
  isSelectedYou: boolean;
}

/** Build the single following-header summary synced to the selected participant. */
export function buildImmersiveHeaderSummary({
  eventTitle,
  isReplay,
  isQueued = false,
  selectedLane,
  ranked,
  unit,
}: {
  eventTitle: string;
  isReplay: boolean;
  isQueued?: boolean;
  selectedLane: { id: string; name: string; you?: boolean; value: number } | null | undefined;
  ranked: readonly { id: string; value: number }[];
  unit: string;
}): ImmersiveHeaderSummary {
  if (isQueued || !selectedLane) {
    return {
      title: eventTitle,
      subtitle: isQueued ? "Upcoming wave" : isReplay ? "Replay" : "Live",
      rankText: "—",
      valueText: isQueued ? "" : formatImmersiveScore(0, unit),
      isSelectedYou: false,
    };
  }
  const rank = 1 + ranked.filter((lane) => lane.value > selectedLane.value).length;
  const trimmedName = selectedLane.name.trim();
  const subject = selectedLane.you ? "You" : trimmedName.split(" ")[0] || trimmedName;
  return {
    title: eventTitle,
    subtitle: `${isReplay ? "Replay" : "Live"} · ${subject}`,
    rankText: Number.isFinite(selectedLane.value) ? ordinalPlace(rank) : "—",
    valueText: formatImmersiveScore(selectedLane.value, unit),
    isSelectedYou: Boolean(selectedLane.you),
  };
}
