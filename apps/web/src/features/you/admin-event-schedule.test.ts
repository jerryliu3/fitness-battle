import { describe, expect, it } from "vitest";
import { SPECIAL_EVENT_PRESETS, buildSpecialEventPreset, validateSpecialEventEditionInput, validateSpecialEventTemplateInput } from "@fitness-battle/shared";
import { easternInput, easternInstant, weeklyEventSchedule } from "./admin-event-schedule";

describe("Eastern event scheduling", () => {
  it("converts winter and summer independently of browser timezone", () => {
    expect(easternInstant("2026-01-05T06:00")).toBe("2026-01-05T11:00:00.000Z");
    expect(easternInstant("2026-07-06T06:00")).toBe("2026-07-06T10:00:00.000Z");
  });
  it("rejects nonexistent spring and ambiguous autumn times", () => {
    expect(() => easternInstant("2026-03-08T02:30")).toThrow(/does not exist/);
    expect(() => easternInstant("2026-11-01T01:30")).toThrow(/occurs twice/);
  });
  it("preserves wall time across a multi-week DST transition", () => {
    const schedule = weeklyEventSchedule("2026-10-26", 4);
    expect(schedule.startsAt).toBe("2026-10-26T10:00:00.000Z");
    expect(schedule.endsAt).toBe("2026-11-23T05:00:00.000Z");
    expect(easternInput(schedule.endsAt)).toBe("2026-11-23T00:00");
  });
  it("rejects non-Monday and invalid durations", () => {
    expect(() => weeklyEventSchedule("2026-10-27", 1)).toThrow();
    expect(() => weeklyEventSchedule("2026-10-26", 9)).toThrow();
  });
  it.each(SPECIAL_EVENT_PRESETS.map(p => [p.id, p.weeks] as const))("matches shared preset schedule for %s", (id, weeks) => {
    const draft = buildSpecialEventPreset(id, "running", new Date("2026-10-20T12:00:00Z"));
    const schedule = weeklyEventSchedule(easternInput(draft.startsAt).slice(0, 10), weeks);
    expect(validateSpecialEventEditionInput({ ...draft, id: null, ...schedule })).toEqual(validateSpecialEventEditionInput({ ...draft, id: null }));
    expect(validateSpecialEventTemplateInput({ ...draft, id: null, nextStartAt: schedule.startsAt, cadenceWeeks: 2, active: true }).cadenceWeeks).toBe(2);
  });
});
