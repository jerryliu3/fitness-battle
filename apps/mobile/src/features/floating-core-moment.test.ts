import { createElement, type ReactNode } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  computeFloatingCoreDurationMs,
  createRaceCourse,
  freshState,
  type CompetitionMoment as Moment,
} from "@fitness-battle/shared";

const env = vi.hoisted(() => ({
  reduced: false,
  width: 390,
  height: 844,
  announce: vi.fn(),
  setSheetMinimum: vi.fn(),
  appStateHandler: null as ((status: string) => void) | null,
}));

vi.mock("../ui/use-reduced-motion", () => ({ useReducedMotion: () => env.reduced }));
vi.mock("./use-competition-course", () => ({
  useCompetitionCourse: () => ({ course: null, error: "", retry: vi.fn() }),
}));
vi.mock("../lib/athlete-blocks", () => ({
  useAthleteBlocks: () => ({ blocks: [], ready: true, setBlocked: vi.fn() }),
}));
vi.mock("../lib/compete-store", () => ({
  useCompeteStore: () => ({ accountKey: "a", state: freshState(new Date("2026-10-24T18:00:00Z")) }),
}));
vi.mock("../lib/haptics", () => ({ playCue: vi.fn(), playPattern: vi.fn(() => vi.fn()) }));
vi.mock("../ui/app-icon", () => ({ AppIcon: "AppIcon" }));
vi.mock("../ui/material-back", () => ({ MaterialBack: "MaterialBack", MaterialClose: "MaterialClose" }));
vi.mock("../ui/competition-sheet-height", () => ({
  useCompetitionSheetHeight: () => ({ minimum: 0, setMinimum: env.setSheetMinimum }),
}));
vi.mock("../ui/map-hud", () => ({
  MapHudBackdrop: "MapHudBackdrop",
  useMapHud: () => ({ chrome: {}, ink: "#142b3b", light: true }),
}));
vi.mock("../ui/field-follow-chip", () => ({ FieldFollowChip: "FieldFollowChip" }));
vi.mock("../ui/floating-core-lightning", () => ({
  FloatingCoreLightning: "FloatingCoreLightning",
  FloatingCoreArrivalPulse: "FloatingCoreArrivalPulse",
}));
vi.mock("./standings-list", () => ({ StandingsList: "StandingsList" }));
vi.mock("./athlete-profile-sheet", () => ({ AthleteProfileSheet: "AthleteProfileSheet" }));
vi.mock("./geographic-course", () => ({ GeographicCourse: "GeographicCourse" }));
vi.mock("../theme", () => ({
  useAppTheme: () => ({ mode: "light" }),
  useThemeColors: () => ({
    card: "#ffffff",
    ink: "#142b3b",
    muted: "#637482",
    line: "#e3e9e7",
    soft: "#e9eff2",
    tennis: "#e7b52e",
    actionSoft: "#fff5d1",
    textOnAction: "#142b3b",
    surfaceInverse: "#142b3b",
    textOnInverse: "#ffffff",
    white: "#ffffff",
  }),
}));
vi.mock("../ui/section", () => ({
  AppText: ({ children, ...props }: { children: ReactNode }) => createElement("AppText", props, children),
  textStyle: () => ({}),
}));
vi.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 44, bottom: 34, left: 0, right: 0 }),
}));
vi.mock("react-native-svg", () => ({
  default: "Svg",
  Circle: "Circle",
  Defs: "Defs",
  Path: "Path",
  Polygon: "Polygon",
  RadialGradient: "RadialGradient",
  Stop: "Stop",
}));
vi.mock("react-native", () => ({
  AccessibilityInfo: { announceForAccessibility: (...args: unknown[]) => env.announce(...args) },
  Animated: {
    Value: class {
      constructor(public v: number) {}
      setValue(v: number) { this.v = v; }
      interpolate() { return 0; }
    },
    timing: () => ({ start: () => {}, stop: () => {} }),
    View: "AnimatedView",
  },
  AppState: {
    currentState: "active",
    addEventListener: (_event: string, cb: (status: string) => void) => {
      env.appStateHandler = cb;
      return { remove: () => { env.appStateHandler = null; } };
    },
  },
  Easing: { out: () => (t: number) => t, cubic: (t: number) => t },
  Platform: { OS: "ios", select: (obj: Record<string, unknown>) => obj.ios ?? obj.default },
  Pressable: "Pressable",
  ScrollView: "ScrollView",
  StyleSheet: { absoluteFill: {}, create: (v: unknown) => v },
  Text: "Text",
  View: "View",
  useWindowDimensions: () => ({ width: env.width, height: env.height, fontScale: 1 }),
}));

