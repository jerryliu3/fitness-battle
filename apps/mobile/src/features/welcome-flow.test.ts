import { createElement } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { expect, it, vi } from "vitest";
import { freshState, GUEST_INTRO_DRAFT_KEY } from "@fitness-battle/shared";
const mock = vi.hoisted(() => ({ storeReady: true, replace: vi.fn(), push: vi.fn(), signUp: vi.fn(async () => ({})), pick: vi.fn(async () => ({ canceled: false, assets: [{ base64: "/9j/" }] })), save: vi.fn(async (_key: string, _value: string) => {}) }));
vi.mock("react-native", () => ({ Platform: { OS: "ios" }, useColorScheme: () => "light", Pressable: "Pressable", TextInput: "TextInput", Text: "Text", View: "View" }));
vi.mock("react-native-safe-area-context", () => ({ SafeAreaView: "SafeAreaView" }));
vi.mock("@react-native-async-storage/async-storage", () => ({ default: { getItem: async () => null, setItem: mock.save, removeItem: vi.fn(async () => {}) } }));
vi.mock("expo-router", () => ({ useLocalSearchParams: () => ({}), useRouter: () => ({ replace: mock.replace, push: mock.push }), Redirect: "Redirect" }));
vi.mock("../lib/auth", () => ({ useAuth: () => ({ user: null, loading: false, signUp: mock.signUp }) }));
const state = freshState();
vi.mock("../lib/compete-store", () => ({ useCompeteStore: () => ({ state: mock.storeReady ? state : null }) }));
vi.mock("../ui/section", () => ({ AppText: "AppText" }));
vi.mock("../ui/focus", () => ({ FocusButton: "FocusButton", useFocusStyles: () => ({}) }));
vi.mock("../ui/icon-button", () => ({ IconButton: "IconButton" }));
vi.mock("./onboarding-athlete", () => ({ OnboardingAthlete: "OnboardingAthlete" }));
vi.mock("./portrait-picker", () => ({ PortraitPicker: "PortraitPicker" }));
vi.mock("expo-image-picker", () => ({ launchImageLibraryAsync: mock.pick }));
vi.mock("./onboarding-overtake", () => ({ OnboardingOvertake: "OnboardingOvertake" }));
vi.mock("../lib/onboarding-course", () => ({ prefetchOnboardingCourseFromApi: vi.fn(async () => null) }));
vi.mock("./legal-links", () => ({ LegalLinks: "LegalLinks" }));
vi.mock("./onboarding-feature-tour", () => ({ OnboardingFeatureTour: "OnboardingFeatureTour" }));
vi.mock("../ui/onboarding-canvas", () => ({ OnboardingCanvas: ({ children, ...props }: { children: unknown }) => createElement("Canvas", props, typeof children === "function" ? children(1) : children), ONBOARDING_CANVAS: { width: 360, height: 640 } }));
import Welcome from "../../app/welcome";
it("keeps the replay immersive, commits the card on editing end, then creates the account inline", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  let r!: ReactTestRenderer;
  await act(async () => { r = create(createElement(Welcome)); });
  expect(r.root.findAllByType("FocusButton" as never).map(n => n.props.label).sort()).toEqual(["I already have an account"]);
  expect(r.root.findAllByType("Pressable" as never).map(({ props: { style } }) => [style.start, style.top])).toEqual([
    [0, 0], [170, 0], [0, 194], [170, 194],
  ]);
  const press = async (label: string) => act(async () => r.root.findAllByType("FocusButton" as never).find(n => n.props.label === label)!.props.onPress());
  await act(async () => r.root.findAllByType("Pressable" as never).find(n => n.props.accessibilityLabel === "Cycling")!.props.onPress());
  const persistentCard = r.root.findByType("OnboardingAthlete" as never);
  const firstCard = r.root.findByType("OnboardingAthlete" as never).props.model;
  expect(firstCard.avatarUrl.startsWith("data:image/jpeg;base64,/9j/")).toBe(true);
  const name = () => r.root.findAllByType("TextInput" as never).find(n => n.props.accessibilityLabel === "Athlete name")!;
  await act(async () => name().props.onChangeText("Taylor"));
  expect(r.root.findByType("OnboardingAthlete" as never).props.model).toBe(firstCard);
  await act(async () => name().props.onEndEditing());
  expect(r.root.findByType("OnboardingAthlete" as never).props.model.name).toBe("Taylor");
  await press("Upload photo");
  expect(r.root.findByType("OnboardingAthlete" as never).props.model.avatarUrl).toBe("data:image/jpeg;base64,/9j/");
  await press("Continue");
  const replay = r.root.findByType("OnboardingOvertake" as never);
  expect(replay.props.photo).toBe("data:image/jpeg;base64,/9j/");
  expect(replay.props.sport).toBe("cycling");
  expect(r.root.findByType("Canvas" as never).props.pointerEvents).toBe("none");
  const caption = r.root.findAllByType("AppText" as never).find(node => node.props.children === "Make training fun.")!;
  expect(caption.parent!.parent!.props.style.height).toBeUndefined();
  expect(r.root.findAllByType("ScrollView" as never)).toHaveLength(0);
  await act(async () => replay.props.onOvertakeCountChange(1));
  expect(persistentCard.props.model.overtakes).toBe(1);
  await act(async () => replay.props.onComplete());
  expect(r.root.findByType("Canvas" as never).props.pointerEvents).toBe("box-none");
  await act(async () => r.root.findByType("OnboardingFeatureTour" as never).props.onScoreChange(1250));
  expect(r.root.findByType("OnboardingAthlete" as never)).toBe(persistentCard);
  expect(persistentCard.props.model.score).toBe(1250);
  await press("Continue");
  expect(r.root.findAllByType("FocusButton" as never).some(n => n.props.label === "Sign in")).toBe(false);
  const field = (label: string) => r.root.findAllByType("TextInput" as never).find(n => n.props.accessibilityLabel === label)!;
  await act(async () => field("Email").props.onChangeText("taylor@example.com"));
  await act(async () => field("Password").props.onChangeText("password"));
  await press("Continue");
  expect(mock.signUp).toHaveBeenCalledWith({ email: "taylor@example.com", password: "password", displayName: "Taylor" });
  expect(mock.replace).toHaveBeenCalledWith("/onboarding");
  expect(mock.save.mock.calls.some(([, raw]) => raw.includes('"introCompleted":true'))).toBe(true);
  for (const [key, raw] of mock.save.mock.calls) if (key === GUEST_INTRO_DRAFT_KEY) {
    expect(JSON.parse(raw)).not.toHaveProperty("score");
    expect(JSON.parse(raw)).not.toHaveProperty("overtakes");
  }
  await act(async () => r.unmount());
});

