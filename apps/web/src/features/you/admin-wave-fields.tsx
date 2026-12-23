"use client";

import { useState, useEffect, useCallback } from "react";
import type { AdminWaveFieldParticipants } from "@/lib/admin-wave-participants";
import { AdminButton, AdminConfirmDialog, AdminEmptyState, AdminRequestFeedback, AdminTable } from "@/features/admin/components/admin-primitives";
import { AppHeading, AppParagraph, AppText } from "@/ui/section";
import { UserAvatar } from "@/ui/user-avatar";
import { formatWaveWhen, useAdminRouteApi } from "./admin-route-shared";

type Action = "close-field" | "restart-field";
type Preview = { id: string; updated_at: string; member_ids: string[]; wave_start: string; week_end: string };
export function AdminWaveFields({ fields, onChanged, onBusy }: { fields: AdminWaveFieldParticipants[]; onChanged: () => void; onBusy: (busy: boolean) => void }) {
  const [locked, setLocked] = useState(false);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState("");
  const reportBusy = useCallback((value: boolean) => { setLocked(value); onBusy(value); }, [onBusy]);
  const visible = fields.filter(field => [field.fieldName, field.sport, ...field.members.flatMap(member => [member.displayName, member.email ?? "", member.id])].some(value => value.toLowerCase().includes(query.trim().toLowerCase())));
  const field = visible.find(row => row.fieldId === selected) ?? visible[0];
  return <>
    <label className="fb-copy">Search fields or athletes
      <input className="fb-input" type="search" disabled={locked} value={query} onChange={event => setQuery(event.target.value)} />
    </label>
    {!visible.length ? <AdminEmptyState title="No matching fields" /> : <>
      {Array.from(new Set(visible.map(row => row.sport))).sort().map(sport => <div key={sport} className="waves-field">
        <AppHeading level={3} role="heading">{sport}</AppHeading>
        {visible.filter(row => row.sport === sport).map(row => <AdminButton key={row.fieldId} disabled={locked} aria-pressed={field?.fieldId === row.fieldId} onClick={() => setSelected(row.fieldId)}>{row.fieldName} · {row.members.length} athletes</AdminButton>)}
      </div>)}
      {field && <FieldDetail key={field.fieldId} field={field} query={query} onChanged={onChanged} onBusy={reportBusy} />}
    </>}
  </>;
}

function FieldDetail({ field, query, onChanged, onBusy }: { field: AdminWaveFieldParticipants; query: string; onChanged: () => void; onBusy: (busy: boolean) => void }) {
  const { busy, receipt, notice, perform, read, setNote, setReceipt } = useAdminRouteApi();
  const [preview, setPreview] = useState<Preview | null>(null);
  const [reason, setReason] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [action, setAction] = useState<Action | null>(null);
  useEffect(() => { onBusy(busy || action !== null); return () => onBusy(false); }, [busy, action, onBusy]);
  const target = field.members[0]?.id;
  const isEligible = () => preview !== null && Date.parse(preview.wave_start) < Date.now() && Date.parse(preview.week_end) > Date.now();
  const eligible = isEligible();
  function load() {
    setPreview(null); setReason(""); setConfirmation("");
    if (!target) return;
    void perform(async (signal, current) => {
      const data = await read("/api/admin/fields?target=" + encodeURIComponent(target), signal);
      const row = (data.fields as Preview[]).find(item => item.id === field.fieldId);
      if (!current()) return;
      if (!row || !row.member_ids.includes(target)) throw new Error("This field is not currently eligible for operations.");
      setPreview(row);
    }, "read");
  }
  function commit() {
    if (!action || !preview || !target || busy) return;
    if (!isEligible()) {
      setAction(null);
      setNote("Field is no longer eligible. Check eligibility again before operating.", "error");
      return;
    }
    if (reason.trim().length < 8 || confirmation !== "WAVE " + field.fieldId) { setAction(null); return; }
    const chosen = action;
    setAction(null);
    setPreview(null);
    void perform(async (signal, current) => {
      const actionId = crypto.randomUUID();
      const data = await read("/api/admin/fields", signal, { action: chosen, fieldId: field.fieldId, target, updatedAt: preview.updated_at, reason, confirmation, actionId });
      if (!current()) return;
      if (data.persisted !== true || data.actionId !== actionId) throw new Error("Field operation was not acknowledged.");
      setReceipt("Field operation saved. " + data.affectedAthletes + " athletes affected. Receipt: " + data.actionId);
      setReason(""); setConfirmation("");
    });
  }
  const needle = query.trim().toLowerCase();
  const members = field.members.filter(member => !needle || [field.fieldName, field.sport, member.displayName, member.email ?? "", member.id].some(value => value.toLowerCase().includes(needle)));
  return <div className="waves-field">
    <AppHeading level={3} role="heading">{field.fieldName}</AppHeading>
    <AppText role="caption" secondary>{field.sport} · {field.members.length} seated athletes</AppText>
    <AdminTable ariaLabel={"Athletes in " + field.fieldName}>
      <thead><tr><th scope="col">Athlete</th><th scope="col">Enrollment</th><th scope="col">Account</th></tr></thead>
      <tbody>{members.map(member => <tr key={member.id}><td><div className="waves-athlete"><UserAvatar name={member.displayName} size={32} /><AppText role="row">{member.displayName}</AppText></div></td><td>Seated</td><td>{member.email ?? "—"}<details><summary>Account ID</summary><code>{member.id}</code></details></td></tr>)}</tbody>
    </AdminTable>
    <AdminRequestFeedback busy={busy} receipt={receipt} notice={notice} />
    <AdminButton disabled={busy || !target} onClick={load}>Check field eligibility</AdminButton>
    {receipt && <AdminButton disabled={busy} onClick={onChanged}>Refresh wave</AdminButton>}
    {preview ? <div className="waves-assignment">
      <AppParagraph>Field ends {formatWaveWhen(preview.week_end)} ET. Operations affect all {preview.member_ids.length} field members, not just the displayed athlete. Close schedules renewing athletes for the next weekly wave; restart starts their replacement field now.</AppParagraph>
      <label className="fb-copy">Reason<input className="fb-input" maxLength={1000} value={reason} onChange={event => { setReason(event.target.value); setConfirmation(""); }} disabled={busy} /></label>
      <label className="fb-copy">Type WAVE {field.fieldId}<input className="fb-input" value={confirmation} onChange={event => setConfirmation(event.target.value)} disabled={busy} /></label>
      <AdminButton disabled={!eligible || busy || reason.trim().length < 8 || confirmation !== "WAVE " + field.fieldId} onClick={() => setAction("close-field")}>Close field</AdminButton>
      <AdminButton disabled={!eligible || busy || reason.trim().length < 8 || confirmation !== "WAVE " + field.fieldId} onClick={() => setAction("restart-field")}>Restart field</AdminButton>
    </div> : <AppParagraph>Check eligibility before operating on an active field.</AppParagraph>}
    {action && <AdminConfirmDialog open title={action === "close-field" ? "Close field?" : "Restart field?"} description={field.fieldName + " · " + field.sport + " · all " + preview?.member_ids.length + " field members. This settles the current field."} confirmLabel={action === "close-field" ? "Close field" : "Restart field"} onCancel={() => setAction(null)} onConfirm={commit} />}
  </div>;
}
