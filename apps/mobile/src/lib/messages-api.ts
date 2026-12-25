import type {
  ContextualMessage,
  MessageReactionKey,
  MessageReactionSummary,
  MessageScopeType,
} from "@fitness-battle/shared";
import { requestApi } from "./api";
import { mobileEnv } from "./env";

export async function fetchScopeMessages(
  token: string | null,
  scopeType: Extract<MessageScopeType, "week_field" | "crew">,
  scopeId: string,
): Promise<ContextualMessage[]> {
  const query = new URLSearchParams({
    scopeType,
    scopeId,
    limit: "50",
  });
  const res = await requestApi<{ messages?: ContextualMessage[] }>(
    mobileEnv.apiUrl,
    token,
    `/api/messages?${query}`,
    { cacheMs: 15_000 },
  );
  return Array.isArray(res.messages) ? res.messages : [];
}

export async function fetchWeekFieldMessages(
  token: string | null,
  fieldId: string,
): Promise<ContextualMessage[]> {
  return fetchScopeMessages(token, "week_field", fieldId);
}

export async function sendOvertakeMessage(
  token: string | null,
  input: {
    overtakeReceiptId: string;
    presetKey: string;
    recipientAthleteIds?: string[];
  },
): Promise<ContextualMessage> {
  const res = await requestApi<{ message: ContextualMessage }>(
    mobileEnv.apiUrl,
    token,
    "/api/messages",
    { method: "POST", body: input },
  );
  return res.message;
}

export async function sendScopeBroadcastMessage(
  token: string | null,
  input: {
    scopeType: Extract<MessageScopeType, "week_field" | "crew">;
    scopeId: string;
    presetKey: string;
  },
): Promise<ContextualMessage> {
  const res = await requestApi<{ message: ContextualMessage }>(
    mobileEnv.apiUrl,
    token,
    "/api/messages",
    { method: "POST", body: input },
  );
  return res.message;
}

export async function toggleMessageReaction(
  token: string | null,
  messageId: string,
  reactionKey: MessageReactionKey,
): Promise<{ reacted: boolean; reactions: MessageReactionSummary[] }> {
  return requestApi<{ reacted: boolean; reactions: MessageReactionSummary[] }>(
    mobileEnv.apiUrl,
    token,
    `/api/messages/${encodeURIComponent(messageId)}/reactions`,
    { method: "POST", body: { reactionKey } },
  );
}
