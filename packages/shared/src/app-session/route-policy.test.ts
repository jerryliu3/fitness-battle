import { describe, expect, it } from "vitest";
import {
  isAthleteAuthFunnelPath,
  isOnboardingRequired,
  resolveAppRoute,
  resolvePostReadyPath,
  resolveSafeNextPath,
} from "./route-policy";
import type { AccountPhase } from "./types";

const ready: AccountPhase = { kind: "ready", userId: "u1" };
const needs: AccountPhase = { kind: "needs-onboarding", userId: "u1" };
const signedOut: AccountPhase = { kind: "signed-out" };
const hydrating: AccountPhase = { kind: "hydrating", userId: "u1" };

describe("resolveSafeNextPath", () => {
  it("defaults unsafe and empty paths to /today", () => {
    expect(resolveSafeNextPath()).toBe("/today");
    expect(resolveSafeNextPath("https://evil.com")).toBe("/today");
    expect(resolveSafeNextPath("/")).toBe("/today");
  });
  it("allows product paths", () => {
    expect(resolveSafeNextPath("/arena?x=1")).toBe("/arena?x=1");
    expect(resolveSafeNextPath("/field#c")).toBe("/field#c");
  });
});

describe("resolveAppRoute", () => {
  it("does not redirect while hydrating", () => {
    expect(
      resolveAppRoute({
        phase: hydrating,
        authIntent: "sign-in",
        pathname: "/welcome",
        guestIntro: { introCompleted: false, matchesEmail: false },
      }),
    ).toBeNull();
  });

  it("sends signed-out users to welcome", () => {
    expect(
      resolveAppRoute({
        phase: signedOut,
        authIntent: null,
        pathname: "/today",
        guestIntro: { introCompleted: false, matchesEmail: false },
      }),
    ).toBe("/welcome");
  });

  it("leaves signed-out users on athlete sign-in", () => {
    expect(
      resolveAppRoute({
        phase: signedOut,
        authIntent: null,
        pathname: "/athlete",
        guestIntro: { introCompleted: false, matchesEmail: false },
      }),
    ).toBeNull();
  });

  it("leaves ready users on athlete profile", () => {
    expect(
      resolveAppRoute({
        phase: ready,
        authIntent: null,
        pathname: "/athlete",
        guestIntro: { introCompleted: true, matchesEmail: true },
      }),
    ).toBeNull();
  });

  it("never sends ready users from athlete to home (regression)", () => {
    expect(
      resolveAppRoute({
        phase: ready,
        authIntent: null,
        pathname: "/athlete",
        guestIntro: { introCompleted: false, matchesEmail: false },
      }),
    ).toBeNull();
    expect(
      resolveAppRoute({
        phase: ready,
        authIntent: "sign-in",
        pathname: "/settings",
        guestIntro: { introCompleted: true, matchesEmail: true },
      }),
    ).toBeNull();
  });

  it("leaves ready users on settings", () => {
    expect(
      resolveAppRoute({
        phase: ready,
        authIntent: null,
        pathname: "/settings",
        guestIntro: { introCompleted: false, matchesEmail: false },
      }),
    ).toBeNull();
  });

  it("sends signed-out users from index to welcome", () => {
    expect(
      resolveAppRoute({
        phase: signedOut,
        authIntent: null,
        pathname: "/",
        guestIntro: { introCompleted: false, matchesEmail: false },
      }),
    ).toBe("/welcome");
  });

  it("sends ready users off welcome to today", () => {
    expect(
      resolveAppRoute({
        phase: ready,
        authIntent: "sign-in",
        pathname: "/welcome",
        guestIntro: { introCompleted: true, matchesEmail: true },
      }),
    ).toBe("/today");
  });

  it("honors safe next for ready users on welcome", () => {
    expect(
      resolveAppRoute({
        phase: ready,
        authIntent: "sign-in",
        pathname: "/welcome",
        guestIntro: { introCompleted: false, matchesEmail: false },
        nextPath: "/arena?invite=crew",
      }),
    ).toBe("/arena?invite=crew");
  });

  it("routes incomplete users without intro to welcome", () => {
    expect(
      resolveAppRoute({
        phase: needs,
        authIntent: "sign-in",
        pathname: "/today",
        guestIntro: { introCompleted: false, matchesEmail: false },
      }),
    ).toBe("/welcome");
  });

  it("routes incomplete users with intro to onboarding", () => {
    expect(
      resolveAppRoute({
        phase: needs,
        authIntent: "sign-in",
        pathname: "/today",
        guestIntro: { introCompleted: true, matchesEmail: true },
      }),
    ).toBe("/onboarding");
  });

  it("skips redirect when connecting tracker", () => {
    expect(
      resolveAppRoute({
        phase: needs,
        authIntent: null,
        pathname: "/today",
        guestIntro: { introCompleted: false, matchesEmail: false },
        connectingTracker: true,
      }),
    ).toBeNull();
  });

  it("does not treat stale onboarding presentation alone as funnel", () => {
    expect(isAthleteAuthFunnelPath("/athlete", "onboarding", null)).toBe(false);
    expect(isAthleteAuthFunnelPath("/athlete", "onboarding", undefined)).toBe(false);
  });

  it("never redirects the welcome sign-in athlete funnel", () => {
    expect(isAthleteAuthFunnelPath("/athlete", "onboarding", "sign-in")).toBe(true);
    expect(
      resolveAppRoute({
        phase: ready,
        authIntent: "sign-in",
        pathname: "/athlete",
        presentation: "onboarding",
        intent: "sign-in",
        guestIntro: { introCompleted: true, matchesEmail: true },
      }),
    ).toBeNull();
    expect(
      resolveAppRoute({
        phase: needs,
        authIntent: null,
        pathname: "/athlete",
        presentation: "onboarding",
        intent: "sign-in",
        guestIntro: { introCompleted: true, matchesEmail: true },
      }),
    ).toBeNull();
  });

  it("keeps a signed-in ready user on athlete during sign-up funnel", () => {
    expect(
      resolveAppRoute({
        phase: ready,
        authIntent: "sign-up",
        pathname: "/athlete",
        intent: "sign-up",
        guestIntro: { introCompleted: true, matchesEmail: true },
      }),
    ).toBeNull();
  });
});

describe("helpers", () => {
  it("flags onboarding required only for needs-onboarding phase", () => {
    expect(isOnboardingRequired(needs)).toBe(true);
    expect(isOnboardingRequired(ready)).toBe(false);
  });
  it("resolvePostReadyPath strips setup loops", () => {
    expect(resolvePostReadyPath("/welcome")).toBe("/today");
    expect(resolvePostReadyPath("/arena")).toBe("/arena");
  });
});