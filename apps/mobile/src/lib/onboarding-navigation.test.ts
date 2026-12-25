import { createElement, useEffect } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { beforeEach, expect, it, vi } from "vitest";
import { GUEST_INTRO_DRAFT_KEY, GUEST_SIGNUP_PENDING_KEY } from "@fitness-battle/shared";
const mock = vi.hoisted(() => ({
  path: "/onboarding",
  params: {} as Record<string, string>,
  replace: vi.fn(),
  storage: new Map<string, string>(),
  offlineMode: false,
  loadStatus: "ready" as string,
  onboardingCompleted: false,
}));
vi.mock("expo-router", () => ({ usePathname: () => mock.path, useGlobalSearchParams: () => mock.params, router: { replace: mock.replace } }));
vi.mock("@react-native-async-storage/async-storage", () => ({ default: { getItem: async (key: string) => mock.storage.get(key) ?? null } }));
vi.mock("./auth", () => ({ useAuth: () => ({ user: { id: "a", email: "taylor@example.com" }, loading: false, offlineMode: mock.offlineMode }) }));
vi.mock("./compete-store", () => ({ useCompeteStore: () => ({ state: { onboardingCompleted: mock.onboardingCompleted }, loadStatus: mock.loadStatus, accountKey: "a" }) }));
vi.mock("../ui/boot-readiness", () => ({ useBootOpened: () => true }));
import { AuthIntentProvider, useAuthIntent } from "../session/auth-intent";
import { SessionNavigation } from "../session/session-navigation";
const tree = () => createElement(AuthIntentProvider, null, createElement(SessionNavigation));
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.clearAllMocks();
  mock.path = "/onboarding";
  mock.params = {};
  mock.storage.clear();
  mock.offlineMode = false;
  mock.loadStatus = "ready";
  mock.onboardingCompleted = false;
});
it("routes an ordinary new account through the introduction", async () => {
  let r!: ReactTestRenderer;
  await act(async () => { r = create(tree()); });
  expect(mock.replace).toHaveBeenCalledWith("/welcome");
  await act(async () => r.unmount());
});
it("continues setup only after an introduction bound to that account", async () => {
  mock.path = "/welcome";
  mock.storage.set(GUEST_INTRO_DRAFT_KEY, JSON.stringify({ sport: "running", name: "Taylor", introCompleted: true }));
  mock.storage.set(GUEST_SIGNUP_PENDING_KEY, "taylor@example.com");
  let r!: ReactTestRenderer;
  await act(async () => { r = create(tree()); });
  expect(mock.replace).toHaveBeenCalledWith("/onboarding");
  await act(async () => r.unmount());
});
it("allows tracker authorization to return without replaying the introduction", async () => {
  mock.path = "/athlete"; mock.params = { provider: "strava" };
  let r!: ReactTestRenderer;
  await act(async () => { r = create(tree()); });
  expect(mock.replace).not.toHaveBeenCalled();
  await act(async () => r.unmount());
});


it("allows the explicit replay-tuning preview without advancing onboarding", async () => {
  mock.path = "/replay-tuning"; mock.params = { preview: "1" };
  let r!: ReactTestRenderer;
  await act(async () => { r = create(tree()); });
  expect(mock.replace).not.toHaveBeenCalled();
  await act(async () => r.unmount());
});

it("re-redirects to welcome when an incomplete user leaves setup routes", async () => {
  mock.path = "/today";
  let r!: ReactTestRenderer;
  await act(async () => { r = create(tree()); });
  expect(mock.replace).toHaveBeenCalledWith("/welcome");
  mock.replace.mockClear();
  mock.path = "/arena";
  await act(async () => { r.update(tree()); await Promise.resolve(); });
  expect(mock.replace).toHaveBeenCalledWith("/welcome");
  await act(async () => r.unmount());
});

it("waits on hydrating when a live account has only a local incomplete cache", async () => {
  mock.path = "/today";
  mock.loadStatus = "local";
  mock.onboardingCompleted = false;
  let r!: ReactTestRenderer;
  await act(async () => { r = create(tree()); });
  expect(mock.replace).not.toHaveBeenCalled();
  await act(async () => r.unmount());
});

it("routes a fresh sign-in off the athlete onboarding funnel to home", async () => {
  mock.path = "/athlete";
  mock.params = { presentation: "onboarding", intent: "sign-in" };
  mock.onboardingCompleted = true;
  function SignInTrigger() {
    const { setPendingAuthIntent } = useAuthIntent();
    useEffect(() => {
      setPendingAuthIntent("sign-in");
    }, [setPendingAuthIntent]);
    return createElement(SessionNavigation);
  }
  let r!: ReactTestRenderer;
  await act(async () => {
    r = create(createElement(AuthIntentProvider, null, createElement(SignInTrigger)));
    await Promise.resolve();
  });
  expect(mock.replace).toHaveBeenCalledWith("/today");
  await act(async () => r.unmount());
});
