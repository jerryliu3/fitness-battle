import { useEffect, useState } from "react";
import type { CompeteState, ContextualMessage, SportId } from "@fitness-battle/shared";
import { useAuth } from "../lib/auth";
import { useCompeteStore } from "../lib/compete-store";
import { fetchWeekFieldMessages } from "../lib/messages-api";

export function useFieldMessages(
  state: CompeteState,
  sport: SportId,
  active: boolean,
): ContextualMessage[] {
  const { user, accessToken, offlineMode } = useAuth();
  const { debugActive } = useCompeteStore();
  const fieldId = state.enrollments.find((e) => e.sport === sport)?.fieldId ?? null;
  const [messages, setMessages] = useState<ContextualMessage[]>([]);

  useEffect(() => {
    if (!active || !fieldId || !user || offlineMode || debugActive || !accessToken) {
      setMessages([]);
      return;
    }
    let cancelled = false;
    void fetchWeekFieldMessages(accessToken, fieldId)
      .then((rows) => {
        if (!cancelled) setMessages(rows);
      })
      .catch(() => {
        if (!cancelled) setMessages([]);
      });
    return () => {
      cancelled = true;
    };
  }, [active, fieldId, user?.id, accessToken, offlineMode, debugActive]);

  return messages;
}
