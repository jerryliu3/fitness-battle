import { createElement } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { beforeEach, expect, it, vi } from "vitest";
import { freshState, GUEST_INTRO_DRAFT_KEY } from "@fitness-battle/shared";

const mock = vi.hoisted(() => ({
  storeReady: true,
  replace: vi.fn(),
  push: vi.fn(),
  signUp: vi.fn(async () => ({})),
  pick: vi.fn(async () => ({ canceled: false, assets: [{ base64: "/9j/" }] })),
  save: vi.fn(async (_key: string, _value: string) => {}),
}));

vi.mock("react-native", () => ({
  Platform: { OS: "ios" },
  useColorScheme: () => "light",
  Image: "Image",
  Pressable: "Pressable",
  TextInput: "TextInput",
  Text: "Text",
  View: "View",
}));
vi.mock("react-native-safe-area-context", () => ({ SafeAreaView: "SafeAreaView" }));
vi.mock("react-native-svg", () => ({
  default: "Svg",
  Circle: "Circle",
  Defs: "Defs",
  LinearGradient: "LinearGradient",
  Rect: "Rect",
  Stop: "Stop",
}));
vi.mock("@react-native-async-storage/async-storage", () => ({
  default: { getItem: async () => null, setItem: mock.save, removeItem: vi.fn(async () => {}) },
}));
vi.mock("expo-router", () => ({
  useLocalSearchParams: () => ({}),
  useRouter: () => ({ replace: mock.replace, push: mock.push }),
  Redirect: "Redirect",
}));
vi.mock("../lib/auth", () => ({ useAuth: () => ({ user: null, loading: false, offlineMode: true, signUp: mock.signUp }) }));
const state = freshState();
vi.mock("../lib/compete-store", () => ({ useCompeteStore: () => ({ state: mock.storeReady ? state : null }) }));
vi.mock("../lib/haptics", () => ({ playCue: vi.fn() }));
vi.mock("../ui/section", () => ({ AppText: "AppText" }));
vi.mock("../ui/focus", () => ({ FocusButton: "FocusButton", useFocusStyles: () => ({}) }));
vi.mock("../ui/icon-button", () => ({ IconButton: "IconButton" }));
vi.mock("../ui/app-icon", () => ({ AppIcon: "AppIcon" }));
vi.mock("../ui/onboarding-progress", () => ({ OnboardingProgress: "OnboardingProgress" }));
vi.mock("../ui/material-panel", () => ({ MaterialPanel: "MaterialPanel" }));
vi.mock("./onboarding-athlete", () => ({ OnboardingAthlete: "OnboardingAthlete" }));
vi.mock("./onboarding-globe-stage", () => ({ OnboardingGlobeStage: "OnboardingGlobeStage" }));
vi.mock("./portrait-export", () => ({ PortraitExport: "PortraitExport" }));
vi.mock("expo-image-picker", () => ({ launchImageLibraryAsync: mock.pick }));
vi.mock("./onboarding-overtake", () => ({ OnboardingOvertake: "OnboardingOvertake" }));
vi.mock("../lib/onboarding-course", () => ({ prefetchOnboardingCourseFromApi: vi.fn(async () => null) }));
vi.mock("./legal-links", () => ({ LegalLinks: "LegalLinks" }));
vi.mock("./social-auth-buttons", () => ({ SocialAuthButtons: "SocialAuthButtons" }));
vi.mock("../ui/sign-in-track-hero", () => ({ SignInTrackBackdrop: "SignInTrackBackdrop" }));
vi.mock("../ui/onboarding-canvas", () => ({
  OnboardingCanvas: ({ children, ...props }: { children: unknown }) =>
    createElement("Canvas", props, typeof children === "function" ? children(1) : children),
  ONBOARDING_CANVAS: { width: 360, height: 640 },
}));

import Welcome from "../../app/welcome";

beforeEach(() => {
  vi.clearAllMocks();
  mock.storeReady = true;
});

