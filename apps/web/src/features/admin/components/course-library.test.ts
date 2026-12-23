import { createElement } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { RouteOverview } from "@/features/you/admin-route-shared";
import { CourseLibrary, filterCourses } from "./course-library";

type Course = RouteOverview["catalog"][number];
const course = (id: string, patch: Partial<Course> = {}): Course => ({
  id, name: id, location: "New York", is_active: true, updated_at: "2026-10-28T12:00:00Z",
  inRotation: true, frozenWeeks: 2, upcomingWeeks: 1, match_status: "matched", ...patch,
});
const courses = [
  course("park-loop", { name: "Central Park" }),
  course("marin-loop", { name: "Marin Headlands", location: "California", inRotation: false, is_active: false, match_status: "flagged" }),
  course("unreported", { match_status: null }),
];

it("matches names, locations and IDs and combines rotation and QA filters", () => {
  expect(filterCourses(courses, "CENTRAL york", "active", "matched").map(row => row.id)).toEqual(["park-loop"]);
  expect(filterCourses(courses, "marin-loop", "inactive", "flagged").map(row => row.id)).toEqual(["marin-loop"]);
  expect(filterCourses(courses, "", "all", "unreported").map(row => row.id)).toEqual(["unreported"]);
  expect(filterCourses(courses, "California", "active", "all")).toEqual([]);
});

let renderer: ReactTestRenderer;
const onEdit = vi.fn();
const button = (text: string) => renderer.root.findAllByType("button").find(node => node.children.includes(text))!;
beforeEach(() => { vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true); onEdit.mockReset(); });
afterEach(async () => { await act(async () => renderer?.unmount()); vi.unstubAllGlobals(); });

it("pages the gallery, switches to a table and retains the edit action", async () => {
  const rows = Array.from({ length: 14 }, (_, i) => course(`course-${i}`));
  await act(async () => { renderer = create(createElement(CourseLibrary, { courses: rows, busy: false, onEdit })); });
  expect(renderer.root.findAllByType("article")).toHaveLength(12);
  await act(async () => button("Next").props.onClick());
  expect(renderer.root.findAllByType("article")).toHaveLength(2);
  await act(async () => button("Table").props.onClick());
  expect(renderer.root.findAllByType("table")).toHaveLength(1);
  expect(renderer.root.findAllByType("tbody")[0].findAllByType("tr")).toHaveLength(2);
  await act(async () => button("Edit").props.onClick());
  expect(onEdit).toHaveBeenCalledWith("course-12");
});

it("shows a distinct no-match state and clears filters", async () => {
  await act(async () => { renderer = create(createElement(CourseLibrary, { courses, busy: false, onEdit })); });
  const search = renderer.root.findByProps({ type: "search" });
  await act(async () => search.props.onChange({ target: { value: "missing" } }));
  expect(renderer.root.findByType("h3").children.join("")).toBe("No matching courses");
  await act(async () => button("Clear filters").props.onClick());
  expect(renderer.root.findAllByType("article")).toHaveLength(3);
});

it("requests preview geometry only after the gallery card approaches the viewport", async () => {
  let intersect!: () => void;
  vi.stubGlobal("IntersectionObserver", class {
    constructor(callback: IntersectionObserverCallback) {
      intersect = () => callback([{ isIntersecting: true } as IntersectionObserverEntry], this as unknown as IntersectionObserver);
    }
    observe() {}
    disconnect() {}
  });
  const fetcher = vi.fn().mockResolvedValue(Response.json({
    preview: { coordinates: [[0, 0], [.02, 0]], source: "raw", distanceM: 2200 },
  }));
  vi.stubGlobal("fetch", fetcher);
  await act(async () => {
    renderer = create(createElement(CourseLibrary, { courses: [courses[0]!], busy: false, onEdit }), { createNodeMock: () => ({}) });
  });
  expect(fetcher).not.toHaveBeenCalled();
  await act(async () => intersect());
  expect(fetcher).toHaveBeenCalledWith("/api/admin/routes?id=park-loop&preview=1", expect.objectContaining({ cache: "no-store" }));
  expect(renderer.root.findByProps({ "aria-label": "Central Park, raw route outline" })).toBeDefined();
});
