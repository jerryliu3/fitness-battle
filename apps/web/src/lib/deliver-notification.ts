import {
  canDeliverNotification,
  isExpoPushToken,
  normalizeNotificationPreferences,
  type NotificationDeliveryPayload,
  type NotificationPreferences,
  type PushDeviceRow,
} from "@fitness-battle/shared";
import type { SupabaseClient } from "@supabase/supabase-js";
import { sendExpoPush, type ExpoPushTicket } from "@/lib/expo-push";
import {
  finalizeNotificationOutbox,
  loadRemoteNotificationState,
  recordDelivery,
  reserveNotificationDedupe,
} from "@/lib/notifications-store";

export type DeliverToUserResult =
  | {
      ok: true;
      mode: "expo" | "stub";
      payload: NotificationDeliveryPayload;
      deviceCount: number;
      tickets?: ExpoPushTicket[];
      outboxId: string;
      persisted: boolean;
      message?: string;
    }
  | {
      ok: false;
      reason: "blocked" | "no_live_devices" | "expo_failed";
      payload: NotificationDeliveryPayload;
      tickets?: ExpoPushTicket[];
      outboxId?: string;
      persisted?: boolean;
      message?: string;
    };

function liveTokens(
  devices: PushDeviceRow[],
  prefs: NotificationPreferences,
): string[] {
  const fromDevices = devices
    .filter((device) => !device.stub && isExpoPushToken(device.token))
    .map((device) => device.token);
  if (fromDevices.length > 0) return fromDevices;
  const token = prefs.registration?.token;
  if (
    prefs.registration &&
    !prefs.registration.stub &&
    token &&
    isExpoPushToken(token)
  ) {
    return [token];
  }
  return [];
}

/** Whether our delivery system expects a live push to reach this user for a category. */
export async function canUserReceiveLivePush(
  supabase: SupabaseClient,
  userId: string,
  category: NotificationDeliveryPayload["category"],
): Promise<boolean> {
  const remote = await loadRemoteNotificationState(supabase, userId);
  if (!canDeliverNotification(remote.prefs, category)) return false;
  return liveTokens(remote.devices, remote.prefs).length > 0;
}

/** Shared delivery used by /test, /send, and future product hooks. */
export async function deliverNotificationToUser(
  supabase: SupabaseClient,
  userId: string,
  payload: NotificationDeliveryPayload,
  options?: {
    prefs?: NotificationPreferences;
    /** When true, refuse stub fallback (product sends). */
    requireLive?: boolean;
    /** Stable idempotency key (activity sync, etc.). */
    dedupeKey?: string;
  },
): Promise<DeliverToUserResult> {
  const remote = await loadRemoteNotificationState(supabase, userId);
  const prefs = options?.prefs
    ? normalizeNotificationPreferences(options.prefs)
    : remote.prefs;

  if (!canDeliverNotification(prefs, payload.category)) {
    return { ok: false, reason: "blocked", payload };
  }

  const tokens = liveTokens(remote.devices, prefs);

  if (tokens.length > 0) {
    let reservedOutboxId: string | null = null;
    if (options?.requireLive && options.dedupeKey) {
      const reserved = await reserveNotificationDedupe(supabase, {
        userId,
        category: payload.category,
        title: payload.title,
        body: payload.body,
        path: payload.path,
        dedupeKey: options.dedupeKey,
      });
      if (!reserved) {
        return {
          ok: true,
          mode: "expo",
          payload,
          deviceCount: 0,
          outboxId: "deduplicated",
          persisted: true,
          message: "deduplicated",
        };
      }
      reservedOutboxId = reserved.id;
    } else if (options?.requireLive) {
      const fiveMinAgo = new Date(Date.now() - 5 * 60_000).toISOString();
      const { data: recent } = await supabase
        .from("notification_outbox")
        .select("id")
        .eq("user_id", userId)
        .eq("category", payload.category)
        .eq("title", payload.title)
        .eq("body", payload.body)
        .in("status", ["sent", "queued"])
        .gte("created_at", fiveMinAgo)
        .limit(1)
        .maybeSingle();
      if (recent?.id) {
        return {
          ok: true,
          mode: "expo",
          payload,
          deviceCount: 0,
          outboxId: String(recent.id),
          persisted: true,
          message: "deduplicated",
        };
      }
    }
    const send = await sendExpoPush(tokens, payload);
    const status =
      send.okCount > 0 && send.errorCount === 0
        ? "sent"
        : send.okCount > 0
          ? "queued"
          : "failed";
    let outboxId = reservedOutboxId;
    let persisted = reservedOutboxId != null;
    if (reservedOutboxId) {
      await finalizeNotificationOutbox(supabase, reservedOutboxId, {
        status,
        deviceCount: tokens.length,
      });
    } else {
      const outbox = await recordDelivery(supabase, {
        userId,
        category: payload.category,
        title: payload.title,
        body: payload.body,
        path: payload.path,
        deviceCount: tokens.length,
        status,
        dedupeKey: options?.dedupeKey,
      });
      outboxId = outbox.id;
      persisted = outbox.persisted;
    }
    if (send.okCount === 0) {
      return {
        ok: false,
        reason: "expo_failed",
        payload,
        tickets: send.tickets,
        outboxId: outboxId ?? undefined,
        persisted,
        message: "Expo Push rejected every device token.",
      };
    }
    return {
      ok: true,
      mode: "expo",
      payload,
      deviceCount: tokens.length,
      tickets: send.tickets,
      outboxId: outboxId ?? "local",
      persisted,
    };
  }

  if (options?.requireLive) {
    return { ok: false, reason: "no_live_devices", payload };
  }

  const stubCount =
    remote.devices.filter((device) => Boolean(device.token)).length ||
    (prefs.registration?.token ? 1 : 0);
  const outbox = await recordDelivery(supabase, {
    userId,
    category: payload.category,
    title: payload.title,
    body: payload.body,
    path: payload.path,
    deviceCount: stubCount,
    status: "stubbed",
  });

  return {
    ok: true,
    mode: "stub",
    payload,
    deviceCount: stubCount,
    outboxId: outbox.id,
    persisted: outbox.persisted,
    message:
      "No live Expo push token on file. Register from a physical iOS/Android build to send via Expo Push.",
  };
}
