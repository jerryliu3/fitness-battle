import { describe, expect, it } from "vitest";
import { APP_COLORS, BRAND_SILVER, MEDAL_GOLD } from "./appearance";
import {
  resolveDefaultFocusId,
  resolveGallerySnapshotEmphasis,
  resolveParticipantEmphasis,
} from "./participant-color";

describe("universal competitive color contract", () => {
  it("gives gold only to the selected participant and silver to all others regardless of rank or signed-in identity", () => {
    for (const mode of ["light", "dark"] as const) {
      const colors = APP_COLORS[mode];

      // Self selected
      const selfSelected = resolveParticipantEmphasis("you", "you", { signedInId: "you", colors });
      expect(selfSelected.role).toBe("primary");
      expect(selfSelected.isSelected).toBe(true);
      expect(selfSelected.isSelf).toBe(true);
      expect(selfSelected.color).toBe(MEDAL_GOLD.srgb);

      // Other selected (e.g. rival or leader selected; self must NOT be gold)
      const rivalSelected = resolveParticipantEmphasis("rival", "rival", { signedInId: "you", colors });
      const selfUnselected = resolveParticipantEmphasis("you", "rival", { signedInId: "you", colors });
      expect(rivalSelected.role).toBe("primary");
      expect(rivalSelected.color).toBe(MEDAL_GOLD.srgb);
      expect(selfUnselected.role).toBe("comparison");
      expect(selfUnselected.isSelf).toBe(true);
      expect(selfUnselected.isSelected).toBe(false);
      expect(selfUnselected.color).toBe(BRAND_SILVER);

      // No selection -> all silver
      const noSelectionLeader = resolveParticipantEmphasis("leader", null, { signedInId: "you", colors });
      const noSelectionSelf = resolveParticipantEmphasis("you", null, { signedInId: "you", colors });
      expect(noSelectionLeader.role).toBe("comparison");
      expect(noSelectionLeader.color).toBe(BRAND_SILVER);
      expect(noSelectionSelf.role).toBe("comparison");
      expect(noSelectionSelf.color).toBe(BRAND_SILVER);
    }
  });

  it("uses identical gold and silver hues across light and dark themes", () => {
    const light = resolveParticipantEmphasis("a", "a", { colors: APP_COLORS.light });
    const dark = resolveParticipantEmphasis("a", "a", { colors: APP_COLORS.dark });
    expect(light.color).toBe(dark.color);

    const lightOther = resolveParticipantEmphasis("b", "a", { colors: APP_COLORS.light });
    const darkOther = resolveParticipantEmphasis("b", "a", { colors: APP_COLORS.dark });
    expect(lightOther.color).toBe(darkOther.color);
  });

  it("resolves default focus for participants, spectators, overtakes, ties, and disappearances", () => {
    // Participant view defaults to signed-in athlete
    expect(resolveDefaultFocusId({
      participantIds: ["leader", "you", "third"],
      signedInId: "you",
      leaderId: "leader",
    })).toBe("you");

    // Spectator view (not in field) defaults to stable leader
    expect(resolveDefaultFocusId({
      participantIds: ["leader", "second", "third"],
      signedInId: "spectator",
      leaderId: "leader",
    })).toBe("leader");

    // Tied leader uses stable first participant if leaderId omitted
    expect(resolveDefaultFocusId({
      participantIds: ["tied-a", "tied-b"],
      signedInId: null,
    })).toBe("tied-a");

    // Preserves explicit selection across rank changes / overtakes / replay
    expect(resolveDefaultFocusId({
      participantIds: ["new-leader", "second", "former-leader"],
      signedInId: "new-leader",
      currentSelectedId: "former-leader",
      leaderId: "new-leader",
    })).toBe("former-leader");

    // Re-resolves when selected participant disappears from the field
    expect(resolveDefaultFocusId({
      participantIds: ["leader", "you"],
      signedInId: "you",
      currentSelectedId: "removed-athlete",
      leaderId: "leader",
    })).toBe("you");

    // Empty field returns null
    expect(resolveDefaultFocusId({ participantIds: [], signedInId: "you" })).toBeNull();
  });

  it("keeps gallery snapshots all silver while preserving signed-in identity cue", () => {
    const self = resolveGallerySnapshotEmphasis("you", "you", APP_COLORS.light);
    const other = resolveGallerySnapshotEmphasis("rival", "you", APP_COLORS.light);
    expect(self.role).toBe("comparison");
    expect(self.color).toBe(BRAND_SILVER);
    expect(self.isSelf).toBe(true);
    expect(other.role).toBe("comparison");
    expect(other.color).toBe(BRAND_SILVER);
    expect(other.isSelf).toBe(false);
  });
});
