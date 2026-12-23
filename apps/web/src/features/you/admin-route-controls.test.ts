import { createElement, type ReactNode } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { RouteMapPreview } from "./admin-route-shared";
import { AdminRoutesWorkspace } from "./admin-routes-workspace";
vi.mock("@/ui/sheet", () => ({ Sheet: ({ children, open }: { children: ReactNode; open: boolean }) => open ? children : null }));
let renderer: ReactTestRenderer;
let fetcher: ReturnType<typeof vi.fn>;
const saved = { id: "park-loop", name: "Park", location: "", coordinates: [[0, 0], [.02, 0]], is_active: true, updated_at: "2026-10-28T14:00:00Z" };
const emptyOverview = { surfaces: [], catalog: [], assignments: [], activeIds: [] };
const button = (text: string) => renderer.root.findAllByType("button").find(node => node.children.includes(text))!;
const input = (label: string) => renderer.root.findAllByType("label").find(node => node.children.includes(label))!.findByType("input");
beforeEach(async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  fetcher = vi.fn().mockResolvedValue(Response.json({ routes: [], overview: emptyOverview }));
  vi.stubGlobal("fetch", fetcher);
  await act(async () => { renderer = create(createElement(AdminRoutesWorkspace)); });
});
afterEach(async () => { await act(async () => renderer.unmount()); vi.unstubAllGlobals(); });
it("previews a GPX draft before saving and retains the returned revision for later edits", async () => {
  await act(async () => button("New route").props.onClick());
  await act(async () => { input("Route ID").props.onChange({ target: { value: "park-loop" } }); });
  await act(async () => { input("Name").props.onChange({ target: { value: "Park" } }); });
  await act(async () => input("Import GPX").props.onChange({ target: { files: [{ size: 100, text: async () => '<gpx><trkseg><trkpt lat="0" lon="0"/><trkpt lat="0" lon=".02"/></trkseg></gpx>' }], value: "" } }));
  fetcher.mockResolvedValueOnce(Response.json({ route: saved })).mockResolvedValueOnce(Response.json({ routes: [saved], overview: emptyOverview }));
  await act(async () => renderer.root.findByType("form").props.onSubmit({ preventDefault() {} }));
  const postCall = fetcher.mock.calls.find(call => call[1]?.method === "POST");
  expect(JSON.parse(postCall![1].body)).toMatchObject({ id: "park-loop", coordinates: [[0, 0], [.02, 0]], updatedAt: null });
  expect(input("Route ID").props.disabled).toBe(true);
  expect(renderer.root.findAllByType("p").some(node => node.props.role === "status" && node.children.join("").includes("Route added to the catalog."))).toBe(true);
  fetcher.mockResolvedValueOnce(Response.json({ route: { ...saved, name: "Edited", updated_at: "2026-10-28T14:01:00Z" } }));
  await act(async () => input("Name").props.onChange({ target: { value: "Edited" } }));
  await act(async () => renderer.root.findByType("form").props.onSubmit({ preventDefault() {} }));
  const secondPost = fetcher.mock.calls.filter(call => call[1]?.method === "POST").at(-1);
  expect(JSON.parse(secondPost![1].body).updatedAt).toBe(saved.updated_at);
});
it("loads inactive routes for editing and preserves the draft on a concurrent-edit conflict", async () => {
  fetcher
    .mockResolvedValueOnce(Response.json({ routes: [{ ...saved, is_active: false }], overview: { ...emptyOverview, catalog: [{ ...saved, is_active: false, frozenWeeks: 0, upcomingWeeks: 0, inRotation: false }] } }))
    .mockResolvedValueOnce(Response.json({ route: { ...saved, is_active: false } }))
    .mockResolvedValueOnce(Response.json({ error: "Route changed. Reload before saving." }, { status: 409 }));
  await act(async () => { renderer = create(createElement(AdminRoutesWorkspace)); });
  await act(async () => button("Edit").props.onClick());
  expect(input("Name").props.value).toBe("Park");
  expect(renderer.root.findByProps({ type: "checkbox" }).props.checked).toBe(false);
  await act(async () => input("Name").props.onChange({ target: { value: "My draft" } }));
  await act(async () => renderer.root.findByType("form").props.onSubmit({ preventDefault() {} }));
  expect(input("Name").props.value).toBe("My draft");
  expect(renderer.root.findAllByType("p").find(node => node.props.role === "alert")!.children.join("")).toContain("Reload");
});

it("does not bulk-match until confirmed, then reloads catalog and editor without losing the receipt", async () => {
  const overview = { ...emptyOverview, catalog: [{ ...saved, frozenWeeks: 0, upcomingWeeks: 1, inRotation: true }] };
  const catalog = { routes: [saved], overview };
  fetcher.mockResolvedValueOnce(Response.json(catalog)).mockResolvedValueOnce(Response.json({ route: saved }));
  await act(async () => renderer.unmount());
  await act(async () => { renderer = create(createElement(AdminRoutesWorkspace)); });
  await act(async () => button("Edit").props.onClick());
  await act(async () => button("Snap all active routes").props.onClick());
  expect(fetcher.mock.calls.filter(call => call[1]?.method === "POST")).toHaveLength(0);
  await act(async () => button("Cancel").props.onClick());
  expect(fetcher.mock.calls.filter(call => call[1]?.method === "POST")).toHaveLength(0);
  await act(async () => button("Snap all active routes").props.onClick());
  fetcher.mockResolvedValueOnce(Response.json({ reports: [{ routeId: saved.id, status: "matched" }] }))
    .mockResolvedValueOnce(Response.json(catalog))
    .mockResolvedValueOnce(Response.json({ route: saved }));
  await act(async () => button("Snap routes").props.onClick());
  expect(fetcher.mock.calls.slice(-3).map(call => call[0])).toEqual([
    "/api/admin/routes/match", "/api/admin/routes", "/api/admin/routes?id=park-loop",
  ]);
  expect(renderer.root.findAllByType("p").some(node => node.props.role === "status" && node.children.join("").includes("1 matched"))).toBe(true);
});