it("retains edits when the signed-out account store finishes loading", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true); mock.storeReady = false;
  let r!: ReactTestRenderer;
  await act(async () => { r = create(createElement(Welcome)); });
  await act(async () => r.root.findAllByType("Pressable" as never).find(n => n.props.accessibilityLabel === "Running")!.props.onPress());
  const field = () => r.root.findByType("TextInput" as never);
  await act(async () => field().props.onChangeText("Taylor"));
  mock.storeReady = true;
  await act(async () => r.update(createElement(Welcome)));
  expect(field().props.value).toBe("Taylor");
  await act(async () => r.unmount());
});


it("warms one GPS replay before sport selection and retains it when Cycling is selected", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  let r!: ReactTestRenderer;
  await act(async () => { r = create(createElement(Welcome)); });
  const warmReplay = r.root.findByType("OnboardingOvertake" as never);
  expect(warmReplay.props).toMatchObject({ active: false, sport: "running" });
  await act(async () => r.root.findAllByType("Pressable" as never).find(n => n.props.accessibilityLabel === "Cycling")!.props.onPress());
  expect(r.root.findByType("OnboardingOvertake" as never)).toBe(warmReplay);
  expect(warmReplay.props).toMatchObject({ active: false, sport: "cycling" });
  await act(async () => r.unmount());
});
