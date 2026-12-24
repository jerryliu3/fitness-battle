import { expect, it } from "vitest";
import { distance } from "@turf/turf";
import { COURSE_GOAL_LABEL_MIN_WIDTH, COURSE_PORTRAIT_MAX_RADIUS, COURSE_PORTRAIT_MIN_RADIUS, courseAthleteDetail, courseAthleteSubdetail, courseBenchmarkPinScale, courseGoalPinLayout, courseInitialZoom, coursePortraitRadius, coursePreviewLanes, raceCourseLineWidthExpression, raceCourseScene } from "./course-scene";
import { createRaceCourse, raceCoursePosition, raceCourseRacerPosition } from "./race-course";

it("gives each real racer a covered trail ending at its dot, without exposing future geometry", () => {
  const course = createRaceCourse("Street", [[0, 0], [.01, 0], [.02, 0]]);
  const lanes = [{ id: "you", name: "You", initials: "Y", you: true, value: .5 }, { id: "peer", name: "Peer", initials: "P", value: 1 }, { id: "ghost", name: "Past you", initials: "Y", ghost: true, value: 10 }];
  const scene = raceCourseScene(course, lanes, "km", "peer", false);
  expect(scene.markers.features).toHaveLength(2);
  expect(scene.selected?.metres).toBe(1000);
  expect(scene.trails.features).toHaveLength(2);
  expect(scene).not.toHaveProperty("route");
  for (const trail of scene.trails.features) {
    expect(trail.geometry.coordinates.at(-1)).toEqual(scene.markers.features.find(f => f.id === trail.id)?.geometry.coordinates);
    expect(trail.geometry.coordinates.every(c => c[0] <= raceCoursePosition(course, 1000).coordinate[0] + .000001)).toBe(true);
  }
  expect(scene.overviewCoordinates[1][0]).toBeLessThan(.01);
  expect(scene.trails.features.find(f => f.id === "peer")?.properties.color).toBe("#868f9a");
  expect(scene.trails.features.find(f => f.id === "you")?.properties.color).toBe("#868f9a");
  expect(scene.markers.features.map(f => [f.id, f.properties.leader, f.properties.color])).toEqual([["you", false, "#868f9a"], ["peer", true, "#FFB800"]]);
  expect(raceCourseScene(course, lanes, "pts", "peer").markers.features).toHaveLength(0);
  expect(lanes[0].value).toBe(.5);
});

it("adds a shared baseline to the finish and frames overview inside it while racers are short", () => {
  const course = createRaceCourse("Street", [[0, 0], [0.05, 0], [0.1, 0]]);
  const lanes = [{ id: "you", name: "You", initials: "Y", you: true, value: 0.25 }];
  const scene = raceCourseScene(course, lanes, "km", "you", true, false, 500);
  expect(scene.courseBaseline.features).toHaveLength(1);
  expect(scene.finishRouteMetres).toBe(500);
  expect(scene.overviewCoordinates[1][0]).toBeLessThanOrEqual(raceCoursePosition(course, 500).coordinate[0] + 0.0001);
});

it("shows baseline only ahead of earned progress while allowing athletes and trails to continue past the finish", () => {
  const course = createRaceCourse("Street", [[0, 0], [0.05, 0], [0.1, 0]]);
  const lanes = [{ id: "you", name: "You", initials: "Y", you: true, value: 0.35 }];
  const scene = raceCourseScene(course, lanes, "km", "you", true, false, 500);
  const baseline = scene.courseBaseline.features[0]?.geometry.coordinates ?? [];
  const finishX = raceCoursePosition(course, 500).coordinate[0];
  const progressX = raceCoursePosition(course, 350).coordinate[0];
  expect(baseline[0]?.[0]).toBeGreaterThanOrEqual(progressX - 0.0001);
  expect(baseline.at(-1)?.[0]).toBeCloseTo(finishX, 4);
  const done = raceCourseScene(course, [{ ...lanes[0]!, value: 0.6 }], "km", "you", true, false, 500);
  expect(done.courseBaseline.features).toHaveLength(0);
  expect(done.selected?.metres).toBe(600);
  expect(done.selected?.coordinate).toEqual(raceCoursePosition(course, 600).coordinate);
  expect(done.trails.features[0]?.geometry.coordinates.at(-1)).toEqual(done.selected?.coordinate);
});

