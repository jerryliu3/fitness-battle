import { describe, expect, it } from "vitest";
import { SPECIAL_EVENT_PRESETS, buildSpecialEventPreset, validateSpecialEventConfig, validateSpecialEventEditionInput } from "@fitness-battle/shared";

describe("admin event rules", () => {
  it.each(SPECIAL_EVENT_PRESETS.map(p => [p.id] as const))("round trips %s without losing supported fields", id => {
    const draft = buildSpecialEventPreset(id, "running", new Date("2026-12-01T12:00:00Z"));
    const config = validateSpecialEventConfig(JSON.parse(JSON.stringify(draft.config)));
    expect(config).toEqual(draft.config);
    expect(validateSpecialEventEditionInput({ ...draft, id: null, config }).config).toEqual(draft.config);
  });
  it("rejects relay scoring for solo grouping", () => {
    const config = buildSpecialEventPreset("crew_relay_locked", "running").config;
    expect(() => validateSpecialEventConfig({ ...config, grouping: { kind: "solo" } })).toThrow(/requires team or crew/);
  });
  it("rejects incompatible invited pairs rules", () => {
    const config = buildSpecialEventPreset("invited_pairs_2v2", "running").config;
    expect(() => validateSpecialEventConfig({ ...config, cadence: { ...config.cadence, unit: "daily", roundCount: 7 } })).toThrow(/Invited pairs/);
  });
  it("rejects inverted heat bounds", () => {
    const config = buildSpecialEventPreset("daily_survivor", "running").config;
    expect(() => validateSpecialEventConfig({ ...config, match: { ...config.match, minHeatSize: 9, targetHeatSize: 8 } })).toThrow(/Target heat size/);
  });
  it("rejects unsupported versions", () => {
    const config = buildSpecialEventPreset("daily_survivor", "running").config;
    expect(() => validateSpecialEventConfig({ ...config, version: 2 })).toThrow(/Unsupported config version/);
  });
});
