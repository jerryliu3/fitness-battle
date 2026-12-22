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
vi.mock("../lib/haptics", () => ({ playCue: vi.fn(), playPattern: vi.fn(() => vi.fn()) }));
vi.mock("../ui/app-icon", () => ({ AppIcon: "AppIcon" }));
vi.mock("../ui/material-back", () => ({ MaterialClose: "MaterialClose" }));
vi.mock("../ui/sync-energy-core", () => ({ EnergyCoreOrb: "EnergyCoreOrb" }));
vi.mock("../ui/user-avatar", () => ({ UserAvatar: "UserAvatar" }));
vi.mock("../ui/compete-sheet", () => ({
  CompeteSheet: ({ overview, children, ...props }: { overview: ReactNode; children: ReactNode }) =>
    createElement("CompeteSheet", props, overview, children),
}));
vi.mock("../ui/map-hud", () => ({
  MapHudBackdrop: "MapHudBackdrop",
  useMapHud: () => ({ chrome: {}, ink: "#142b3b", muted: "#637482", light: true }),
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
vi.mock("react-native", () => ({
  AccessibilityInfo: { announceForAccessibility: (...args: unknown[]) => env.announce(...args) },
  AppState: {
    currentState: "active",
    addEventListener: (_event: string, cb: (status: string) => void) => {
      env.appStateHandler = cb;
      return { remove: () => { env.appStateHandler = null; } };
    },
  },
  Pressable: "Pressable",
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
  it("reuses EnergyCoreOrb + CompeteSheet, uses Tesla Zap for 10 mi, and replays without double credit", async () => {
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

    // Ready state: Compete-style header pill, reused EnergyCoreOrb, no Hold-to-resume button, no sheet
    expect(textsOf(renderer)).toContain("10.0 mi ready");
    expect(textsOf(renderer)).toContain("2nd");
    expect(renderer.root.findByType("EnergyCoreOrb" as never).props.label).toBe("500");
    expect(renderer.root.findByType("EnergyCoreOrb" as never).props.animated).toBe(false);
    expect(renderer.root.findAllByType("CompeteSheet" as never)).toHaveLength(0);
    expect(findButton(renderer, "Play automatically")).toBeUndefined();
    expect(findButton(renderer, "Resume automatically")).toBeUndefined();

    // Hold orb to advance with Tesla Zap VFX
    await act(async () => {
      findButton(renderer, "Hold to move")!.props.onPressIn();
    });
    const duration = computeFloatingCoreDurationMs(500);
    await stepFrame(100);
    const vfx = renderer.root.findByType("FloatingCoreLightning" as never);
    expect(vfx.props.active).toBe(true);
    expect(vfx.props.vfx?.teslaArc).not.toBeNull();

    // Early release pauses and announces
    await act(async () => {
      findButton(renderer, "Hold to move")!.props.onPressOut();
    });
    expect(renderer.root.findByType("FloatingCoreLightning" as never).props.active).toBe(false);
    expect(env.announce).toHaveBeenCalledWith(expect.stringContaining("Paused"));

    // Hold again to finish
    await act(async () => {
      findButton(renderer, "Hold to move")!.props.onPressIn();
    });
    for (let i = 0; i < 8 && findButton(renderer, "Hold to move"); i++) {
      await stepFrame(duration * 0.25);
    }

    // Complete: draggable glass CompeteSheet mounted with Replay & Done (no speed button, no receipt line)
    expect(renderer.root.findAllByType("EnergyCoreOrb" as never)).toHaveLength(0);
    const sheet = renderer.root.findByType("CompeteSheet" as never);
    expect(sheet.props.fixedDock).toBe(true);
    expect(sheet.props.active).toBe(true);
    expect(textsOf(renderer)).toContain("+10.0 mi added · 1 overtake");
    expect(textsOf(renderer)).toContain("1st");
    expect(textsOf(renderer).some((t) => t.includes("1×"))).toBe(false);
    expect(textsOf(renderer).some((t) => t.includes("500 XP"))).toBe(false);
    expect(renderer.root.findByType("StandingsList" as never).props.ranked).toHaveLength(2);
    expect(onConfirm).not.toHaveBeenCalled();

    // Replay resets to 0 and stays paused (fully manual — never auto-plays)
    await act(async () => findButton(renderer, "Replay transfer")!.props.onPress());
    expect(renderer.root.findAllByType("CompeteSheet" as never)).toHaveLength(0);
    expect(renderer.root.findByType("FloatingCoreLightning" as never).props.active).toBe(false);
    expect(onConfirm).not.toHaveBeenCalled();

    // Orb size is ~2x the original (~183px on 390pt screen)
    expect(renderer.root.findByType("EnergyCoreOrb" as never).props.size).toBeGreaterThanOrEqual(160);

    // Skip jumps straight to completion sheet; Done confirms once
    await act(async () => findButton(renderer, "Skip animation")!.props.onPress());
    expect(renderer.root.findAllByType("CompeteSheet" as never)).toHaveLength(1);
    await act(async () => {
      findButton(renderer, "Done")!.props.onPress();
      findButton(renderer, "Done")!.props.onPress();
    });
    expect(onConfirm).toHaveBeenCalledTimes(1);

    await act(async () => renderer.unmount());
  });

  it("uses Direct Shots for small runs (< 5 mi), hides VFX offscreen, pauses on background, and exits via Close", async () => {
    const onConfirm = vi.fn();
    let renderer!: ReactTestRenderer;
    await act(async () => {
      renderer = create(
        createElement(FloatingCoreMoment, {
          moment: makeMoment({ youBefore: 1, youAfter: 4, rivals: [{ id: "a", name: "Alex", value: 12 }] }),
          remaining: 1,
          course,
          onConfirm,
        }),
      );
    });

    const map = () => renderer.root.findByType("GeographicCourse" as never);
    map().props.projectAthleteRef.current = async () => ({ x: 195, y: 340, radius: 22 });

    await act(async () => findButton(renderer, "Hold to move")!.props.onPressIn());
    await stepFrame(120);
    await stepFrame(120);
    const vfx = renderer.root.findByType("FloatingCoreLightning" as never).props.vfx;
    expect(vfx?.teslaArc).toBeNull();
    expect(vfx?.projectiles.length).toBeGreaterThan(0);

    // Athlete leaves viewport -> VFX cleared
    map().props.projectAthleteRef.current = async () => ({ x: -50, y: 200, radius: 22 });
    await stepFrame(50);
    expect(renderer.root.findByType("FloatingCoreLightning" as never).props.vfx).toBeNull();

    // Background pauses cleanly
    await act(async () => env.appStateHandler?.("background"));
    expect(renderer.root.findByType("FloatingCoreLightning" as never).props.active).toBe(false);

    // Top-left Close exits immediately (data already saved)
    await act(async () => renderer.root.findByType("MaterialClose" as never).props.onPress());
    expect(onConfirm).toHaveBeenCalledTimes(1);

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
          onConfirm: vi.fn(),
        }),
      );
    });

    expect(renderer.root.findAllByType("EnergyCoreOrb" as never)).toHaveLength(0);
    expect(renderer.root.findAllByType("CompeteSheet" as never)).toHaveLength(1);
    expect(textsOf(renderer)).toContain("+4.0 mi added");
    expect(textsOf(renderer).some((t) => t.includes("overtake"))).toBe(false);
    expect(renderer.root.findByType("FloatingCoreLightning" as never).props.active).toBe(false);

    await act(async () => renderer.unmount());
  });

  it("starts at progress=0 while reduced-motion preference is still loading (null)", async () => {
    env.reduced = null;
    let renderer!: ReactTestRenderer;
    await act(async () => {
      renderer = create(
        createElement(FloatingCoreMoment, {
          moment: makeMoment({ youBefore: 2, youAfter: 12 }),
          remaining: 1,
          course,
          onConfirm: vi.fn(),
        }),
      );
    });

    expect(textsOf(renderer)).toContain("10.0 mi ready");
    expect(renderer.root.findAllByType("EnergyCoreOrb" as never)).toHaveLength(1);
    expect(renderer.root.findAllByType("CompeteSheet" as never)).toHaveLength(0);

    await act(async () => renderer.unmount());
  });
});
