import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  resolveRequestUserId,
  createRequestClient,
  competitionAuthorityDatabase,
  canUserReceiveLivePush,
  deliverNotificationToUser,
} = vi.hoisted(() => ({
  resolveRequestUserId: vi.fn(),
  createRequestClient: vi.fn(),
  competitionAuthorityDatabase: vi.fn(),
  canUserReceiveLivePush: vi.fn(),
  deliverNotificationToUser: vi.fn(),
}));

vi.mock("@/lib/auth/request-user", () => ({ resolveRequestUserId }));
vi.mock("@/lib/supabase/request", () => ({ createRequestClient }));
vi.mock("@/lib/competition-authority", () => ({ competitionAuthorityDatabase }));
vi.mock("@/lib/deliver-notification", () => ({
  canUserReceiveLivePush,
  deliverNotificationToUser,
}));

import { GET, POST } from "./route";

const USER_ID = "11111111-1111-4111-8111-111111111111";
const PEER_ID = "22222222-2222-4222-8222-222222222222";
const FIELD_ID = "33333333-3333-4333-8333-333333333333";
const RECEIPT_ID = "44444444-4444-4444-8444-444444444444";
const MSG_ID = "55555555-5555-4555-8555-555555555555";

function makeProfileQuery(rows: Array<{ id: string; display_name: string; avatar_url?: string | null }>) {
  return {
    select: () => ({
      in: async () => ({ data: rows, error: null }),
    }),
  };
}

