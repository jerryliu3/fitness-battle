import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  aggregateMessageReactions,
  findMessagePreset,
  resolveSyntheticAthleteName,
  validateFreeTextMessage,
  type ContextualMessage,
  type ContextualMessageContext,
  type MessageScopeType,
  type MessageTriggerType,
} from "@fitness-battle/shared";
import { resolveRequestUserId } from "@/lib/auth/request-user";
import { competitionAuthorityDatabase } from "@/lib/competition-authority";
import {
  canUserReceiveLivePush,
  deliverNotificationToUser,
} from "@/lib/deliver-notification";
import { createRequestClient } from "@/lib/supabase/request";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const SUPPORTED_SCOPES = new Set<MessageScopeType>(["week_field", "crew"]);

interface RawRecipient {
  recipient_athlete_id: string;
  recipient_user_id: string | null;
}

interface RawReaction {
  reaction_key: string;
  actor_user_id: string | null;
}

interface RawMessageRow {
  id: string;
  scope_type: MessageScopeType;
  scope_id: string;
  sender_athlete_id: string;
  sender_user_id: string | null;
  trigger_type: MessageTriggerType;
  trigger_ref_id: string | null;
  preset_key: string | null;
  body: string;
  context: ContextualMessageContext | null;
  parent_id?: string | null;
  created_at: string;
  contextual_message_recipients?: RawRecipient[] | null;
  message_reactions?: RawReaction[] | null;
}

interface RpcSendResult {
  created: boolean;
  crewName?: string | null;
  notifyUserIds?: string[];
  message: {
    id: string;
    scopeType: MessageScopeType;
    scopeId: string;
    senderAthleteId: string;
    senderUserId: string | null;
    triggerType: MessageTriggerType;
    triggerRefId: string | null;
    presetKey: string | null;
    body: string;
    context: ContextualMessageContext | null;
    parentId?: string | null;
    createdAt: string;
  };
  recipients: Array<{
    athleteId: string;
    userId: string | null;
  }>;
}

interface ProfileInfo {
  name: string;
  avatarUrl?: string;
}

async function loadProfileMap(
  db: SupabaseClient,
  userIds: string[],
): Promise<Map<string, ProfileInfo>> {
  const map = new Map<string, ProfileInfo>();
  const unique = [...new Set(userIds.filter((id) => UUID_RE.test(id)))];
  if (unique.length === 0) return map;
  const { data } = await db
    .from("profiles")
    .select("id, display_name, avatar_url")
    .in("id", unique);
  for (const row of data ?? []) {
    if (!row?.id) continue;
    const name =
      typeof row.display_name === "string" && row.display_name.trim()
        ? row.display_name.trim()
        : "Athlete";
    map.set(String(row.id), {
      name,
      avatarUrl:
        typeof row.avatar_url === "string" && row.avatar_url.trim()
          ? row.avatar_url.trim()
          : undefined,
    });
  }
  return map;
}

function resolveAthleteInfo(
  athleteId: string,
  userId: string | null,
  profiles: Map<string, ProfileInfo>,
): ProfileInfo {
  if (userId) {
    const profile = profiles.get(userId);
    if (profile) return profile;
  }
  const syntheticName = resolveSyntheticAthleteName(athleteId);
  if (syntheticName) return { name: syntheticName };
  return { name: "Former athlete" };
}

