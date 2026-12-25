import {
  arenaWindow,
  type ArenaSceneLane,
  type ArenaViewWindow,
} from "./arena-view";
import { presentationAvatarUrl } from "./profile/avatar-paths";
import { parseAvatarRecipe } from "./avatar-recipe";

export type ArenaSceneUnit = "km" | "mi" | "pts" | "hrs" | "steps";

export interface ArenaSceneMessage {
  type: "arena-view";
  lanes: ArenaSceneLane[];
  view: ArenaViewWindow;
  unit: ArenaSceneUnit;
  selected: string;
  strength?: { roundSeed: string; referenceMax: number; controlsBottom?: number };
}

const ARENA_UNITS = new Set<ArenaSceneUnit>(["km", "mi", "pts", "hrs", "steps"]);

/** Only bounded presentation data crosses into the embedded renderer; never credentials. */
export function parseArenaSceneMessage(
  input: unknown,
): ArenaSceneMessage | null {
  if (!input || typeof input !== "object") return null;
  const p = input as Partial<ArenaSceneMessage>;
  if (
    p.type !== "arena-view" ||
    !Array.isArray(p.lanes) ||
    p.lanes.length > 32 ||
    !p.lanes.length ||
    !p.view ||
    typeof p.view.center !== "number" ||
    typeof p.view.span !== "number" ||
    !Number.isFinite(p.view.center) ||
    !Number.isFinite(p.view.span) ||
    !ARENA_UNITS.has(p.unit as ArenaSceneUnit)
  )
    return null;
  const strength = p.strength;
  if (strength !== undefined && (
    !strength || p.unit !== "hrs" || typeof strength.roundSeed !== "string"
    || strength.roundSeed.length > 100 || !Number.isFinite(strength.referenceMax)
    || strength.referenceMax < 0 || strength.referenceMax > 1e7
    || (strength.controlsBottom !== undefined && (!Number.isFinite(strength.controlsBottom)
      || strength.controlsBottom < 0 || strength.controlsBottom > 320))
  )) return null;
  const ids = new Set<string>();
  for (const l of p.lanes) {
    if (
      !l ||
      typeof l.id !== "string" ||
      l.id.length > 100 ||
      ids.has(l.id) ||
      typeof l.name !== "string" ||
      l.name.length > 100 ||
      typeof l.initials !== "string" ||
      l.initials.length > 8 ||
      (l.you !== undefined && typeof l.you !== "boolean") ||
      (l.ghost !== undefined && typeof l.ghost !== "boolean") ||
      !Number.isFinite(l.value) ||
      l.value < 0 ||
      l.value > 1e7
    )
      return null;
    ids.add(l.id);
  }
  const participants = p.lanes.filter(lane => lane.you);
  if (participants.length > 1 || (!strength && participants.length !== 1)) return null;
  const v = arenaWindow(p.view.center, p.view.span);
  return {
    type: "arena-view",
    lanes: p.lanes.map((l) => {
      const avatar = parseAvatarRecipe(l.avatar);
      return {
        id: l.id,
        name: l.name,
        initials: l.initials,
        avatarUrl: presentationAvatarUrl(l.avatarUrl),
        ...(avatar ? { avatar } : {}),
        value: l.value,
        you: !!l.you,
        ghost: !!l.ghost,
        ...(l.mystery === true ? { mystery: true } : {}),
      };
    }),
    ...(strength ? { strength: { roundSeed: strength.roundSeed, referenceMax: strength.referenceMax, controlsBottom: strength.controlsBottom } } : {}),
    view: { center: v.center, span: v.span },
    unit: p.unit as ArenaSceneUnit,
    selected:
      typeof p.selected === "string" && ids.has(p.selected)
        ? p.selected
        : (participants[0] ?? p.lanes[0]!).id,
  };
}
