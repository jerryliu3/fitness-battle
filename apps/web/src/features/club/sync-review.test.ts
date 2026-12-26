import { createElement } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, expect, it, vi } from "vitest";
import { applyDebugEvent, freshState, type SyncReviewReceipt } from "@fitness-battle/shared";
vi.mock("@/ui/sheet", () => ({ Sheet: "Sheet" }));
vi.mock("@/components/routes/activity-route", () => ({ ActivityRoute: "ActivityRoute" }));
vi.mock("./floating-core-moment", () => ({ FloatingCoreMoment: "FloatingCoreMoment" }));
import { SyncReview } from "./sync-review";
const state = freshState(new Date("2026-10-24T18:00:00Z"));
const activities = applyDebugEvent(state, "sync-activity", "a").state.activities;
const receipt: SyncReviewReceipt = { account: "a", day: "2026-10-24", preview: false, activities };
let renderer: ReactTestRenderer;
afterEach(async () => { if (renderer) await act(async () => renderer.unmount()); });
it("covers the shell, exposes activity maps/details, and confirms only the selected activities", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const done = vi.fn();
  await act(async () => { renderer = create(createElement(SyncReview, { state, receipt, onComplete: done })); });
  expect(renderer.root.findByType("Sheet" as never).props.fullScreen).toBe(true);
  expect(renderer.root.findByType("ActivityRoute" as never).props.activity.id).toBe(activities[0].id);
  await act(async () => renderer.root.findByType("input").props.onChange({ target: { checked: false } }));
  const bar = renderer.root.findByProps({ role: "slider" });
  await act(async () => { bar.props.onKeyDown({ key: "Enter", preventDefault() {} }); });
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 1000)); });
  expect(done).toHaveBeenCalledTimes(1);
  expect(done).toHaveBeenCalledWith([]);
});
it("requires a full deliberate swipe and resets a short drag", async () => {
  const done = vi.fn();
  await act(async () => { renderer = create(createElement(SyncReview, { state, receipt, onComplete: done })); });
  const bar = renderer.root.findByProps({ role: "slider" });
  const target = { clientWidth: 300, getBoundingClientRect: () => ({ left: 0 }), setPointerCapture() {}, releasePointerCapture() {}, hasPointerCapture: () => true };
  await act(async () => { bar.props.onPointerDown({ currentTarget: target, clientX: 20, pointerId: 1 }); bar.props.onPointerUp({ currentTarget: target, clientX: 70, pointerId: 1 }); });
  expect(done).not.toHaveBeenCalled();
  expect(bar.props["aria-valuenow"]).toBe(0);
  await act(async () => { bar.props.onPointerDown({ currentTarget: target, clientX: 20, pointerId: 1 }); bar.props.onPointerUp({ currentTarget: target, clientX: 260, pointerId: 1 }); });
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 1000)); });
  expect(done).toHaveBeenCalledWith(activities.map(a => a.id));
});
it("locks activity selection while the save spinner runs", async () => {
  const done = vi.fn();
  await act(async () => { renderer = create(createElement(SyncReview, { state, receipt, onComplete: done })); });
  const bar = renderer.root.findByProps({ role: "slider" });
  const target = { clientWidth: 300, getBoundingClientRect: () => ({ left: 0 }), setPointerCapture() {}, releasePointerCapture() {}, hasPointerCapture: () => true };
  await act(async () => { bar.props.onPointerDown({ currentTarget: target, clientX: 20, pointerId: 1 }); bar.props.onPointerUp({ currentTarget: target, clientX: 260, pointerId: 1 }); });
  const checkbox = renderer.root.findByType("input");
  await act(async () => { checkbox.props.onChange({ target: { checked: false } }); });
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 1000)); });
  expect(done).toHaveBeenCalledWith(activities.map(a => a.id));
});
it("disables activity detail navigation while saving", async () => {
  const done = vi.fn();
  await act(async () => { renderer = create(createElement(SyncReview, { state, receipt, onComplete: done })); });
  const bar = renderer.root.findByProps({ role: "slider" });
  const target = { clientWidth: 300, getBoundingClientRect: () => ({ left: 0 }), setPointerCapture() {}, releasePointerCapture() {}, hasPointerCapture: () => true };
  await act(async () => { bar.props.onPointerDown({ currentTarget: target, clientX: 20, pointerId: 1 }); bar.props.onPointerUp({ currentTarget: target, clientX: 260, pointerId: 1 }); });
  const detailButtons = renderer.root
    .findAll((node) => node.type === "button" && typeof node.props.onClick === "function" && node.props.disabled === true);
  expect(detailButtons.length).toBeGreaterThan(0);
});
it("provides Select all and Deselect all, and deletes the saved safely notice", async () => {
  const done = vi.fn();
  await act(async () => { renderer = create(createElement(SyncReview, { state, receipt, onComplete: done })); });

  // Verify "Your synced activities are saved safely." is NOT anywhere in rendered html
  const textContent = JSON.stringify(renderer.toJSON());
  expect(textContent).not.toContain("Your synced activities are saved safely");

  const buttons = renderer.root.findAllByType("button");
  const deselectAllBtn = buttons.find((b) => b.props.children === "Deselect all");
  const selectAllBtn = buttons.find((b) => b.props.children === "Select all");

  expect(deselectAllBtn).toBeDefined();
  expect(selectAllBtn).toBeDefined();

  // Initially all are selected
  expect(selectAllBtn!.props.disabled).toBe(true);
  expect(deselectAllBtn!.props.disabled).toBe(false);

  // Click Deselect all
  await act(async () => { deselectAllBtn!.props.onClick(); });

  expect(deselectAllBtn!.props.disabled).toBe(true);
  expect(selectAllBtn!.props.disabled).toBe(false);

  // Click Select all
  await act(async () => { selectAllBtn!.props.onClick(); });

  expect(selectAllBtn!.props.disabled).toBe(true);
  expect(deselectAllBtn!.props.disabled).toBe(false);
});
