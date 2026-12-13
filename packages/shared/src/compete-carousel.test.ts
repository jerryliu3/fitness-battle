import { expect, it } from "vitest";
import {
  competeCarouselNearestOffsetIndex,
  competeCarouselPillSlot,
  competeCarouselSnapOffsets,
  competeEventCarouselPageIndex,
} from "./compete-carousel";

it("maps carousel scroll offset to a page index", () => {
  expect(competeEventCarouselPageIndex(0, 320, 3)).toBe(0);
  expect(competeEventCarouselPageIndex(310, 320, 3)).toBe(1);
  expect(competeEventCarouselPageIndex(640, 320, 3)).toBe(2);
  expect(competeEventCarouselPageIndex(100, 0, 3)).toBe(0);
});

it("computes strictly ascending carousel snap offsets and piecewise pill slots", () => {
  // 5 cards of 238px + 12px gap + 20px side padding in 390px viewport -> maxScrollX = 888
  const offsets = competeCarouselSnapOffsets([238, 238, 238, 238, 238], 12, 20, 390);
  expect(offsets).toEqual([0, 250, 500, 750, 888]);
  expect(competeCarouselPillSlot(0, offsets)).toBe(0);
  expect(competeCarouselPillSlot(250, offsets)).toBe(1);
  expect(competeCarouselPillSlot(500, offsets)).toBe(2);
  expect(competeCarouselPillSlot(750, offsets)).toBe(3);
  expect(competeCarouselPillSlot(888, offsets)).toBe(4);
  expect(competeCarouselNearestOffsetIndex(860, offsets)).toBe(4);
});
