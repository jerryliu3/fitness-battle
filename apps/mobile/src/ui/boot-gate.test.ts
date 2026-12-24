import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createElement, useEffect } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
const mock = vi.hoisted(() => ({ privacyReady: true, privacyError: "", user: { id: "athlete" } as { id: string } | null, prepared: false, state: null as unknown, loadStatus: undefined as string | undefined, complete: null as null | (() => void) }));
vi.mock("../lib/athlete-blocks", () => ({ useAthleteBlocks: () => ({ ready: mock.privacyReady, error: mock.privacyError }) }));
vi.mock("../lib/auth", () => ({ useAuth: () => ({ loading: false, user: mock.user }) }));
vi.mock("../lib/compete-store", () => ({
  useCompeteStore: () => ({
    state: mock.state,
    accountKey: mock.user?.id,
    loadStatus: mock.loadStatus ?? (mock.state === null ? "loading" : "ready"),
  }),
}));
vi.mock("react-native", () => ({useColorScheme: () => "light",  View: "View", ActivityIndicator: "activity-indicator", StyleSheet: { absoluteFill: {} } }));
vi.mock("../theme", () => ({ useThemeColors: () => ({ paper: "white", ink: "black" }) }));
vi.mock("./boot-splash", () => ({ BootSplash: ({ onAnimationComplete }: { onAnimationComplete: () => void }) => {
  mock.complete = onAnimationComplete;
  return createElement("splash");
} }));
vi.mock("./split-reveal-splash", () => ({ SplitRevealSplash: ({ ready, onComplete }: { ready: boolean; onComplete: () => void }) => {
  mock.prepared = ready;
  mock.complete = onComplete;
  return createElement("splash");
} }));
vi.mock("../lib/analytics", () => ({ useTrackMobileEvent: () => () => {} }));
vi.mock("../lib/launch-timing", () => ({
  markLaunch: () => {},
  markBootRequest: () => {},
  finishLaunchTiming: () => null,
}));
import { BootGate } from "./boot-gate";
import { LaunchGate } from "./launch-gate";
import { useBootImage, useBootLoading, useBootOpened } from "./boot-readiness";
let renderer: ReactTestRenderer;
let mounts: number;
function Screen({ loading = false }: { loading?: boolean }) {
  useBootLoading(loading);
  useEffect(() => { mounts++; }, []);
  return null;
}
const tree = (loading = false) => createElement(BootGate, null, createElement(Screen, { loading }));
const covered = () => renderer.root.findAll(node => (node.type as unknown) === "splash").length > 0;
async function layout() {
  await act(async () => { renderer.root.findAll(node => (node.type as unknown) === "View")[1].props.onLayout(); });
}
async function frames() { await act(async () => { await vi.advanceTimersByTimeAsync(50); }); }
beforeEach(() => {
  mounts = 0;
  mock.privacyReady = true;
  mock.user = { id: "athlete" };
  mock.prepared = false;
  mock.loadStatus = undefined;
  mock.privacyError = "";
  vi.useFakeTimers();
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("requestAnimationFrame", (fn: () => void) => setTimeout(fn, 16));
  vi.stubGlobal("cancelAnimationFrame", clearTimeout);
});
afterEach(async () => {
  if (renderer) await act(async () => renderer.unmount());
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
describe("native boot gate", () => {
  it("mounts providers and screens immediately in the background and waits for both animation and data", async () => {
    mock.state = null;
    mock.privacyReady = false;
    let providerMounts = 0;
    function Providers() {
      useEffect(() => { providerMounts++; }, []);
      return createElement(BootGate, null, createElement(Screen));
    }
    const launch = () => createElement(LaunchGate, null, createElement(Providers));
    await act(async () => { renderer = create(launch()); });
    expect(providerMounts).toBe(1);
    expect(mounts).toBe(1);
    const splash = renderer.root.find(node => (node.type as unknown) === "splash");
    await act(async () => {
      renderer.root.findAll(node => (node.type as unknown) === "View" && Boolean(node.props.onLayout))[0].props.onLayout();
    });
    mock.state = {};
    mock.privacyReady = true;
    await act(async () => renderer.update(launch()));
    // Announce readiness without waiting for JS animation frames. The splash still completes its strike.
    expect(covered()).toBe(true);
    expect(mock.prepared).toBe(true);
    expect(renderer.root.find(node => (node.type as unknown) === "splash")).toBe(splash);
    await act(async () => { mock.complete?.(); });
    await frames();
    expect(covered()).toBe(false);
    mock.privacyReady = false;
    await act(async () => renderer.update(launch()));
    expect(covered()).toBe(false);
    expect(providerMounts).toBe(1);
  });
  it("plays on signed-out launch and uses only an account wait after sign-in", async () => {
    mock.user = null;
    mock.state = null;
    mock.loadStatus = "local";
    const launch = (destinationReady: boolean) => createElement(LaunchGate, {
      destinationReady, children: createElement(BootGate, null, createElement(Screen)),
    });
    const waiting = () => renderer.root.findAll(node => (node.type as unknown) === "activity-indicator").length > 0;
    await act(async () => { renderer = create(launch(false)); });
    expect(covered()).toBe(true);
    expect(mock.prepared).toBe(false);
    await act(async () => {
      renderer.root.findAll(node => (node.type as unknown) === "View" && Boolean(node.props.onLayout))[0].props.onLayout();
    });
    await act(async () => renderer.update(launch(true)));
    await frames();
    expect(mock.prepared).toBe(true);
    await act(async () => { mock.complete?.(); });
    expect(covered()).toBe(false);

    mock.user = { id: "athlete" };
    mock.loadStatus = "loading";
    await act(async () => renderer.update(launch(true)));
    expect(covered()).toBe(false);
    expect(waiting()).toBe(true);
    await act(async () => {
      renderer.root.findAll(node => (node.type as unknown) === "View" && Boolean(node.props.onLayout))[0].props.onLayout();
    });
    mock.state = {};
    mock.loadStatus = "ready";
    await act(async () => renderer.update(launch(true)));
    await frames();
    expect(covered()).toBe(false);
    expect(waiting()).toBe(false);
    expect(mounts).toBe(1);
  });
  it("prepares launch exit from cached account state while remote hydration finishes", async () => {
    mock.user = { id: "athlete" };
    mock.state = {};
    mock.loadStatus = "local";
    const launch = () => createElement(LaunchGate, null, createElement(BootGate, null, createElement(Screen)));
    await act(async () => { renderer = create(launch()); });
    await act(async () => {
      renderer.root.findAll(node => (node.type as unknown) === "View" && Boolean(node.props.onLayout))[0].props.onLayout();
    });
    await frames();
    expect(covered()).toBe(true);
    expect(mock.prepared).toBe(true);
    mock.loadStatus = "ready";
    await act(async () => renderer.update(launch()));
    await frames();
    expect(mock.prepared).toBe(true);
  });
  it("keeps ready content covered until the full launch animation completes", async () => {
    mock.state = {};
    await act(async () => { renderer = create(tree()); });
    await layout();
    await frames();
    expect(covered()).toBe(true);
    await act(async () => { mock.complete?.(); });
    await frames();
    expect(covered()).toBe(false);
  });
  it("mounts underneath the cover and waits for data, layout, requests and animation", async () => {
    mock.state = null;
    await act(async () => { renderer = create(tree(true)); });
    expect(mounts).toBe(1);
    await act(async () => { mock.complete?.(); });
    await layout();
    await frames();
    expect(covered()).toBe(true);
    mock.state = {};
    await act(async () => { renderer.update(tree(true)); });
    await frames();
    expect(covered()).toBe(true);
    await act(async () => { renderer.update(tree(false)); });
    await frames();
    expect(covered()).toBe(false);
    mock.state = null;
    await act(async () => { renderer.update(tree(true)); });
    expect(covered()).toBe(false);
    expect(mounts).toBe(1);
  });
  it("waits for native image load completion, including failed-image completion", async () => {
    mock.state = {};
    function ImageScreen() {
      const onLoadEnd = useBootImage("https://example.com/avatar.jpg");
      return createElement("image", { onLoadEnd });
    }
    await act(async () => { renderer = create(createElement(BootGate, null, createElement(ImageScreen))); });
    await layout();
    await act(async () => { mock.complete?.(); });
    await frames();
    expect(covered()).toBe(true);
    await act(async () => { renderer.root.find(node => (node.type as unknown) === "image").props.onLoadEnd(); });
    await frames();
    expect(covered()).toBe(false);
  });
  it("keeps the cover until account hydration finishes even after the animation", async () => {
    mock.state = null;
    await act(async () => { renderer = create(tree()); });
    await layout();
    await act(async () => { mock.complete?.(); });
    await frames();
    expect(covered()).toBe(true);
    mock.state = {};
    await act(async () => { renderer.update(tree()); });
    await frames();
    expect(covered()).toBe(false);
  });
});


it("does not show startup again while privacy settings replace the signed-in subtree", async () => {
  const content = (privacyReady: boolean) => createElement(BootGate, null,
    privacyReady ? createElement(Screen) : createElement("privacy-loading"));
  mock.state = {};
  await act(async () => { renderer = create(content(true)); });
  await layout();
  await act(async () => { mock.complete?.(); });
  await frames();
  expect(covered()).toBe(false);
  mock.state = null;
  await act(async () => { renderer.update(content(false)); });
  expect(covered()).toBe(false);
  expect(renderer.root.findAll(node => (node.type as unknown) === "privacy-loading")).toHaveLength(1);
  mock.state = {};
  await act(async () => { renderer.update(content(true)); });
  expect(covered()).toBe(false);
});


it("keeps privacy loading behind the launch animation and exposes failures for retry", async () => {
  mock.state = {};
  mock.privacyReady = false;
  await act(async () => { renderer = create(tree()); });
  await layout();
  await act(async () => { mock.complete?.(); });
  await frames();
  expect(covered()).toBe(true);
  mock.privacyError = "Unable to load";
  await act(async () => renderer.update(tree()));
  await frames();
  expect(covered()).toBe(false);
});

it("keeps BootOpenedContext false outside and inside BootGate until the launch cover unmounts", async () => {
  mock.state = null;
  let outerOpened: boolean | null = null;
  let innerOpened: boolean | null = null;
  function OuterProvider() {
    outerOpened = useBootOpened();
    return createElement(BootGate, null, createElement(InnerChild));
  }
  function InnerChild() {
    innerOpened = useBootOpened();
    return createElement(Screen);
  }
  const launch = () => createElement(LaunchGate, null, createElement(OuterProvider));
  await act(async () => { renderer = create(launch()); });
  await frames();
  expect(outerOpened).toBe(false);
  expect(innerOpened).toBe(false);
  await act(async () => {
    renderer.root.findAll(node => (node.type as unknown) === "View" && Boolean(node.props.onLayout))[0].props.onLayout();
  });
  mock.state = {};
  await act(async () => renderer.update(launch()));
  await frames();
  expect(mock.prepared).toBe(true);
  expect(covered()).toBe(true);
  await act(async () => { mock.complete?.(); });
  expect(covered()).toBe(false);
  expect(outerOpened).toBe(true);
  expect(innerOpened).toBe(true);
});
