vi.mock("./crew-venue", () => ({ CrewVenue: "CrewVenue" }));
vi.mock("../lib/athlete-blocks", () => ({ useAthleteBlocks: () => ({ blocks: [], ready: true, setBlocked: vi.fn() }) }));
vi.mock("./athlete-profile-sheet", () => ({ AthleteProfileSheet: "AthleteProfileSheet" }));
vi.mock("./special-event-ceremony", () => ({ SpecialEventCeremonyModal: "SpecialEventCeremonyModal" }));
vi.mock("../ui/app-icon", () => ({ AppIcon: "AppIcon" }));
import { createElement } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  freshState,
  dayKey,
  weeklyPeriodBounds,
  APP_TIMEZONE,
} from "@fitness-battle/shared";
const mock = vi.hoisted(() => ({
  live: false,
  navigate: vi.fn(),
  push: vi.fn(),
  state: null as unknown,
  data: null as unknown,
  passport: null as unknown,
  user: null as unknown,
  lastWrite: null as { url: string; method?: string; body?: string } | null,
  requestedUrls: [] as string[],
}));
vi.mock("react-native-safe-area-context", () => ({ SafeAreaView: "SafeAreaView", useSafeAreaInsets: () => ({ top: 44, bottom: 34 }) }));
vi.mock("@react-native-async-storage/async-storage", () => ({
  default: { getItem: vi.fn(async () => null), setItem: vi.fn(async () => {}) },
}));
vi.mock("react-native-svg", () => ({
  default: "Svg",
  Circle: "Circle",
  ClipPath: "ClipPath",
  Defs: "Defs",
  Ellipse: "Ellipse",
  G: "G",
  Line: "Line",
  LinearGradient: "LinearGradient",
  Mask: "Mask",
  Path: "Path",
  Pattern: "Pattern",
  RadialGradient: "RadialGradient",
  Rect: "Rect",
  Stop: "Stop",
  Text: "SvgText",
}));
vi.mock("react-native", () => ({useColorScheme: () => "light",
  Animated: { createAnimatedComponent: (c: unknown) => c },
  NativeModules: {},
  Dimensions: { get: () => ({ width: 390, height: 844 }) },
  Modal: "Modal",
  Platform: { OS: "ios" },
  Pressable: "Pressable",
  Text: "Text",
  TextInput: "TextInput",
  View: "View",
  Image: "Image",
  ImageBackground: "ImageBackground",
  StyleSheet: {absoluteFill:{}, create: (value: unknown) => value},
  useWindowDimensions: () => ({width:390,height:844,fontScale:1}),
  ScrollView: "ScrollView",
  Share: { share: vi.fn() },
  AppState: { currentState: "active", addEventListener: () => ({ remove() {} }) },
  AccessibilityInfo: { isReduceMotionEnabled: async () => false, addEventListener: () => ({ remove() {} }) },
}));
vi.mock("expo-router", () => ({
  useFocusEffect() {},
  useLocalSearchParams: () => ({}),
  useRouter: () => ({ navigate: mock.navigate, push: mock.push }),
}));
vi.mock("../lib/auth", () => ({
  useAuth: () => ({
    user: (mock.user as { id: string; email?: string } | null) ?? { id: "audit" },
    offlineMode: !mock.live,
    accessToken: mock.live ? "test-token" : null,
  }),
}));
vi.mock("../lib/compete-store", () => ({
  useCompeteStore: () => ({ state: mock.state, refresh: vi.fn() }),
}));
vi.mock("../lib/env", () => ({ mobileEnv: { apiUrl: "https://test.local" } }));
vi.mock("../lib/fetch-with-timeout", () => ({
  fetchWithTimeout: async (url: string, options: { method?: string; body?: string }) => {
    mock.requestedUrls.push(url);
    if (options?.body) mock.lastWrite = { url, method: options.method, body: options.body };
    if (url.includes("/crews/sessions"))
      return { ok: true, json: async () => ({ sessions: [] }) };
    if (url.includes("/crews/passport"))
      return { ok: true, json: async () => mock.passport ?? { contract: null, seasons: [], stamps: [], badges: [] } };
    if (url.includes("/crews/activities"))
      return { ok: true, json: async () => ({ activities: [], next: null }) };
    if (url.endsWith("/rest") && mock.data && options.body) {
      const body = JSON.parse(options.body);
      (
        mock.data as { members: { rest_week: string | null }[] }
      ).members[0]!.rest_week = body.rest
        ? dayKey(weeklyPeriodBounds(new Date()).startsAt, APP_TIMEZONE)
        : null;
    }
    return {
      ok: true,
      json: async () =>
        mock.data ?? { crews: [], members: [], entries: [], notices: [] },
    };
  },
}));
vi.mock("../lib/haptics", () => ({ playCue: vi.fn() }));
const focusUiMock = vi.hoisted(() => {
  const { createElement } = require("react");
  const { View, Pressable, Text } = require("react-native");
  const styles = {};
  const FocusSegments = (props: {
    options: readonly { value: string; label: string }[];
    onChange: (value: string) => void;
  }) =>
    createElement(View, null, props.options.map((option) =>
      createElement(Pressable, { key: option.value, onPress: () => props.onChange(option.value) },
        createElement(Text, null, option.label))));
  return {
    FocusButton: "FocusButton",
    FocusSheet: "Sheet",
    f: styles,
    FocusSegments,
    useFocusStyles: () => styles,
  };
});
vi.mock("../ui/focus", () => focusUiMock);
vi.mock("./crew-relay",()=>({CrewRelay:"CrewRelay"}));
import { CrewHub } from "./crew";
import { clearApiReads } from "../lib/api-read-cache";
let renderer: ReactTestRenderer;
afterEach(async () => {
  if (renderer) await act(async () => renderer.unmount());
  mock.data = null;
  mock.passport = null;
  mock.user = null;
  mock.lastWrite = null;
  mock.requestedUrls = [];
  clearApiReads();
  vi.unstubAllGlobals();
});
describe("crew empty states", () => {
  it.each([false, true])(
    "shows an honest entry point when live=%s and there are no crews",
    async (live) => {
      vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
      mock.live = live;
      mock.state = freshState();
      await act(async () => {
        renderer = create(createElement(CrewHub));
      });
      const content = JSON.stringify(renderer.toJSON());
      expect(mock.requestedUrls.some((url) => url.includes("/crews/passport"))).toBe(false);
      expect(content.match(/Make room for your people/g)).toHaveLength(1);
      expect(content).not.toContain("Our shared week");
      expect(content).not.toContain("Solo circle");
      expect(renderer.root.findByType("CrewVenue" as never).props.model.members).toEqual([]);
      const buttons = renderer.root.findAllByType("FocusButton" as never);
      expect(
        buttons.some(
          (button) => button.props.label === "Share my counted sessions",
        ),
      ).toBe(false);
      const entry = buttons.find(
        (button) =>
          button.props.label === "Create or join a crew",
      )!;
      await act(async () => entry.props.onPress());
      expect(renderer.root.findAllByType("Sheet" as never).some((node) => node.props.open)).toBe(true);
    },
  );
});

