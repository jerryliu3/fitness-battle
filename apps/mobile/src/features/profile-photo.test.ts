import { createElement } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { freshState } from "@fitness-battle/shared";
const mock = vi.hoisted(() => ({
  pick: vi.fn(), dispatch: vi.fn(),
  permission: vi.fn(),
  user: { id: "alice", mode: "demo" } as { id: string; mode: string } | null,
}));
vi.mock("./portrait-picker", () => ({ PortraitPicker: "PortraitPicker" }));
vi.mock("./racer-studio-sheet", () => ({ RacerStudioSheet: "RacerStudioSheet" }));
vi.mock("../lib/racer-glb-cache", () => ({ cacheCustomRacerGlb: vi.fn() }));
vi.mock("expo-image-picker", () => ({
  launchImageLibraryAsync: mock.pick,
  getMediaLibraryPermissionsAsync: mock.permission,
}));
vi.mock("react-native", () => ({useColorScheme: () => "light",  AppState: { currentState: "active", addEventListener: vi.fn(() => ({ remove: vi.fn() })) },
  Platform: { OS: "ios" },
  useWindowDimensions: () => ({ width: 390, height: 844, fontScale: 1 }),
  StyleSheet: { create: (styles: unknown) => styles }, View: "View", Text: "Text", Image: "Image", Pressable: "Pressable" }));
vi.mock("react-native-svg", () => ({ default: "Svg", Path: "Path", Circle: "Circle", Defs: "Defs", RadialGradient: "RadialGradient", Stop: "Stop" }));
vi.mock("../lib/auth", () => ({ useAuth: () => ({ user: mock.user, offlineMode: true }) }));
vi.mock("../lib/compete-store", () => ({ useCompeteStore: () => ({ dispatch: mock.dispatch }) }));
vi.mock("../lib/supabase", () => ({ supabase: {} }));
vi.mock("../ui/anchored-menu", () => ({
  AnchoredMenu: "Sheet",
  AnchoredMenuItem: "Button",
  useAnchoredMenu: () => ({
    open: false,
    close: vi.fn(),
    toggle: vi.fn(),
    anchorRef: { current: null },
    menuLayout: null,
  }),
}));
import { ProfilePhoto } from "./profile-photo";
let renderer: ReactTestRenderer;
const tree = () => createElement(ProfilePhoto, { state: freshState() });
const choose = () => renderer.root.findAllByType("Button" as never).find(n => n.props.label === "Choose photo")!;
const sheet = () => renderer.root.findByType("Sheet" as never);
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.clearAllMocks();
  mock.user = { id: "alice", mode: "demo" };
  mock.pick.mockResolvedValue({ canceled: true });
  mock.permission.mockResolvedValue({ status: "granted", granted: true });
});
afterEach(async () => {
  await act(async () => renderer?.unmount());
  vi.unstubAllGlobals();
});
it("waits for native dismissal, then allows choosing again after cancellation", async () => {
  await act(async () => { renderer = create(tree()); });
  await act(async () => choose().props.onPress());
  expect(sheet().props.open).toBe(false);
  expect(mock.pick).not.toHaveBeenCalled();
  await act(async () => sheet().props.onDismiss());
  expect(mock.pick).toHaveBeenCalledTimes(1);
  expect(mock.dispatch).not.toHaveBeenCalled();
  await act(async () => sheet().props.onDismiss());
  expect(mock.pick).toHaveBeenCalledTimes(1);
  await act(async () => choose().props.onPress());
  await act(async () => sheet().props.onDismiss());
  expect(mock.pick).toHaveBeenCalledTimes(2);
});
it("does not open the picker when the account changes during sheet dismissal", async () => {
  await act(async () => { renderer = create(tree()); });
  await act(async () => choose().props.onPress());
  mock.user = null;
  await act(async () => renderer.update(tree()));
  await act(async () => sheet().props.onDismiss());
  expect(mock.pick).not.toHaveBeenCalled();
});
it("keeps the app usable when photo library access is denied", async () => {
  mock.permission.mockResolvedValue({ status: "denied", granted: false });
  await act(async () => { renderer = create(tree()); });
  await act(async () => choose().props.onPress());
  await act(async () => sheet().props.onDismiss());
  expect(mock.pick).not.toHaveBeenCalled();
  expect(JSON.stringify(renderer.toJSON())).toContain("Photo library access is off");
});
it("still applies a selected photo after the handoff", async () => {
  mock.pick.mockResolvedValue({ canceled: false, assets: [{ base64: "/9j/" }] });
  await act(async () => { renderer = create(tree()); });
  await act(async () => choose().props.onPress());
  await act(async () => sheet().props.onDismiss());
  expect(mock.dispatch).toHaveBeenCalledWith({
    type: "set-avatar",
    avatarUrl: "data:image/jpeg;base64,/9j/",
    avatarPortrait: null,
    accountId: "alice",
  });
});
it("applies an avatar without requesting library access", async () => {
  await act(async () => { renderer = create(tree()); });
  const avatar = renderer.root.findAllByType("Button" as never).find(n => n.props.label === "Choose avatar")!;
  await act(async () => avatar.props.onPress());
  await act(async () => sheet().props.onDismiss());
  const portrait = { face: 0, tone: 3, activity: 0, color: 1 };
  await act(async () => renderer.root.findByType("PortraitPicker" as never).props.onChoose("/9j/", portrait));
  expect(mock.permission).not.toHaveBeenCalled();
  expect(mock.dispatch).toHaveBeenCalledWith({
    type: "set-avatar",
    avatarUrl: "data:image/jpeg;base64,/9j/",
    avatarPortrait: portrait,
    accountId: "alice",
  });
});
