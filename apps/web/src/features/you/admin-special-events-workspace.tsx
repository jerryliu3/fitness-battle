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
import { easternInput, easternInstant, weeklyEventSchedule } from "./admin-event-schedule";
import { AdminEventRules } from "./admin-event-rules";

const TEXT_FIELDS = [
  ["title", "Title"],
  ["subtitle", "Subtitle"],
  ["slug", "Slug"],
  ["seriesKey", "Series key"],
] as const;

const SCHEDULE_FIELDS = [["registrationOpensAt", "Registration opens"], ["registrationClosesAt", "Registration closes"], ["startsAt", "Competition starts"], ["endsAt", "Competition ends"]] as const;
type ScheduleKey = typeof SCHEDULE_FIELDS[number][0];
const scheduleInputs = (draft: SaveSpecialEventEditionInput) => Object.fromEntries(SCHEDULE_FIELDS.map(([key]) => [key, easternInput(draft[key])])) as Record<ScheduleKey, string>;
const STEPS = ["Format", "Rules", "Schedule", "Review"] as const;

export function AdminSpecialEventsWorkspace() {
  const { busy, receipt, notice, setNote, setReceipt, perform, read } = useAdminRouteApi();
  const [tab, setTab] = useState<"editions" | "templates" | "editor">("editions");
  const [confirm, setConfirm] = useState<{ title: string; description: string; run: () => void } | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [editions, setEditions] = useState<SpecialEventEdition[]>([]);
  const [templates, setTemplates] = useState<SpecialEventTemplate[]>([]);
  const [draft, setDraft] = useState<SaveSpecialEventEditionInput>(() => newDraft());
  const [step, setStep] = useState(0);
  const [baseline, setBaseline] = useState(() => JSON.stringify(draft));
  const [schedule, setSchedule] = useState(() => scheduleInputs(draft));
  const [weeks, setWeeks] = useState(1);
  const [monday, setMonday] = useState(() => easternInput(draft.startsAt).slice(0, 10));
  const [advanced, setAdvanced] = useState(false);
  const [cadenceWeeks, setCadenceWeeks] = useState(1);
  const dirty = JSON.stringify(draft) !== baseline || JSON.stringify(schedule) !== JSON.stringify(scheduleInputs(draft)) || advanced || cadenceWeeks !== 1;
  useEffect(() => {
    if (!dirty || typeof window === "undefined" || typeof document === "undefined") return;
    const beforeUnload = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    const beforeLink = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = event.target instanceof Element ? event.target.closest("a[href]") : null;
      if (!(link instanceof HTMLAnchorElement) || link.hasAttribute("download") || (link.target && link.target !== "_self")) return;
      const target = new URL(link.href);
      if (target.origin !== window.location.origin || (target.pathname === window.location.pathname && target.search === window.location.search)) return;
      if (!window.confirm("Discard unsaved event changes and leave this page?")) {
        event.preventDefault();
        event.stopPropagation();
      }
    };
    window.addEventListener("beforeunload", beforeUnload);
    document.addEventListener("click", beforeLink, true);
    return () => {
      window.removeEventListener("beforeunload", beforeUnload);
      document.removeEventListener("click", beforeLink, true);
    };
  }, [dirty]);
  const [configText, setConfigText] = useState("");
  const [configError, setConfigError] = useState("");

  function resetDraft(next = newDraft()) {
    setCadenceWeeks(1);
    setDraft(next);
    setBaseline(JSON.stringify(next));
    setSchedule(scheduleInputs(next));
    setMonday(easternInput(next.startsAt).slice(0, 10));
    setWeeks(next.config.cadence.unit === "weekly" ? next.config.cadence.roundCount : 1);
    setStep(0);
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
  useEffect(() => { if (typeof window === "undefined") return; const hash = window.location.hash.slice(1); if (hash.startsWith("edition-")) document.getElementById(hash)?.scrollIntoView({ block: "center" }); }, [editions]);

  function save(payload: unknown, message: string, clear = false) {
    void perform(async (signal, current) => {
      await read("/api/admin/special-events", signal, payload);
      if (!current()) return;
      setReceipt(message);
      if (clear) { resetDraft(); setTab("editions"); }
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

  function scheduledDraft() {
    const changes = Object.fromEntries(SCHEDULE_FIELDS.map(([key]) => [key, schedule[key] === easternInput(draft[key]) ? draft[key] : easternInstant(schedule[key])]));
    return { ...draft, ...changes };
  }

  function saveDraft(overridePublished?: boolean) {
    const config = parseConfigJson();
    if (!config) return;
    let payload: SaveSpecialEventEditionInput;
    try { payload = validateSpecialEventEditionInput({ ...scheduledDraft(), config, published: overridePublished ?? draft.published }); }
    catch (error) { setConfigError(error instanceof Error ? error.message : "Invalid edition."); return; }
    const commit = () => save(payload, draft.id ? "Special event edition updated." : "Special event edition created.", true);
    if (payload.published) ask("Save published edition?", payload.title + " · " + formatWaveWhen(payload.startsAt) + " ET. This makes or updates the edition on Compete.", commit);
    else if (editions.find(e => e.id === draft.id)?.published) ask("Unpublish edition?", payload.title + " will no longer be published on Compete.", commit);
    else commit();
  }

  function saveAsTemplate() {
    const config = parseConfigJson();
    if (!config) return;
    const existing = templates.find((t) => t.seriesKey === draft.seriesKey);
    let nextStartAt: string;
    try { nextStartAt = scheduledDraft().startsAt; } catch (error) { setConfigError(error instanceof Error ? error.message : "Invalid schedule."); return; }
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
        nextStartAt,
      };
    try { validateSpecialEventTemplateInput(payload); }
    catch (error) { setConfigError(error instanceof Error ? error.message : "Invalid template."); return; }
    ask("Save active repeating template?", draft.title + " · every " + cadenceWeeks + " week(s). Eligible editions can be published automatically.", () => save(payload, existing ? "Repeating template updated." : "Repeating template saved."));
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
  function discardOr(run: () => void) { if (dirty) ask("Discard unsaved changes?", "Your unsaved event edits will be lost.", run); else run(); }
  function go(next: number) {
    if (advanced) { setConfigError("Apply or discard JSON before continuing."); return; }
    if (next > step && next >= 2) { try { validateSpecialEventConfig(draft.config); } catch (error) { setConfigError(error instanceof Error ? error.message : "Invalid rules."); return; } }
    if (next > step && next === 3) { try { validateSpecialEventEditionInput(scheduledDraft()); } catch (error) { setConfigError(error instanceof Error ? error.message : "Invalid edition."); return; } }
    setConfigError(""); setStep(next);
  }
  return (
    <div style={{ display: "grid", gap: 20 }}>
      <AdminRequestFeedback receipt={receipt} notice={notice} busy={busy} />
      <div role="group" aria-label="Event workspace" style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
        {(["editions", "templates", "editor"] as const).map(item => <AdminButton key={item} disabled={busy} aria-pressed={tab === item} onClick={() => item === tab ? undefined : item === "editor" ? setTab(item) : discardOr(() => { resetDraft(); setTab(item); })}>{item === "editions" ? "Editions" : item === "templates" ? "Recurring templates" : "Create / edit"}</AdminButton>)}
        <AdminButton disabled={busy} onClick={load}>Refresh catalog</AdminButton>
      </div>
      {tab === "editor" && <section className="fb-card" style={{ padding: 16, display: "grid", gap: 12 }}>
        <SectionHeader
          title={draft.id ? `Edit edition · ${draft.title}` : "Create special event edition"}
          action={draft.id ? <button type="button" className="fb-btn-line" disabled={busy} onClick={() => discardOr(() => resetDraft())}>New edition</button> : null}
        />
        <div role="group" aria-label="Editor steps" className="focus-actions">{STEPS.map((label, index) => <AdminButton key={label} disabled={busy} aria-pressed={step === index} onClick={() => go(index)}>{index + 1}. {label}</AdminButton>)}</div>
        {step === 0 && <><AppParagraph typographyRole="body">
          Full-week editions pre-register the week prior and lock Monday 6:00 AM ET. Pick a preset or configure the event rules.
        </AppParagraph>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
          {SPECIAL_EVENT_PRESETS.map((p) => (
            <button key={p.id} type="button" className="fb-btn-line" disabled={busy} onClick={() => discardOr(() => { const next = newDraft(p.id, draft.sport); resetDraft(next); setBaseline(""); setWeeks(p.weeks); setNote(`Loaded "${p.label}" preset.`); })}>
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
          {TEXT_FIELDS.map(([key, label]) => (
            <label key={key} className="fb-copy">
              {label}
              <input className="fb-input" value={draft[key]} disabled={busy} onChange={(e) => setDraft({ ...draft, [key]: e.target.value })} />
            </label>
          ))}
        </div>

        </>}
        {step === 1 && <>{advanced ? <>
          <label className="fb-copy">Advanced JSON<textarea className="fb-input" rows={12} style={{ width: "100%" }} value={configText} disabled={busy} onChange={e => { setConfigText(e.target.value); setConfigError(""); }} /></label>
          <div className="focus-actions"><AdminButton disabled={busy} onClick={applyAdvanced}>Apply JSON</AdminButton><AdminButton disabled={busy} onClick={() => { setAdvanced(false); setConfigError(""); }}>Discard JSON edits</AdminButton></div>
        </> : <>
          <AdminEventRules config={draft.config} disabled={busy} onChange={updateRules} />
          <AdminButton disabled={busy} onClick={() => { setConfigText(JSON.stringify(draft.config, null, 2)); setAdvanced(true); }}>Advanced JSON</AdminButton>
        </>}
        </>}
        {step === 2 && <>
          <AppParagraph>All dates and times are America/New_York (Eastern). Existing dates are preserved unless changed.</AppParagraph>
          <label className="fb-copy">Monday start date<input className="fb-input" type="date" value={monday} disabled={busy} onChange={e => setMonday(e.target.value)} /></label>
          <label className="fb-copy">Duration (weeks)<input className="fb-input" type="number" min={1} max={8} value={weeks} disabled={busy} onChange={e => setWeeks(Number(e.target.value))} /></label>
          <AdminButton disabled={busy} onClick={() => { try { const next = weeklyEventSchedule(monday, weeks); setSchedule(scheduleInputs({ ...draft, ...next })); setConfigError(""); } catch (error) { setConfigError(error instanceof Error ? error.message : "Invalid schedule."); } }}>Apply weekly schedule</AdminButton>
          {SCHEDULE_FIELDS.map(([key, label]) => <label key={key} className="fb-copy">{label}<input className="fb-input" type="datetime-local" value={schedule[key]} disabled={busy} onChange={e => setSchedule(previous => ({ ...previous, [key]: e.target.value }))} /></label>)}
        </>}
        {step === 3 && <>
          <SectionHeader title="Registration preview" />
          <div className="fb-card" style={{ padding: 16 }}><strong>{draft.title}</strong><AppParagraph>{draft.subtitle}</AppParagraph><AppParagraph>{specialEventFormatLabel(draft.config)} · {SPORTS.find(s => s.id === draft.sport)?.name ?? draft.sport}</AppParagraph>{SCHEDULE_FIELDS.map(([key,label]) => <AppParagraph key={key}>{label}: {schedule[key].replace("T", " ")} ET</AppParagraph>)}<AppParagraph>Read-only preview. Athlete eligibility and entry status depend on their account.</AppParagraph></div>
          <label className="fb-copy"><input type="checkbox" checked={draft.published} disabled={busy} onChange={e => setDraft({ ...draft, published: e.target.checked })} /> Published on Compete</label>
        </>}
        {configError && <p role="alert" className="fb-copy">{configError}</p>}

        {step < 3 && <AdminButton disabled={busy} onClick={() => go(step + 1)}>Continue</AdminButton>}
        {step === 3 && <div className="focus-actions" style={{ alignItems: "center", flexWrap: "wrap" }}>
          <button type="button" className="fb-btn" disabled={busy || advanced} onClick={() => saveDraft()}>{draft.id ? "Save changes" : "Save edition"}</button>
          {!draft.published ? <button type="button" className="fb-btn-line" disabled={busy} onClick={() => saveDraft(true)}>Save & publish</button> : null}
          <select aria-label="Repeat cadence weeks" className="fb-input" style={{ width: "auto" }} value={cadenceWeeks} disabled={busy} onChange={(e) => setCadenceWeeks(Number(e.target.value))}>
            {[1, 2, 3, 4, 5, 6, 7, 8].map((w) => <option key={w} value={w}>Every {w} wk{w > 1 ? "s" : ""}</option>)}
          </select>
          <button type="button" className="fb-btn-line" disabled={busy || advanced} onClick={saveAsTemplate}>Save as repeating template</button>
        </div>}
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
              <tr key={e.id} id={"edition-" + e.id}>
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
