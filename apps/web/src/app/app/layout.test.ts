import { createElement, type ReactNode } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import PlayLayout from "./layout";

const mock = vi.hoisted(() => ({ path: "/app/today" }));
vi.mock("next/navigation", () => ({ usePathname: () => mock.path }));
vi.mock("@/components/compete-context", () => ({
  CompeteProvider: ({ children, passive }: { children: ReactNode; passive: boolean }) => createElement("div", { "data-compete": passive ? "passive" : "active" }, children),
}));
vi.mock("@/components/onboarding-navigation", () => ({ OnboardingNavigation: () => createElement("div", { id: "onboarding-navigation" }) }));
vi.mock("@/components/notification-triggers", () => ({ NotificationTriggers: () => createElement("div", { id: "notification-triggers" }) }));
vi.mock("@/shell/phone-shell", () => ({ PhoneShell: ({ children }: { children: ReactNode }) => createElement("div", { id: "phone-shell" }, children) }));

let renderer: ReactTestRenderer;
const tree = () => createElement(PlayLayout, { children: createElement("div", { id: "destination" }) });
const present = (id: string) => renderer.root.findAllByProps({ id }).length > 0;
beforeEach(() => { vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true); });
afterEach(async () => { await act(async () => renderer?.unmount()); vi.unstubAllGlobals(); });

it("mounts the admin route without consumer providers, onboarding, notifications or phone shell", async () => {
  mock.path = "/app/admin/waves";
  await act(async () => { renderer = create(tree()); });
  expect(present("destination")).toBe(true);
  for (const id of ["onboarding-navigation", "notification-triggers", "phone-shell"]) expect(present(id)).toBe(false);
  expect(renderer.root.findAllByProps({ "data-compete": "active" })).toHaveLength(0);
});

it("retains normal consumer chrome, including when returning from admin", async () => {
  mock.path = "/app/admin";
  await act(async () => { renderer = create(tree()); });
  mock.path = "/app/today";
  await act(async () => renderer.update(tree()));
  for (const id of ["onboarding-navigation", "notification-triggers", "phone-shell"]) expect(present(id)).toBe(true);
  expect(renderer.root.findAllByProps({ "data-compete": "active" }).length).toBeGreaterThan(0);
});

it("preserves passive pace and standings layouts", async () => {
  mock.path = "/app/pace";
  await act(async () => { renderer = create(tree()); });
  expect(present("phone-shell")).toBe(false);
  expect(present("notification-triggers")).toBe(false);
  expect(renderer.root.findAllByProps({ "data-compete": "passive" }).length).toBeGreaterThan(0);
});
