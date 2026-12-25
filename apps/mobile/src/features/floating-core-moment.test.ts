import { createElement, type ReactNode } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createRaceCourse,
  freshState,
  type CompetitionMoment as Moment,
} from "@fitness-battle/shared";

const env = vi.hoisted(() => ({
  reduced: false as boolean | null,
  width: 390,
  height: 844,
  announce: vi.fn(),
  appStateHandler: null as ((status: string) => void) | null,
}));

vi.mock("../ui/use-reduced-motion", () => ({
  useReducedMotion: () => env.reduced ?? true,
  useReducedMotionPreference: () => env.reduced,
}));
vi.mock("./use-competition-course", () => ({
  useCompetitionCourse: () => ({ course: null, error: "", retry: vi.fn() }),
}));
vi.mock("../lib/athlete-blocks", () => ({
  useAthleteBlocks: () => ({ blocks: [], ready: true, setBlocked: vi.fn() }),
}));
vi.mock("../lib/compete-store", () => ({
  useCompeteStore: () => ({ accountKey: "a", state: freshState(new Date("2026-10-24T18:00:00Z")) }),
}));
vi.mock("../lib/haptics", () => ({ playCue: vi.fn() }));
vi.mock("../ui/app-icon", () => ({ AppIcon: "AppIcon" }));
vi.mock("../theme", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../theme")>();
  const colors = {
    ink: "#172D3D",
    card: "#FFFFFF",
    line: "#EEE",
    tennis: "#FFBC13",
    actionSoft: "#FFF5D1",
    textOnAction: "#172D3D",
    overlay: "rgba(0,0,0,0.4)",
  };
  return {
    ...actual,
    useThemeColors: () => colors,
    useAppTheme: () => ({ mode: "light" as const }),
  };
});
vi.mock("./replay-speed-control", () => ({ ReplaySpeedControl: () => null }));
vi.mock("../ui/map-hud", () => ({ MapHudBackdrop: "MapHudBackdrop", useMapHud: () => ({ chrome: {}, ink: "#172D3D" }) }));
vi.mock("../ui/material-back", () => ({ MaterialClose: "MaterialClose" }));
vi.mock("../ui/field-follow-chip", () => ({ FieldFollowChip: "FieldFollowChip" }));
vi.mock("../ui/sync-energy-core", () => ({ EnergyCoreOrb: "EnergyCoreOrb" }));
vi.mock("../ui/compete-sheet", () => ({
  CompeteSheet: ({ children, overview, ...props }: { children: ReactNode; overview: ReactNode }) =>
    createElement("CompeteSheet", props, children, overview),
}));
vi.mock("./standings-list", () => ({ StandingsList: "StandingsList" }));
vi.mock("./athlete-profile-sheet", () => ({ AthleteProfileSheet: "AthleteProfileSheet" }));
vi.mock("./geographic-course", () => ({ GeographicCourse: "GeographicCourse" }));
vi.mock("../ui/section", () => ({
  AppText: ({ children, ...props }: { children: ReactNode }) => createElement("AppText", props, children),
  textStyle: () => ({}),
}));
vi.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 44, bottom: 34, left: 0, right: 0 }),
}));
vi.mock("react-native", () => ({
  AccessibilityInfo: { announceForAccessibility: (...args: unknown[]) => env.announce(...args) },
  AppState: {
    currentState: "active",
    addEventListener: (_event: string, cb: (status: string) => void) => {
      env.appStateHandler = cb;
      return { remove: () => { env.appStateHandler = null; } };
    },
  },
  Animated: {
    Value: class { setValue() {} interpolate() { return 0; } },
    View: "AnimatedView",
    timing: () => ({ start() {}, stop() {} }),
  },
  Easing: { out: () => undefined, cubic: () => undefined },
  Pressable: "Pressable",
  ScrollView: "ScrollView",
  StyleSheet: { absoluteFill: {}, create: (v: unknown) => v },
  Text: "Text",
  View: "View",
  useWindowDimensions: () => ({ width: env.width, height: env.height, fontScale: 1 }),
}));

import { FloatingCoreMoment } from "./floating-core-moment";
import { OVERTAKE_PLAYBACK } from "./overtake-playback";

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

