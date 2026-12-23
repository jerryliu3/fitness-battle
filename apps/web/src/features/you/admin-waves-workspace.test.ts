import { createElement, type ReactNode } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { AdminWavesWorkspace } from "./admin-waves-workspace";
import { RouteMapPreview } from "./admin-route-shared";
import { buildAdminWaveIndex, type AdminWaveDetail } from "@/lib/admin-wave-overview";

vi.mock("@/ui/sheet", () => ({ Sheet: ({ children, open }: { children: ReactNode; open: boolean }) => open ? children : null }));
const upcoming = "2099-01-05T11:00:00.000Z";
const past = "2020-01-06T11:00:00.000Z";
const legacyAssignment = { wave_start: upcoming, route_id: "legacy-course", route_name: "Legacy course", created_at: upcoming, started: false, autoRouteId: "legacy-course", matchesRotation: true };
const entries = buildAdminWaveIndex([{ wave_start: upcoming }, { wave_start: past }], [legacyAssignment], []);
const legacy = { routeId: "legacy-course", routeName: "Legacy course", coordinates: [[2, 0], [2, .02]] as [number, number][], distanceM: 2000, createdAt: upcoming };
const event = { routeId: "event-course", routeName: "Event course", coordinates: [[1, 0], [1, .02]] as [number, number][], distanceM: 2000, createdAt: upcoming, eventKey: "running" };
let renderer: ReactTestRenderer;
const fetcher = vi.fn();
const button = (text: string) => renderer.root.findAllByType("button").find(node => node.children.includes(text))!;
const posts = () => fetcher.mock.calls.filter(call => call[1]?.method === "POST");

beforeEach(async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("fetch", fetcher);
  fetcher.mockReset();
  fetcher.mockImplementation(async (url: string, init?: RequestInit) => {
    if (init?.method === "POST") return Response.json({ refreshed: { weekly_event_venues: 1, weekly_race_routes: 1 }, assignment: {} });
    if (url.includes("waveIndex")) return Response.json({ waveIndex: { entries }, routes: [{ id: "legacy-course", name: "Legacy", is_active: true }, { id: "other-course", name: "Other", is_active: true }] });
    const start = new URL(url, "https://test").searchParams.get("waveDetail");
    const detail: AdminWaveDetail = { key: `wave:${start}`, legacy: start === upcoming ? legacy : null, eventVenues: start === upcoming ? [event] : [], participants: [] };
    return Response.json({ detail });
  });
  await act(async () => { renderer = create(createElement(AdminWavesWorkspace)); });
});
afterEach(async () => { await act(async () => renderer.unmount()); vi.unstubAllGlobals(); });

it("renders the two stored geometries separately and does not fetch catalog geometry", () => {
  expect(renderer.root.findAllByType(RouteMapPreview).map(node => node.props.coordinates)).toEqual([event.coordinates, legacy.coordinates]);
  expect(fetcher.mock.calls.every(call => !String(call[0]).includes("?id="))).toBe(true);
});
it("filters to past waves, removes override and refresh controls and shows missing snapshots", async () => {
  const filters = renderer.root.findAllByType("button").filter(node => node.props.className === "waves-filter");
  await act(async () => filters[3]!.props.onClick());
  expect(renderer.root.findAllByType(RouteMapPreview)).toHaveLength(0);
  expect(renderer.root.findAllByProps({ "aria-label": "Override catalog route" })).toHaveLength(0);
  expect(button("Apply catalog maps to this wave and week")).toBeUndefined();
  expect(renderer.root.findAllByType("h3").some(node => node.children.includes("No stored event venues"))).toBe(true);
});
it("requires confirmation for scoped refresh and retains the receipt through the detail reload", async () => {
  await act(async () => button("Apply catalog maps to this wave and week").props.onClick());
  expect(posts()).toHaveLength(0);
  await act(async () => button("Cancel").props.onClick());
  expect(posts()).toHaveLength(0);
  await act(async () => button("Apply catalog maps to this wave and week").props.onClick());
  await act(async () => button("Refresh snapshots").props.onClick());
  expect(posts()).toHaveLength(1);
  expect(JSON.parse(posts()[0]![1].body)).toEqual({ waveStart: upcoming });
  expect(renderer.root.findAllByType("p").some(node => node.props.role === "status" && node.children.join("").includes("Refreshed 1 event venue"))).toBe(true);
  expect(renderer.root.findAllByType(RouteMapPreview)).toHaveLength(2);
});
it("saves a changed upcoming legacy route with the existing assignment endpoint", async () => {
  const select = renderer.root.findByType("select");
  expect(button("Save wave assignment").props.disabled).toBe(true);
  await act(async () => select.props.onChange({ target: { value: "other-course" } }));
  await act(async () => button("Save wave assignment").props.onClick());
  expect(posts()[0]![0]).toBe("/api/admin/routes/assign");
  expect(JSON.parse(posts()[0]![1].body)).toEqual({ waveStart: upcoming, routeId: "other-course" });
});
