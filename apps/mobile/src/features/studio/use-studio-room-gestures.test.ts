import { createElement } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { Gesture } from "react-native-gesture-handler";
import { expect, it, vi } from "vitest";
import { useStudioRoomGestures } from "./use-studio-room-gestures";

const mock = vi.hoisted(() => ({
  panEnd: vi.fn(),
  schedule: vi.fn<(callback: (delta: number) => void, delta: number) => void>(),
}));

vi.mock("react-native-gesture-handler", () => {
  const pan = {
    activeOffsetX: () => pan,
    failOffsetY: () => pan,
    simultaneousWithExternalGesture: () => pan,
    onEnd: (handler: unknown) => { mock.panEnd(handler); return pan; },
  };
  const tap = {
    maxDuration: () => tap,
    maxDistance: () => tap,
    onEnd: () => tap,
  };

  return { Gesture: { Native: () => ({}), Tap: () => tap, Pan: () => pan, Exclusive: () => ({}) } };
});

vi.mock("react-native-worklets", () => ({ scheduleOnRN: mock.schedule }));

it("schedules a stable RN callback with the swipe delta and reads page state on RN", async () => {
  const pageIndexRef = { current: 0 };
  const zoomedRef = { current: false };
  const goToPage = vi.fn();
  const verticalScroll = Gesture.Native();
  let renderer: ReactTestRenderer | undefined;
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);

  function Room() {
    useStudioRoomGestures({ pageIndexRef, zoomedRef, goToPage, zoomOut: vi.fn(), verticalScroll });
    return null;
  }

  try {
    await act(async () => { renderer = create(createElement(Room)); });
    const panEnd = mock.panEnd.mock.calls[0]![0] as (
      event: { translationX: number },
      success: boolean,
    ) => void;
    panEnd({ translationX: -60 }, false);
    panEnd({ translationX: 20 }, true);
    expect(mock.schedule).not.toHaveBeenCalled();

    panEnd({ translationX: -60 }, true);
    panEnd({ translationX: 60 }, true);
    const [[changePage, leftDelta], [changePageAgain, rightDelta]] = mock.schedule.mock.calls;
    expect(changePageAgain).toBe(changePage);
    expect([leftDelta, rightDelta]).toEqual([1, -1]);

    pageIndexRef.current = 2;
    zoomedRef.current = true;
    changePage(leftDelta);
    changePage(rightDelta);
    expect(goToPage.mock.calls).toEqual([[3, true], [1, true]]);
  } finally {
    await act(async () => renderer?.unmount());
    vi.unstubAllGlobals();
  }
});