it.each([false, true])("fans shared-lane markers equally at live and queued starts (mystery=%s)", (mystery) => {
  const course = createRaceCourse("Street", [[0, 0], [.01, 0]]);
  const lanes = [
    { id: "you", name: "You", initials: "Y", you: true, value: 0 },
    { id: "mystery-0", name: "Athlete #1", initials: "?", mystery, value: 0 },
    { id: "mystery-1", name: "Athlete #2", initials: "?", mystery, value: 0 },
  ];
  const scene = raceCourseScene(course, lanes, "km", "you");
  const coordinates = scene.markers.features.map((marker) => marker.geometry.coordinates);
  expect(new Set(coordinates.map((coordinate) => coordinate.join(","))).size).toBe(3);
  const laterals = scene.callouts.map((lane) => lane.lateralMetres);
  expect(laterals[0] + laterals[1] + laterals[2]).toBeCloseTo(0, 5);
  expect([...laterals].sort((a, b) => a - b)).toEqual([-8, 0, 8]);
  const midRace = raceCourseScene(course, lanes.map((lane) => ({ ...lane, value: .5 })), "km", "you");
  const midCoords = midRace.markers.features.map((marker) => marker.geometry.coordinates);
  expect(new Set(midCoords.map((coordinate) => coordinate.join(","))).size).toBe(3);
  for (const coordinate of midCoords) {
    expect(distance(coordinate, raceCoursePosition(course, 500).coordinate, { units: "meters" })).toBeLessThan(12);
  }
});

it("draws one centerline trail for the selected racer in shared profile lane mode", () => {
  const course = createRaceCourse("Street", [[0, 0], [.01, 0]]);
  const lanes = Array.from({ length: 10 }, (_, i) => ({ id: `racer-${i}`, name: `Racer ${i}`, initials: "R", you: i === 7, value: .5 }));
  const scene = raceCourseScene(course, lanes, "km", "racer-0");
  const center = raceCoursePosition(course, 500).coordinate;
  const youMarker = scene.markers.features.find(f => f.properties.you)!.geometry.coordinates;
  expect(distance(youMarker, center, { units: "meters" })).toBeLessThan(40);
  for (const marker of scene.markers.features) {
    expect(distance(marker.geometry.coordinates, center, { units: "meters" })).toBeLessThan(40);
  }
  expect(scene.trails.features).toHaveLength(1);
  expect(scene.trails.features[0]?.id).toBe("racer-0");
  const racerNine = raceCourseScene(course, lanes, "km", "racer-9");
  expect(racerNine.trails.features).toHaveLength(1);
  expect(racerNine.trails.features[0]?.id).toBe("racer-9");
  const separate = raceCourseScene(course, lanes, "km", "racer-0", false);
  expect(separate.trails.features).toHaveLength(10);
  expect(new Set(separate.markers.features.map((marker) => marker.geometry.coordinates.join(","))).size).toBeGreaterThan(1);
});

it("reveals no trail for zero activity and bounds overview to the known start", () => {
  const course = createRaceCourse("Street", [[0, 0], [.01, 0]]);
  const scene = raceCourseScene(course, [{ id: "you", name: "You", initials: "Y", you: true, value: 0 }], "km", "you");
  expect(scene.trails.features).toHaveLength(0);
  expect(scene.overviewCoordinates).toEqual([[0, 0], [0, 0]]);
});

it("keeps full earned trails ending at returning dots, with geometry bounded across unlimited trips", () => {
  const course = createRaceCourse("Corner", [[0, 0], [.01, 0], [.01, .01]]);
  for (const trip of [.25, 1, 1.25, 2, 2.25, 20_000.25]) {
    const scene = raceCourseScene(course, [{ id: "you", name: "You", initials: "Y", you: true, value: course.length * trip / 1000 }], "km", "you");
    const trail = scene.trails.features[0].geometry.coordinates;
    expect(trail.at(-1)).toEqual(scene.selected?.coordinate);
    const multiLap = trip > 1;
    expect(trail.length).toBeGreaterThan(2);
    if (multiLap) {
      expect(trail.length).toBeGreaterThan(course.coordinates.length);
    }
  }
});

it("keeps each racer's trail aligned through bends, turnarounds, and the date line", () => {
  for (const course of [createRaceCourse("Corner", [[0, 0], [.01, 0], [.01, .01]]), createRaceCourse("Date line", [[179.99, 0], [-179.99, .01]])]) {
    for (const metres of [course.metres[1] - 1, course.metres[1], course.length * .3, course.length]) {
      const lanes = [{ id: "a", name: "A", initials: "A", you: true, value: metres / 1000 }, { id: "b", name: "B", initials: "B", value: metres / 1000 }];
      const outbound = raceCourseScene(course, lanes, "km", "b", false);
      const inbound = raceCourseScene(course, lanes.map(l => ({ ...l, value: (2 * course.length - metres) / 1000 })), "km", "b", false);
      for (let i = 0; i < 2; i++) {
        expect(distance(outbound.markers.features[i].geometry.coordinates, inbound.markers.features[i].geometry.coordinates, { units: "meters" })).toBeLessThan(.001);
        expect(outbound.trails.features[i].geometry.coordinates.at(-1)).toEqual(outbound.markers.features[i].geometry.coordinates);
        expect(inbound.trails.features[i].geometry.coordinates.at(-1)).toEqual(inbound.markers.features[i].geometry.coordinates);
      }
      expect(outbound.selected?.coordinate).toEqual(
        outbound.trails.features.find((trail) => trail.id === outbound.selected?.id)?.geometry.coordinates.at(-1),
      );
    }
  }
});

