import { describe, expect, it } from "vitest";
import {
  buildCourseMinimap,
  courseMinimapPointAtMetres,
  courseMinimapProgressPath,
  projectCourseMinimapPoint,
  raceMetresToEffort,
} from "./course-minimap";
import { createRaceCourse, raceEffortMetres } from "./race-course";

const straightCourse = createRaceCourse("Straight", [
  [0, 0],
  [0, 0.02], // ~2.22 km north
]);

describe("course-minimap", () => {
  it("inverts raceEffortMetres for supported units", () => {
    for (const unit of ["km", "mi", "steps"]) {
      const value = unit === "steps" ? 1234 : 3.5;
      const metres = raceEffortMetres(value, unit)!;
      expect(raceMetresToEffort(metres, unit)).toBeCloseTo(value, 6);
    }
    expect(raceMetresToEffort(100, "hrs")).toBeNull();
  });

  it("shows full route up to finishRouteMetres before anyone finishes", () => {
    const finish = 1500;
    const model = buildCourseMinimap(
      straightCourse,
      [
        { id: "you", value: 0.4, you: true },
        { id: "peer", value: 0.9 },
      ],
      "km",
      { selectedId: "you", finishRouteMetres: finish, width: 100, height: 120, padding: 10 },
    );

    expect(model.maxMetres).toBe(finish);
    expect(model.maxValue).toBeCloseTo(1.5, 5);
    expect(model.finishMetres).toBe(finish);
    expect(model.finish).not.toBeNull();
    expect(model.athletes.find((a) => a.id === "you")?.selected).toBe(true);
    expect(model.athletes.find((a) => a.id === "peer")?.selected).toBe(false);
    // Northbound straight course: start is below finish in SVG y-axis
    expect(model.start.y).toBeGreaterThan(model.finish!.y);
    for (const p of model.points) {
      expect(p.x).toBeGreaterThanOrEqual(9.9);
      expect(p.x).toBeLessThanOrEqual(90.1);
      expect(p.y).toBeGreaterThanOrEqual(9.9);
      expect(p.y).toBeLessThanOrEqual(110.1);
    }
  });

  it("extends past finish up to furthest athlete while keeping finish marker", () => {
    const finish = 1000;
    const model = buildCourseMinimap(
      straightCourse,
      [
        { id: "you", value: 0.5, you: true },
        { id: "leader", value: 1.8 },
      ],
      "km",
      { finishRouteMetres: finish },
    );

    expect(model.maxMetres).toBeCloseTo(1800, 3);
    expect(model.finish).not.toBeNull();
    const finishOnRoute = courseMinimapPointAtMetres(model, finish);
    expect(model.finish!.x).toBeCloseTo(finishOnRoute.x, 3);
    expect(model.finish!.y).toBeCloseTo(finishOnRoute.y, 3);
  });

  it("clamps route to course.length on return legs and marks returning athletes", () => {
    const overshootKm = (straightCourse.length + 400) / 1000;
    const model = buildCourseMinimap(
      straightCourse,
      [{ id: "leader", value: overshootKm, you: true }],
      "km",
      { finishRouteMetres: 1000 },
    );

    expect(model.maxMetres).toBeCloseTo(straightCourse.length, 3);
    expect(model.athletes[0]!.returning).toBe(true);
    expect(model.athletes[0]!.routeMetres).toBeCloseTo(straightCourse.length - 400, 1);
    expect(model.finish).not.toBeNull();
  });

  it("projects tapped points back onto the route and clips progress paths", () => {
    const bent = createRaceCourse("Bent", [
      [0, 0],
      [0.01, 0],
      [0.01, 0.01],
    ]);
    const model = buildCourseMinimap(bent, [{ id: "you", value: 0.5, you: true }], "km", {
      width: 100,
      height: 100,
      padding: 10,
      finishRouteMetres: bent.length,
    });

    const target = bent.length * 0.75;
    const pt = courseMinimapPointAtMetres(model, target);
    const hit = projectCourseMinimapPoint(model, pt.x + 2, pt.y);
    expect(hit.metres).toBeCloseTo(target, 0);
    expect(hit.distance).toBeCloseTo(2, 3);

    expect(courseMinimapProgressPath(model, 0)).toBe("");
    const midPath = courseMinimapProgressPath(model, bent.length * 0.5);
    expect(midPath.startsWith("M")).toBe(true);
  });
});