it("walks through World Circuit -> Rhythm -> Race Look -> Interactive Overtake -> Account creation", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  let r!: ReactTestRenderer;
  await act(async () => { r = create(createElement(Welcome)); });

  const pressBtn = async (match: string | RegExp) =>
    act(async () =>
      r.root.findAllByType("FocusButton" as never).find((n) =>
        typeof match === "string" ? n.props.label === match : match.test(n.props.label),
      )!.props.onPress(),
    );

  // Screen 0 -> Screen 1 persistent globe stage; focus pin doesn't select, toggling selects multiple events
  const globeStage = () => r.root.findByType("OnboardingGlobeStage" as never);
  expect(globeStage().props.stage).toBe(0);
  expect(globeStage().props.selectedSports).toEqual([]);
  await act(async () => globeStage().props.onStageChange(1));
  expect(globeStage().props.stage).toBe(1);
  await act(async () => globeStage().props.onSelectSport("walking"));
  expect(globeStage().props.selectedSport).toBe("walking");
  expect(globeStage().props.selectedSports).toEqual([]);
  await act(async () => globeStage().props.onToggleSport("cycling"));
  await act(async () => globeStage().props.onToggleSport("walking"));
  expect(globeStage().props.selectedSports).toEqual(["cycling", "walking"]);
  await act(async () => globeStage().props.onToggleSport("walking"));
  expect(globeStage().props.selectedSport).toBe("cycling");
  expect(globeStage().props.selectedSports).toEqual(["cycling"]);
  await act(async () => globeStage().props.onContinue());

  // Screen 2: Weekly Target locks scroll and shows blank card (no score/rank/avatar) until Continue
  const persistentCard = r.root.findByType("OnboardingAthlete" as never);
  expect(r.root.findByType("Canvas" as never).props.scrollable).toBe(false);
  expect(persistentCard.props.step).toBe("rhythm");
  expect(persistentCard.props.model.score).toBeNull();
  expect(persistentCard.props.model.rank).toBeNull();
  expect(persistentCard.props.model.avatarUrl).toBeNull();
  await act(async () =>
    r.root.findAllByType("Pressable" as never).find((n) => /5–6 sessions/.test(n.props.accessibilityLabel ?? ""))!.props.onPress(),
  );
  await pressBtn("Continue");

  // Screen 3: Set Your Race Look fills in preview Effort Score + photo upload & inline customizer
  await new Promise((res) => setTimeout(res, 140));
  expect(r.root.findByType("Canvas" as never).props.scrollable).toBe(false);
  expect(r.root.findByType("OnboardingAthlete" as never).props.step).toBe("look");
  expect(r.root.findByType("OnboardingAthlete" as never).props.model.score).toBe(2500);
  await act(async () =>
    r.root.findAllByType("Pressable" as never).find((n) => n.props.accessibilityLabel === "Upload profile photo (optional)")!.props.onPress(),
  );
  expect(r.root.findByType("OnboardingAthlete" as never).props.model.avatarUrl).toBe("data:image/jpeg;base64,/9j/");
  await pressBtn("Continue");

  // Screen 4: Interactive Bridge Overtake awards +45 preview Effort
  const replay = r.root.findByType("OnboardingOvertake" as never);
  expect(replay.props.interactiveHold).toBe(true);
  expect(replay.props.sport).toBe("cycling");
  expect(r.root.findByType("Canvas" as never).props.pointerEvents).toBe("none");
  await act(async () => replay.props.onOvertakeCountChange(1));
  await new Promise((res) => setTimeout(res, 140));
  expect(r.root.findByType("OnboardingAthlete" as never).props.model.score).toBe(2545);
  expect(r.root.findByType("OnboardingAthlete" as never).props.model.overtakes).toBe(1);
  await act(async () => replay.props.onComplete());

  // Screen 5: Make It Official shows selected events recap + countdown alongside auth
  expect(r.root.findByType("OnboardingAthlete" as never).props.step).toBe("account");
  const recapPanel = r.root.findAllByType("View" as never).find((n) => n.props.accessibilityLabel === "Selected events");
  expect(recapPanel).toBeTruthy();
  const appTextValues = r.root.findAllByType("AppText" as never).map((n) => n.props.children);
  expect(appTextValues).toContain("Cycling");
  expect(appTextValues.some((t) => typeof t === "string" && t.includes("–"))).toBe(true);
  const field = (label: string) =>
    r.root.findAllByType("TextInput" as never).find((n) => n.props.accessibilityLabel === label)!;
  await act(async () => field("Email").props.onChangeText("taylor@example.com"));
  await act(async () => field("Password").props.onChangeText("password"));
  await pressBtn("Continue");

  expect(mock.signUp).toHaveBeenCalledWith({
    email: "taylor@example.com",
    password: "password",
    displayName: "taylor",
  });
  expect(mock.replace).toHaveBeenCalledWith("/onboarding");
  expect(mock.save.mock.calls.some(([, raw]) => raw.includes('"introCompleted":true'))).toBe(true);
  for (const [key, raw] of mock.save.mock.calls) {
    if (key === GUEST_INTRO_DRAFT_KEY) {
      expect(JSON.parse(raw)).not.toHaveProperty("score");
      expect(JSON.parse(raw)).not.toHaveProperty("overtakes");
    }
  }
  await act(async () => r.unmount());
});

it("warms one GPS replay before sport selection and retains it when Cycling is selected", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  let r!: ReactTestRenderer;
  await act(async () => { r = create(createElement(Welcome)); });
  const warmReplay = r.root.findByType("OnboardingOvertake" as never);
  expect(warmReplay.props).toMatchObject({ active: false, sport: "running" });
  const globeStage = () => r.root.findByType("OnboardingGlobeStage" as never);
  await act(async () => globeStage().props.onStageChange(1));
  await act(async () => globeStage().props.onSelectSport("cycling"));
  await act(async () => globeStage().props.onContinue());
  expect(r.root.findByType("OnboardingOvertake" as never)).toBe(warmReplay);
  expect(warmReplay.props).toMatchObject({ active: false, sport: "cycling" });
  await act(async () => r.unmount());
});
