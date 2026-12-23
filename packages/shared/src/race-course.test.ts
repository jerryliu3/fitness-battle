import { bearing } from "@turf/turf";
import { describe, expect, it, vi } from "vitest";
import { courseReplayPose, courseTravelFraction, createRaceCourse, raceCourseDisplayLine, raceCourseFinishCheckerFill, raceCourseFinishLabelFeature, raceCoursePosition, raceCourseRacerPosition, raceCourseTrail, raceEffortMetres, createCourseCamera, type CourseCameraPose } from "./race-course";
import type { LngLat } from "./routeGeoUtils";
const course = createRaceCourse("City", [[0, 0], [.001, 0], [.001, .002]]);
describe("race courses", () => {
  it("indexes distance, removes duplicates and preserves distance units", () => {
    const duplicate = createRaceCourse("City", [[0, 0], [0, 0], [.001, 0]]);
    expect(duplicate.metres).toHaveLength(2);
    expect(raceCoursePosition(course, -20).coordinate).toEqual([0, 0]);
    expect(raceCoursePosition(course, course.metres[1]).coordinate[0]).toBeCloseTo(.001);
    const trail = raceCourseTrail(course, 200);
    expect(trail).toEqual(raceCourseDisplayLine(course, 0, 200, 0));
    expect(trail.length).toBeGreaterThan(2);
    expect(trail[0]).toEqual(raceCourseRacerPosition(course, 0, 0).coordinate);
    expect(trail.at(-1)).toEqual(raceCoursePosition(course, 200).coordinate);
    expect(raceEffortMetres(1, "mi")).toBe(1609.344);
    expect(raceEffortMetres(1200, "steps")).toBe(1200);
    expect(raceEffortMetres(10, "pts")).toBeNull();
  });
  it("smooths sharp stored vertices on display-only compete trails", () => {
    const sharp = createRaceCourse("Corner", [[0, 0], [.003, 0], [.003, .003]]);
    const maxTurn = (coordinates: readonly LngLat[]) => {
      let peak = 0;
      for (let index = 1; index < coordinates.length - 1; index++) {
        const a = coordinates[index - 1]!;
        const b = coordinates[index]!;
        const c = coordinates[index + 1]!;
        const diff = Math.abs(bearing(a, b) - bearing(b, c));
        peak = Math.max(peak, diff > 180 ? 360 - diff : diff);
      }
      return peak;
    };
    const display = raceCourseDisplayLine(sharp, 0, sharp.length);
    expect(display[0]).toEqual(sharp.coordinates[0]);
    expect(display.at(-1)).toEqual(sharp.coordinates.at(-1));
    expect(display.length).toBeGreaterThan(8);
    expect(maxTurn(sharp.coordinates)).toBeGreaterThan(85);
    expect(maxTurn(display)).toBeLessThan(80);
    const lap = raceCourseTrail(sharp, sharp.length * 1.4);
    expect(lap.length).toBeGreaterThan(8);
    expect(lap.at(-1)).toEqual(raceCoursePosition(sharp, sharp.length * 1.4).coordinate);
  });
  it("retraces the course indefinitely while preserving total distance and covered trails", () => {
    const length = course.length;
    for (const trips of [0, 2, 20_000]) {
      const outbound = raceCoursePosition(course, (trips + .25) * length);
      const inbound = raceCoursePosition(course, (trips + 1.75) * length);
      expect(inbound.coordinate[0]).toBeCloseTo(outbound.coordinate[0]);
      expect(inbound.coordinate[1]).toBeCloseTo(outbound.coordinate[1]);
      expect(outbound.returning).toBe(false);
      expect(inbound.returning).toBe(true);
      expect(inbound.metres).toBe((trips + 1.75) * length);
      expect(Math.abs(inbound.heading - outbound.heading)).toBeCloseTo(180);
    }
    expect(raceCoursePosition(course, length).coordinate).toEqual(course.coordinates.at(-1));
    expect(raceCoursePosition(course, length).returning).toBe(true);
    expect(raceCoursePosition(course, 2 * length).coordinate).toEqual(course.coordinates[0]);
    expect(raceCoursePosition(course, 2 * length).returning).toBe(false);
    for (const progress of [1.5 * length, 20 * length]) {
      const trail = raceCourseTrail(course, progress);
      expect(trail[0]).toEqual(course.coordinates[0]);
      expect(trail.at(-1)).toEqual(raceCoursePosition(course, progress).coordinate);
    }
  });
  it("builds a ground checker fill and oriented Goal label for the finish band", () => {
    const finish = raceCourseFinishCheckerFill(course, course.length * 0.9, 15);
    const finishZoomedIn = raceCourseFinishCheckerFill(course, course.length * 0.9, 21);
    expect(finish.features.length).toBe(16);
    expect(finish.features[0]?.geometry.type).toBe("Polygon");
    expect(new Set(finish.features.map(f => f.properties.fill))).toEqual(new Set(["#ffffff", "#111418"]));
    expect(finishZoomedIn).toEqual(finish);

    const eastCourse = createRaceCourse("East", [[0, 0], [0.02, 0]]);
    const label = raceCourseFinishLabelFeature(eastCourse, eastCourse.length * 0.5);
    expect(label.features[0]?.properties.label).toBe("Goal");
    const start = raceCourseFinishLabelFeature(eastCourse, 0, false, "Start");
    expect(start.features[0]?.properties.label).toBe("Start");
    expect(label.features[0]?.properties.bearing).toBeCloseTo(90, 1);

    const southCourse = createRaceCourse("South", [[0, 0.02], [0, 0]]);
    const south3d = raceCourseFinishLabelFeature(southCourse, southCourse.length * 0.5, false).features[0]!;
    const south2d = raceCourseFinishLabelFeature(southCourse, southCourse.length * 0.5, true).features[0]!;
    expect(south3d.properties.bearing).toBeCloseTo(180, 1);
    expect(south2d.properties.bearing).toBeCloseTo(0, 1);
    const midLat = raceCoursePosition(southCourse, southCourse.length * 0.5).coordinate[1];
    // 3D places Goal just past the finish along travel (South), while north-up 2D places it on the North edge.
    expect(south3d.geometry.coordinates[1]).toBeLessThan(midLat);
    expect(south2d.geometry.coordinates[1]).toBeGreaterThan(midLat);
  });

  it("points the chase camera along the return leg without turning early", () => {
    const straight = createRaceCourse("Street", [[0, 0], [.01, 0]]);
    const move = vi.fn();
    const camera = createCourseCamera({ read: () => ({ center: [0, 0], zoom: 16, pitch: 60, bearing: 0 }), stop() {}, move });
    for (const [metres, heading] of [[straight.length - 1, 90], [straight.length, -90], [straight.length + 50, -90], [2 * straight.length, 90]]) {
      camera.focus(straight, metres);
      expect(move.mock.calls.at(-1)![0].bearing).toBeCloseTo(heading);
    }
  });
  it("rejects invalid coordinates", () => {
    expect(() => createRaceCourse("Bad", [[0, 0], [181, 0]])).toThrow();
  });
  it("takes the short route across the antimeridian", () => {
    const dateLine = createRaceCourse("Date line", [[179.99, 0], [-179.99, 0]]);
    expect(dateLine.length).toBeLessThan(2300);
    expect(Math.abs(raceCoursePosition(dateLine, dateLine.length / 2).coordinate[0])).toBeCloseTo(180);
  });
  it("lets direct manipulation cancel following and explicit focus resume it", () => {
    let pose: CourseCameraPose = { center: [0, 0], zoom: 16, pitch: 60, bearing: 0 };
    const stop = vi.fn(), move = vi.fn((next: CourseCameraPose) => { pose = next; });
    const camera = createCourseCamera({ read: () => pose, stop, move });
    camera.focus(course, 100); expect(camera.following).toBe(true);
    camera.interrupt(); move.mockClear(); camera.focus(course, 200, true); expect(move).not.toHaveBeenCalled();
    camera.focus(course, 200); expect(move).toHaveBeenCalledTimes(1);
    camera.dimension("2d"); expect(pose.pitch).toBe(0); expect(pose.bearing).toBe(0);
    camera.zoom(50); expect(pose.zoom).toBe(22); expect(camera.following).toBe(false);
    camera.zoom(-50); expect(pose.zoom).toBe(0);
    expect(stop).toHaveBeenCalled();
  });
  it("honors reduced motion for every camera command", () => {
    const move = vi.fn(); const camera = createCourseCamera({ read: () => ({ center: [0, 0], zoom: 16, pitch: 0, bearing: 0 }), stop() {}, move }, true);
    camera.focus(course, 200); camera.dimension("3d"); camera.zoom(1); camera.overview(course);
    expect(move.mock.calls.every(call => call[1] === 0)).toBe(true);
  });
});

