import { createElement, type ReactNode } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { AdminWorkspaceLayout, AdminShell } from "./admin-shell";

const mock = vi.hoisted(() => ({
  auth: { user: { id: "admin-id", email: "alice@example.com", displayName: "Alice", mode: "supabase" } as { id: string; email: string; displayName: string; mode: string } | null, loading: false },
  path: "/app/admin/routes",
  replace: vi.fn(),
  loadStatus: "ready",
  retryLoad: vi.fn(),
}));
vi.mock("next/navigation", () => ({ usePathname: () => mock.path, useRouter: () => ({ replace: mock.replace }) }));
vi.mock("next/link", async () => {
  const { createElement } = await import("react");
  return { default: ({ href, children, ...props }: { href: string; children: ReactNode }) => createElement("a", { href, ...props }, children) };
});
vi.mock("@/components/auth-context", () => ({ useAuth: () => mock.auth }));
vi.mock("@/components/compete-context", () => ({
  CompeteProvider: ({ children, consumerExperience }: { children: ReactNode; consumerExperience: boolean }) => createElement("div", { "data-consumer-experience": consumerExperience }, children),
  useCompete: () => ({ loadStatus: mock.loadStatus, retryLoad: mock.retryLoad }),
}));

let renderer: ReactTestRenderer;
const tool = () => createElement("div", { id: "admin-tool" });
const tree = () => createElement(AdminWorkspaceLayout, { children: createElement(AdminShell, { title: "Tool", children: tool() }) });
const mountedTool = () => renderer.root.findAllByProps({ id: "admin-tool" }).length > 0;
const render = async () => { await act(async () => { renderer = create(tree()); }); };
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  mock.auth.user = { id: "admin-id", email: "alice@example.com", displayName: "Alice", mode: "supabase" };
  mock.auth.loading = false;
  mock.path = "/app/admin/routes";
  mock.loadStatus = "ready";
});
afterEach(async () => {
  await act(async () => renderer?.unmount());
  vi.unstubAllGlobals();
});

it("renders only existing workspaces, active navigation, an account and a return link", async () => {
  await render();
  const nav = renderer.root.findByType("nav");
  const links = nav.findAllByType("a");
  expect(links.map(link => link.props.href)).toEqual(["/app/admin", "/app/admin/routes", "/app/admin/waves", "/app/admin/special-events", "/app/admin/athletes", "/app/admin/sandbox"]);
  expect(links.filter(link => link.props["aria-current"] === "page").map(link => link.props.href)).toEqual(["/app/admin/routes"]);
  expect(renderer.root.findAllByType("a").some(link => link.props.href === "/app/today")).toBe(true);
  expect(renderer.root.findByType("main").props.id).toBe("admin-main");
  expect(renderer.root.findByType("h1").children).toEqual(["Tool"]);
  expect(mountedTool()).toBe(true);
  expect(renderer.root.findAllByProps({ "data-consumer-experience": false })).toHaveLength(0);
});

it("marks nested destinations active, but not a different path sharing a prefix", async () => {
  mock.path = "/app/admin/waves/detail";
  await render();
  expect(renderer.root.findByType("nav").findAllByType("a").filter(link => link.props["aria-current"] === "page").map(link => link.props.href)).toEqual(["/app/admin/waves"]);
  mock.path = "/app/admin/waves-other";
  await act(async () => renderer.update(tree()));
  expect(renderer.root.findByType("nav").findAllByType("a").filter(link => link.props["aria-current"] === "page")).toHaveLength(0);
});

it("hydrates the round lab without consumer experience and waits for account loading", async () => {
  mock.path = "/app/admin/legacy";
  mock.loadStatus = "loading";
  await render();
  expect(renderer.root.findAllByProps({ "data-consumer-experience": false }).length).toBeGreaterThan(0);
  expect(mountedTool()).toBe(false);
  mock.loadStatus = "ready";
  await act(async () => renderer.update(tree()));
  expect(mountedTool()).toBe(true);
});

it("does not mount any tools before auth resolves", async () => {
  mock.auth.loading = true;
  await render();
  expect(mountedTool()).toBe(false);
  expect(mock.replace).not.toHaveBeenCalled();
});

it("redirects signed-out visitors back through login with the requested destination", async () => {
  mock.auth.user = null;
  await render();
  expect(mountedTool()).toBe(false);
  expect(mock.replace).toHaveBeenCalledWith("/login?next=%2Fapp%2Fadmin%2Froutes");
});

it("redirects non-admin accounts away without mounting tools", async () => {
  mock.auth.user = { ...mock.auth.user!, email: "not-admin@example.com" };
  await render();
  expect(mountedTool()).toBe(false);
  expect(mock.replace).toHaveBeenCalledWith("/app/today?denied=admin");
});

it("keeps demo accounts out of the production workspace tools", async () => {
  mock.auth.user = { ...mock.auth.user!, mode: "demo" };
  mock.path = "/app/admin";
  await render();
  expect(mountedTool()).toBe(false);
  expect(renderer.root.findAllByProps({ "data-consumer-experience": false })).toHaveLength(0);
});

it.each(["/app/admin", "/app/admin/sandbox", "/app/admin/athletes"])("does not hydrate consumer account at %s", async path => { mock.path = path; mock.loadStatus = "loading"; await render(); expect(mountedTool()).toBe(true); expect(renderer.root.findAllByProps({ "data-consumer-experience": false })).toHaveLength(0); });