export async function GET(request: Request) {
  const userId = await resolveRequestUserId(request);
  if (!userId) {
    return NextResponse.json(
      { error: "authentication_required" },
      { status: 401 },
    );
  }

  const params = new URL(request.url).searchParams;
  const scopeType = params.get("scopeType") as MessageScopeType | null;
  const scopeId = params.get("scopeId");
  const rawLimit = Number(params.get("limit") ?? 50);
  const limit = Number.isFinite(rawLimit)
    ? Math.max(1, Math.min(50, Math.floor(rawLimit)))
    : 50;

  if (!scopeType || !SUPPORTED_SCOPES.has(scopeType) || !scopeId || !UUID_RE.test(scopeId)) {
    return NextResponse.json({ error: "invalid_scope" }, { status: 400 });
  }

  const db = await createRequestClient(request);
  const { data, error } = await db
    .from("contextual_messages")
    .select(
      "id, scope_type, scope_id, sender_athlete_id, sender_user_id, trigger_type, trigger_ref_id, preset_key, body, context, parent_id, created_at, contextual_message_recipients(recipient_athlete_id, recipient_user_id), message_reactions(reaction_key, actor_user_id)",
    )
    .eq("scope_type", scopeType)
    .eq("scope_id", scopeId)
    .order("created_at", { ascending: false })
    .limit(limit);

  if (error) {
    return NextResponse.json(
      { error: "messages_unavailable" },
      { status: 500 },
    );
  }

  const rows = (data ?? []) as RawMessageRow[];
  const userIds: string[] = [];
  for (const row of rows) {
    if (row.sender_user_id) userIds.push(row.sender_user_id);
    for (const recipient of row.contextual_message_recipients ?? []) {
      if (recipient.recipient_user_id) userIds.push(recipient.recipient_user_id);
    }
  }
  const profiles = await loadProfileMap(db, userIds);

  const messages: ContextualMessage[] = rows.map((row) => {
    const sender = resolveAthleteInfo(
      row.sender_athlete_id,
      row.sender_user_id,
      profiles,
    );
    return {
      id: row.id,
      scopeType: row.scope_type,
      scopeId: row.scope_id,
      senderAthleteId: row.sender_athlete_id,
      senderName: sender.name,
      senderAvatarUrl: sender.avatarUrl,
      triggerType: row.trigger_type,
      triggerRefId: row.trigger_ref_id,
      presetKey: row.preset_key,
      body: row.body,
      context: row.context ?? {},
      recipients: (row.contextual_message_recipients ?? []).map((r) => {
        const info = resolveAthleteInfo(
          r.recipient_athlete_id,
          r.recipient_user_id,
          profiles,
        );
        return {
          athleteId: r.recipient_athlete_id,
          name: info.name,
          avatarUrl: info.avatarUrl,
        };
      }),
      reactions: aggregateMessageReactions(row.message_reactions ?? [], userId),
      parentId: row.parent_id ?? null,
      createdAt: row.created_at,
    };
  });

  return NextResponse.json({ messages });
}

function mapSendError(message: string): { status: number; error: string } {
  if (message.includes("already_sent")) {
    return { status: 409, error: "already_sent" };
  }
  if (message.includes("rate_limited")) {
    return { status: 429, error: "rate_limited" };
  }
  if (message.includes("receipt_not_found") || message.includes("parent_not_found")) {
    return {
      status: 404,
      error: message.includes("parent_not_found") ? "parent_not_found" : "receipt_not_found",
    };
  }
  const badRequestCodes = [
    "not_in_field",
    "not_in_scope",
    "scope_closed",
    "receipt_expired",
    "unavailable",
    "invalid_preset",
    "invalid_body",
    "invalid_request",
  ];
  const matched = badRequestCodes.find((code) => message.includes(code));
  if (matched) {
    return { status: 400, error: matched };
  }
  return { status: 500, error: "message_not_saved" };
}

