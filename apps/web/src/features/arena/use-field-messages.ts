"use client";
import { useEffect, useState } from "react";
import type { CompeteState, ContextualMessage, SportId } from "@fitness-battle/shared";
import { useAuth } from "@/components/auth-context";
import { useCompete } from "@/components/compete-context";

export function useFieldMessages(
  state: CompeteState,
  sport: SportId,
  active: boolean,
): ContextualMessage[] {
  const { user, offlineMode } = useAuth();
  const { debugActive } = useCompete();
  const fieldId = state.enrollments.find((e) => e.sport === sport)?.fieldId ?? null;
  const [messages, setMessages] = useState<ContextualMessage[]>([]);

  useEffect(() => {
    if (!active || !fieldId || !user || offlineMode || debugActive) {
      setMessages([]);
      return;
    }
    const controller = new AbortController();
    let cancelled = false;
    const query = new URLSearchParams({
      scopeType: "week_field",
      scopeId: fieldId,
      limit: "50",
    });
    void fetch(`/api/messages?${query}`, {
      signal: controller.signal,
      cache: "no-store",
    })
      .then(async (res) => {
        if (!res.ok) return [];
        const data = (await res.json()) as { messages?: ContextualMessage[] };
        return Array.isArray(data.messages) ? data.messages : [];
      })
      .then((rows) => {
        if (!cancelled) setMessages(rows);
      })
      .catch(() => {
        if (!cancelled) setMessages([]);
      });
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [active, fieldId, user?.id, offlineMode, debugActive]);

  return messages;
}
