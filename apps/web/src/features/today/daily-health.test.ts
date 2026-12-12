import { createElement } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { describe, expect, it } from "vitest";
import { freshState } from "@fitness-battle/shared";
import { DailyHealth } from "./daily-health";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe("daily health details", () => {
  it("opens the selected metric immediately after its row and switches without opening a session", async () => {
    let renderer!: ReactTestRenderer;
    await act(async () => { renderer = create(createElement(DailyHealth, { state: freshState() })); });
    const buttons = renderer.root.findAllByType("button");
    for (const [index, label] of [[0, "Sleep"], [1, "Steps"], [3, "HRV"]] as const) {
      await act(async () => { buttons[index]!.props.onClick(); });
      expect(buttons[index]!.props["aria-expanded"]).toBe(true);
      const detail = renderer.root.findByProps({ id: "home-health-detail" });
      expect(detail.findByType("b").children).toEqual([label]);
      const grid = renderer.root.findByProps({ className: "home-health-grid" });
      const children = grid.children;
      expect(children.indexOf(detail)).toBe(index < 2 ? 2 : 4);
    }
    await act(async () => { renderer.unmount(); });
  });
});


it("renders three current markers from prior reference evidence while leaving missing sleep unmarked", async () => {
  const now = new Date("2026-10-24T12:00:00Z");
  const state = freshState(now);
  state.demoNow = now.toISOString();
  state.dailyHealth = [
    ...Array.from({ length: 7 }, (_, i) => ({ provider: "garmin" as const, day: `2026-10-${10 + i}`, steps: 5000 + i * 100, restingHr: 50 + i, hrv: 50 + i })),
    { provider: "garmin", day: "2026-10-24", steps: 8420, restingHr: 52, hrv: 64 },
  ];
  let renderer!: ReactTestRenderer;
  await act(async () => { renderer = create(createElement(DailyHealth, { state })); });
  expect(renderer.root.findAllByType("circle")).toHaveLength(3);
  expect(renderer.root.findAllByType("button")[2]!.props["aria-label"]).toContain("Typical 50 bpm–56 bpm");
  await act(async () => { renderer.unmount(); });
});
