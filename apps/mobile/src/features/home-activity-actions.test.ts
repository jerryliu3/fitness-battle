vi.mock("../lib/haptics", () => ({ playCue: vi.fn(), playPattern: vi.fn(() => vi.fn()) }));
import { createElement } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { freshState } from "@fitness-battle/shared";
const mock = vi.hoisted(() => ({ state: null as any, user: { id: "athlete", mode: "demo" } as any, canWrite: true, canWriteLocal: undefined as boolean | undefined, hasPendingSyncReview: false, dispatch: vi.fn(), supported: ["strava"], device: vi.fn(), begin: vi.fn(), end: vi.fn(), refresh: vi.fn() }));
vi.mock("react-native", () => ({useColorScheme: () => "light",
  useWindowDimensions: () => ({ width: 390, height: 844, fontScale: 1 }),
  StyleSheet: { create: (styles: unknown) => styles }, Text: "Text", TextInput: "TextInput", View: "View" }));
vi.mock("expo-router", () => ({ Link: "Link" }));
vi.mock("../lib/api", () => ({ requestApi: vi.fn() }));
vi.mock("../lib/env", () => ({ mobileEnv: { apiUrl: "http://localhost" } }));
vi.mock("../lib/auth", () => ({ useAuth: () => ({ user: mock.user, offlineMode: true, accessToken: null }) }));
vi.mock("../lib/compete-store", () => ({ useCompeteStore: () => ({ state: mock.state, canWrite: mock.canWrite, canWriteLocal: mock.canWriteLocal, hasPendingSyncReview: mock.hasPendingSyncReview, dispatch: mock.dispatch, refresh: mock.refresh, beginSyncReviewBatch: mock.begin, endSyncReviewBatch: mock.end }) }));
vi.mock("../lib/platform-providers", () => ({ providersForDevice: () => mock.supported.map((id) => ({ id })) }));
vi.mock("../lib/device-health", () => ({ syncAppleHealth: mock.device, syncHealthConnect: mock.device, createAppleHealthDeps: vi.fn(), createHealthConnectDeps: vi.fn() }));
vi.mock("../ui/toast", () => ({ Toast: (props: any) => props.message ? createElement("Toast", props, props.message) : null }));
vi.mock("../ui/icon-button", () => ({ IconButton: "IconButton" }));
vi.mock("../ui/form-picker", () => ({ NumberPicker: "NumberPicker", DateTimeField: "DateTimeField" }));
vi.mock("../ui/choice-picker", () => ({ ChoicePicker: "ChoicePicker" }));
vi.mock("../ui/focus", () => ((()=>{const mock={ f: {}, FocusButton: (props: any) => createElement("Button", props), FocusSheet: (props: any) => props.open ? createElement("Sheet", props) : null };return {...mock,useFocusStyles:()=>("f" in mock ? mock.f : {})};})()));
vi.mock("../ui/anchored-menu", async () => {
 const { useState } = await import("react");
 return {
  useAnchoredMenu: () => {
   const [open, setOpen] = useState(false);
   return { open, toggle: () => setOpen((v) => !v), close: () => setOpen(false), anchorRef: { current: null }, menuLayout: null };
  },
  AnchoredMenu: ({ open, onDismiss, variant, dimBackdrop, children }: any) => open ? createElement("AnchoredMenu", { onDismiss, variant, dimBackdrop }, children) : null,
  AnchoredMenuItem: ({ label, onPress }: any) => createElement("MenuItem", { label, onPress }),
 };
});
import { HomeActivityActions } from "./home-activity-actions";
import { usePullRefresh } from "../lib/use-activity-sync";