it("seeks along the course heading through return trips without resetting zoom or following", () => {
  let pose: CourseCameraPose = { center: [0, 0], zoom: 14, pitch: 35, bearing: 72 };
  const move = vi.fn((next: CourseCameraPose, _duration: number) => { pose = next; }), stop = vi.fn();
  const camera = createCourseCamera({ read: () => pose, stop, move });
  for (const fraction of [0, .25, 1, 1.25, 2, 20_000.25]) {
    camera.seek(course, course.length * fraction);
    expect(pose.center).toEqual(raceCoursePosition(course, course.length * fraction).coordinate);
    expect(pose).toMatchObject({ zoom: 14, pitch: 85 });
    expect(Number.isFinite(pose.bearing)).toBe(true);
    expect(move.mock.lastCall![1]).toBe(0);
    expect(camera.following).toBe(false);
  }
  const straight = createRaceCourse("Straight", [[0, 0], [.01, 0]]);
  camera.seek(straight, 100); expect(pose.bearing).toBeCloseTo(90);
  camera.seek(straight, straight.length + 100); expect(pose.bearing).toBeCloseTo(-90);
  move.mockClear();
  camera.focus(course, 200, true);
  expect(move).not.toHaveBeenCalled();
  camera.focus(course, 200);
  expect(move).toHaveBeenCalledOnce();
  expect(camera.following).toBe(true);
  expect(stop).toHaveBeenCalled();
});

