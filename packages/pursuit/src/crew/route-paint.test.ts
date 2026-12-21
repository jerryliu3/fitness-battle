import { expect, it } from "vitest";
import { hydrateCrewSceneRoutePaint } from "./route-paint";
import type { CrewSceneModel } from "./scene";

const base = (): CrewSceneModel => ({
  type: "crew-scene",
  progress: 0.1,
  trackSegments: [{ id: "stale", start: 0.9, fraction: 0.02, color: "#000" }],
  selected: null,
  members: [],
  reducedMotion: false,
});

it("uses crewTotal for fill even when only one routeValue row is present", () => {
  const model = hydrateCrewSceneRoutePaint({
    ...base(),
    progress: 0.12,
    routeTarget: 10 * 3600,
    crewTotal: 13.6 * 3600,
    members: [
      { id: "self", name: "Self", label: "Self", routeFraction: 0.12, routeValue: 1.2 * 3600 },
    ],
  });
  expect(model.progress).toBe(1);
});

it("paints a full lap from crewTotal when routeValue is omitted", () => {
  const model = hydrateCrewSceneRoutePaint({
    ...base(),
    progress: 0.12,
    routeTarget: 10 * 3600,
    crewTotal: 13.6 * 3600,
    members: [
      { id: "self", name: "Self", label: "Self", routeFraction: 0.12 },
    ],
  });
  expect(model.progress).toBe(1);
  expect(model.trackSegments).toEqual([]);
});

it("replaces stale segment layout for replay or Individual focus", () => {
  const model = hydrateCrewSceneRoutePaint({
    ...base(),
    routeTarget: 10 * 3600,
    crewTotal: 15 * 3600,
    highlightMemberId: "b",
    members: [
      { id: "a", name: "A", label: "A", routeFraction: 0.12, routeValue: 1.2 * 3600 },
      { id: "b", name: "B", label: "B", routeFraction: 1, routeValue: 14 * 3600 },
    ],
  });
  expect(model.progress).toBe(1);
  const span = model.trackSegments?.reduce((sum, row) => sum + row.fraction, 0) ?? 0;
  expect(span).toBeCloseTo(1, 5);
});

it("group default uses gold lap only with no colored slices", () => {
  const model = hydrateCrewSceneRoutePaint({
    ...base(),
    routeTarget: 10 * 3600,
    crewTotal: 15 * 3600,
    members: [
      { id: "a", name: "A", label: "A", routeFraction: 0.12, routeValue: 1.2 * 3600 },
      { id: "b", name: "B", label: "B", routeFraction: 1, routeValue: 14 * 3600 },
    ],
  });
  expect(model.progress).toBe(1);
  expect(model.trackSegments).toEqual([]);
});