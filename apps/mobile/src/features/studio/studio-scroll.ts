export const STUDIO_RENDER_RATIO = 1.6;
export const STUDIO_VISIBLE_RATIO = 1.48;
export const STUDIO_OVERLAP_RATIO = 0.3;
export const STUDIO_DRIFT_RATE = 0.12;
export const STUDIO_DRIFT_MAX = 38;
export const STUDIO_COVER_RUNWAY_RATIO = 0.55;
export const STUDIO_PAGER_HEIGHT = 44;
export const STUDIO_VIEWPORT_DOT_ANCHOR = 0.49;
export const STUDIO_HANDOFF_SCROLL_START = 4;
export const STUDIO_HANDOFF_SCROLL_RANGE = 65;
export const STUDIO_HEADER_MERGE_START_Y = 180;
export const STUDIO_HEADER_MERGE_RANGE = 76;

export function studioSmooth(t: number): number {
  "worklet";
  const x = Math.max(0, Math.min(1, t));
  return x * x * (3 - 2 * x);
}

export function studioDrift(scroll: number, parallax: boolean): number {
  "worklet";
  if (!parallax) return 0;
  return Math.min(STUDIO_DRIFT_MAX, Math.max(0, scroll) * STUDIO_DRIFT_RATE);
}

export function studioCover(scroll: number, deckRest: number): number {
  "worklet";
  return studioSmooth(scroll / Math.max(1, deckRest * STUDIO_COVER_RUNWAY_RATIO));
}

export function studioHandoff(scroll: number): { scene: number; sheet: number } {
  "worklet";
  const t = studioSmooth((scroll - STUDIO_HANDOFF_SCROLL_START) / STUDIO_HANDOFF_SCROLL_RANGE);
  return { scene: 1 - t, sheet: t };
}

export function studioHeaderMerge(deckTopY: number): number {
  "worklet";
  return studioSmooth((STUDIO_HEADER_MERGE_START_Y - deckTopY) / STUDIO_HEADER_MERGE_RANGE);
}

export function studioSceneObscured(deckTopY: number, cover: number, headerHeight: number): boolean {
  "worklet";
  return deckTopY <= headerHeight + 1 && cover > 0.99;
}

/** Adjust deck overlap so the sheet pager center rests at `viewportHeight * anchor` at scroll zero. */
/** Downward shift (px) so the fixed header band sits on ceiling plaster instead of upper wall. */
export function studioSceneTopInset(headerSpacer: number, renderHeight: number): number {
  return Math.round(Math.min(headerSpacer * 0.18, renderHeight * 0.028));
}

export function studioDeckOverlap({
  viewportHeight,
  visibleHeroHeight,
  pagerCenterInDeck = STUDIO_PAGER_HEIGHT / 2,
  anchor = STUDIO_VIEWPORT_DOT_ANCHOR,
  currentOverlap,
}: {
  viewportHeight: number;
  visibleHeroHeight: number;
  pagerCenterInDeck?: number;
  anchor?: number;
  currentOverlap: number;
}): number {
  const deckTop = visibleHeroHeight - currentOverlap;
  const absolutePagerCenter = deckTop + pagerCenterInDeck;
  return Math.max(0, currentOverlap + absolutePagerCenter - viewportHeight * anchor);
}