it("opens crew settings with leave crew button and minimal sheet", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  mock.live = true;
  mock.state = freshState();
  mock.data = {
    crews: [
      {
        crews: {
          id: "crew",
          name: "Runners",
          sport: "running",
          format: "volume",
          journey_km: 0,
          target_sessions: 4,
          invite_code: "ABC",
        },
      },
    ],
    members: [
      {
        crew_id: "crew",
        user_id: "audit",
        display_name: "You",
        status: "active",
        rest_week: null,
      },
    ],
    entries: [],
    notices: [],
  };
  await act(async () => {
    renderer = create(createElement(CrewHub));
  });
  await act(async () =>
    renderer.root
      .findByProps({ accessibilityLabel: "Crew settings" })
      .props.onPress(),
  );
  const button = (label: string) =>
    renderer.root
      .findAllByType("FocusButton" as never)
      .find((node) => node.props.label === label)!;
  expect(button("Leave crew")).toBeTruthy();
  expect(
    renderer.root
      .findAllByType("Sheet" as never)
      .some(
        (node) =>
          node.props.open && node.props.title === "Your crew, your rhythm." && node.props.minimal,
      ),
  ).toBe(true);
});

it("keeps empty-week replay available and lets a selected member open their profile", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const crewId = "00000000-0000-4000-8000-000000000001";
  mock.live = true;
  mock.state = freshState();
  mock.passport = {
    contract: { id: "c1", crew_id: crewId, season_id: null, title: "Weekly hours", sport: "running", metric: "moving_sec", target: 36000, value: 0, contributors: 0, roster_size: 1, period_kind: "weekly", time_zone: APP_TIMEZONE, starts_at: "2026-11-09T05:00:00Z", ends_at: "2026-11-16T05:00:00Z", rule_version: 1 },
    seasons: [], stamps: [], badges: [],
  };
  mock.data = {
    crews: [{ crews: { id: crewId, name: "Runners", sport: "running", format: "volume", journey_km: 40, target_sessions: 4, invite_code: "ABC" } }],
    members: [{ crew_id: crewId, user_id: "audit", display_name: "You", status: "active", rest_week: null }],
    entries: [],
    notices: [],
  };
  await act(async () => {
    renderer = create(createElement(CrewHub));
  });
  const playBtn = renderer.root.findByProps({ accessibilityLabel: "Replay this week" });
  expect(playBtn.props.disabled).toBeFalsy();
  expect(playBtn.props.style?.opacity).toBeUndefined();

  const venue = renderer.root.findByType("CrewVenue" as never);
  expect(venue.props.model.lanes).toBe(false);
  const individual = renderer.root.findAllByType("Pressable" as never)
    .find(button => button.findAllByType("Text" as never).some(text => text.props.children === "Individual"))!;
  await act(async () => individual.props.onPress());
  expect(venue.props.model.lanes).toBe(true);
  const member = venue.props.model.members.find((row: { id: string }) => row.id === "audit");
  expect(member).toBeDefined();
  await act(async () => venue.props.onSelect(member.id));
  expect(venue.props.model.selected).toBe(member.id);
  const profile = renderer.root.findByType("AthleteProfileSheet" as never);
  expect(profile.props.athlete).toBeNull();
  expect(venue.props.model.profileAction).toBe(true);
  await act(async () => venue.props.onViewProfile(member.id));
  expect(profile.props.athlete.id).toBe(member.id);
  await act(async () => venue.props.onSelect(null));
  expect(venue.props.model.selected).toBeNull();
  expect(venue.props.model.comparisonOpen).toBe(false);
  await act(async () => venue.props.onToggleComparison());
  expect(venue.props.model.comparisonOpen).toBe(true);
  const contribution = renderer.root.findByProps({ accessibilityLabel: `${member.name}, 0 h this week` });
  await act(async () => contribution.props.onPress());
  expect(venue.props.model.selected).toBe(member.id);
});

