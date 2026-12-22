"use client";

import { useEffect, useState } from "react";
import {
  SPECIAL_EVENT_PRESETS,
  SPORTS,
  buildSpecialEventPreset,
  specialEventFormatLabel,
  validateSpecialEventConfig,
  validateSpecialEventEditionInput,
  validateSpecialEventTemplateInput,
  type SaveSpecialEventEditionInput,
  type SpecialEventEdition,
  type SpecialEventPresetId,
  type SpecialEventTemplate,
  type SportId,
} from "@fitness-battle/shared";
import { AppParagraph, SectionHeader } from "@/ui/section";
import { AdminRequestFeedback, AdminConfirmDialog, AdminButton } from "@/features/admin/components/admin-primitives";
import { AdminTable, adminCell, formatWaveWhen, useAdminRouteApi } from "./admin-route-shared";

const newDraft = (preset: SpecialEventPresetId = "daily_survivor", sport: SportId = "running"): SaveSpecialEventEditionInput => ({
  id: null,
  ...buildSpecialEventPreset(preset, sport),
});

const toInput = (e: SpecialEventEdition, published = Boolean(e.published)): SaveSpecialEventEditionInput => ({
  id: e.id, slug: e.slug, seriesKey: e.seriesKey, sport: e.sport, title: e.title, subtitle: e.subtitle,
  config: e.config, registrationOpensAt: e.registrationOpensAt, registrationClosesAt: e.registrationClosesAt,
  startsAt: e.startsAt, endsAt: e.endsAt, published,
});

import { adminEventPhase, EVENT_PHASES } from "./admin-event-lifecycle";
import { AdminEventRules } from "./admin-event-rules";

const TEXT_FIELDS = [
  ["title", "Title"],
  ["subtitle", "Subtitle"],
  ["slug", "Slug"],
  ["seriesKey", "Series key"],
  ["registrationOpensAt", "Registration opens (ISO)"],
  ["registrationClosesAt", "Registration closes (ISO)"],
  ["startsAt", "Starts at (ISO, Mon 06:00 ET)"],
  ["endsAt", "Ends at (ISO, Mon 00:00 ET)"],
] as const;

