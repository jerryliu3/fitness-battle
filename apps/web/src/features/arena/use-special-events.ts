"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { partnerInviteError, usesPartnerInvite, type SpecialEventEdition } from "@fitness-battle/shared";
import { createClient } from "@/lib/supabase/client";
import { useAuth } from "@/components/auth-context";

export function useSpecialEvents(active: boolean) {
  const { user } = useAuth();
  const enabled = Boolean(user && user.mode === "supabase");
  const owner = enabled ? user?.id ?? "" : "";
  const [snapshot, setSnapshot] = useState<{ owner: string; editions: SpecialEventEdition[] } | null>(null);
  const editions = snapshot?.owner === owner ? snapshot.editions : [];
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const accountRef = useRef(owner);
  accountRef.current = owner;
  const sequence = useRef(0);

  const reload = useCallback(async () => {
    if (!owner) {
      setSnapshot(null);
      setError("");
      return;
    }
    const attempt = ++sequence.current;
    const isCurrent = () => accountRef.current === owner && sequence.current === attempt;
    setLoading(true);
    try {
      const response = await fetch("/api/special-events", { cache: "no-store", signal: AbortSignal.timeout(15000) });
      const data = await response.json().catch(() => ({}));
      if (!isCurrent()) return;
      if (!response.ok) {
        setError(typeof data.error === "string" ? data.error : "");
        return;
      }
      setSnapshot({ owner, editions: Array.isArray(data.editions) ? data.editions : [] });
      setError("");
    } catch {
      if (isCurrent()) setError("Could not load special events.");
    } finally {
      if (isCurrent()) setLoading(false);
    }
  }, [owner]);

  useEffect(() => {
    if (!owner) {
      setSnapshot(null);
      setError("");
      return;
    }
    if (active) void reload();
  }, [owner, active, reload]);

  const mutate = useCallback(
    async (payload: Record<string, unknown>) => {
      const response = await fetch("/api/special-events", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(15000),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(typeof data.error === "string" ? data.error : "Could not update special event registration.");
      }
      await reload();
      return data;
    },
    [reload],
  );

  const register = useCallback(
    (editionId: string, options?: { crewId?: string | null; groupValue?: string | null }) =>
      mutate({
        action: "register",
        editionId,
        crewId: options?.crewId ?? null,
        groupValue: options?.groupValue ?? null,
      }),
    [mutate],
  );

  const cancel = useCallback(
    async (editionId: string) => {
      const edition = editions.find(item => item.id === editionId);
      if (edition && usesPartnerInvite(edition.config)) {
        const result = await createClient().rpc("weekly_team_partner_invite", { p_edition_id: editionId, p_action: "withdraw" });
        if (result.error) throw new Error(partnerInviteError(result.error.message));
        await reload();
        return;
      }
      await mutate({ action: "cancel", editionId });
    },
    [editions, mutate, reload],
  );

  return { editions, loading, error, reload, register, cancel };
}
