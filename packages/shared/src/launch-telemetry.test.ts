import { describe, expect, it } from "vitest";
import { buildAppLaunchCompletedProps } from "./launch-telemetry";

describe("buildAppLaunchCompletedProps", () => {
  it("derives cache hit and key milestone offsets", () => {
    expect(
      buildAppLaunchCompletedProps({
        "cover-opened": 2400,
        "auth-ready": 180,
        "account-cache-ready": 420,
        "gate-first-ready": 2100,
        "home-laid-out": 2300,
        "request-1:home-layout:pending": 1900,
      }),
    ).toEqual({
      cover_opened_ms: 2400,
      auth_ready_ms: 180,
      account_cache_hit: true,
      gate_first_ready_ms: 2100,
      home_laid_out_ms: 2300,
      boot_request_max_pending_ms: 1900,
      stage_count: 6,
      recorded_stages: "auth-ready,account-cache-ready,gate-first-ready,home-laid-out,cover-opened",
    });
  });

  it("marks cache miss when only miss stage is present", () => {
    expect(
      buildAppLaunchCompletedProps({
        "cover-opened": 9000,
        "account-cache-miss": 500,
      }).account_cache_hit,
    ).toBe(false);
  });
});