it("keeps the street-level replay angle, backs out for distant rivals and frames across the date line", () => {
  const you = {metres:100,lateralMetres:0}, peer = {metres:105,lateralMetres:28};
  const wide = courseReplayPose(course,you,peer,0), close = courseReplayPose(course,you,peer,1);
  expect(wide.pitch).toBe(85);
  expect(close.pitch).toBe(85);
  expect(courseReplayPose(course, you, {...peer, metres:300}, 1).pitch).toBe(close.pitch);
  expect(close.zoom).toBe(wide.zoom);
  expect(close.center).toEqual(wide.center);
  expect(courseReplayPose(course, you, peer, 1, .6).zoom).toBeGreaterThan(close.zoom);
  expect(courseReplayPose(course, you, peer, 0, .6)).toEqual(wide);
  expect(courseReplayPose(course, you, peer, 1, 2).zoom).toBeLessThanOrEqual(22);
  expect(courseReplayPose(course,you,{...peer,metres:300},1).zoom).toBeLessThan(close.zoom);
  const dateLine = createRaceCourse("Date line", [[179.99,0],[-179.99,0]]);
  expect(Math.abs(courseReplayPose(dateLine,{metres:1050,lateralMetres:0},{metres:1200,lateralMetres:0},1).center[0])).toBeGreaterThan(179.9);
});