it("labels every real racer independently of selection", () => {
  const course = createRaceCourse("Street", [[0, 0], [.02, 0]]);
  const lanes = [{ id: "you", name: "You", initials: "Y", you: true, value: .5 }, { id: "a", name: "A", initials: "A", value: 1 }, { id: "b", name: "B", initials: "B", value: .4 }, { id: "past", name: "Past", initials: "P", ghost: true, value: 100 }];
  const scene = raceCourseScene(course, lanes, "km", "a");
  expect(scene.callouts.map(lane => lane.id)).toEqual(["you", "a", "b"]);
  expect(courseAthleteDetail(lanes, lanes[0], "km")).toBe("2nd · 0.5 km");
  expect(courseAthleteDetail(lanes, lanes[1], "km")).toBe("1st · 1.0 km");
  expect(courseAthleteDetail(lanes, lanes[2], "km")).toBe("3rd · 0.4 km");
  const reselected = raceCourseScene(course, lanes, "km", "you");
  expect(reselected.callouts.map(lane => lane.id)).toEqual(["you", "a", "b"]);
  expect(reselected.callouts.map(lane => lane.callout)).toEqual(scene.callouts.map(lane => lane.callout));
  expect(new Set(scene.callouts.map(lane => `${lane.callout.left}:${lane.callout.y}`)).size).toBe(3);
});


it("keeps the initial ground span stable across viewport sizes and latitudes", () => {
  const zoom = courseInitialZoom(0, 600, 0);
  expect(78271.516964 / 2 ** zoom * 600).toBeCloseTo(500);
  expect(courseInitialZoom(0, 1200, 0)).toBeCloseTo(zoom + 1);
  expect(courseInitialZoom(60, 600, 0)).toBeCloseTo(zoom - 1);
  expect(courseInitialZoom(0, 600, 60)).toBeCloseTo(zoom + Math.log2(3));
  expect(courseInitialZoom(0, 600, 85)).toBeCloseTo(zoom + Math.log2(3) + 3);
  expect(courseInitialZoom(0, 0, 60)).toBe(courseInitialZoom(0, 600, 60));
});

it.each(["km", "mi"])("includes reachable preview rivals using competition distance in %s", unit => {
  const metresPerUnit = unit === "mi" ? 1609.344 : 1000;
  const lanes = [
    { id: "you", you: true, metres: 5000 },
    { id: "ahead", metres: 5200 },
    { id: "behind", metres: 4800 },
    { id: "far", metres: 5900 },
    { id: "past", ghost: true, metres: 5000 },
  ].map(lane => ({ ...lane, name: lane.id, initials: "", value: lane.metres / metresPerUnit }));
  const preview = coursePreviewLanes(lanes, unit);
  expect(preview.map(lane => lane.id)).toEqual(["you", "ahead", "behind", "far"]);
  expect(preview.find(lane => lane.id === "you")?.rank).toBe(3);
  expect(preview.find(lane => lane.id === "you")?.leader).toBe(false);
  expect(courseAthleteDetail(preview, preview.find(lane => lane.id === "you")!, unit)).toContain("3rd ·");
  expect(coursePreviewLanes(lanes.filter(lane => !lane.you), unit)).toEqual([]);
  expect(coursePreviewLanes(lanes, "pts")).toEqual([]);
});

it("labels last counted activity with volume and recency", () => {
  const lanes = [
    { id: "you", name: "You", initials: "Y", you: true, value: 3.2 },
    {
      id: "peer",
      name: "Peer",
      initials: "P",
      value: 4.5,
      lastUpdated: "2026-10-18T11:00:00Z",
      lastActivityVolume: 2.1,
    },
  ];
  expect(courseAthleteSubdetail(lanes, lanes[1]!, "km", new Date("2026-10-18T12:00:00Z"))).toBe(
    "+2.1 km • 1h ago",
  );
});

