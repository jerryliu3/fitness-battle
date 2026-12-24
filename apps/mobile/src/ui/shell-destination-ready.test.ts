import { describe, expect, it } from "vitest";
import { isShellDestinationReady } from "./shell-destination-ready";
import type { AccountPhase } from "@fitness-battle/shared";

const marks = (...stages: string[]) => {
  const set = new Set(stages);
  return (stage: string) => set.has(stage);
};

describe("isShellDestinationReady", () => {
  it("waits during auth-loading", () => {
    expect(isShellDestinationReady({ kind: "auth-loading" }, false, marks())).toBe(false);
  });

  it("waits for welcome globe or onboarding shell when signed out", () => {
    const signedOut: AccountPhase = { kind: "signed-out" };
    expect(isShellDestinationReady(signedOut, false, marks())).toBe(false);
    expect(isShellDestinationReady(signedOut, false, marks("welcome-settled"))).toBe(true);
    expect(isShellDestinationReady(signedOut, false, marks("onboarding-ready"))).toBe(true);
  });

  it("waits for home layout when ready", () => {
    const ready: AccountPhase = { kind: "ready", userId: "u1" };
    expect(isShellDestinationReady(ready, true, marks())).toBe(false);
    expect(isShellDestinationReady(ready, false, marks("home-laid-out"))).toBe(false);
    expect(isShellDestinationReady(ready, true, marks("home-laid-out"))).toBe(true);
  });

  it("waits through hydrating until ready destination marks exist", () => {
    const hydrating: AccountPhase = { kind: "hydrating", userId: "u1" };
    expect(isShellDestinationReady(hydrating, true, marks("home-laid-out"))).toBe(false);
  });

  it("accepts needs-onboarding once welcome or onboarding reports ready", () => {
    const needs: AccountPhase = { kind: "needs-onboarding", userId: "u1" };
    expect(isShellDestinationReady(needs, false, marks("welcome-settled"))).toBe(true);
  });
});