let renderer: ReactTestRenderer;
let pull: ReturnType<typeof usePullRefresh>;
function TestPage() {
 pull = usePullRefresh();
 return createElement(HomeActivityActions);
}
const button = (label: string) => renderer.root.findAllByType("Button" as any).find((node) => node.props.label === label)!;
beforeEach(async () => {
 vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
 mock.dispatch.mockClear(); mock.device.mockReset(); mock.begin.mockClear(); mock.end.mockClear(); mock.refresh.mockClear(); mock.canWrite = true; mock.supported = ["strava"];
 mock.canWriteLocal = undefined;
 mock.hasPendingSyncReview = false;
 mock.user = { id: "athlete", mode: "demo" }; mock.state = freshState();
 await act(async () => { renderer = create(createElement(TestPage)); });
});
afterEach(async () => { await act(async () => renderer.unmount()); vi.unstubAllGlobals(); });
describe("native Home actions", () => {
 it("shows validation errors inside the open sheet, then saves picker values", async () => {
  await act(async () => button("Add activity").props.onPress());
  const sheet = () => renderer.root.findByType("Sheet" as any);
  const saveButtons = () => renderer.root.findAllByType("Button" as any).filter((node) => node.props.label === "Save activity");
  expect(sheet().props.title).toBe("Add manual activity");
  expect(renderer.root.findByType("ChoicePicker" as any).props.value).toBe("");
  expect(saveButtons()).toHaveLength(0);
  const containerStyle = () => sheet().findAllByType("View" as any)[0]!.props.style;
  const initialMinHeight = containerStyle().minHeight;
  expect(initialMinHeight).toBeGreaterThanOrEqual(450);
  await act(async () => renderer.root.findByType("ChoicePicker" as any).props.onChange("running"));
  expect(renderer.root.findByType("ChoicePicker" as any).props.value).toBe("running");
  expect(sheet().props.title).toBe("Add manual activity");
  expect(containerStyle().minHeight).toBe(initialMinHeight);
  expect(button("Save activity").props.disabled).toBe(true);
  const input = (name: string) => renderer.root.findAllByType("NumberPicker" as any).find((node) => node.props.label === name)!;
  await act(async () => input("Duration").props.onChange("30"));
  expect(button("Save activity").props.disabled).toBe(true);
  await act(async () => input("Distance").props.onChange("-1"));
  expect(button("Save activity").props.disabled).toBe(false);
  await act(async () => button("Save activity").props.onPress());
  expect(mock.dispatch).not.toHaveBeenCalled();
  expect(renderer.root.findByType("Sheet" as any).findAllByType("Text" as any).filter(node => node.props.accessibilityRole === "alert")).toHaveLength(1);
  await act(async () => input("Distance").props.onChange("2,5"));
  await act(async () => button("Save activity").props.onPress());
  expect(mock.dispatch).toHaveBeenCalledWith(expect.objectContaining({ type: "log-manual", distanceM: 4023.36, movingSec: 1800 }));
  expect(renderer.root.findAllByType("Sheet" as any)).toHaveLength(0);
 });
 it("disables manual entry while account hydration has failed", async () => {
  mock.canWrite = false;
  await act(async () => {
   renderer.update(createElement(TestPage));
  });
   expect(button("Add activity").props.disabled).toBe(true);
 });
 it("allows manual entry when the account can only write locally", async () => {
  mock.canWrite = false;
  mock.canWriteLocal = true;
  await act(async () => renderer.update(createElement(TestPage)));
  expect(button("Add activity").props.disabled).toBe(false);
 });
 it("does not invoke another platform’s device tracker", async () => {
  mock.state = { ...mock.state, links: mock.state.links.map((link: any) => ({ ...link, linked: link.provider === "apple_health" })) };
  await act(async () => renderer.update(createElement(TestPage)));
  await act(async () => pull());
  expect(mock.device).not.toHaveBeenCalled();
  expect(mock.dispatch).not.toHaveBeenCalled();
 });
});

it("batches device-health samples through the receipt gate instead of bypassing it with refresh", async () => {
  mock.supported = ["apple_health"];
  mock.state = { ...mock.state, links: mock.state.links.map((link: any) => ({ ...link, linked: link.provider === "apple_health" })) };
  mock.device.mockResolvedValue({ ok: true, message: "Synced", activities: [{ id: "health-run", provider: "apple_health", externalId: "run", categorySlug: "running", startedAt: new Date().toISOString(), metricValue: 5000, movingSec: 1800, rawName: "Run" }] });
  await act(async () => renderer.update(createElement(TestPage)));
  await act(async () => pull());
  expect(mock.begin).toHaveBeenCalledWith("athlete");
  expect(mock.dispatch).toHaveBeenCalledWith(expect.objectContaining({ type: "apply-sync", accountId: "athlete", provider: "apple_health", activities: [expect.objectContaining({ provenance: "recorded", source: "apple_health" })] }));
  expect(mock.refresh).toHaveBeenCalledTimes(1);
  expect(mock.end).toHaveBeenCalledWith("athlete", true);
});

it("shares an in-flight tracker sync across pulls", async () => {
  mock.supported = ["apple_health"];
  mock.state = { ...mock.state, links: mock.state.links.map((link: any) => ({ ...link, linked: link.provider === "apple_health" })) };
  let finishSync!: (result: { ok: boolean }) => void;
  mock.device.mockImplementation(() => new Promise(resolve => { finishSync = resolve; }));

  await act(async () => renderer.update(createElement(TestPage)));
  let first!: Promise<void>;
  let second!: Promise<void>;
  await act(async () => { first = pull(); });
  await act(async () => { second = pull(); });
  expect(mock.refresh).toHaveBeenCalledTimes(2);
  expect(mock.device).toHaveBeenCalledTimes(1);
  await act(async () => {
    finishSync({ ok: false });
    await Promise.all([first, second]);
  });
  expect(mock.begin).toHaveBeenCalledTimes(1);
  expect(mock.end).toHaveBeenCalledTimes(1);
});


it("reuses the pending receipt without another tracker sync", async () => {
  mock.hasPendingSyncReview = true;
  mock.supported = ["apple_health"];
  mock.state = { ...mock.state, links: mock.state.links.map((link: any) => ({ ...link, linked: link.provider === "apple_health" })) };

  await act(async () => renderer.update(createElement(TestPage)));
  await act(async () => pull());

  expect(mock.refresh).toHaveBeenCalledExactlyOnceWith({ ifStale: true });
  expect(mock.device).not.toHaveBeenCalled();
  expect(mock.begin).not.toHaveBeenCalled();
});
