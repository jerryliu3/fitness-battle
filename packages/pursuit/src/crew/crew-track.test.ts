import { expect, it } from "vitest";
import { Mesh } from "three";
import { createCrewTrack, crewTrackPoint } from "./crew-track";

it("moves counterclockwise from the clubhouse and returns here after one lap", () => {
  for (const offset of [-0.4, 0, 0.3]) {
    const start = crewTrackPoint(0, offset);
    expect(start.x).toBeCloseTo(0);
    expect(crewTrackPoint(0.05, offset).x).toBeGreaterThan(start.x);
    expect(crewTrackPoint(1, offset).distanceTo(start)).toBeCloseTo(0);
  }
});

it("shows every contributor color on the group lane even when one member is highlighted", () => {
  const highlighted = createCrewTrack(1, [], 0, {
    segments: [
      { id: "a", start: 0, fraction: 0.3, color: "#f1c75b" },
      { id: "b", start: 0.3, fraction: 0.7, color: "#819486" },
    ],
    highlightId: "a",
    memberIds: ["a", "b"],
  });
  const neutral = createCrewTrack(1, [], 0, {
    segments: [
      { id: "a", start: 0, fraction: 0.3, color: "#f1c75b" },
      { id: "b", start: 0.3, fraction: 0.7, color: "#819486" },
    ],
    highlightId: null,
    memberIds: ["a", "b"],
  });
  expect(highlighted.children.length).toBe(neutral.children.length);
});

it("paints progress on the counterclockwise side of the start", () => {
  const [progress] = createCrewTrack(0.05, [], 0).children;
  expect(progress).toBeInstanceOf(Mesh);
  if (!(progress instanceof Mesh)) return;
  progress.geometry.computeBoundingBox();
  expect(progress.geometry.boundingBox!.min.x).toBeGreaterThan(-0.1);
  expect(progress.geometry.boundingBox!.max.x).toBeGreaterThan(1);
});
