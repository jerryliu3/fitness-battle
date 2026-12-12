import { createElement } from "react";
import type { GestureResponderEvent, LayoutChangeEvent } from "react-native";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useReplayScrubber } from "./use-replay-scrubber";

beforeEach(() => vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true));
afterEach(() => vi.unstubAllGlobals());

it("uses the touch-down origin throughout a drag and seeks before resuming at release", async () => {
  const events: (string | number)[] = [];
  const onSeek = vi.fn((fraction: number) => events.push(fraction));
  const Scrubber = () => createElement("Scrubber", useReplayScrubber({
    enabled: true, onSeek, onStart: () => events.push("start"), onEnd: () => events.push("end"),
  }));
  let renderer!: ReactTestRenderer;
  await act(async () => { renderer = create(createElement(Scrubber)); });
  try {
    const props = renderer.root.findByType("Scrubber" as never).props as ReturnType<typeof useReplayScrubber>;
    const touch = (pageX: number, locationX: number) => ({ nativeEvent: { pageX, locationX } }) as GestureResponderEvent;
    expect(props.onStartShouldSetResponder()).toBe(false);
    props.onLayout({ nativeEvent: { layout: { width: 200 } } } as LayoutChangeEvent);
    expect(props.onStartShouldSetResponder()).toBe(true);

    props.onResponderGrant(touch(150, 50));
    props.onResponderMove(touch(220, 3));
    props.onResponderRelease(touch(330, 6));
    expect(events).toEqual(["start", 0.25, 0.6, 1, "end"]);
  } finally {
    await act(async () => renderer.unmount());
  }
});
