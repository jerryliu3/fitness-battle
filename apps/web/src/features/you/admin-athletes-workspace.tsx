"use client";

import { useEffect, useState } from "react";
import type { CompeteState } from "@fitness-battle/shared";
import { ATHLETE_UUID, type AdminAthleteIdentity, type AdminAthleteField } from "@/lib/admin-athlete-directory";
import { AdminButton, AdminEmptyState, AdminRequestFeedback, AdminTable } from "@/features/admin/components/admin-primitives";
import { AppParagraph, SectionHeader } from "@/ui/section";
import { UserAvatar } from "@/ui/user-avatar";
import { useAuth } from "@/components/auth-context";
import { AdminScenarioControls } from "./admin-scenario-controls";
import { AdminAthleteSettlement } from "./admin-athlete-settlement";
import { formatWaveWhen, useAdminRouteApi } from "./admin-route-shared";

type AccountPreview = { name: string; updatedAt: string; enrollments: CompeteState["enrollments"]; results: CompeteState["periodResults"] };

export function AdminAthletesWorkspace() {
  const api = useAdminRouteApi();
  const { user } = useAuth();
  const [mutationBusy, setMutationBusy] = useState(false);
  const [query, setQuery] = useState("");
  const [submitted, setSubmitted] = useState("");
  const [page, setPage] = useState(0);
  const [rows, setRows] = useState<AdminAthleteIdentity[] | null>(null);
  const [more, setMore] = useState(false);
  const [selected, setSelected] = useState<AdminAthleteIdentity | null>(null);
  function search(value: string, nextPage: number) {
    if (mutationBusy) return;
    setRows(null); setMore(false); setSubmitted(value); setPage(nextPage); setSelected(null);
    void api.perform(async (signal, current) => {
      const data = await api.read("/api/admin/athletes?" + new URLSearchParams({ q: value, page: String(nextPage) }), signal);
      if (current()) { setRows(data.athletes); setMore(data.hasMore === true); }
    }, "read");
  }
  useEffect(() => { search("", 0); }, []);
  return <div className="admin-split" style={{ display: "grid", gap: 16, gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1fr)" }}>
    <section style={{ minWidth: 0, display: "grid", gap: 12, alignContent: "start" }}>
      <SectionHeader title="Athlete directory" />
      <form onSubmit={event => { event.preventDefault(); search(query.trim(), 0); }} className="focus-actions">
        <label className="fb-copy">Name or account ID<input className="fb-input" type="search" disabled={mutationBusy} maxLength={100} value={query} onChange={event => setQuery(event.target.value)} /></label>
        <button className="fb-btn" type="submit" disabled={mutationBusy}>Search</button>
        {ATHLETE_UUID.test(query.trim()) && <button type="button" className="fb-btn-line" disabled={mutationBusy || api.busy} onClick={() => setSelected({ id: query.trim(), displayName: null })}>Open account ID</button>}
      </form>
      <AdminRequestFeedback busy={api.busy} receipt={api.receipt} notice={api.notice} />
      {rows && (rows.length ? <AdminTable ariaLabel="Athletes"><thead><tr><th scope="col">Athlete</th><th scope="col">Account</th></tr></thead><tbody>{rows.map(row => <tr key={row.id}><td><AdminButton disabled={mutationBusy} aria-pressed={selected?.id === row.id} onClick={() => setSelected(row)}><UserAvatar name={row.displayName || "Athlete"} size={32} /> {row.displayName || "Unnamed athlete"}</AdminButton></td><td><code>{row.id.slice(0, 8)}…</code></td></tr>)}</tbody></AdminTable> : <AdminEmptyState title="No matching athletes" description="Try another name or an exact account ID." />)}
      <div className="focus-actions"><AdminButton disabled={mutationBusy || api.busy || page === 0} onClick={() => search(submitted, page - 1)}>Previous</AdminButton><span>Page {page + 1}</span><AdminButton disabled={mutationBusy || api.busy || !more} onClick={() => search(submitted, page + 1)}>Next</AdminButton></div>
    </section>
    {selected ? <AthleteDetail key={selected.id} identity={selected} owner={user?.id ?? ""} mutationBusy={mutationBusy} onBusy={setMutationBusy} /> : <AdminEmptyState title="Select an athlete" description="Enrollment, active fields and recent results appear here." />}
  </div>;
}

function AthleteDetail({ identity, owner, mutationBusy, onBusy }: { identity: AdminAthleteIdentity; owner: string; mutationBusy: boolean; onBusy: (busy: boolean) => void }) {
  const accountApi = useAdminRouteApi();
  const fieldApi = useAdminRouteApi();
  const [account, setAccount] = useState<AccountPreview | null>(null);
  const [fields, setFields] = useState<AdminAthleteField[] | null>(null);
  const [copyStatus, setCopyStatus] = useState("");
  function load() {
    setAccount(null); setFields(null);
    const target = encodeURIComponent(identity.id);
    void accountApi.perform(async (signal, current) => {
      const data = await accountApi.read("/api/admin/compete?target=" + target, signal);
      if (current()) setAccount(data);
    }, "read");
    void fieldApi.perform(async (signal, current) => {
      const data = await fieldApi.read("/api/admin/fields?target=" + target, signal);
      if (current()) setFields(data.fields.map((field: AdminAthleteField) => ({ id: field.id, name: field.name, sport: field.sport, wave_start: field.wave_start, week_end: field.week_end })));
    }, "read");
  }
  useEffect(() => { load(); }, []);
  return <section style={{ minWidth: 0, display: "grid", gap: 12, alignContent: "start" }}>
    <SectionHeader title={account?.name || identity.displayName || "Athlete account"} />
    <code style={{ overflowWrap: "anywhere" }}>{identity.id}</code>
    <div className="focus-actions"><AdminButton onClick={async () => { try { await navigator.clipboard.writeText(identity.id); setCopyStatus("Account ID copied."); } catch { setCopyStatus("Copy unavailable. Select the account ID above."); } }}>Copy account ID</AdminButton><AdminButton disabled={mutationBusy} onClick={load}>Refresh athlete</AdminButton></div>
    {copyStatus && <AppParagraph role="status">{copyStatus}</AppParagraph>}
    <AdminRequestFeedback busy={accountApi.busy} receipt={accountApi.receipt} notice={accountApi.notice} />
    {account && <><SectionHeader title="Enrollments" />{account.enrollments.length ? <AdminTable ariaLabel="Enrollments"><thead><tr><th scope="col">Sport</th><th scope="col">Wave (ET)</th><th scope="col">State</th></tr></thead><tbody>{account.enrollments.map((row, index) => <tr key={row.sport + row.waveStart + index}><td>{row.sport}</td><td>{formatWaveWhen(row.waveStart)}</td><td>{row.awaitingField ? "Awaiting field" : "Enrolled"}</td></tr>)}</tbody></AdminTable> : <AppParagraph>No enrollments recorded.</AppParagraph>}
      <SectionHeader title="Recent results" />{account.results.length ? <AdminTable ariaLabel="Recent results"><thead><tr><th scope="col">Sport</th><th scope="col">Result</th></tr></thead><tbody>{account.results.map((row, index) => <tr key={index}><td>{row.sport}</td><td><details><summary>Result details</summary><pre style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{JSON.stringify(row, null, 2)}</pre></details></td></tr>)}</tbody></AdminTable> : <AppParagraph>No results recorded.</AppParagraph>}</>}
    <SectionHeader title="Active fields" />
    <AdminRequestFeedback busy={fieldApi.busy} receipt={fieldApi.receipt} notice={fieldApi.notice} />
    {fields && (fields.length ? fields.map(field => <div key={field.id}><strong>{field.name}</strong><AppParagraph>{field.sport} · ends {formatWaveWhen(field.week_end)} ET</AppParagraph></div>) : <AppParagraph>No active fields.</AppParagraph>)}
    <AdminAthleteSettlement target={identity.id} name={account?.name || identity.displayName || identity.id} revision={account?.updatedAt ?? null} disabled={mutationBusy || accountApi.busy} onBusy={onBusy} onRefresh={load} />
    {owner && <AdminScenarioControls target={identity.id} owner={owner} onTargetChange={() => {}} contextual externalBusy={mutationBusy} onMutationBusy={onBusy} onCommitted={load} />}
  </section>;
}
