"use client";

import { useEffect, useState } from "react";
import { PARTNER_INVITE_CODE, partnerInviteError, type PartnerInviteAction, type PartnerInviteStatus } from "@fitness-battle/shared";
import { createClient } from "@/lib/supabase/client";
import { AppText } from "@/ui/section";

export function WeeklyTeamPartnerInvite({ editionId, onChanged }: { editionId: string; onChanged?: () => void }) {
  const [invite, setInvite] = useState<PartnerInviteStatus | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let mounted = true;
    void Promise.resolve(createClient().rpc("weekly_team_partner_invite", { p_edition_id: editionId, p_action: "status" })).then(result => {
      if (!mounted) return;
      if (result.error) setError("Could not load the partner invite.");
      else {
        const status = result.data as PartnerInviteStatus;
        setInvite(status);
        if (status.state === "confirmed") onChanged?.();
      }
    }).catch(() => {
      if (mounted) setError("Could not load the partner invite.");
    });
    return () => { mounted = false; };
  }, [editionId, onChanged]);

  async function update(action: PartnerInviteAction) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const result = await createClient().rpc("weekly_team_partner_invite", { p_edition_id: editionId, p_action: action, p_code: action === "accept" ? code.trim() : null });
      if (result.error) throw new Error(partnerInviteError(result.error.message));
      const next = result.data as PartnerInviteStatus;
      setInvite(next);
      onChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update the partner invite.");
    } finally {
      setBusy(false);
    }
  }

  return <>
    {error ? <p role="alert">{error}</p> : null}
    {invite?.state === "confirmed" ? <AppText role="label">Team entry confirmed</AppText> : null}
    {invite?.code ? <>
      <AppText role="label">Action needed</AppText>
      <AppText>Share this code. Your partner must accept before registration closes.</AppText>
      <input aria-label="Your partner invite code" readOnly value={invite.code} onFocus={event => event.currentTarget.select()} />
      <button type="button" className="fb-btn" disabled={busy} onClick={() => { void navigator.clipboard?.writeText(invite.code!).catch(() => setError("Select the code to copy it.")); }}>Copy invite code</button>
      <button type="button" className="fb-btn-line" disabled={busy} onClick={() => void update("withdraw")}>Cancel invite</button>
      <button type="button" className="fb-btn-line" disabled={busy} onClick={() => void update("status")}>Check invite status</button>
    </> : null}
    {invite?.state === "none" ? <>
      <button type="button" className="fb-btn" disabled={busy} onClick={() => void update("create")}>Create partner invite</button>
      <input value={code} onChange={event => setCode(event.target.value)} autoCapitalize="none" autoComplete="off" aria-label="Partner invite code" placeholder="Partner invite code" />
      <button type="button" className="fb-btn-line" disabled={busy || !PARTNER_INVITE_CODE.test(code.trim())} onClick={() => void update("accept")}>Accept invite</button>
    </> : null}
    {!invite && !error ? <AppText role="caption">Loading partner invite…</AppText> : null}
  </>;
}
