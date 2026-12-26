import { countsForTraining, type CompeteState, type SportId } from "@fitness-battle/shared";

type Equipment = Exclude<SportId, "walking"> | "none";

export interface StudioVisualState {
  primary: Equipment;
  secondary: Equipment;
  active: boolean;
  reduced: boolean;
  /** World anchor (0–4) for the pin that matches the visible deck page. */
  selected: number;
  /** World anchor to frame, or null for the wide room overview. */
  focus: number | null;
  minutes?: number | null;
  titleAlpha?: number;
}

export const studioPanels = ["Daily Rhythm", "Weekly training", "Latest activity", "Competition", "Recovery"] as const;
export const PAGE_TO_ANCHOR = [3, 1, 0, 4, 2] as const;
export const ANCHOR_TO_PAGE = [2, 1, 4, 0, 3] as const;

export function studioAnchorForPage(page: number): number {
  return PAGE_TO_ANCHOR[Math.max(0, Math.min(PAGE_TO_ANCHOR.length - 1, page))]!;
}

function equipment(sport?: SportId): Equipment {
  return sport && sport !== "walking" ? sport : "none";
}

export function studioTraining(state: CompeteState, now: Date) {
  return state.activities.filter(activity => {
    const start = Date.parse(activity.startedAt);
    return countsForTraining(activity) && activity.movingSec > 0 && start + activity.movingSec * 1000 <= now.getTime();
  }).sort((a, b) => Date.parse(b.startedAt) - Date.parse(a.startedAt));
}

export function studioEquipment(state: CompeteState, sessions: ReturnType<typeof studioTraining>, registeredSport?: SportId) {
  const optedIn = state.ratings.filter(rating => rating.optedIn);
  const featured = optedIn.find(rating => rating.sport === state.primary) ?? optedIn[0];
  const profile = equipment(registeredSport ?? featured?.sport ?? (state.onboardingCompleted ? state.primary : undefined));
  const latest = equipment(sessions[0]?.sport);
  const primary = latest === "none" ? profile : latest;
  const secondary = latest === "none" ? "none" : profile;
  return { featured, primary, secondary };
}

export function studioSmooth(value: number): number {
  "worklet";
  const t = Math.max(0, Math.min(1, value));
  return t * t * (3 - 2 * t);
}

export function studioMetrics(width: number, viewportHeight: number, headerHeight: number) {
  const renderHeight = width * 1.6;
  const heroHeight = width * 1.6;
  const targetDotsCenter = viewportHeight > 0 ? viewportHeight * 0.52 : heroHeight - width * 0.24 + 22;
  const overlap = Math.max(0, heroHeight - (targetDotsCenter - 22));
  const deckRest = heroHeight - overlap;
  const restDots = deckRest + 22;
  const minDeckHeight = Math.max(330, viewportHeight - headerHeight);
  return { renderHeight, heroHeight, overlap, deckRest, restDots, minDeckHeight };
}

export function studioParallaxDrift(scrollY: number, reduced: boolean): number {
  "worklet";
  if (reduced) return 0;
  return Math.min(38, Math.max(0, scrollY) * 0.12);
}

export function studioDeckCover(scrollY: number, deckRest: number): number {
  "worklet";
  return studioSmooth(Math.max(0, scrollY) / Math.max(1, deckRest * 0.55));
}

export function studioHeaderMerge(scrollY: number, deckRest: number, headerHeight: number): number {
  "worklet";
  const y = deckRest - Math.max(0, scrollY);
  return studioSmooth((headerHeight + 76 - y) / 76);
}

export function studioSceneObscured(scrollY: number, deckRest: number, headerHeight: number, cover: number): boolean {
  "worklet";
  const y = deckRest - Math.max(0, scrollY);
  return y <= headerHeight + 1 && cover > 0.99;
}

export function studioTitleHandoff(
  scrollY: number,
  deckRest: number,
  pillBottom: number,
  obscured: boolean,
  drift: number,
): number {
  "worklet";
  if (obscured) return 1;
  const s = Math.max(0, scrollY);
  const gap = (deckRest - s) - (pillBottom - drift);
  return studioSmooth((36 - gap) / 48) * studioSmooth(s / 32);
}
