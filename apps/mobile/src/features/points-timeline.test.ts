import { createElement } from "react";
import { act, create } from "react-test-renderer";
import { expect, it, vi } from "vitest";
import { freshState, reduceCompete } from "@fitness-battle/shared";
vi.mock("react-native", () => ({
  View: "View", Pressable: "Pressable", Text: "Text",
  AppState: { currentState: "active", addEventListener: () => ({ remove() {} }) },
  StyleSheet: { absoluteFill: {}, create: (styles: unknown) => styles },
}));
vi.mock("../ui/icon-button", () => ({ IconButton: "IconButton" }));
vi.mock("../ui/use-reduced-motion", () => ({ useReducedMotion: () => false }));
vi.mock("../lib/athlete-blocks", () => ({ useAthleteBlocks: () => ({ blocks: [] }) }));
vi.mock("../ui/section", () => ({ AppText: "AppText", textStyle: () => ({}) }));
vi.mock("./replay-timeline", () => ({ ReplayTimeline: "ReplayTimeline" }));
import { PointsTimeline } from "./points-timeline";
it("uses the full scrubber range immediately after the wave starts", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const state = reduceCompete(freshState(new Date("2026-10-19T09:00:00Z")), { type: "opt-in", sport: "strength", now: "2026-10-19T09:00:00Z" });
  state.demoNow = new Date(Date.parse(state.enrollments[0]!.waveStart) + 30_000).toISOString();
  const onChange = vi.fn();
  let tree!: ReturnType<typeof create>;
  await act(async () => { tree = create(createElement(PointsTimeline, { state, event: "strength", fraction: null, onChange })); });
  try {
    const slider = tree.root.findByType("ReplayTimeline" as never);
    expect(slider.props.count).toBe(1000);
    expect(slider.props.cursor).toBe(1000);
    expect(slider.props.timeBased).toBe(true);
    slider.props.onSeek(500);
    expect(onChange.mock.lastCall![0]).toBeGreaterThan(0);
    expect(onChange.mock.lastCall![0]).toBeLessThan(.001);
    slider.props.onSeek(1000);
    expect(onChange).toHaveBeenLastCalledWith(null);

    const labels = () => tree.root.findAllByType("AppText" as never).map(node => node.props.children);
    expect(labels()[0]).toContain("Oct 19");
    expect(labels()[1]).toBe("Now");

    await act(async () => { tree.update(createElement(PointsTimeline, { state, event: "strength", fraction: 0.00001, onChange })); });
    expect(labels()[0]).toContain("Oct 19");
    expect(labels()[1]).not.toBe("Now");
  } finally { await act(async () => tree.unmount()); vi.unstubAllGlobals(); }
});

it("keeps Steps playback moving forward even if the wall clock moves backward", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const frames = new Map<number, FrameRequestCallback>();
  let frameId = 0;
  vi.stubGlobal("requestAnimationFrame", (frame: FrameRequestCallback) => {
    frames.set(++frameId, frame);
    return frameId;
  });
  vi.stubGlobal("cancelAnimationFrame", (id: number) => frames.delete(id));
  const wallClock = vi.spyOn(Date, "now").mockReturnValue(10_000);
  const state = reduceCompete(freshState(new Date("2026-10-19T09:00:00Z")), {
    type: "opt-in", sport: "walking", now: "2026-10-19T09:00:00Z",
  });
  state.demoNow = new Date(Date.parse(state.enrollments[0]!.waveStart) + 2 * 86_400_000).toISOString();
  const onChange = vi.fn();
  let tree!: ReturnType<typeof create>;
  try {
    await act(async () => { tree = create(createElement(PointsTimeline, { state, event: "walking", fraction: 0, onChange })); });
    const play = tree.root.findByProps({ label: "Play replay" });
    await act(async () => play.props.onPress());
    for (const timestamp of [100, 116, 132, 148]) {
      wallClock.mockReturnValue(10_000 - timestamp);
      await act(async () => {
        const pending = [...frames.values()];
        frames.clear();
        pending.forEach(frame => frame(timestamp));
      });
    }
    const values = onChange.mock.calls.map(([value]) => value as number);
    expect(values).toHaveLength(4);
    expect(values[0]).toBe(0);
    expect(values.slice(1).every((value, index) => value > values[index]!)).toBe(true);
  } finally {
    if (tree) await act(async () => tree.unmount());
    wallClock.mockRestore();
    vi.unstubAllGlobals();
  }
});
