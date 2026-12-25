import { createElement } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, expect, it, vi } from "vitest";
vi.mock("react-native", () => ({ View: "View", Pressable: "Pressable", Text: "Text", StyleSheet: { absoluteFill: {} } }));
vi.mock("../theme", () => ({ useThemeColors: () => ({ ink: "#111", muted: "#666", soft: "#eee", paper: "#fff", surfaceInverse: "#111", textOnAction: "#111" }) }));
vi.mock("../ui/map-hud", () => ({ MapHudBackdrop: "MapHudBackdrop", useMapHud: () => ({ ink: "#fff", light: false, chrome: {} }) }));
vi.mock("../ui/material-panel", () => ({ MaterialPanel: "MaterialPanel" }));
vi.mock("../ui/medal-gold-fill", () => ({ MedalGoldFill: "MedalGoldFill" }));
vi.mock("../ui/icon-button", () => ({ IconButton: "IconButton" }));
vi.mock("../ui/section", () => ({ textStyle: () => ({}) }));
vi.mock("./replay-timeline", () => ({ ReplayTimeline: "ReplayTimeline" }));
vi.mock("./replay-speed-control", () => ({ ReplaySpeedControl: "ReplaySpeedControl" }));
import { COMPETITION_REPLAY_SPEEDS } from "@fitness-battle/shared";
import { FieldTimeline } from "./field-timeline";
import type { FieldTimelineState } from "./use-field-timeline";

let renderer: ReactTestRenderer;
afterEach(async () => {
  if (renderer) await act(async () => renderer.unmount());
  vi.unstubAllGlobals();
});

it("keeps the left start-of-week timestamp fixed while updating the right timestamp during scrubbing", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const base: FieldTimelineState = {
    frame: null,
    index: null,
    cursor: 2,
    count: 2,
    playing: false,
    playbackBlocked: false,
    setPlaybackBlocked: vi.fn(),
    elapsedMinutes: 100, duration: 100, timeMs: 0, scrubbing: false, seekTime: vi.fn(),
    skipDeadspots: true, setSkipDeadspots: vi.fn(), seamFractions: [],
    live: vi.fn(),
    toggle: vi.fn(),
    error: "",
    speed: 1,
    speeds: COMPETITION_REPLAY_SPEEDS,
    setSpeed: vi.fn(),
    ready: true,
    retry: vi.fn(),
    startLabel: "Dec 7, 12:00 AM",
    label: "Dec 10, 5:00 PM",
    scrubberMarkers: [],
    passChip: null,
    replayPassEffects: [],
    eventCursor: 2,
    seekEventCursor: vi.fn(),
  };

  await act(async () => {
    renderer = create(createElement(FieldTimeline, { timeline: base, compact: true, floating: true }));
  });
  const texts = () => renderer.root.findAllByType("Text" as never).map(node => node.props.children);
  expect(texts()).toEqual(["Dec 7, 12:00 AM", "Now"]);

  await act(async () => {
    renderer.update(createElement(FieldTimeline, {
      timeline: {
        ...base,
        cursor: 2,
        elapsedMinutes: 80,
        label: "Dec 8, 9:30 AM",
        frame: {
          position: 1,
          step: 1,
          rows: [],
          event: { id: "e1", athleteId: "you", at: "2026-12-08T14:30:00Z", distanceM: 1000, movingSec: 300, effort: 1 },
        },
      },
      compact: true,
      floating: true,
    }));
  });
  expect(texts()).toEqual(["Dec 7, 12:00 AM", "Dec 8, 9:30 AM"]);
});
