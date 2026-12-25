import type { ContextualMessage } from "@fitness-battle/shared";
import { requestApi } from "./api";
import { mobileEnv } from "./env";

export async function fetchWeekFieldMessages(
  token: string | null,
  fieldId: string,
): Promise<ContextualMessage[]> {
  const query = new URLSearchParams({
    scopeType: "week_field",
    scopeId: fieldId,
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

export async function sendOvertakeMessage(
  token: string | null,
  input: { overtakeReceiptId: string; presetKey: string },
): Promise<ContextualMessage> {
  const res = await requestApi<{ message: ContextualMessage }>(
    mobileEnv.apiUrl,
    token,
    "/api/messages",
    { method: "POST", body: input },
  );
  return res.message;
}
