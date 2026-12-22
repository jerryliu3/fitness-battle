import { createElement, type ReactNode } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { AdminButton, AdminConfirmDialog, AdminEmptyState, AdminRequestFeedback, AdminTable } from "./admin-primitives";

vi.mock("@/ui/sheet", () => ({ Sheet: ({ children, open }: { children: ReactNode; open: boolean }) => open ? children : null }));

let renderer: ReactTestRenderer;
beforeEach(() => { vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true); });
afterEach(async () => { await act(async () => renderer?.unmount()); vi.unstubAllGlobals(); });

it("preserves a labeled native table inside a keyboard-scrollable region", async () => {
  const children = createElement("tbody", null, createElement("tr", null, createElement("td", null, "Park")));
  await act(async () => { renderer = create(createElement(AdminTable, { ariaLabel: "Route catalog", children })); });
  expect(renderer.root.findByType("table").props["aria-label"]).toBe("Route catalog");
  expect(renderer.root.findByProps({ role: "region" }).props.tabIndex).toBe(0);
});
it("announces the receipt and error separately, and reports pending work", async () => {
  await act(async () => { renderer = create(createElement(AdminRequestFeedback, {
    receipt: { tone: "success", message: "Saved." }, notice: { tone: "error", message: "Refresh failed" }, busy: true,
  })); });
  const paragraphs = renderer.root.findAllByType("p");
  expect(paragraphs.filter(p => p.props.role === "status").map(p => p.children.join(""))).toEqual(["Saved.", "Working…"]);
  expect(paragraphs.find(p => p.props.role === "alert")?.children.join("")).toBe("Refresh failed");
});
it("requires an explicit confirmation or cancellation action", async () => {
  const onCancel = vi.fn(), onConfirm = vi.fn();
  await act(async () => { renderer = create(createElement(AdminConfirmDialog, { open: true, title: "Snap routes?", description: "Raw GPS is unchanged.", confirmLabel: "Snap routes", onCancel, onConfirm })); });
  const buttons = renderer.root.findAllByType("button");
  expect(onConfirm).not.toHaveBeenCalled();
  await act(async () => buttons[0].props.onClick());
  expect(onCancel).toHaveBeenCalledOnce();
  expect(onConfirm).not.toHaveBeenCalled();
  await act(async () => buttons[1].props.onClick());
  expect(onConfirm).toHaveBeenCalledOnce();
});
it("uses non-submitting buttons by default and permits a real empty-state action", async () => {
  const action = vi.fn();
  await act(async () => { renderer = create(createElement(AdminEmptyState, { title: "No routes", action: createElement(AdminButton, { onClick: action }, "New route") })); });
  expect(renderer.root.findByType("button").props.type).toBe("button");
  await act(async () => renderer.root.findByType("button").props.onClick());
  expect(action).toHaveBeenCalledOnce();
});
