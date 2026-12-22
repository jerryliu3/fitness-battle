import { hashString, type CompeteState } from "./compete/sports";
import { weeklyPeriodBounds } from "./period";

/** Weekly Compete carousel events that receive a catalog venue for the Eastern week. */
export const WEEKLY_COMPETE_EVENT_KEYS = [
  "running",
  "cycling",
  "walking",
  "strength",
  "sleep",
] as const;

export type WeeklyCompeteEventKey = (typeof WEEKLY_COMPETE_EVENT_KEYS)[number];

export function isWeeklyCompeteEventKey(value: string): value is WeeklyCompeteEventKey {
  return (WEEKLY_COMPETE_EVENT_KEYS as readonly string[]).includes(value);
}

/** Eastern Monday 00:00 through next Monday 00:00 for the anchor instant. */
export function competitionEasternWeekStartIso(anchor: Date | string): string {
  const date = typeof anchor === "string" ? new Date(anchor) : anchor;
  return weeklyPeriodBounds(date).startsAt.toISOString();
}

/** Matches `private.shuffled_active_route_ids` — epoch ms, not textual timestamptz. */
export function weeklyVenueShuffleSeed(periodStartIso: string): string {
  const ms = Date.parse(periodStartIso);
  if (!Number.isFinite(ms)) throw new Error("invalid_period_start");
  return String(ms);
}

function seededUnitInterval(seed: string, round: number): number {
  return ((hashString(`${seed}:${round}`) % 10_000) / 10_000);
}

/** Stable Fisher–Yates shuffle of active catalog ids for one competition week. */
export function shuffledRaceRouteIds(
  periodStartIso: string,
  activeRouteIds: readonly string[],
): string[] {
  const seed = weeklyVenueShuffleSeed(periodStartIso);
  const sorted = [...activeRouteIds].sort((a, b) => a.localeCompare(b));
  const items = [...sorted];
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(seededUnitInterval(seed, i) * (i + 1));
    const tmp = items[i]!;
    items[i] = items[j]!;
    items[j] = tmp;
  }
  return items;
}

export function weeklyEventRouteId(
  periodStartIso: string,
  eventKey: WeeklyCompeteEventKey,
  activeRouteIds: readonly string[],
): string | null {
  if (!activeRouteIds.length) return null;
  const eventIndex = WEEKLY_COMPETE_EVENT_KEYS.indexOf(eventKey);
  if (eventIndex < 0) return null;
  const shuffled = shuffledRaceRouteIds(periodStartIso, activeRouteIds);
  return shuffled[eventIndex % shuffled.length] ?? null;
}

export function isGeographicWeeklyEvent(eventKey: WeeklyCompeteEventKey): boolean {
  return eventKey === "running" || eventKey === "cycling" || eventKey === "walking";
}

/** Catalog pool for `race_routes.compete_sport` (walking/strength share running courses). */
export function competeSportForWeeklyEvent(
  eventKey: WeeklyCompeteEventKey,
): "running" | "cycling" | null {
  if (eventKey === "running" || eventKey === "walking" || eventKey === "strength") return "running";
  if (eventKey === "cycling") return "cycling";
  return null;
}

export function weeklyEventOptedIn(state: CompeteState, event: WeeklyCompeteEventKey): boolean {
  if (event === "sleep") {
    return state.healthRatings.some((rating) => rating.metric === "sleep" && rating.optedIn);
  }
  return state.ratings.some((rating) => rating.sport === event && rating.optedIn);
}