export async function POST(request: Request) {
  const userId = await resolveRequestUserId(request);
  if (!userId) {
    return NextResponse.json(
      { error: "authentication_required" },
      { status: 401 },
    );
  }

  const body = (await request.json().catch(() => null)) as {
    overtakeReceiptId?: unknown;
    presetKey?: unknown;
    body?: unknown;
    recipientAthleteIds?: unknown;
    scopeType?: unknown;
    scopeId?: unknown;
    parentId?: unknown;
  } | null;

  const presetKey =
    typeof body?.presetKey === "string" ? body.presetKey.trim() : "";
  const isBroadcast =
    body?.overtakeReceiptId === undefined &&
    typeof body?.scopeType === "string" &&
    typeof body?.scopeId === "string";

  let rpcName: "send_scope_broadcast_message" | "send_contextual_message";
  let rpcArgs: Record<string, unknown>;
  let presetBody: string;

  if (isBroadcast) {
    const scopeType = body!.scopeType as MessageScopeType;
    const scopeId = (body!.scopeId as string).trim();
    if (!SUPPORTED_SCOPES.has(scopeType) || !UUID_RE.test(scopeId)) {
      return NextResponse.json({ error: "invalid_scope" }, { status: 400 });
    }
    const parentId =
      typeof body?.parentId === "string" && body.parentId.trim().length > 0
        ? body.parentId.trim()
        : null;
    if (parentId && !UUID_RE.test(parentId)) {
      return NextResponse.json({ error: "invalid_parent" }, { status: 400 });
    }

    let resolvedPresetKey: string | null = null;
    if (presetKey) {
      const preset = findMessagePreset(presetKey, "manual", scopeType);
      if (!preset) {
        return NextResponse.json({ error: "invalid_preset" }, { status: 400 });
      }
      resolvedPresetKey = preset.key;
      presetBody = preset.body;
    } else {
      const validated = validateFreeTextMessage(body?.body);
      if (!validated.ok) {
        return NextResponse.json({ error: validated.error }, { status: 400 });
      }
      presetBody = validated.body;
    }

    rpcName = "send_scope_broadcast_message";
    rpcArgs = {
      p_sender_user_id: userId,
      p_scope_type: scopeType,
      p_scope_id: scopeId,
      p_preset_key: resolvedPresetKey,
      p_body: presetBody,
      ...(parentId ? { p_parent_id: parentId } : {}),
    };
  } else {
    const overtakeReceiptId =
      typeof body?.overtakeReceiptId === "string"
        ? body.overtakeReceiptId.trim()
        : "";
    if (!UUID_RE.test(overtakeReceiptId)) {
      return NextResponse.json({ error: "invalid_receipt" }, { status: 400 });
    }
    const preset = findMessagePreset(presetKey, "overtake");
    if (!preset) {
      return NextResponse.json({ error: "invalid_preset" }, { status: 400 });
    }
    presetBody = preset.body;
    const recipientIds = Array.isArray(body?.recipientAthleteIds)
      ? body.recipientAthleteIds
          .filter((id): id is string => typeof id === "string" && id.trim().length > 0)
          .map((id) => id.trim())
      : null;
    rpcName = "send_contextual_message";
    rpcArgs = {
      p_sender_user_id: userId,
      p_overtake_receipt_id: overtakeReceiptId,
      p_preset_key: preset.key,
      p_body: preset.body,
      ...(recipientIds && recipientIds.length > 0
        ? { p_recipient_athlete_ids: recipientIds }
        : {}),
    };
  }

  let serviceDb: SupabaseClient;
  try {
    serviceDb = competitionAuthorityDatabase();
  } catch {
    return NextResponse.json(
      { error: "messaging_unavailable" },
      { status: 503 },
    );
  }

  const { data, error } = await serviceDb.rpc(rpcName, rpcArgs);
  if (error || !data) {
    const mapped = mapSendError(error?.message ?? "");
    return NextResponse.json({ error: mapped.error }, { status: mapped.status });
  }
  const result = data as RpcSendResult;

  const recipientUserIds = result.recipients
    .map((r) => r.userId)
    .filter((id): id is string => Boolean(id));
  const profiles = await loadProfileMap(serviceDb, [
    userId,
    ...recipientUserIds,
  ]).catch(() => new Map<string, ProfileInfo>());

  const sender = resolveAthleteInfo(
    result.message.senderAthleteId,
    result.message.senderUserId,
    profiles,
  );
  const message: ContextualMessage = {
    id: result.message.id,
    scopeType: result.message.scopeType,
    scopeId: result.message.scopeId,
    senderAthleteId: result.message.senderAthleteId,
    senderName: sender.name,
    senderAvatarUrl: sender.avatarUrl,
    triggerType: result.message.triggerType,
    triggerRefId: result.message.triggerRefId,
    presetKey: result.message.presetKey,
    body: result.message.body,
    context: result.message.context ?? {},
    recipients: result.recipients.map((r) => {
      const info = resolveAthleteInfo(r.athleteId, r.userId, profiles);
      return {
        athleteId: r.athleteId,
        name: info.name,
        avatarUrl: info.avatarUrl,
      };
    }),
    reactions: [],
    parentId: result.message.parentId ?? null,
    createdAt: result.message.createdAt,
  };

  // Best-effort reciprocal push delivery (never fails message creation).
  const pushTargets = isBroadcast
    ? (result.notifyUserIds ?? []).filter((id) => UUID_RE.test(id))
    : recipientUserIds;

  if (result.created && pushTargets.length > 0) {
    try {
      const senderCanReceive = await canUserReceiveLivePush(
        serviceDb,
        userId,
        "rival_moves",
      );
      if (senderCanReceive) {
        const senderTitleName =
          profiles.get(userId)?.name?.trim() || (isBroadcast ? "A crewmate" : "A rival");
        const title =
          result.message.scopeType === "crew"
            ? result.crewName?.trim()
              ? `${senderTitleName} in ${result.crewName.trim()}`
              : `${senderTitleName} posted to your crew`
            : `${senderTitleName} passed you`;
        const sport = result.message.context?.sport;
        const path =
          result.message.scopeType === "crew"
            ? "/(tabs)/field"
            : sport
              ? `/(tabs)/arena?sport=${encodeURIComponent(sport)}`
              : "/(tabs)/arena";
        await Promise.allSettled(
          pushTargets.map((recipientId) =>
            deliverNotificationToUser(
              serviceDb,
              recipientId,
              {
                category: "rival_moves",
                title,
                body: presetBody,
                path,
              },
              {
                requireLive: true,
                dedupeKey: `msg:${message.id}:${recipientId}`,
              },
            ),
          ),
        );
      }
    } catch {
      // Best-effort push must never fail a committed message.
    }
  }

  return NextResponse.json(
    { message },
    { status: result.created ? 201 : 200 },
  );
}
