import { useCallback } from "react";
import { partnerInviteError, usesPartnerInvite, type SpecialEventEdition } from "@fitness-battle/shared";
import { useAuth } from "../lib/auth";
import { requestApi } from "../lib/api";
import { apiReadScope, invalidateApiReads } from "../lib/api-read-cache";
import { mobileEnv } from "../lib/env";
import { useCachedApi } from "../lib/use-cached-api";

export function useSpecialEvents(enabled: boolean) {
  const { user, accessToken, offlineMode } = useAuth();
  const live = Boolean(enabled && user && !offlineMode && accessToken);
  const api = useCachedApi<{ editions: SpecialEventEdition[] }>(live ? "/api/special-events" : null);

  const reload = useCallback(async () => {
    await api.reload();
  }, [api.reload]);

  const refreshPartnerEntries = useCallback(async () => {
    if (accessToken) invalidateApiReads(apiReadScope(mobileEnv.apiUrl, accessToken));
    await reload();
  }, [accessToken, reload]);

  const register = useCallback(
    async (editionId: string, options?: { crewId?: string | null; groupValue?: string | null }) => {
      await requestApi(mobileEnv.apiUrl, accessToken, "/api/special-events", {
        body: {
          action: "register",
          editionId,
          crewId: options?.crewId ?? null,
          groupValue: options?.groupValue ?? null,
        },
      });
      await reload();
    },
    [accessToken, reload],
  );

  const editions = Array.isArray(api.data?.editions) ? api.data.editions : [];
  const cancel = useCallback(
    async (editionId: string) => {
      const edition = editions.find(item => item.id === editionId);
      if (edition && usesPartnerInvite(edition.config)) {
        const { supabase } = await import("../lib/supabase");
        const result = await supabase.rpc("weekly_team_partner_invite", { p_edition_id: editionId, p_action: "withdraw" });
        if (result.error) throw new Error(partnerInviteError(result.error.message));
        await refreshPartnerEntries();
        return;
      }
      await requestApi(mobileEnv.apiUrl, accessToken, "/api/special-events", {
        body: { action: "cancel", editionId },
      });
      await reload();
    },
    [accessToken, editions, refreshPartnerEntries, reload],
  );

  return {
    editions,
    busy: api.busy,
    error: api.error,
    reload,
    refreshPartnerEntries,
    register,
    cancel,
  };
}