it("traces curved course distance forward, backward, and from an interrupted journey", () => {
  let pose: CourseCameraPose = { center: [0, 0], zoom: 16, pitch: 60, bearing: 0 };
  let sample: ((fraction: number) => CourseCameraPose) | undefined;
  const trace = vi.fn((next: (fraction: number) => CourseCameraPose) => { sample = next; });
  const camera = createCourseCamera({ read: () => pose, move: next => { pose = next; }, stop() {}, trace });
  camera.focus(course, 50);
  camera.focus(course, 300);
  expect(trace).toHaveBeenCalledOnce();
  pose = sample!(.5);
  expect(pose.center).toEqual(raceCoursePosition(course, 175).coordinate);
  camera.focus(course, 25);
  pose = sample!(.5);
  expect(pose.center).toEqual(raceCoursePosition(course, 100).coordinate);
  expect(camera.courseMetres).toBe(100);
  expect(pose.zoom).toBe(16);
});

it("eases route progress with a faster middle segment", () => {
  expect(courseTravelFraction(0)).toBe(0);
  expect(courseTravelFraction(1)).toBe(1);
  expect(courseTravelFraction(0.5)).toBeGreaterThan(0.4);
});

it("travelAlong keeps following and traces the route", () => {
  const trace = vi.fn();
  const camera = createCourseCamera({ read: () => ({ center: [0, 0], zoom: 16, pitch: 60, bearing: 0 }), move() {}, stop() {}, trace });
  camera.focus(course, 50);
  trace.mockClear();
  camera.travelAlong(course, 300);
  expect(trace).toHaveBeenCalledOnce();
  expect(camera.following).toBe(true);
});

it("skips route animation with reduced motion", () => {
  const trace = vi.fn(), move = vi.fn();
  const camera = createCourseCamera({ read: () => ({ center: [0, 0], zoom: 16, pitch: 60, bearing: 0 }), move, stop() {}, trace }, true);
  camera.focus(course, 50); camera.focus(course, 300);
  expect(trace).not.toHaveBeenCalled();
  expect(move.mock.lastCall![1]).toBe(0);
});


it("reverses along the race without turning the camera around", () => {
  const straight = createRaceCourse("Straight", [[0, 0], [.02, 0]]);
  let pose: CourseCameraPose = { center: straight.coordinates[0], zoom: 16, pitch: 60, bearing: 90 };
  let sample: ((fraction: number, elapsed?: number) => CourseCameraPose) | undefined;
  const camera = createCourseCamera({ read: () => pose, stop() {}, move: next => { pose = next; }, trace: next => { sample = next; } });
  camera.focus(straight, 800); camera.focus(straight, 200);
  pose = sample!(.5, 16);
  expect(pose.center).toEqual(raceCoursePosition(straight, 500).coordinate);
  expect(pose.bearing).toBeCloseTo(90);
});

it("smooths turn headings across frames, including north wraparound and automatic travel", () => {
  let pose: CourseCameraPose = { center: [0, 0], zoom: 16, pitch: 60, bearing: 90 };
  let sample: ((fraction: number, elapsed?: number) => CourseCameraPose) | undefined;
  const trace = vi.fn((next: (fraction: number, elapsed?: number) => CourseCameraPose) => { sample = next; });
  const camera = createCourseCamera({ read: () => pose, stop() {}, move: next => { pose = next; }, trace });
  camera.focus(course, 40); camera.focus(course, 250, true);
  expect(trace).toHaveBeenCalledOnce();
  let previous = pose.bearing;
  for (let frame = 1; frame <= 180; frame++) {
    pose = sample!(Math.min(1, frame / 100), frame * 16);
    expect(Math.abs(pose.bearing - previous)).toBeLessThanOrEqual(2.881);
    previous = pose.bearing;
  }
  expect(Math.abs(pose.bearing)).toBeLessThan(1);
  const north = createRaceCourse("North", [[0, 0], [0, .02]]);
  pose = { ...pose, bearing: 359 };
  camera.anchor(north, 100); camera.focus(north, 500);
  const wrapped = sample!(.5, 16);
  expect(wrapped.bearing).toBeGreaterThan(359);
  expect(wrapped.bearing).toBeLessThan(361);
});