import { FloatingCoreMoment } from "./floating-core-moment";

function makeMoment({
  youBefore = 2,
  youAfter = 12,
  rivals = [{ id: "jamie", name: "Jamie", value: 7 }],
}: {
  youBefore?: number;
  youAfter?: number;
  rivals?: { id: string; name: string; value: number }[];
} = {}): Moment {
  const overtakenIds = rivals
    .filter((r) => r.value > youBefore && youAfter > r.value)
    .map((r) => r.id);
  return {
    id: `m-${youBefore}-${youAfter}-${overtakenIds.length}`,
    sport: "running",
    unit: "mi",
    lanes: [
      { id: "you", name: "You", initials: "Y", you: true, value: youAfter },
      ...rivals.map((r) => ({ id: r.id, name: r.name, initials: r.name[0]!, value: r.value })),
    ],
    plan: {
      youId: "you",
      youBefore,
      youAfter,
      rankBefore: 1 + rivals.filter((r) => r.value > youBefore).length,
      rankAfter: 1 + rivals.filter((r) => r.value > youAfter).length,
      hasOvertake: overtakenIds.length > 0,
      anyRivalMoved: false,
      overtakenIds,
      rivalSlideEnd: 0,
      durationMs: 3200,
      rivals: Object.fromEntries(
        rivals.map((r) => [
          r.id,
          {
            id: r.id,
            name: r.name,
            startValue: r.value,
            endValue: r.value,
            moved: false,
            overtaken: overtakenIds.includes(r.id),
            passedYou: false,
          },
        ]),
      ),
    },
  };
}

const course = createRaceCourse("Marin Loop", [
  [-122.49, 37.82],
  [-122.47, 37.84],
  [-122.45, 37.86],
]);

const textsOf = (renderer: ReactTestRenderer) =>
  renderer.root.findAllByType("Text" as never).map((node) => [node.props.children].flat().join(""));

const findButton = (renderer: ReactTestRenderer, labelStartsWith: string) =>
  renderer.root
    .findAllByType("Pressable" as never)
    .find((node) => String(node.props.accessibilityLabel ?? "").startsWith(labelStartsWith));

