import { describe, expect, it } from "vitest";
import { crewRelay } from "./compete/crew-relay";
import { buildCrewOvalScene, ovalTrackPoint } from "./crew-relay-oval";

describe("buildCrewOvalScene", () => {
  it("computes closed oval track geometry and proportional progress", () => {
    const model = crewRelay(
      [
        { id: "alice", name: "Alice", value: 3600, sessions: 1 },
        { id: "bob", name: "Bob", value: 1800, sessions: 1 },
        { id: "carol", name: "Carol", value: 0, sessions: 0 },
      ],
      10800,
    );
    const scene = buildCrewOvalScene(model, 10800);
    expect(scene.outerDeckPath).toContain("Z");
    expect(scene.innerCutoutPath).toContain("Z");
    expect(scene.progressFraction).toBeCloseTo(0.5, 4);
    expect(scene.progressPath).toContain("M");
    expect(scene.pins).toHaveLength(3);
    const alice = scene.pins.find((pin) => pin.id === "alice");
    const bob = scene.pins.find((pin) => pin.id === "bob");
    expect(alice?.fraction).toBeCloseTo(1 / 3, 2);
    expect(bob?.fraction).toBeCloseTo(1 / 6, 2);
  });

  it("caps progressFraction at 1 when crew meets or exceeds target", () => {
    const model = crewRelay([{ id: "alice", name: "Alice", value: 14400, sessions: 3 }], 10800);
    const scene = buildCrewOvalScene(model, 10800);
    expect(scene.progressFraction).toBe(1);
    const p0 = ovalTrackPoint(0);
    const p1 = ovalTrackPoint(1);
    expect(p0.x).toBeCloseTo(p1.x, 1);
    expect(p0.y).toBeCloseTo(p1.y, 1);
  });
});