const raf = vi.hoisted(() => ({
  frames: [] as number[],
  callbacks: new Map<number, (now: number) => void>(),
  nextId: 0,
}));
let now = 0;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  env.reduced = false;
  env.width = 390;
  env.height = 844;
  env.announce.mockClear();
  raf.frames = [];
  raf.callbacks.clear();
  raf.nextId = 0;
  now = 0;
  vi.stubGlobal("performance", { now: () => now });
  vi.stubGlobal("requestAnimationFrame", (cb: (t: number) => void) => {
    const id = ++raf.nextId;
    raf.callbacks.set(id, cb);
    raf.frames.push(id);
    return id;
  });
  vi.stubGlobal("cancelAnimationFrame", (id: number) => {
    raf.callbacks.delete(id);
    const index = raf.frames.indexOf(id);
    if (index >= 0) raf.frames.splice(index, 1);
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function stepFrame(deltaMs: number) {
  now += deltaMs;
  const batch = raf.frames.splice(0, raf.frames.length);
  await act(async () => {
    for (const id of batch) {
      const cb = raf.callbacks.get(id);
      if (!cb) continue;
      raf.callbacks.delete(id);
      cb(now);
    }
    await Promise.resolve();
  });
}

describe("FloatingCoreMoment", () => {
  it("drains charge on hold, settles on release, and resumes from the same progress", async () => {
    const onConfirm = vi.fn();
    let renderer!: ReactTestRenderer;
    await act(async () => {
      renderer = create(
        createElement(FloatingCoreMoment, {
          moment: makeMoment(),
          remaining: 1,
          course,
          onConfirm,
          playback: { metresPerSecond: 4000, slowdownWeight: 0, zoomBoost: OVERTAKE_PLAYBACK.zoomBoost },
        }),
      );
    });
    const map = () => renderer.root.findByType("GeographicCourse" as never).props.liquidSurge;
    expect(textsOf(renderer)).toContain("10.0 mi ready");
    expect(map()).toMatchObject({ progress: 0, power: 0, arrived: false });

    await act(async () => findButton(renderer, "Hold to move")!.props.onPressIn());
    await stepFrame(0);
    await stepFrame(325);
    expect(map().power).toBeCloseTo(0.5);
    const pausedAt = map().progress;
    await act(async () => findButton(renderer, "Hold to move")!.props.onPressOut());
    await stepFrame(0);
    await stepFrame(380);
    expect(map()).toMatchObject({ progress: pausedAt, power: 0 });
    expect(env.announce).toHaveBeenCalledWith(expect.stringContaining("Paused"));

    await act(async () => findButton(renderer, "Hold to move")!.props.onPressIn());
    await stepFrame(0);
    expect(map().progress).toBeCloseTo(pausedAt);
    const replay = () => renderer.root.findByType("GeographicCourse" as never).props.replay;
    expect(renderer.root.findByType("GeographicCourse" as never).props.cameraPitch).toBe(75);
    let prePassZoom = 0;
    let sawPassEffects = false;
    for (let frame = 0; frame < 400; frame++) {
      const snap = replay();
      prePassZoom = Math.max(prePassZoom, snap.zoomBoost);
      if (snap.passEffects.length) {
        sawPassEffects = true;
        expect(snap.passEffects).toEqual([expect.objectContaining({ id: "jamie", style: "sky-strike" })]);
        expect(prePassZoom).toBeGreaterThan(0);
        expect(prePassZoom).toBeCloseTo(OVERTAKE_PLAYBACK.zoomBoost, 0);
        break;
      }
      await stepFrame(50);
    }
    expect(sawPassEffects).toBe(true);
    while (!map().arrived && raf.frames.length) {
      await stepFrame(50);
    }
    expect(replay().zoomBoost).toBe(0);
    expect(map().arrived).toBe(true);
    expect(textsOf(renderer)).toContain("+10.0 mi added");
    expect(renderer.root.findByType("CompeteSheet" as never).props.fixedDock).toBe(true);
    expect(textsOf(renderer)).toContain("1 overtake");
    expect(renderer.root.findByType("StandingsList" as never).props.ranked).toHaveLength(2);
    expect(onConfirm).not.toHaveBeenCalled();

    await act(async () => findButton(renderer, "Replay")!.props.onPress());
    expect(map()).toMatchObject({ progress: 0, power: 0, arrived: false });
    expect(onConfirm).not.toHaveBeenCalled();
    await act(async () => renderer.unmount());
  });

  it("waits for the native arrival cue before opening standings", async () => {
    let renderer!: ReactTestRenderer;
    await act(async () => {
      renderer = create(createElement(FloatingCoreMoment, { moment: makeMoment(), remaining: 1, course, onConfirm: vi.fn() }));
    });
    const map = () => renderer.root.findByType("GeographicCourse" as never).props.liquidSurge;
    const sheets = () => renderer.root.findAllByType("CompeteSheet" as never);
    await act(async () => map().onPresentationMode(true));
    await act(async () => findButton(renderer, "Skip animation")!.props.onPress());
    expect(map().arrived).toBe(true);
    expect(sheets()).toHaveLength(0);
    expect(env.announce).not.toHaveBeenCalled();
    await act(async () => map().onPresented(map().cueId));
    expect(sheets()).toHaveLength(1);
    expect(env.announce).toHaveBeenCalledTimes(1);
    await act(async () => map().onPresented(map().cueId));
    expect(env.announce).toHaveBeenCalledTimes(1);
    await act(async () => renderer.unmount());
  });

  it("skips to expandable standings and advances to the next sport", async () => {
    const onConfirm = vi.fn();
    const props = { moment: makeMoment({ youAfter: 4 }), remaining: 2, nextSport: "Cycling", course, onConfirm };
    let renderer!: ReactTestRenderer;
    await act(async () => { renderer = create(createElement(FloatingCoreMoment, props)); });

    expect(renderer.root.findByType("EnergyCoreOrb" as never).props.fraction).toBe(1);
    expect(findButton(renderer, "Play automatically")).toBeUndefined();
    await act(async () => findButton(renderer, "Skip animation")!.props.onPress());
    expect(renderer.root.findByType("GeographicCourse" as never).props.liquidSurge).toMatchObject({ arrived: true, power: 0 });
    expect(textsOf(renderer).some(text => text.includes("overtake"))).toBe(false);
    await act(async () => findButton(renderer, "Next: Cycling")!.props.onPress());
    expect(onConfirm).toHaveBeenCalledTimes(1);
    await act(async () => renderer.unmount());
  });
});