it("keeps edits on cancel and discards only after explicit confirmation", async () => {
  await act(async () => button("New route").props.onClick());
  await act(async () => input("Name").props.onChange({ target: { value: "Unsaved course" } }));
  await act(async () => button("Close").props.onClick());
  expect(input("Name").props.value).toBe("Unsaved course");
  await act(async () => button("Cancel").props.onClick());
  expect(input("Name").props.value).toBe("Unsaved course");
  await act(async () => button("New route").props.onClick());
  expect(input("Name").props.value).toBe("Unsaved course");
  await act(async () => button("Discard changes").props.onClick());
  expect(input("Name").props.value).toBe("");
  await act(async () => button("Close").props.onClick());
  expect(renderer.root.findAllByType("form")).toHaveLength(0);
});

it("protects a dirty saved route from switching and individual or bulk matching", async () => {
  const other = { ...saved, id: "other-route", name: "Other" };
  const catalog = { routes: [saved, other], overview: { ...emptyOverview, catalog: [saved, other].map(row => ({ ...row, frozenWeeks: 0, upcomingWeeks: 0, inRotation: true })) } };
  fetcher.mockResolvedValueOnce(Response.json(catalog)).mockResolvedValueOnce(Response.json({ route: saved }));
  await act(async () => renderer.unmount());
  await act(async () => { renderer = create(createElement(AdminRoutesWorkspace)); });
  const edit = (name: string) => renderer.root.findAllByType("button").find(node => node.props["aria-label"] === `Edit ${name}`)!;
  await act(async () => edit("Park").props.onClick());
  await act(async () => input("Name").props.onChange({ target: { value: "My dirty draft" } }));
  expect(button("Snap to roads (Geoapify)").props.disabled).toBe(true);
  expect(button("Snap all active routes").props.disabled).toBe(true);
  const count = fetcher.mock.calls.length;
  await act(async () => edit("Other").props.onClick());
  expect(fetcher.mock.calls.length).toBe(count);
  await act(async () => button("Cancel").props.onClick());
  expect(input("Name").props.value).toBe("My dirty draft");
  await act(async () => edit("Other").props.onClick());
  fetcher.mockResolvedValueOnce(Response.json({ route: other }));
  await act(async () => button("Discard changes").props.onClick());
  expect(input("Name").props.value).toBe("Other");
  expect(button("Snap to roads (Geoapify)").props.disabled).toBe(false);
});

it("validates dropped GPX without replacing a previous valid draft", async () => {
  await act(async () => button("New route").props.onClick());
  const label = () => renderer.root.findAllByType("label").find(node => node.children.includes("Import GPX"))!;
  const drop = (file: { size: number; name: string; text: () => Promise<string> }) => label().props.onDrop({ preventDefault() {}, dataTransfer: { files: [file] } });
  await act(async () => drop({ size: 100, name: "park.gpx", text: async () => '<gpx><trkseg><trkpt lat="0" lon="0"/><trkpt lat="0" lon=".02"/></trkseg></gpx>' }));
  const old = renderer.root.findByType("textarea").props.value;
  expect(JSON.parse(old)).toEqual([[0, 0], [.02, 0]]);
  await act(async () => drop({ size: 100, name: "broken.gpx", text: async () => '<gpx><trkseg></trkseg></gpx>' }));
  expect(renderer.root.findByType("textarea").props.value).toBe(old);
  expect(renderer.root.findAllByType("p").some(node => node.props.role === "alert")).toBe(true);
  expect(fetcher.mock.calls.some(call => call[1]?.method === "POST")).toBe(false);
});

it("compares actual saved raw and matched paths and hides stale comparisons after geometry edits", async () => {
  const matched = [[0, 0], [.01, .01], [.02, 0]];
  const route = { ...saved, matched_geometry: matched, match_status: "matched", active_geometry_source: "matched" };
  const catalog = { routes: [saved], overview: { ...emptyOverview, catalog: [{ ...saved, frozenWeeks: 0, upcomingWeeks: 0, inRotation: true }] } };
  fetcher.mockResolvedValueOnce(Response.json(catalog)).mockResolvedValueOnce(Response.json({ route }));
  await act(async () => renderer.unmount());
  await act(async () => { renderer = create(createElement(AdminRoutesWorkspace)); });
  await act(async () => button("Edit").props.onClick());
  expect(renderer.root.findAllByType(RouteMapPreview).map(node => node.props.coordinates)).toEqual([saved.coordinates, matched]);
  await act(async () => button("Matched").props.onClick());
  expect(renderer.root.findAllByType(RouteMapPreview).map(node => node.props.coordinates)).toEqual([matched]);
  await act(async () => renderer.root.findByType("textarea").props.onChange({ target: { value: "[[0,0],[0.03,0]]" } }));
  expect(renderer.root.findAllByType(RouteMapPreview).map(node => node.props.coordinates)).toEqual([[[0, 0], [.03, 0]]]);
  expect(button("Snap to roads (Geoapify)").props.disabled).toBe(true);
});
