import { createElement } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { beforeEach, expect, it, vi } from "vitest";
import { freshState, reduceCompete, GUEST_INTRO_DRAFT_KEY, GUEST_SIGNUP_PENDING_KEY } from "@fitness-battle/shared";

const mock = vi.hoisted(() => ({
  preview: false,
  dispatch: vi.fn(),
  replace: vi.fn(),
  refresh: vi.fn(async () => true),
  values: new Map<string, string>(),
  save: vi.fn(async () => {}),
  upload: vi.fn(),
  requestPermission: vi.fn(),
  scheduleReminder: vi.fn(),
  enablePush: vi.fn(),
  dismissPrompt: vi.fn(),
}));

vi.mock("react-native", () => ({
  Platform: { OS: "ios" },
  useColorScheme: () => "light",
  Animated: {
    View: "AnimatedView",
    Value: class {
      setValue() {}
      interpolate() { return 0; }
    },
    timing: () => ({ start: (cb?: (res: { finished: boolean }) => void) => cb?.({ finished: true }), stop() {} }),
    loop: () => ({ start() {}, stop() {} }),
    sequence: () => ({ start: (cb?: (res: { finished: boolean }) => void) => cb?.({ finished: true }), stop() {} }),
  },
  Easing: { inOut: () => () => 0, out: () => () => 0, ease: () => 0, cubic: () => 0 },
  Modal: "Modal",
  Pressable: "Pressable",
  ScrollView: "ScrollView",
  TextInput: "TextInput",
  View: "View",
  AppState: { currentState: "active", addEventListener: () => ({ remove() {} }) },
}));
vi.mock("react-native-safe-area-context", () => ({ SafeAreaProvider: "SafeAreaProvider", SafeAreaView: "SafeAreaView" }));
vi.mock("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: async (key: string) => mock.values.get(key) ?? null,
    setItem: mock.save,
    removeItem: vi.fn(async () => {}),
    multiRemove: vi.fn(async () => {}),
  },
}));
vi.mock("expo-router", () => ({
  useLocalSearchParams: () => ({ preview: mock.preview ? "1" : undefined }),
  useRouter: () => ({ replace: mock.replace }),
  Redirect: "Redirect",
}));
vi.mock("expo-localization", () => ({
  getLocales: () => [{ regionCode: "GB", measurementSystem: "metric", languageTag: "en-GB" }],
}));
vi.mock("expo-image-picker", () => ({ launchImageLibraryAsync: vi.fn(async () => ({ canceled: true })) }));
vi.mock("../lib/auth", () => ({
  useAuth: () => ({ user: { id: "a", mode: "supabase", displayName: "Taylor", email: "taylor@example.com" }, offlineMode: false, accessToken: "tok" }),
}));
const state = freshState();
vi.mock("../lib/compete-store", () => ({
  useCompeteStore: () => ({ state, canWrite: true, loadStatus: "ready", dispatch: mock.dispatch, refresh: mock.refresh }),
}));
vi.mock("../lib/avatar-upload", () => ({ uploadNativeProfileAvatar: mock.upload }));
vi.mock("../ui/use-reduced-motion", () => ({ useReducedMotion: () => true }));
vi.mock("../ui/boot-readiness", () => ({ useBootOpened: () => false }));
vi.mock("../ui/icon-button", () => ({ IconButton: "IconButton" }));
vi.mock("../ui/section", () => ({ AppText: "AppText" }));
vi.mock("../ui/onboarding-progress", () => ({ OnboardingProgress: "OnboardingProgress" }));
vi.mock("../ui/country-picker", () => ({ CountryPicker: "CountryPicker" }));
vi.mock("../ui/text-field", () => ({ TextField: "TextField" }));
vi.mock("../ui/integration-icon", () => ({ IntegrationIcon: "IntegrationIcon" }));
vi.mock("../ui/medal-gold-fill", () => ({ MedalGoldFill: "MedalGoldFill" }));
vi.mock("../ui/focus", () => ({
  FocusButton: "FocusButton",
  FocusSegments: "FocusSegments",
  FocusSheet: "FocusSheet",
  useFocusStyles: () => ({}),
}));
vi.mock("../features/athlete-crest", () => ({ AthleteCrest: "AthleteCrest" }));
vi.mock("../features/portrait-picker", () => ({ PortraitPicker: "PortraitPicker" }));
vi.mock("../features/racer-studio-sheet", () => ({ RacerStudioSheet: "RacerStudioSheet" }));
vi.mock("../lib/racer-glb-cache", () => ({ cacheCustomRacerGlb: vi.fn() }));
vi.mock("../ui/app-icon", () => ({ AppIcon: "AppIcon" }));
vi.mock("../lib/expo-push-register", () => ({ requestNativeNotificationPermission: mock.requestPermission }));
vi.mock("../lib/wave-start-reminder", () => ({
  scheduleWaveStartReminder: mock.scheduleReminder,
  reconcileWaveStartReminders: vi.fn(async () => undefined),
}));
vi.mock("../lib/push-notifications", () => ({ dismissNotificationOptIn: mock.dismissPrompt, enableNativePush: mock.enablePush }));
vi.mock("../lib/platform-providers", () => ({
  providersForDevice: () => [
    { id: "apple_health", name: "Apple Health", kind: "activity", blurb: "" },
    { id: "strava", name: "Strava", kind: "activity", blurb: "" },
  ],
}));
vi.mock("../lib/device-health", () => ({
  createAppleHealthDeps: vi.fn(),
  createHealthConnectDeps: vi.fn(),
  requestDeviceHealthAuthorization: vi.fn(async () => ({ ok: true })),
  syncAppleHealth: vi.fn(),
  syncHealthConnect: vi.fn(),
}));
vi.mock("../lib/tracker-connect", () => ({ isCloudOAuthProvider: () => true, startCloudTrackerConnect: vi.fn() }));
vi.mock("../lib/analytics", () => ({
  useTrackMobileEvent: () => vi.fn(),
  isMobilePostHogEnabled: () => false,
}));
vi.mock("../lib/product-telemetry", () => ({
  trackProductEvent: vi.fn(),
  telemetryTrackerProvider: vi.fn(() => null),
}));
vi.mock("../lib/tracker-connect-telemetry", () => ({
  connectCloudTrackerWithTelemetry: vi.fn(async () => ({ ok: true, cancelled: false })),
}));
vi.mock("../lib/haptics", () => ({ playCue: vi.fn(), playPattern: vi.fn() }));
vi.mock("../features/event-registration", () => ({ EventRegistration: "EventRegistration" }));
vi.mock("../features/event-home", () => ({ OnboardingTicketMapPrefetch: "OnboardingTicketMapPrefetch" }));
vi.mock("../lib/athlete-blocks", () => ({ useAthleteBlocks: () => ({ blocks: [] }) }));

