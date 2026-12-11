import { describe, expect, it } from "vitest";
import {
  COURSE_MARKER_GROUND_CLEARANCE,
  PARTICIPANT_SELECTED_GOLD,
  PARTICIPANT_UNSELECTED_SILVER,
  buildImmersiveHeaderSummary,
  courseMarkerCenterOffsetY,
  formatImmersiveScore,
  participantAccentColor,
  resolveAthleteInitials,
  resolveImmersiveFocusId,
} from "./participant-color";

describe("participant color & immersive race contract", () => {
  it("uses gold exclusively for selected participants and silver for all others", () => {
    expect(participantAccentColor(true)).toBe(PARTICIPANT_SELECTED_GOLD);
    expect(participantAccentColor(false)).toBe(PARTICIPANT_UNSELECTED_SILVER);
  });

  it("keeps bottom ground clearance identical when selected avatars scale upward", () => {
    const r = 18;
    const baseCenterY = courseMarkerCenterOffsetY(r, 1);
    const selectedCenterY = courseMarkerCenterOffsetY(r, 1.18);
    expect(baseCenterY + r).toBe(-COURSE_MARKER_GROUND_CLEARANCE);
    expect(selectedCenterY + r * 1.18).toBeCloseTo(-COURSE_MARKER_GROUND_CLEARANCE);
    expect(selectedCenterY).toBeLessThan(baseCenterY);
  });

  it("follows participant default self, spectator default leader, and preserves explicit selection", () => {
    const field = [
      { id: "angoo", value: 19594, you: false },
      { id: "owen", value: 17400, you: false },
      { id: "you", value: 10266, you: true },
    ];
    expect(resolveImmersiveFocusId(field, null)).toBe("you");
    expect(resolveImmersiveFocusId(field, "owen")).toBe("owen");
    expect(resolveImmersiveFocusId(field.filter((l) => !l.you), null)).toBe("angoo");
  });

  it("builds a following header with ties respected and zero redundant race labels", () => {
    const ranked = [
      { id: "a", value: 19594 },
      { id: "b", value: 17400 },
      { id: "c", value: 17400 },
    ];
    expect(
      buildImmersiveHeaderSummary({
        eventTitle: "Steps",
        isReplay: false,
        selectedLane: { id: "c", name: "Owen Brooks", you: false, value: 17400 },
        ranked,
        unit: "steps",
      }),
    ).toEqual({
      title: "Steps",
      subtitle: "Live · Owen",
      rankText: "2nd",
      valueText: "17,400 steps",
      isSelectedYou: false,
    });
    expect(formatImmersiveScore(12.345, "km")).toBe("12.35 km");
    expect(resolveAthleteInitials("  You ", "YOU")).toBe("AP");
    expect(resolveAthleteInitials("Owen Brooks", undefined, true)).toBe("?");
  });
});
