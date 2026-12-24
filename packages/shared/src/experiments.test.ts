import { describe, expect, it } from "vitest";
import { isExperimentEnabled, parseAllowlist } from "./experiments";

describe("experiments", () => {
  it("defaults to false", () => {
    expect(isExperimentEnabled({})).toBe(false);
    expect(isExperimentEnabled({ userId: "user-1", allowlist: "" })).toBe(false);
  });

  it("supports comma-separated user allowlists", () => {
    expect(parseAllowlist(" u1, u2 ,, u3 ").size).toBe(3);
    expect(
      isExperimentEnabled({ userId: "u2", allowlist: "u1, u2, u3" }),
    ).toBe(true);
    expect(
      isExperimentEnabled({ userId: "u4", allowlist: "u1, u2, u3" }),
    ).toBe(false);
  });

  it("supports database enrollment flag", () => {
    expect(isExperimentEnabled({ enrolled: true })).toBe(true);
    expect(isExperimentEnabled({ enrolled: false })).toBe(false);
    expect(isExperimentEnabled({ enrolled: true, remoteFlag: false })).toBe(false);
  });

  it("lets remoteFlag override env defaults", () => {
    expect(
      isExperimentEnabled({ enabled: true, remoteFlag: false }),
    ).toBe(false);
    expect(
      isExperimentEnabled({ enabled: false, remoteFlag: true }),
    ).toBe(true);
  });
});