import Onboarding from "../../app/onboarding";

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.clearAllMocks();
  mock.values.clear();
  mock.preview = false;
  Object.assign(state, freshState());
  mock.dispatch.mockImplementation((action) => {
    if (action.type === "opt-in") Object.assign(state, reduceCompete(state, action));
  });
  mock.upload.mockResolvedValue("https://example.com/new.jpg");
  mock.requestPermission.mockResolvedValue(false);
  mock.scheduleReminder.mockResolvedValue(undefined);
  mock.enablePush.mockResolvedValue(undefined);
  mock.dismissPrompt.mockResolvedValue(undefined);
});

const button = (r: ReactTestRenderer, label: string) =>
  r.root.findAllByType("FocusButton" as never).find((node) => node.props.label === label)!;

const pressable = (r: ReactTestRenderer, label: string) =>
  r.root.findAllByType("Pressable" as never).find((node) => node.props.accessibilityLabel === label)!;

async function waitForButton(r: ReactTestRenderer, label: string) {
  for (let i = 0; i < 20 && !button(r, label); i++) {
    await act(async () => new Promise((res) => setTimeout(res, 25)));
  }
  return button(r, label);
}

it.each([false, true])("walks Screens 6–10: Card Studio -> Wearable Primer -> Calibration -> Alerts -> Wave Pass (preview=%s)", async (preview) => {
  mock.preview = preview;
  let r!: ReactTestRenderer;
  await act(async () => { r = create(createElement(Onboarding)); });

  // Screen 6: Finish customizing auto-populates locale (GB / metric) and shows AthleteCrest + full-width Units + Appearance
  expect(r.root.findByType("AthleteCrest" as never).props.model.countryCode).toBe("GB");
  expect(r.root.findAllByType("FocusSegments" as never).find((n) => n.props.label === "Units")!.props.value).toBe("metric");
  await act(async () => button(r, "Continue").props.onPress());

  // Screen 7: Wearables hides the persistent crest offscreen (still mounted to avoid calibration remount).
  expect(r.root.findAllByType("AthleteCrest" as never)).toHaveLength(1);
  await act(async () => button(r, "Continue").props.onPress());
  await act(async () => button(r, "Continue anyway").props.onPress());

  // Screen 8: Career Calibration advances cleanly to Confirmed Ticket on Continue
  const continueBtn = await waitForButton(r, "Continue");
  expect(continueBtn).toBeDefined();
  await act(async () => continueBtn.props.onPress());

  // Screen 9: Confirmed Wave Pass with Start Line Map -> Continue opens pre-permission notification dialog -> Not now
  const ticket = r.root.findByType("EventRegistration" as never);
  expect(ticket.props).toMatchObject({ event: "running", registered: true, ticketOnly: true, showCourseMap: true, hideTicketAction: true });
  expect(mock.dispatch.mock.calls.some(([a]) => a.type === "complete-onboarding")).toBe(false);

  await act(async () => button(r, "Continue").props.onPress());
  await act(async () => button(r, "Not now").props.onPress());
  expect(mock.requestPermission).not.toHaveBeenCalled();
  if (preview) {
    expect(mock.dispatch).not.toHaveBeenCalled();
    expect(mock.save).not.toHaveBeenCalled();
  } else {
    expect(mock.dispatch.mock.calls.filter(([a]) => a.type === "opt-in")).toHaveLength(1);
    expect(mock.dispatch).toHaveBeenCalledWith({ type: "complete-onboarding" });
  }
  expect(mock.replace).toHaveBeenCalledWith("/today");
  await act(async () => r.unmount());
});