it("keeps you in a center start position regardless of ID sorting or selected rival", () => {
  const course = createRaceCourse("Street", [[0, 0], [.01, 0]]);
  for (const count of [3, 8]) {
    const lanes = Array.from({ length: count }, (_, i) => ({ id: i === 0 ? "z-you" : `a-${i}`, name: "Athlete", initials: "A", you: i === 0, value: 0 }));
    const scene = raceCourseScene(course, lanes, "km", "a-1");
    const you = scene.callouts.find(lane => lane.you)!;
    expect(Math.abs(you.lateralMetres)).toBeCloseTo(count % 2 ? 0 : 4);
    expect(new Set(scene.callouts.map(lane => lane.lateralMetres)).size).toBe(count);
  }
});

it("tracks goal pin scale to the focal portrait diameter across zoom", () => {
  expect(courseBenchmarkPinScale(17)).toBeCloseTo(1, 1);
  expect(courseBenchmarkPinScale(11)).toBeLessThan(1);
  expect(courseBenchmarkPinScale(11)).toBeGreaterThan(0.4);
  expect(courseBenchmarkPinScale(14)).toBeLessThan(courseBenchmarkPinScale(16));
});

it("sizes the goal map pin with zoom and anchors on the pin tip", () => {
  const layout = courseGoalPinLayout(17);
  expect(layout.anchorX).toBe(0.5);
  expect(layout.anchorY).toBe(1);
  expect(layout.pinHeight).toBeGreaterThan(layout.pinWidth);

  const overview = courseGoalPinLayout(11);
  expect(overview.pinWidth).toBeLessThan(layout.pinWidth);
  expect(overview.pinWidth).toBeGreaterThanOrEqual(14);
  expect(overview.width).toBeGreaterThanOrEqual(COURSE_GOAL_LABEL_MIN_WIDTH);
});

it("scales course portrait radius down when zoomed out and enforces strict min and max caps", () => {
  expect(coursePortraitRadius(22, true)).toBe(COURSE_PORTRAIT_MAX_RADIUS);
  expect(coursePortraitRadius(17, true)).toBe(COURSE_PORTRAIT_MAX_RADIUS);
  expect(coursePortraitRadius(17, false)).toBeLessThan(COURSE_PORTRAIT_MAX_RADIUS);
  expect(coursePortraitRadius(14, true)).toBeGreaterThan(COURSE_PORTRAIT_MIN_RADIUS);
  expect(coursePortraitRadius(14, true)).toBeLessThan(COURSE_PORTRAIT_MAX_RADIUS);
  expect(coursePortraitRadius(11, true)).toBe(COURSE_PORTRAIT_MIN_RADIUS);
  expect(coursePortraitRadius(6, true)).toBe(COURSE_PORTRAIT_MIN_RADIUS);
  expect(coursePortraitRadius(6, false)).toBeLessThanOrEqual(COURSE_PORTRAIT_MIN_RADIUS);
});

it("keeps route line width scaled to street lanes with min and max bounds", () => {
  expect(raceCourseLineWidthExpression(true)).toEqual(["interpolate", ["exponential", 2], ["zoom"], 13, 3, 16, 7, 19, 22, 20, 26]);
  expect(raceCourseLineWidthExpression(false)).toEqual(["interpolate", ["exponential", 2], ["zoom"], 13, 2, 16, 4, 19, 11, 20, 14]);
});

it("abbreviates both the Steps card total and recent contribution", () => {
  const lane = { id: "you", name: "You", initials: "Y", value: 10000, lastActivityVolume: 8240, lastUpdated: "2026-10-19T09:00:00Z" };
  expect(courseAthleteDetail([lane], lane, "steps")).toContain("10K steps");
  expect(courseAthleteSubdetail([lane], lane, "steps", new Date("2026-10-19T10:00:00Z"))).toContain("+8.2K steps");
});

it("keeps the earned replay course geometry stable across turnarounds", () => {
  const course = createRaceCourse("Replay", [[0.1, 0.1], [0.101, 0.1], [0.101, 0.101]]);
  const scene = (metres: number) => raceCourseScene(course, [
    { id: "you", name: "You", initials: "Y", you: true, value: metres },
  ], "steps", "you", true, true);
  const trail = (metres: number) => scene(metres).trails.features[0]!.geometry.coordinates;
  expect(trail(course.length * 0.5).at(-1)).toEqual(scene(course.length * 0.5).selected!.coordinate);
  for (const metres of [course.length, course.length * 1.5, course.length * 2.5]) {
    const full = trail(metres);
    expect(full[0]).toEqual(course.coordinates[0]);
    expect(full.at(-1)).toEqual(course.coordinates.at(-1));
    expect(full.length).toBeGreaterThanOrEqual(course.coordinates.length);
  }
});
