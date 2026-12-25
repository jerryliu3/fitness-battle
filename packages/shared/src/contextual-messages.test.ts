import { describe, expect, it } from "vitest";
import {
  CREW_MESSAGE_PRESETS,
  FIELD_BROADCAST_PRESETS,
  MAX_FREE_TEXT_MESSAGE_LENGTH,
  MESSAGE_REACTIONS,
  OVERTAKE_MESSAGE_GRACE_MS,
  OVERTAKE_MESSAGE_PRESETS,
  aggregateMessageReactions,
  canPromptOvertakeMessage,
  contextualMessageToFeedRow,
  findMessagePreset,
  formatRecipientNames,
  isMessageReactionKey,
  isMessageReportReason,
  mergeContextualMessagesIntoFeed,
  resolveSyntheticAthleteName,
  validateFreeTextMessage,
  type CompetitionFeedRow,
  type ContextualMessage,
} from "./contextual-messages";

describe("contextual-messages", () => {
  it("exposes 6 approved overtake presets and rejects unknown keys", () => {
    expect(OVERTAKE_MESSAGE_PRESETS).toHaveLength(6);
    expect(findMessagePreset("overtake_on_your_left")?.body).toBe("On your left.");
    expect(findMessagePreset("overtake_keep_pushing")?.tone).toBe("motivate");
    expect(findMessagePreset("unknown_key")).toBeNull();
    expect(findMessagePreset("overtake_on_your_left", "manual")).toBeNull();
  });

  it("enforces receiptId, fieldId, overtake presence, and 24h post-week grace window", () => {
    const basePlan = { hasOvertake: true, overtakenIds: ["peer-1"] } as never;
    const weekEnd = "2026-12-28T05:00:00.000Z";
    const endMs = Date.parse(weekEnd);

    expect(
      canPromptOvertakeMessage(
        { receiptId: "r-1", fieldId: "f-1", periodEnd: weekEnd, plan: basePlan },
        endMs - 1000,
      ),
    ).toBe(true);

    // Sunday-night sync / Monday-morning reveal within 24h grace window
    expect(
      canPromptOvertakeMessage(
        { receiptId: "r-1", fieldId: "f-1", periodEnd: weekEnd, plan: basePlan },
        endMs + 6 * 60 * 60 * 1000,
      ),
    ).toBe(true);

    // Expired past 24h grace window
    expect(
      canPromptOvertakeMessage(
        { receiptId: "r-1", fieldId: "f-1", periodEnd: weekEnd, plan: basePlan },
        endMs + OVERTAKE_MESSAGE_GRACE_MS,
      ),
    ).toBe(false);

    // Pre-migration receipt missing fieldId
    expect(
      canPromptOvertakeMessage(
        { receiptId: "r-1", fieldId: undefined, periodEnd: weekEnd, plan: basePlan },
        endMs - 1000,
      ),
    ).toBe(false);

    // Missing receiptId or no overtaken peers
    expect(
      canPromptOvertakeMessage(
        { receiptId: undefined, fieldId: "f-1", periodEnd: weekEnd, plan: basePlan },
        endMs - 1000,
      ),
    ).toBe(false);
    expect(
      canPromptOvertakeMessage(
        { receiptId: "r-1", fieldId: "f-1", periodEnd: weekEnd, plan: { hasOvertake: false, overtakenIds: [] } as never },
        endMs - 1000,
      ),
    ).toBe(false);
  });

  it("resolves deterministic synthetic names cleanly", () => {
    expect(resolveSyntheticAthleteName("synth:running:0")).toBe("Maya Chen");
    expect(resolveSyntheticAthleteName("synth:cycling:1")).toBe("Leo Park");
    expect(resolveSyntheticAthleteName("not-a-synth")).toBeNull();
    expect(resolveSyntheticAthleteName("synth:invalid:0")).toBeNull();
  });

  it("formats recipient lists and merges messages chronologically with activity rows", () => {
    expect(
      formatRecipientNames([
        { athleteId: "a", name: "Alex" },
        { athleteId: "b", name: "Marcus" },
      ]),
    ).toBe("Alex & Marcus");

    expect(
      formatRecipientNames([
        { athleteId: "a", name: "Alex" },
        { athleteId: "b", name: "Marcus" },
        { athleteId: "c", name: "Maya" },
      ]),
    ).toBe("Alex, Marcus +1");

    const message: ContextualMessage = {
      id: "m-1",
      scopeType: "week_field",
      scopeId: "f-1",
      senderAthleteId: "u-1",
      senderName: "Jerry",
      triggerType: "overtake",
      triggerRefId: "r-1",
      presetKey: "overtake_your_move",
      body: "Your move.",
      context: { sport: "running", fromPlace: 4, toPlace: 2 },
      recipients: [
        { athleteId: "u-2", name: "Alex" },
        { athleteId: "synth:running:0", name: "Maya Chen" },
      ],
      createdAt: "2026-12-24T12:05:00.000Z",
    };

    const row = contextualMessageToFeedRow(message);
    expect(row.title).toBe("Jerry → Alex & Maya Chen: “Your move.”");
    expect(row.detail).toBe("After gaining 2 positions");

    const activityRows: CompetitionFeedRow[] = [
      {
        id: "act-2",
        at: "2026-12-24T12:10:00.000Z",
        simulated: false,
        actorId: "u-3",
        actorName: "Sam",
        title: "Sam logged +5 km",
        detail: "Place 1",
        movement: false,
      },
      {
        id: "act-1",
        at: "2026-12-24T12:00:00.000Z",
        simulated: false,
        actorId: "u-1",
        actorName: "Jerry",
        title: "Jerry overtook Alex!",
        detail: "+4 km · Place 4 → 2",
        movement: true,
      },
    ];

    const merged = mergeContextualMessagesIntoFeed(activityRows, [message]);
    expect(merged.map((r) => r.id)).toEqual(["act-2", "msg:m-1", "act-1"]);
  });

  it("validates field/crew broadcast presets and aggregates message reactions", () => {
    expect(FIELD_BROADCAST_PRESETS).toHaveLength(4);
    expect(CREW_MESSAGE_PRESETS).toHaveLength(4);
    expect(findMessagePreset("field_big_week", "manual", "week_field")?.body).toBe("Let’s have a big week!");
    expect(findMessagePreset("field_big_week", "manual", "crew")).toBeNull();
    expect(findMessagePreset("crew_nice_work", "manual", "crew")?.body).toBe("Nice work out there!");
    expect(findMessagePreset("crew_nice_work", "manual", "week_field")).toBeNull();

    expect(MESSAGE_REACTIONS).toHaveLength(4);
    expect(isMessageReactionKey("fire")).toBe(true);
    expect(isMessageReactionKey("invalid")).toBe(false);

    const summary = aggregateMessageReactions(
      [
        { reaction_key: "fire", actor_user_id: "u-1" },
        { reaction_key: "fire", actor_user_id: "u-2" },
        { reaction_key: "clap", actor_user_id: "u-2" },
        { reaction_key: "ignored", actor_user_id: "u-1" },
      ],
      "u-1",
    );
    expect(summary).toEqual([
      { key: "fire", count: 2, reacted: true },
      { key: "clap", count: 1, reacted: false },
    ]);
  });

  it("validates free-text messages and report reasons", () => {
    expect(validateFreeTextMessage("  Great   run today! \n ")).toEqual({
      ok: true,
      body: "Great run today!",
    });
    expect(validateFreeTextMessage("   ")).toEqual({
      ok: false,
      error: "empty_message",
    });
    expect(validateFreeTextMessage("a".repeat(MAX_FREE_TEXT_MESSAGE_LENGTH + 1))).toEqual({
      ok: false,
      error: "message_too_long",
    });
    expect(validateFreeTextMessage("check out https://spam.example")).toEqual({
      ok: false,
      error: "blocked_content",
    });
    expect(isMessageReportReason("harassment")).toBe(true);
    expect(isMessageReportReason("bogus")).toBe(false);
  });
});