let frames: Array<(now: number) => void> = [];
let now = 0;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  env.reduced = false;
  env.width = 390;
  env.height = 844;
  env.announce.mockClear();
  env.setSheetMinimum.mockClear();
  frames = [];
  now = 0;
  vi.stubGlobal("performance", { now: () => now });
  vi.stubGlobal("requestAnimationFrame", (cb: (t: number) => void) => {
    frames.push(cb);
    return frames.length;
  });
  vi.stubGlobal("cancelAnimationFrame", () => {
    frames = [];
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function stepFrame(deltaMs: number) {
  now += deltaMs;
  const batch = frames.splice(0, frames.length);
  await act(async () => {
    batch.forEach((cb) => cb(now));
    await Promise.resolve();
  });
}

describe("FloatingCoreMoment", () => {
  it("uses Tesla Zap tier for 10 mi (500 XP), accelerates off the line, handles pause/resume/replay without double credit", async () => {
    const onConfirm = vi.fn();
    let renderer!: ReactTestRenderer;
    await act(async () => {
      renderer = create(
        createElement(FloatingCoreMoment, {
          moment: makeMoment({ youBefore: 2, youAfter: 12 }),
          remaining: 1,
          course,
          onConfirm,
        }),
      );
    });

    const map = () => renderer.root.findByType("GeographicCourse" as never);
    map().props.projectAthleteRef.current = async () => ({ x: 195, y: 340, radius: 22 });

    // Ready state: 10.0 mi ready, 500 charge, no overtake badge, no sheet, follows local light preset
    expect(textsOf(renderer)).toContain("10.0 mi ready");
    expect(textsOf(renderer)).toContain("500");
    expect(textsOf(renderer).some((t) => t.includes("overtake"))).toBe(false);
    expect(map().props.lightPresetOverride).toBeUndefined();
    expect(map().props.cameraPitch).toBe(58);
    expect(findButton(renderer, "Replay transfer")).toBeUndefined();

    // Hold to start moving: first frame uses ease-in acceleration (< 1.0x speed)
    await act(async () => {
      findButton(renderer, "Hold to move")!.props.onPressIn();
    });
    const tenMiDuration = computeFloatingCoreDurationMs(500);
    await stepFrame(100);
    const vfxNode = renderer.root.findByType("FloatingCoreLightning" as never);
    expect(vfxNode.props.active).toBe(true);
    expect(vfxNode.props.vfx?.teslaArc).not.toBeNull();
    expect(vfxNode.props.vfx?.projectiles).toHaveLength(0);

    // Early release freezes progress, clears VFX, announces pause
    await act(async () => {
      findButton(renderer, "Hold to move")!.props.onPressOut();
    });
    expect(renderer.root.findByType("FloatingCoreLightning" as never).props.active).toBe(false);
    expect(env.announce).toHaveBeenCalledWith(expect.stringContaining("Paused"));

    // Resume to completion while holding (extra steps account for ramp + overtake slow-mo dip)
    await act(async () => {
      findButton(renderer, "Hold to move")!.props.onPressIn();
    });
    for (let i = 0; i < 8 && findButton(renderer, "Hold to move"); i++) {
      await stepFrame(tenMiDuration * 0.25);
    }

    // Complete: orb gone, sheet mounted & reports height to keep Mapbox attribution visible
    expect(findButton(renderer, "Hold to move")).toBeUndefined();
    expect(textsOf(renderer)).toContain("+10.0 mi added  ·  +500 XP");
    expect(textsOf(renderer)).toContain("1 overtake");
    const sheet = renderer.root
      .findAllByType("AnimatedView" as never)
      .find((n) => typeof n.props.onLayout === "function")!;
    await act(async () => sheet.props.onLayout({ nativeEvent: { layout: { height: 220 } } }));
    expect(env.setSheetMinimum).toHaveBeenCalledWith(220);
    expect(onConfirm).not.toHaveBeenCalled();

    // Replay resets to original snapshot and never calls onConfirm
    await act(async () => {
      findButton(renderer, "Replay transfer")!.props.onPress();
    });
    expect(findButton(renderer, "Hold to move")).toBeDefined();
    expect(env.setSheetMinimum).toHaveBeenLastCalledWith(0);
    expect(onConfirm).not.toHaveBeenCalled();

    // Finish replay, expand standings, then tap Done once
    for (let i = 0; i < 8 && findButton(renderer, "Hold to move"); i++) {
      await stepFrame(tenMiDuration * 0.25);
    }
    await act(async () => {
      findButton(renderer, "Expand standings")!.props.onPress();
    });
    expect(renderer.root.findByType("StandingsList" as never).props.ranked).toHaveLength(2);

    await act(async () => {
      findButton(renderer, "Done")!.props.onPress();
      findButton(renderer, "Done")!.props.onPress();
    });
    expect(onConfirm).toHaveBeenCalledTimes(1);

    await act(async () => renderer.unmount());
  });

  it("uses Direct Shots tier for small runs (< 5 mi), hides VFX offscreen, and pauses on background", async () => {
    let renderer!: ReactTestRenderer;
    await act(async () => {
      renderer = create(
        createElement(FloatingCoreMoment, {
          moment: makeMoment({ youBefore: 1, youAfter: 4, rivals: [{ id: "a", name: "Alex", value: 12 }] }),
          remaining: 1,
          course,
          onConfirm: vi.fn(),
        }),
      );
    });

    const map = () => renderer.root.findByType("GeographicCourse" as never);
    map().props.projectAthleteRef.current = async () => ({ x: 195, y: 340, radius: 22 });

    await act(async () => findButton(renderer, "Play automatically")!.props.onPress());
    await stepFrame(120);
    await stepFrame(120);
    const vfx = renderer.root.findByType("FloatingCoreLightning" as never).props.vfx;
    expect(vfx?.teslaArc).toBeNull();
    expect(vfx?.projectiles.length).toBeGreaterThan(0);

    // Fit suspends follow, recenter restores follow, style toggle flips night/day
    await act(async () => findButton(renderer, "Fit route")!.props.onPress());
    expect(map().props.mapFollowing).toBe(false);
    await act(async () => renderer.root.findByType("FieldFollowChip" as never).props.onPress());
    expect(map().props.mapFollowing).toBe(true);
    await act(async () => findButton(renderer, "Change map style")!.props.onPress());
    expect(map().props.lightPresetOverride).toBe("night");

    // Athlete moves offscreen -> VFX cleared
    map().props.projectAthleteRef.current = async () => ({ x: -50, y: 200, radius: 22 });
    await stepFrame(50);
    expect(renderer.root.findByType("FloatingCoreLightning" as never).props.vfx).toBeNull();

    // Background pauses cleanly
    await act(async () => env.appStateHandler?.("background"));
    expect(renderer.root.findByType("FloatingCoreLightning" as never).props.active).toBe(false);

    await act(async () => renderer.unmount());
  });

  it("jumps directly to settled result with no VFX under reduced motion", async () => {
    env.reduced = true;
    let renderer!: ReactTestRenderer;
    await act(async () => {
      renderer = create(
        createElement(FloatingCoreMoment, {
          moment: makeMoment({ youBefore: 2, youAfter: 6, rivals: [{ id: "a", name: "Alex", value: 12 }] }),
          remaining: 1,
          course,
          earnedXp: 215,
          onConfirm: vi.fn(),
        }),
      );
    });

    expect(findButton(renderer, "Hold to move")).toBeUndefined();
    expect(textsOf(renderer)).toContain("+4.0 mi added  ·  +215 XP");
    expect(textsOf(renderer).some((t) => t.includes("overtake"))).toBe(false);
    expect(renderer.root.findByType("FloatingCoreLightning" as never).props.active).toBe(false);
    expect(renderer.root.findAllByType("FloatingCoreArrivalPulse" as never)).toHaveLength(0);

    await act(async () => renderer.unmount());
  });

  it("supports Skip animation button to settle immediately and top-left Close to exit once", async () => {
    const onConfirm = vi.fn();
    let renderer!: ReactTestRenderer;
    await act(async () => {
      renderer = create(
        createElement(FloatingCoreMoment, {
          moment: makeMoment({ youBefore: 2, youAfter: 12 }),
          remaining: 1,
          course,
          onConfirm,
        }),
      );
    });

    await act(async () => findButton(renderer, "Skip animation")!.props.onPress());
    expect(findButton(renderer, "Hold to move")).toBeUndefined();
    expect(textsOf(renderer)).toContain("+10.0 mi added  ·  +500 XP");
    expect(onConfirm).not.toHaveBeenCalled();

    const close = renderer.root.findByType("MaterialClose" as never);
    await act(async () => {
      close.props.onPress();
      close.props.onPress();
    });
    expect(onConfirm).toHaveBeenCalledTimes(1);

    await act(async () => renderer.unmount());
  });
});
