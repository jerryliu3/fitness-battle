"use client";

import { useState } from "react";
import { competeNow, freshState, reduceCompete, rollClock, type CompeteState } from "@fitness-battle/shared";
import { AdminShell } from "@/features/you/admin-shell";
import { AdminButton, AdminConfirmDialog, AdminRequestFeedback, AdminTable } from "@/features/admin/components/admin-primitives";
import { formatWaveWhen, useAdminRouteApi } from "@/features/you/admin-route-shared";
import { AppParagraph, SectionHeader } from "@/ui/section";
import { WeekReveal } from "@/features/split/components/week-reveal";
import { useAuth } from "@/components/auth-context";

export default function SandboxPage() {
  const { user } = useAuth();
  return <AdminShell title="Sandbox"><Sandbox key={user?.id ?? ""} /></AdminShell>;
}

function Sandbox() {
  const [local, setLocal] = useState<CompeteState>(() => freshState());
  const [preview, setPreview] = useState(false);
  const [confirm, setConfirm] = useState<"copy" | "reset" | null>(null);
  const api = useAdminRouteApi();
  function change(action: Parameters<typeof reduceCompete>[1]) {
    setLocal(previous => reduceCompete(previous, action));
  }
  function copy() {
    void api.perform(async (signal, current) => {
      const data = await api.read("/api/admin/sandbox", signal);
      if (current()) { setLocal(structuredClone(data.state)); setPreview(false); api.setNote("Account copied into local sandbox."); }
    }, "read");
  }
  return <div style={{ display: "grid", gap: 16 }}>
    <AppParagraph role="status">Local sandbox only. Changes stay in this page's memory and are discarded when you leave. Copying your account reads a snapshot; nothing here saves to the database.</AppParagraph>
    <SectionHeader title="Simulation clock" />
    <AppParagraph>{formatWaveWhen(competeNow(local).toISOString())} ET · {local.activities.length} sessions · {local.enrollments.length} registrations · {local.periodResults.length} results</AppParagraph>
    <div className="focus-actions">
      <AdminButton disabled={api.busy} onClick={() => setConfirm("copy")}>Copy current account</AdminButton>
      <AdminButton disabled={api.busy} onClick={() => change({ type: "opt-in", sport: "running" })}>Join running</AdminButton>
      <AdminButton disabled={api.busy} onClick={() => change({ type: "log-manual", sport: "running", distanceM: 5000, movingSec: 1800, activityId: "lab-" + crypto.randomUUID() })}>Add 5 km session</AdminButton>
      <AdminButton disabled={api.busy} onClick={() => setLocal(previous => { const demoNow = new Date(competeNow(previous).getTime() + 86400000).toISOString(); return rollClock({ ...previous, demoNow }, new Date(demoNow)); })}>Advance 24 hours</AdminButton>
      <AdminButton disabled={api.busy} variant="primary" onClick={() => { change({ type: "debug-close-week" }); setPreview(true); }}>Close round & show results</AdminButton>
      <AdminButton disabled={api.busy || !local.periodResults.length} onClick={() => { setLocal(previous => ({ ...previous, periodResults: previous.periodResults.map(result => ({ ...result, acknowledgedAt: null })) })); setPreview(true); }}>Preview results again</AdminButton>
      <AdminButton disabled={api.busy} onClick={() => setConfirm("reset")}>Reset sandbox</AdminButton>
    </div>
    <AdminRequestFeedback busy={api.busy} receipt={api.receipt} notice={api.notice} />
    {preview && <WeekReveal state={local} ready preview onDismiss={revealIds => { change({ type: "acknowledge-reveal", revealIds }); setPreview(false); }} />}
    <SectionHeader title="Registrations" />
    {local.enrollments.length ? <AdminTable ariaLabel="Sandbox registrations"><thead><tr><th>Sport</th><th>Starts (ET)</th><th>Ends (ET)</th><th>Renewal</th></tr></thead><tbody>{local.enrollments.map(row => <tr key={row.sport}><td>{row.sport}</td><td>{formatWaveWhen(row.waveStart)}</td><td>{formatWaveWhen(row.weekEnd)}</td><td>{row.autoEnrollNext ? "Renews" : "Stops"}</td></tr>)}</tbody></AdminTable> : <AppParagraph>No registrations.</AppParagraph>}
    <SectionHeader title="Settled rounds" />
    {local.periodResults.length ? <AdminTable ariaLabel="Sandbox results"><thead><tr><th>Sport</th><th>Place</th><th>Recap</th></tr></thead><tbody>{local.periodResults.map((row, index) => <tr key={index}><td>{row.sport}</td><td>{row.place}</td><td>{row.acknowledgedAt ? "Seen" : "Unseen"}</td></tr>)}</tbody></AdminTable> : <AppParagraph>No settled rounds.</AppParagraph>}
    <details><summary>Advanced state</summary><pre style={{ overflow: "auto", maxHeight: 400 }}>{JSON.stringify({ enrollments: local.enrollments, results: local.periodResults }, null, 2)}</pre></details>
    {confirm && <AdminConfirmDialog open title={confirm === "copy" ? "Replace sandbox with your account?" : "Reset sandbox?"} description="Existing local simulation changes will be discarded. Database accounts are not changed." confirmLabel={confirm === "copy" ? "Copy account" : "Reset"} onCancel={() => setConfirm(null)} onConfirm={() => { const action = confirm; setConfirm(null); if (action === "copy") copy(); else { setLocal(freshState()); setPreview(false); } }} />}
  </div>;
}
