"use client";
import { useRef, useState } from "react";
import { AdminButton, AdminConfirmDialog, AdminRequestFeedback } from "@/features/admin/components/admin-primitives";
import { AppParagraph, SectionHeader } from "@/ui/section";
import { useAdminRouteApi } from "./admin-route-shared";

export function AdminAthleteSettlement({ target, name, revision, disabled, onBusy, onRefresh }: { target: string; name: string; revision: string | null; disabled: boolean; onBusy: (busy: boolean) => void; onRefresh: () => void }) {
  const api = useAdminRouteApi();
  const [action, setAction] = useState<"settle-due" | "close-round">("settle-due");
  const [reason, setReason] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [pending, setPending] = useState<{ target: string; updatedAt: string; action: typeof action; reason: string; confirmation: string; actionId: string } | null>(null);
  const used = useRef<string | null>(null);
  const previousRevision = useRef(revision);
  if (previousRevision.current !== revision) { previousRevision.current = revision; if (revision === null) used.current = null; }
  const valid = !disabled && !api.busy && !!revision && used.current !== revision && reason.trim().length >= 8 && reason.length <= 1000 && confirmation === "SETTLE " + target;
  function cancel() { setPending(null); onBusy(false); }
  function run() {
    if (!pending || api.busy || pending.target !== target || pending.updatedAt !== revision || used.current === revision) { cancel(); return; }
    const payload = pending;
    used.current = payload.updatedAt;
    setPending(null); setConfirmation(""); setReason("");
    void api.perform(async (signal, current) => {
      try {
        const result = await api.read("/api/admin/compete", signal, payload);
        if (!current()) return;
        if (result.persisted !== true || result.actionId !== payload.actionId) throw new Error("Commit not confirmed. Reload before retrying.");
        api.setReceipt("Saved. Audit ID: " + result.actionId);
      } finally { if (current()) onRefresh(); }
    }).finally(() => onBusy(false));
  }
  return <div style={{ display: "grid", gap: 8 }}>
    <SectionHeader title="Settlement" />
    <AppParagraph>Database account: {name} · {target}. Applies across eligible sports on this account, not the entire field.</AppParagraph>
    <label className="fb-copy">Operation<select className="fb-input" disabled={disabled || api.busy} value={action} onChange={e => { setAction(e.target.value as typeof action); setConfirmation(""); }}><option value="settle-due">Settle due rounds</option><option value="close-round">Close account round early</option></select></label>
    <label className="fb-copy">Reason<input className="fb-input" disabled={disabled || api.busy} maxLength={1000} value={reason} onChange={e => { setReason(e.target.value); setConfirmation(""); }} /></label>
    <label className="fb-copy">Type SETTLE {target}<input className="fb-input" disabled={disabled || api.busy} value={confirmation} onChange={e => setConfirmation(e.target.value)} /></label>
    <AdminButton disabled={!valid} onClick={() => { if (!valid || !revision) return; setPending({ target, updatedAt: revision, action, reason, confirmation, actionId: crypto.randomUUID() }); onBusy(true); }}>Review settlement</AdminButton>
    <AdminRequestFeedback busy={api.busy} receipt={api.receipt} notice={api.notice} />
    {pending && <AdminConfirmDialog open title={pending.action === "close-round" ? "Close account round early?" : "Settle due rounds?"} description={name + " · " + target + ". This changes stored competition results across eligible sports."} confirmLabel="Confirm settlement" onCancel={cancel} onConfirm={run} />}
  </div>;
}