describe("/api/messages", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resolveRequestUserId.mockResolvedValue(USER_ID);
    canUserReceiveLivePush.mockResolvedValue(true);
    deliverNotificationToUser.mockResolvedValue({ ok: true });
  });

  describe("GET", () => {
    it("rejects unauthenticated requests and invalid scopes", async () => {
      resolveRequestUserId.mockResolvedValueOnce(null);
      const unauth = await GET(new Request(`http://localhost/api/messages?scopeType=week_field&scopeId=${FIELD_ID}`));
      expect(unauth.status).toBe(401);

      const badScope = await GET(new Request(`http://localhost/api/messages?scopeType=special_event_heat&scopeId=${FIELD_ID}`));
      expect(badScope.status).toBe(400);
    });

    it("hydrates real profiles, synthetic athletes, and deleted-user fallbacks", async () => {
      const db = {
        from: (table: string) => {
          if (table === "contextual_messages") {
            return {
              select: () => ({
                eq: () => ({
                  eq: () => ({
                    order: () => ({
                      limit: async () => ({
                        data: [
                          {
                            id: MSG_ID,
                            scope_type: "week_field",
                            scope_id: FIELD_ID,
                            sender_athlete_id: USER_ID,
                            sender_user_id: USER_ID,
                            trigger_type: "overtake",
                            trigger_ref_id: RECEIPT_ID,
                            preset_key: "overtake_on_your_left",
                            body: "On your left.",
                            context: { sport: "running", fromPlace: 4, toPlace: 2 },
                            created_at: "2026-12-24T12:00:00.000Z",
                            contextual_message_recipients: [
                              { recipient_athlete_id: PEER_ID, recipient_user_id: PEER_ID },
                              { recipient_athlete_id: "synth:running:0", recipient_user_id: null },
                              { recipient_athlete_id: "99999999-9999-4999-8999-999999999999", recipient_user_id: null },
                            ],
                            message_reactions: [
                              { reaction_key: "fire", actor_user_id: USER_ID },
                              { reaction_key: "fire", actor_user_id: PEER_ID },
                            ],
                          },
                        ],
                        error: null,
                      }),
                    }),
                  }),
                }),
              }),
            };
          }
          return makeProfileQuery([
            { id: USER_ID, display_name: "Jerry", avatar_url: "https://cdn/jerry.png" },
            { id: PEER_ID, display_name: "Alex", avatar_url: null },
          ]);
        },
      };
      createRequestClient.mockResolvedValueOnce(db);

      const res = await GET(
        new Request(`http://localhost/api/messages?scopeType=week_field&scopeId=${FIELD_ID}`),
      );
      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.messages).toHaveLength(1);
      expect(json.messages[0]).toMatchObject({
        id: MSG_ID,
        senderName: "Jerry",
        senderAvatarUrl: "https://cdn/jerry.png",
        body: "On your left.",
        recipients: [
          { athleteId: PEER_ID, name: "Alex" },
          { athleteId: "synth:running:0", name: "Maya Chen" },
          { athleteId: "99999999-9999-4999-8999-999999999999", name: "Former athlete" },
        ],
        reactions: [{ key: "fire", count: 2, reacted: true }],
      });
    });
  });

  describe("POST", () => {
    it("rejects unknown preset keys without calling the RPC", async () => {
      const res = await POST(
        new Request("http://localhost/api/messages", {
          method: "POST",
          body: JSON.stringify({ overtakeReceiptId: RECEIPT_ID, presetKey: "custom_spam" }),
        }),
      );
      expect(res.status).toBe(400);
      expect(competitionAuthorityDatabase).not.toHaveBeenCalled();
    });

    it("creates message and fans out pushes only to real recipients when sender push is enabled", async () => {
      const rpc = vi.fn().mockResolvedValue({
        data: {
          created: true,
          message: {
            id: MSG_ID,
            scopeType: "week_field",
            scopeId: FIELD_ID,
            senderAthleteId: USER_ID,
            senderUserId: USER_ID,
            triggerType: "overtake",
            triggerRefId: RECEIPT_ID,
            presetKey: "overtake_your_move",
            body: "Your move.",
            context: { sport: "running", fromPlace: 3, toPlace: 1 },
            createdAt: "2026-12-24T12:00:00.000Z",
          },
          recipients: [
            { athleteId: PEER_ID, userId: PEER_ID },
            { athleteId: "synth:running:0", userId: null },
          ],
        },
        error: null,
      });
      competitionAuthorityDatabase.mockReturnValue({
        rpc,
        from: () => makeProfileQuery([
          { id: USER_ID, display_name: "Jerry" },
          { id: PEER_ID, display_name: "Alex" },
        ]),
      });

      const res = await POST(
        new Request("http://localhost/api/messages", {
          method: "POST",
          body: JSON.stringify({ overtakeReceiptId: RECEIPT_ID, presetKey: "overtake_your_move" }),
        }),
      );
      expect(res.status).toBe(201);
      expect(rpc).toHaveBeenCalledWith("send_contextual_message", {
        p_sender_user_id: USER_ID,
        p_overtake_receipt_id: RECEIPT_ID,
        p_preset_key: "overtake_your_move",
        p_body: "Your move.",
      });
      expect(deliverNotificationToUser).toHaveBeenCalledTimes(1);
      expect(deliverNotificationToUser).toHaveBeenCalledWith(
        expect.anything(),
        PEER_ID,
        {
          category: "rival_moves",
          title: "Jerry passed you",
          body: "Your move.",
          path: "/(tabs)/arena?sport=running",
        },
        { requireLive: true, dedupeKey: `msg:${MSG_ID}:${PEER_ID}` },
      );
    });

    it("still publishes to feed (201) without sending pushes when sender push is off", async () => {
      canUserReceiveLivePush.mockResolvedValueOnce(false);
      competitionAuthorityDatabase.mockReturnValue({
        rpc: vi.fn().mockResolvedValue({
          data: {
            created: true,
            message: {
              id: MSG_ID,
              scopeType: "week_field",
              scopeId: FIELD_ID,
              senderAthleteId: USER_ID,
              senderUserId: USER_ID,
              triggerType: "overtake",
              triggerRefId: RECEIPT_ID,
              presetKey: "overtake_your_move",
              body: "Your move.",
              context: { sport: "running" },
              createdAt: "2026-12-24T12:00:00.000Z",
            },
            recipients: [{ athleteId: PEER_ID, userId: PEER_ID }],
          },
          error: null,
        }),
        from: () => makeProfileQuery([{ id: USER_ID, display_name: "Jerry" }]),
      });

      const res = await POST(
        new Request("http://localhost/api/messages", {
          method: "POST",
          body: JSON.stringify({ overtakeReceiptId: RECEIPT_ID, presetKey: "overtake_your_move" }),
        }),
      );
      expect(res.status).toBe(201);
      expect(deliverNotificationToUser).not.toHaveBeenCalled();
    });

    it("returns 200 without re-sending push on idempotent retry, and 409 on already_sent", async () => {
      competitionAuthorityDatabase.mockReturnValueOnce({
        rpc: vi.fn().mockResolvedValue({
          data: {
            created: false,
            message: {
              id: MSG_ID,
              scopeType: "week_field",
              scopeId: FIELD_ID,
              senderAthleteId: USER_ID,
              senderUserId: USER_ID,
              triggerType: "overtake",
              triggerRefId: RECEIPT_ID,
              presetKey: "overtake_your_move",
              body: "Your move.",
              context: { sport: "running" },
              createdAt: "2026-12-24T12:00:00.000Z",
            },
            recipients: [{ athleteId: PEER_ID, userId: PEER_ID }],
          },
          error: null,
        }),
        from: () => makeProfileQuery([{ id: USER_ID, display_name: "Jerry" }]),
      });

      const retryRes = await POST(
        new Request("http://localhost/api/messages", {
          method: "POST",
          body: JSON.stringify({ overtakeReceiptId: RECEIPT_ID, presetKey: "overtake_your_move" }),
        }),
      );
      expect(retryRes.status).toBe(200);
      expect(deliverNotificationToUser).not.toHaveBeenCalled();

      competitionAuthorityDatabase.mockReturnValueOnce({
        rpc: vi.fn().mockResolvedValue({ data: null, error: { message: "already_sent" } }),
        from: () => makeProfileQuery([]),
      });
      const conflictRes = await POST(
        new Request("http://localhost/api/messages", {
          method: "POST",
          body: JSON.stringify({ overtakeReceiptId: RECEIPT_ID, presetKey: "overtake_on_your_left" }),
        }),
      );
      expect(conflictRes.status).toBe(409);
    });

    it("never fails the 201 response if push eligibility lookup throws", async () => {
      canUserReceiveLivePush.mockRejectedValueOnce(new Error("boom"));
      competitionAuthorityDatabase.mockReturnValue({
        rpc: vi.fn().mockResolvedValue({
          data: {
            created: true,
            message: {
              id: MSG_ID,
              scopeType: "week_field",
              scopeId: FIELD_ID,
              senderAthleteId: USER_ID,
              senderUserId: USER_ID,
              triggerType: "overtake",
              triggerRefId: RECEIPT_ID,
              presetKey: "overtake_keep_pushing",
              body: "Keep pushing!",
              context: { sport: "running" },
              createdAt: "2026-12-24T12:00:00.000Z",
            },
            recipients: [{ athleteId: PEER_ID, userId: PEER_ID }],
          },
          error: null,
        }),
        from: () => makeProfileQuery([{ id: USER_ID, display_name: "Jerry" }]),
      });

      const res = await POST(
        new Request("http://localhost/api/messages", {
          method: "POST",
          body: JSON.stringify({ overtakeReceiptId: RECEIPT_ID, presetKey: "overtake_keep_pushing" }),
        }),
      );
      expect(res.status).toBe(201);
    });

    it("supports crew broadcast presets with reciprocal pushes and 429 rate-limit mapping", async () => {
      const rpc = vi.fn().mockResolvedValueOnce({
        data: {
          created: true,
          crewName: "Morning Striders",
          notifyUserIds: [PEER_ID],
          message: {
            id: MSG_ID,
            scopeType: "crew",
            scopeId: FIELD_ID,
            senderAthleteId: USER_ID,
            senderUserId: USER_ID,
            triggerType: "manual",
            triggerRefId: null,
            presetKey: "crew_nice_work",
            body: "Nice work out there!",
            context: {},
            createdAt: "2026-12-25T00:45:00.000Z",
          },
          recipients: [],
        },
        error: null,
      });
      competitionAuthorityDatabase.mockReturnValueOnce({
        rpc,
        from: () => makeProfileQuery([{ id: USER_ID, display_name: "Jerry" }]),
      });

      const ok = await POST(
        new Request("http://localhost/api/messages", {
          method: "POST",
          body: JSON.stringify({
            scopeType: "crew",
            scopeId: FIELD_ID,
            presetKey: "crew_nice_work",
          }),
        }),
      );
      expect(ok.status).toBe(201);
      expect(rpc).toHaveBeenCalledWith("send_scope_broadcast_message", {
        p_sender_user_id: USER_ID,
        p_scope_type: "crew",
        p_scope_id: FIELD_ID,
        p_preset_key: "crew_nice_work",
        p_body: "Nice work out there!",
      });
      expect(deliverNotificationToUser).toHaveBeenCalledWith(
        expect.anything(),
        PEER_ID,
        {
          category: "rival_moves",
          title: "Jerry in Morning Striders",
          body: "Nice work out there!",
          path: "/(tabs)/field",
        },
        { requireLive: true, dedupeKey: `msg:${MSG_ID}:${PEER_ID}` },
      );

      competitionAuthorityDatabase.mockReturnValueOnce({
        rpc: vi.fn().mockResolvedValueOnce({ data: null, error: { message: "rate_limited" } }),
        from: () => makeProfileQuery([]),
      });
      const limited = await POST(
        new Request("http://localhost/api/messages", {
          method: "POST",
          body: JSON.stringify({
            scopeType: "crew",
            scopeId: FIELD_ID,
            presetKey: "crew_nice_work",
          }),
        }),
      );
      expect(limited.status).toBe(429);
    });

    it("supports free-text messages and replies while blocking filtered content", async () => {
      const blocked = await POST(
        new Request("http://localhost/api/messages", {
          method: "POST",
          body: JSON.stringify({
            scopeType: "crew",
            scopeId: FIELD_ID,
            body: "visit https://spam.example now",
          }),
        }),
      );
      expect(blocked.status).toBe(400);

      const rpc = vi.fn().mockResolvedValueOnce({
        data: {
          created: true,
          crewName: "Morning Striders",
          notifyUserIds: [],
          message: {
            id: MSG_ID,
            scopeType: "crew",
            scopeId: FIELD_ID,
            senderAthleteId: USER_ID,
            senderUserId: USER_ID,
            triggerType: "manual",
            triggerRefId: null,
            presetKey: null,
            body: "Awesome long run!",
            context: {},
            parentId: RECEIPT_ID,
            createdAt: "2026-12-25T01:05:00.000Z",
          },
          recipients: [],
        },
        error: null,
      });
      competitionAuthorityDatabase.mockReturnValueOnce({
        rpc,
        from: () => makeProfileQuery([{ id: USER_ID, display_name: "Jerry" }]),
      });

      const ok = await POST(
        new Request("http://localhost/api/messages", {
          method: "POST",
          body: JSON.stringify({
            scopeType: "crew",
            scopeId: FIELD_ID,
            body: "  Awesome long run!  ",
            parentId: RECEIPT_ID,
          }),
        }),
      );
      expect(ok.status).toBe(201);
      expect(rpc).toHaveBeenCalledWith("send_scope_broadcast_message", {
        p_sender_user_id: USER_ID,
        p_scope_type: "crew",
        p_scope_id: FIELD_ID,
        p_preset_key: null,
        p_body: "Awesome long run!",
        p_parent_id: RECEIPT_ID,
      });
    });
  });
});