it.each([false, true])("preserves the chosen photo and sport through registration (upload fails=%s)", async (failure) => {
  state.avatarUrl = "https://example.com/old.jpg";
  mock.values.set(GUEST_INTRO_DRAFT_KEY, JSON.stringify({ sport: "walking", name: "Taylor", photo: "data:image/jpeg;base64,/9j/", introCompleted: true }));
  mock.values.set(GUEST_SIGNUP_PENDING_KEY, "taylor@example.com");
  if (failure) mock.upload.mockRejectedValueOnce(new Error("Upload failed"));
  let r!: ReactTestRenderer;
  await act(async () => { r = create(createElement(Onboarding)); });

  await act(async () => button(r, "Continue").props.onPress());
  await act(async () => button(r, "Continue").props.onPress());
  await act(async () => button(r, "Continue anyway").props.onPress());
  await act(async () => (await waitForButton(r, "Continue")).props.onPress());
  await act(async () => button(r, "Continue").props.onPress());
  await act(async () => button(r, "Not now").props.onPress());

  expect(mock.upload).toHaveBeenCalledWith(expect.any(ArrayBuffer), "a");
  if (failure) {
    expect(mock.dispatch.mock.calls.some(([action]) => action.type === "complete-onboarding")).toBe(false);
    expect(r.root.findByType("EventRegistration" as never).props.error).toBe("Upload failed");
  } else {
    expect(mock.dispatch).toHaveBeenCalledWith({ type: "set-avatar", avatarUrl: "https://example.com/new.jpg", accountId: "a" });
    expect(r.root.findByType("EventRegistration" as never).props.event).toBe("walking");
  }
  await act(async () => r.unmount());
});