it("does not inject a fake demo crew when running offline", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  mock.live = false;
  mock.user = { id: "alice", email: "alice@fitness-battle.dev" };
  mock.state = freshState();
  await act(async () => {
    renderer = create(createElement(CrewHub));
  });
  const content = JSON.stringify(renderer.toJSON());
  expect(content).not.toContain("Weekday miles");
  expect(content).toContain("Make room for your people");
});

it("exposes all sports and duration hours in crew settings", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  mock.live = true;
  mock.state = freshState();
  mock.data = {
    crews: [{ crews: { id: "crew", name: "All Stars", sport: "all", format: "duration", journey_km: 40, target_sessions: 3, target_hours: 10, invite_code: "ABC" } }],
    members: [{ crew_id: "crew", user_id: "audit", display_name: "You", status: "active", rest_week: null }],
    entries: [],
    notices: [],
  };
  await act(async () => {
    renderer = create(createElement(CrewHub));
  });
  await act(async () => renderer.root.findByProps({ accessibilityLabel: "Crew settings" }).props.onPress());
  const text = JSON.stringify(renderer.toJSON());
  expect(text).toContain('"All"');
  expect(text).toContain("Duration (hours)");
  expect(text).toContain("Default shared hours");
  expect(text).not.toContain("Shared distance");
});

it("defaults newly created crews to all sports and duration hours", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  mock.live = true;
  mock.state = freshState();
  mock.data = { crews: [], members: [], entries: [], notices: [] };
  await act(async () => {
    renderer = create(createElement(CrewHub));
  });
  await act(async () =>
    renderer.root.findAllByType("FocusButton" as never).find((b) => b.props.label === "Create or join a crew")!.props.onPress(),
  );
  await act(async () => {
    renderer.root.findByProps({ label: "Crew name" }).props.onChangeText("Weekend Crew");
  });
  await act(async () => {
    await renderer.root.findAllByType("FocusButton" as never).find((b) => b.props.label === "Create crew")!.props.onPress();
  });
  expect(JSON.parse(mock.lastWrite?.body ?? "{}")).toMatchObject({
    name: "Weekend Crew",
    sport: "all",
    format: "duration",
    targetHours: 10,
  });
});

it("disables save settings until a valid change is made and supports renaming the crew", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  mock.live = true;
  mock.state = freshState();
  mock.data = {
    crews: [{ crews: { id: "crew", name: "The Crew", sport: "all", format: "duration", journey_km: 40, target_sessions: 3, target_hours: 10, invite_code: "ABC" } }],
    members: [{ crew_id: "crew", user_id: "audit", display_name: "You", status: "active", rest_week: null }],
    entries: [],
    notices: [],
  };
  await act(async () => {
    renderer = create(createElement(CrewHub));
  });
  await act(async () => renderer.root.findByProps({ accessibilityLabel: "Crew settings" }).props.onPress());
  const saveButton = () =>
    renderer.root.findAllByType("FocusButton" as never).find((b) => b.props.label === "Save settings")!;
  const nameField = () => renderer.root.findByProps({ label: "Crew name" });

  expect(nameField().props.value).toBe("The Crew");
  expect(saveButton().props.disabled).toBe(true);

  await act(async () => nameField().props.onChangeText("   "));
  expect(saveButton().props.disabled).toBe(true);

  await act(async () => nameField().props.onChangeText("The Crew "));
  expect(saveButton().props.disabled).toBe(true);

  await act(async () => nameField().props.onChangeText("Canada Crew"));
  expect(saveButton().props.disabled).toBe(false);

  await act(async () => {
    await saveButton().props.onPress();
  });
  expect(JSON.parse(mock.lastWrite?.body ?? "{}")).toMatchObject({
    crewId: "crew",
    name: "Canada Crew",
    sport: "all",
    format: "duration",
    targetHours: 10,
  });
});
