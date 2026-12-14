import { describe, expect, it } from "vitest";
import {
  STUDIO_DRIFT_MAX,
  STUDIO_VIEWPORT_DOT_ANCHOR,
  studioCover,
  studioDeckOverlap,
  studioDrift,
  studioHandoff,
  studioHeaderMerge,
  studioSceneObscured,
} from "./studio-scroll";

describe("studio scroll v24", () => {
  it("drifts at 12% capped at 38px", () => {
    expect(studioDrift(180, true)).toBeCloseTo(21.6);
    expect(studioDrift(400, true)).toBe(STUDIO_DRIFT_MAX);
    expect(studioDrift(180, false)).toBe(0);
  });

  it("hands off pagination between 4px and 69px scroll", () => {
    expect(studioHandoff(0).scene).toBe(1);
    expect(studioHandoff(0).sheet).toBe(0);
    const mid = studioHandoff(36.5);
    expect(mid.scene).toBeCloseTo(0.5, 1);
    expect(mid.sheet).toBeCloseTo(0.5, 1);
    expect(studioHandoff(69).scene).toBeCloseTo(0, 2);
    expect(studioHandoff(69).sheet).toBeCloseTo(1, 2);
  });

  it("covers deck with reference runway", () => {
    const deckRest = 428;
    expect(studioCover(180, deckRest)).toBeCloseTo(0.86, 1);
    expect(studioCover(324, deckRest)).toBeCloseTo(1, 2);
  });

  it("merges header as deck top crosses reference band", () => {
    expect(studioHeaderMerge(200)).toBe(0);
    expect(studioHeaderMerge(104)).toBeCloseTo(1, 2);
  });

  it("anchors resting pager near 49% viewport height", () => {
    const viewport = 918;
    const visibleHero = 577;
    const overlap = studioDeckOverlap({
      viewportHeight: viewport,
      visibleHeroHeight: visibleHero,
      currentOverlap: visibleHero * 0.3,
    });
    const deckTop = visibleHero - overlap;
    const center = deckTop + 22;
    expect(center / viewport).toBeCloseTo(STUDIO_VIEWPORT_DOT_ANCHOR, 2);
  });

  it("marks scene obscured when deck reaches header and cover completes", () => {
    expect(studioSceneObscured(103, 1, 104)).toBe(true);
    expect(studioSceneObscured(200, 1, 104)).toBe(false);
  });
});