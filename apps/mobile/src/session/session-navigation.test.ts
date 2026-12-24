import { createElement } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AccountPhase } from "@fitness-battle/shared";

const mock = vi.hoisted(() => ({
  path: "/today",
  params: {} as Record<string, string>,
  replace: vi.fn(),
  storage: new Map<string, string>(),
  user: null as { id: string; email: string } | null,
  phase: { kind: "signed-out" } as AccountPhase,
  opened: true,
}));

vi.mock("expo-router", () => ({
  usePathname: () => mock.path,
  useGlobalSearchParams: () => mock.params,
  router: { replace: mock.replace },
}));
vi.mock("@react-native-async-storage/async-storage", () => ({
  default: { getItem: async (key: string) => mock.storage.get(key) ?? null },
}));
vi.mock("../lib/auth", () => ({
  useAuth: () => ({ user: mock.user, loading: false }),
}));
vi.mock("../ui/boot-readiness", () => ({
  useBootOpened: () => mock.opened,
}));
vi.mock("./use-account-phase", () => ({
  useAccountPhase: () => mock.phase,
}));
vi.mock("../lib/guest-intro", () => ({
  readGuestIntroDraft: async () => null,
}));
vi.mock("../lib/launch-timing", () => ({
  markAccountPhaseAtOpen: vi.fn(),
  markRoutePolicyTarget: vi.fn(),
}));

import { AuthIntentProvider } from "./auth-intent";
import { SessionNavigation } from "./session-navigation";

const tree = () =>
  createElement(AuthIntentProvider, null, createElement(SessionNavigation));

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.clearAllMocks();
  mock.path = "/today";
  mock.params = {};
  mock.storage.clear();
  mock.user = null;
  mock.phase = { kind: "signed-out" };
  mock.opened = true;
});

describe("SessionNavigation", () => {
  it("does not redirect ready users on the sign-up funnel", async () => {
    mock.user = { id: "u1", email: "a@example.com" };
    mock.phase = { kind: "ready", userId: "u1" };
    mock.path = "/athlete";
    mock.params = { intent: "sign-up" };
    let r!: ReactTestRenderer;
    await act(async () => {
      r = create(tree());
      await Promise.resolve();
    });
    expect(mock.replace).not.toHaveBeenCalled();
    await act(async () => r.unmount());
  });

  it("does not redirect ready users on the welcome sign-in funnel", async () => {
    mock.user = { id: "u1", email: "a@example.com" };
    mock.phase = { kind: "ready", userId: "u1" };
    mock.path = "/athlete";
    mock.params = { intent: "sign-in", presentation: "onboarding" };
    let r!: ReactTestRenderer;
    await act(async () => {
      r = create(tree());
      await Promise.resolve();
    });
    expect(mock.replace).not.toHaveBeenCalled();
    await act(async () => r.unmount());
  });

  it("does not redirect signed-out sign-in away from athlete", async () => {
    mock.path = "/athlete";
    mock.params = { intent: "sign-in", presentation: "onboarding" };
    let r!: ReactTestRenderer;
    await act(async () => {
      r = create(tree());
      await Promise.resolve();
    });
    expect(mock.replace).not.toHaveBeenCalled();
    await act(async () => r.unmount());
  });

  it("does not redirect ready users opening athlete from home", async () => {
    mock.user = { id: "u1", email: "a@example.com" };
    mock.phase = { kind: "ready", userId: "u1" };
    mock.path = "/athlete";
    let r!: ReactTestRenderer;
    await act(async () => {
      r = create(tree());
      await Promise.resolve();
    });
    expect(mock.replace).not.toHaveBeenCalled();
    await act(async () => r.unmount());
  });

  it("routes ready users off welcome to today", async () => {
    mock.user = { id: "u1", email: "a@example.com" };
    mock.phase = { kind: "ready", userId: "u1" };
    mock.path = "/welcome";
    let r!: ReactTestRenderer;
    await act(async () => {
      r = create(tree());
      await Promise.resolve();
    });
    expect(mock.replace).toHaveBeenCalledWith("/today");
    await act(async () => r.unmount());
  });

  it("routes signed-out users on home to welcome", async () => {
    mock.path = "/today";
    let r!: ReactTestRenderer;
    await act(async () => {
      r = create(tree());
      await Promise.resolve();
    });
    expect(mock.replace).toHaveBeenCalledWith("/welcome");
    await act(async () => r.unmount());
  });

  it("ignores stale athlete funnel params while on home", async () => {
    mock.user = { id: "u1", email: "a@example.com" };
    mock.phase = { kind: "ready", userId: "u1" };
    mock.path = "/today";
    mock.params = { intent: "sign-in", presentation: "onboarding" };
    let r!: ReactTestRenderer;
    await act(async () => {
      r = create(tree());
      await Promise.resolve();
    });
    expect(mock.replace).not.toHaveBeenCalled();
    await act(async () => r.unmount());
  });

  it("runs route enforcement before the launch shell opens", async () => {
    mock.opened = false;
    mock.path = "/";
    mock.user = { id: "u1", email: "a@example.com" };
    mock.phase = { kind: "ready", userId: "u1" };
    let r!: ReactTestRenderer;
    await act(async () => {
      r = create(tree());
      await Promise.resolve();
    });
    expect(mock.replace).toHaveBeenCalledWith("/today");
    await act(async () => r.unmount());
  });
});