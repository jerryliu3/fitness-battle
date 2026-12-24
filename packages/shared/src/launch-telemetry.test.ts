import { describe, expect, it } from "vitest";
import { buildAppLaunchCompletedProps } from "./launch-telemetry";

describe("buildAppLaunchCompletedProps", () => {
  it("derives cache hit, shell exit, and milestone offsets", () => {
    expect(
      buildAppLaunchCompletedProps(
        {
          "cover-opened": 2400,
          "auth-ready": 180,
          "account-cache-ready": 420,
          "shell-exit-normal": 2380,
          "home-laid-out": 2300,
          "account-phase-ready": 2410,
        },
        { route_policy_target: "/today" },
      ),
    ).toEqual({
      cover_opened_ms: 2400,
      auth_ready_ms: 180,
      account_cache_hit: true,
      home_laid_out_ms: 2300,
      shell_exit_reason: "normal",
      account_phase: "ready",
      route_policy_target: "/today",
      stage_count: 6,
      recorded_stages:
        "auth-ready,account-cache-ready,shell-exit-normal,home-laid-out,cover-opened,account-phase",
    });
  });

  it("marks cache miss and timeout exit when ceiling wins", () => {
    const props = buildAppLaunchCompletedProps({
      "cover-opened": 2500,
      "account-cache-miss": 500,
      "splash-ceiling": 2500,
      "shell-exit-timeout": 2500,
    });
    expect(props.account_cache_hit).toBe(false);
    expect(props.shell_exit_reason).toBe("timeout");
  });
});