import { useEffect, useState } from "react";
import { Share, TextInput, View } from "react-native";
import { PARTNER_INVITE_CODE, partnerInviteError, type PartnerInviteAction, type PartnerInviteStatus } from "@fitness-battle/shared";
import { FocusButton, useFocusStyles } from "../ui/focus";
import { AppText } from "../ui/section";

async function requestPartnerInvite(editionId: string, action: PartnerInviteAction, code: string | null = null) {
  const { supabase } = await import("../lib/supabase");
  const { data, error } = await supabase.rpc("weekly_team_partner_invite", {
    p_edition_id: editionId, p_action: action, p_code: code,
  });
  if (error) throw new Error(partnerInviteError(error.message));
  return data as PartnerInviteStatus;
}

export function WeeklyTeamPartnerInvite({ editionId, onChanged }: { editionId: string; onChanged?: () => void }) {
  const f = useFocusStyles();
  const [invite, setInvite] = useState<PartnerInviteStatus | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let mounted = true;
    void requestPartnerInvite(editionId, "status").then(result => {
      if (!mounted) return;
      setInvite(result);
      if (result.state === "confirmed") onChanged?.();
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
      const next = await requestPartnerInvite(editionId, action, action === "accept" ? code.trim() : null);
      setInvite(next);
      onChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update the partner invite.");
    } finally {
      setBusy(false);
    }
  }

  return <View style={{ gap: 8 }}>
    {error ? <AppText role="caption" accessibilityRole="alert">{error}</AppText> : null}
    {invite?.state === "confirmed" ? <AppText role="label">Team entry confirmed</AppText> : null}
    {invite?.code ? <>
      <AppText role="label">Action needed</AppText>
      <AppText role="body">Share this code. Your partner must accept before registration closes.</AppText>
      <AppText role="caption" selectable>{invite.code}</AppText>
      <FocusButton label="Share invite code" disabled={busy} onPress={() => { void Share.share({ message: invite.code! }).catch(() => setError("Could not share the code.")); }} />
      <FocusButton label="Cancel invite" secondary disabled={busy} onPress={() => void update("withdraw")} />
      <FocusButton label="Check invite status" secondary disabled={busy} onPress={() => void update("status")} />
    </> : null}
    {invite?.state === "none" ? <>
      <FocusButton label="Create partner invite" disabled={busy} onPress={() => void update("create")} />
      <TextInput style={f.input} value={code} onChangeText={setCode} autoCapitalize="none" autoCorrect={false} accessibilityLabel="Partner invite code" placeholder="Partner invite code" />
      <FocusButton label="Accept invite" secondary disabled={busy || !PARTNER_INVITE_CODE.test(code.trim())} onPress={() => void update("accept")} />
    </> : null}
    {!invite && !error ? <AppText role="caption">Loading partner invite…</AppText> : null}
  </View>;
}