export function AdminSpecialEventsWorkspace() {
  const { busy, receipt, notice, setNote, setReceipt, perform, read } = useAdminRouteApi();
  const [tab, setTab] = useState<"editions" | "templates" | "editor">("editions");
  const [confirm, setConfirm] = useState<{ title: string; description: string; run: () => void } | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [editions, setEditions] = useState<SpecialEventEdition[]>([]);
  const [templates, setTemplates] = useState<SpecialEventTemplate[]>([]);
  const [draft, setDraft] = useState<SaveSpecialEventEditionInput>(() => newDraft());
  const [advanced, setAdvanced] = useState(false);
  const [configText, setConfigText] = useState("");
  const [configError, setConfigError] = useState("");
  const [cadenceWeeks, setCadenceWeeks] = useState(1);

  function resetDraft(next = newDraft()) {
    setDraft(next);
    setConfigText(JSON.stringify(next.config, null, 2));
    setAdvanced(false);
    setConfigError("");
  }

  function load() {
    void perform(async (signal, current) => {
      const data = await read("/api/admin/special-events", signal);
      if (!current()) return;
      setEditions((data.editions ?? []) as SpecialEventEdition[]);
      setTemplates((data.templates ?? []) as SpecialEventTemplate[]);
      setLoaded(true);
    }, "read");
  }

  useEffect(() => { load(); }, []);

  function save(payload: unknown, message: string, clear = false) {
    void perform(async (signal, current) => {
      await read("/api/admin/special-events", signal, payload);
      if (!current()) return;
      setReceipt(message);
      if (clear) resetDraft();
      load();
    });
  }

  function parseConfigJson(): SaveSpecialEventEditionInput["config"] | null {
    try { return validateSpecialEventConfig(advanced ? JSON.parse(configText) : draft.config); }
    catch (error) { setConfigError(error instanceof Error ? error.message : "Invalid event rules."); return null; }
  }

  function updateRules(config: SaveSpecialEventEditionInput["config"]) {
    setDraft(previous => ({ ...previous, config }));
    setConfigText(JSON.stringify(config, null, 2));
    try { validateSpecialEventConfig(config); setConfigError(""); }
    catch (error) { setConfigError(error instanceof Error ? error.message : "Invalid event rules."); }
  }

  function applyAdvanced() {
    const config = parseConfigJson();
    if (!config) return;
    updateRules(config);
    setAdvanced(false);
  }

  function saveDraft(overridePublished?: boolean) {
    const config = parseConfigJson();
    if (!config) return;
    let payload: SaveSpecialEventEditionInput;
    try { payload = validateSpecialEventEditionInput({ ...draft, config, published: overridePublished ?? draft.published }); }
    catch (error) { setConfigError(error instanceof Error ? error.message : "Invalid edition."); return; }
    save(
      payload,
      draft.id ? "Special event edition updated." : "Special event edition created.",
      true,
    );
  }

  function saveAsTemplate() {
    const config = parseConfigJson();
    if (!config) return;
    const existing = templates.find((t) => t.seriesKey === draft.seriesKey);
    const payload = {
        kind: "template",
        id: existing?.id ?? null,
        seriesKey: draft.seriesKey,
        sport: draft.sport,
        title: draft.title,
        subtitle: draft.subtitle,
        config,
        cadenceWeeks,
        active: true,
        nextStartAt: draft.startsAt,
      };
    try { validateSpecialEventTemplateInput(payload); }
    catch (error) { setConfigError(error instanceof Error ? error.message : "Invalid template."); return; }
    save(payload,
      existing ? "Repeating template updated." : "Repeating template saved.",
    );
  }

  function patchAdmin(body: Record<string, unknown>, message: (data: Record<string, unknown>) => string) {
    void perform(async (signal, current) => {
      const data = await read("/api/admin/special-events", signal, body, "PATCH");
      if (!current()) return;
      setReceipt(message(data));
      load();
    });
  }

  const now = new Date();
  function ask(title: string, description: string, run: () => void) { setConfirm({ title, description, run }); }
  return (
    <div style={{ display: "grid", gap: 20 }}>
      <AdminRequestFeedback receipt={receipt} notice={notice} busy={busy} />
      <div role="group" aria-label="Event workspace" style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
        {(["editions", "templates", "editor"] as const).map(item => <AdminButton key={item} disabled={busy} aria-pressed={tab === item} onClick={() => setTab(item)}>{item === "editions" ? "Editions" : item === "templates" ? "Recurring templates" : "Create / edit"}</AdminButton>)}
        <AdminButton disabled={busy} onClick={load}>Refresh catalog</AdminButton>
      </div>
      {tab === "editor" && <section className="fb-card" style={{ padding: 16, display: "grid", gap: 12 }}>
        <SectionHeader
          title={draft.id ? `Edit edition · ${draft.title}` : "Create special event edition"}
          action={draft.id ? <button type="button" className="fb-btn-line" disabled={busy} onClick={() => resetDraft()}>New edition</button> : null}
        />
        <AppParagraph typographyRole="body">
          Full-week editions pre-register the week prior and lock Monday 6:00 AM ET. Pick a preset or configure the event rules.
        </AppParagraph>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
          {SPECIAL_EVENT_PRESETS.map((p) => (
            <button key={p.id} type="button" className="fb-btn-line" disabled={busy} onClick={() => { resetDraft(newDraft(p.id, draft.sport)); setNote(`Loaded "${p.label}" preset.`); }}>
              {p.label}
            </button>
          ))}
        </div>

        <div className="admin-split" style={{ display: "grid", gap: 12, gridTemplateColumns: "repeat(2, minmax(0, 1fr))" }}>
          <label className="fb-copy">
            Sport
            <select className="fb-input" value={draft.sport} disabled={busy} onChange={(e) => setDraft({ ...draft, sport: e.target.value as SportId })}>
              {SPORTS.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </label>
          <label className="fb-copy" style={{ display: "flex", alignItems: "center", gap: 8, paddingTop: 20 }}>
            <input type="checkbox" checked={draft.published} disabled={busy} onChange={(e) => setDraft({ ...draft, published: e.target.checked })} />
            Published on Compete tab
          </label>
          {TEXT_FIELDS.map(([key, label]) => (
            <label key={key} className="fb-copy">
              {label}
              <input className="fb-input" value={draft[key]} disabled={busy} onChange={(e) => setDraft({ ...draft, [key]: e.target.value })} />
            </label>
          ))}
        </div>

        {advanced ? <>
          <label className="fb-copy">Advanced JSON<textarea className="fb-input" rows={12} style={{ width: "100%" }} value={configText} disabled={busy} onChange={e => { setConfigText(e.target.value); setConfigError(""); }} /></label>
          <div className="focus-actions"><AdminButton disabled={busy} onClick={applyAdvanced}>Apply JSON</AdminButton><AdminButton disabled={busy} onClick={() => { setAdvanced(false); setConfigError(""); }}>Discard JSON edits</AdminButton></div>
        </> : <>
          <AdminEventRules config={draft.config} disabled={busy} onChange={updateRules} />
          <AdminButton disabled={busy} onClick={() => { setConfigText(JSON.stringify(draft.config, null, 2)); setAdvanced(true); }}>Advanced JSON</AdminButton>
        </>}
        {configError && <p role="alert" className="fb-copy">{configError}</p>}

        <div className="focus-actions" style={{ alignItems: "center", flexWrap: "wrap" }}>
          <button type="button" className="fb-btn" disabled={busy || advanced} onClick={() => saveDraft()}>{draft.id ? "Save changes" : "Save edition"}</button>
          {!draft.published ? <button type="button" className="fb-btn-line" disabled={busy} onClick={() => saveDraft(true)}>Save & publish</button> : null}
          <select aria-label="Repeat cadence weeks" className="fb-input" style={{ width: "auto" }} value={cadenceWeeks} disabled={busy} onChange={(e) => setCadenceWeeks(Number(e.target.value))}>
            {[1, 2, 3, 4].map((w) => <option key={w} value={w}>Every {w} wk{w > 1 ? "s" : ""}</option>)}
          </select>
          <button type="button" className="fb-btn-line" disabled={busy || advanced} onClick={saveAsTemplate}>Save as repeating template</button>
        </div>
      </section>}

      {tab === "editions" && <section className="fb-card" style={{ padding: 16, display: "grid", gap: 12 }}>
        <SectionHeader title="Event editions" action={<button type="button" className="fb-btn-line" disabled={busy} onClick={load}>Refresh</button>} />
        <AppParagraph>Showing up to 100 recent editions. Dates are Eastern time.</AppParagraph>
        {EVENT_PHASES.map(phase => { const group = editions.filter(e => adminEventPhase(e, now) === phase); return group.length ? <div key={phase}><SectionHeader title={`${phase} (${group.length})`} />
        <AdminTable ariaLabel={`${phase} event editions`}>
          <thead>
            <tr>
              <th style={adminCell}>Edition</th>
              <th style={adminCell}>Format / Sport</th>
              <th style={adminCell}>Schedule (ET)</th>
              <th style={adminCell}>Entrants</th>
              <th style={adminCell}>State</th>
              <th style={adminCell}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {group.map((e) => (
              <tr key={e.id}>
                <td style={adminCell}><strong>{e.title}</strong><br /><code className="fb-copy">{e.slug}</code></td>
                <td style={adminCell}>{specialEventFormatLabel(e.config)}<br />{e.sport}</td>
                <td style={adminCell}>Starts: {formatWaveWhen(e.startsAt)}<br />Ends: {formatWaveWhen(e.endsAt)}</td>
                <td style={adminCell}>{e.entrantCount}</td>
                <td style={adminCell}>{adminEventPhase(e, now)} · {e.finalizedAt ? "Finalized" : "Not finalized"}</td>
                <td style={adminCell}>
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                    <button type="button" className="fb-btn-line" disabled={busy} onClick={() => { resetDraft(toInput(e)); setNote(""); setTab("editor"); }}>Edit</button>
                    <button type="button" className="fb-btn-line" disabled={busy || Date.parse(e.startsAt) <= now.getTime()} onClick={() => ask(e.published ? "Unpublish edition?" : "Publish edition?", e.title + " · " + formatWaveWhen(e.startsAt) + " ET. Changes visibility on Compete.", () => save(toInput(e, !e.published), e.published ? "Edition unpublished." : "Edition published to Compete."))}>
                      {e.published ? "Unpublish" : "Publish"}
                    </button>
                    {!e.finalizedAt ? (
                      <button type="button" className="fb-btn-line" disabled={busy || !e.published || Date.parse(e.startsAt) > now.getTime()} onClick={() => ask("Finalize edition?", e.title + " · " + formatWaveWhen(e.startsAt) + " ET. Finalize event grouping.", () => patchAdmin({ editionId: e.id, action: "finalize" }, () => "Finalize request completed. Check refreshed state."))}>Finalize</button>
                    ) : !e.settledAt ? (
                      <button type="button" className="fb-btn-line" disabled={busy || !e.published || Date.parse(e.startsAt) > now.getTime()} onClick={() => ask("Settle round?", e.title + " · " + formatWaveWhen(e.startsAt) + " ET. Request settlement of the eligible round; server determines eligibility.", () => patchAdmin({ editionId: e.id, action: "settle_round" }, () => "Settlement request completed. Check refreshed state."))}>Settle round</button>
                    ) : null}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </AdminTable></div> : null; })}
        {!editions.length && <AppParagraph role="status">{loaded ? "No editions scheduled." : busy ? "Loading editions…" : "Editions unavailable."}</AppParagraph>}
      </section>}

      {tab === "templates" && <section className="fb-card" style={{ padding: 16, display: "grid", gap: 12 }}>
        <SectionHeader
          title="Repeating templates"
          action={
            <button
              type="button"
              className="fb-btn-line"
              disabled={busy}
              onClick={() => ask("Run template scheduler?", "Run all eligible active templates. This can create and publish editions, not just edit a template.", () => patchAdmin({ action: "materialize_templates" }, (d) => `Scheduler ran · ${Number(d.created ?? 0)} edition(s) created.`))}
            >
              Run scheduler
            </button>
          }
        />
        <AppParagraph typographyRole="body">
          Active templates automatically publish their next full-week edition when pre-registration opens (7 days prior).
        </AppParagraph>
        <AdminTable ariaLabel="Special event templates">
          <thead>
            <tr>
              <th style={adminCell}>Series</th>
              <th style={adminCell}>Format / Sport</th>
              <th style={adminCell}>Cadence / Next start (ET)</th>
              <th style={adminCell}>State</th>
              <th style={adminCell}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {templates.length ? templates.map((t) => (
              <tr key={t.id}>
                <td style={adminCell}><strong>{t.title}</strong><br /><code className="fb-copy">{t.seriesKey}</code></td>
                <td style={adminCell}>{specialEventFormatLabel(t.config)}<br />{t.sport}</td>
                <td style={adminCell}>Every {t.cadenceWeeks} wk{t.cadenceWeeks > 1 ? "s" : ""}<br />{formatWaveWhen(t.nextStartAt)}</td>
                <td style={adminCell}>{t.active ? "Active" : "Paused"}</td>
                <td style={adminCell}>
                  <button
                    type="button"
                    className="fb-btn-line"
                    disabled={busy}
                    onClick={() => ask(t.active ? "Pause template?" : "Resume template?", t.title + " · " + t.seriesKey, () => save({ kind: "template", ...t, active: !t.active }, t.active ? "Template paused." : "Template resumed."))}
                  >
                    {t.active ? "Pause" : "Resume"}
                  </button>
                </td>
              </tr>
            )) : <tr><td colSpan={5} style={adminCell}>{loaded ? "No repeating templates yet." : busy ? "Loading templates…" : "Templates unavailable. Refresh to try again."}</td></tr>}
          </tbody>
        </AdminTable>
      </section>}
      {confirm && <AdminConfirmDialog open title={confirm.title} description={confirm.description} confirmLabel="Confirm" onCancel={() => setConfirm(null)} onConfirm={() => { if (busy) return; const run = confirm.run; setConfirm(null); run(); }} />}
    </div>
  );
}
