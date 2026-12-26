import { describe, expect, it, vi } from "vitest";
import { courseForwardHeading, createRaceCourse } from "@fitness-battle/shared";

vi.mock("./hybrid-racer-models", () => ({
  HYBRID_RACER_PRESET_COUNT: 4,
  defaultRacerMeshKeyForIndex: (index: number) => `racer${index % 4}`,
  resolveRacerMeshUris: (keys: Iterable<string>) =>
    Object.fromEntries([...keys].map((k) => [k, `file:///bundle/${k}.rmesh`])),
}));

import { buildHybridRacersPayload } from "./hybrid-racers-layer";

describe("buildHybridRacersPayload", () => {
  it("builds native Metal hybridRacers payload with mesh URIs, forward bearing, selected flag, and lightPreset", () => {
    const course = createRaceCourse("Loop", [[-73.9735, 40.7681], [-73.9645, 40.7812]]);
    const payload = buildHybridRacersPayload({
      course,
      callouts: [
        { id: "you", coordinate: [-73.9735, 40.7681], metres: 10, you: true },
        { id: "rival", coordinate: [-73.972, 40.77], metres: 20 },
      ],
      selectedId: "you",
      lightPreset: "dusk",
      visible: true,
    });

    expect(payload.visible).toBe(true);
    expect(payload.scale).toBe(2.4);
    expect(payload.minZoom).toBe(15.6);
    expect(payload.lightPreset).toBe("dusk");
    expect(payload.meshes).toEqual({
      racer0: "file:///bundle/racer0.rmesh",
      racer1: "file:///bundle/racer1.rmesh",
    });
    expect(payload.racers).toHaveLength(2);
    expect(payload.racers[0]).toMatchObject({
      id: "you",
      meshKey: "racer0",
      lon: -73.9735,
      lat: 40.7681,
      metres: 10,
      selected: true,
    });
    expect(payload.racers[0]!.bearing).toBeCloseTo(courseForwardHeading(course, 10), 4);
    expect(payload.racers[1]!.selected).toBe(false);
  });
});
