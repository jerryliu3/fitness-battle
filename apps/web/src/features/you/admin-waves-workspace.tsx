"use client";

import { useEffect, useState } from "react";
import { WEEKLY_COMPETE_EVENT_KEYS, type WeeklyCompeteEventKey } from "@fitness-battle/shared";
import { waveLifecycle, type WaveLifecycle, type AdminWaveIndexEntry, type AdminWaveDetail, type AdminStoredCourse } from "@/lib/admin-wave-overview";
import type { AdminWaveFieldParticipants } from "@/lib/admin-wave-participants";
import { AdminButton, AdminConfirmDialog, AdminDetailPanel, AdminEmptyState, AdminRequestFeedback, AdminTable } from "@/features/admin/components/admin-primitives";
import { AppHeading, AppParagraph, AppText, SectionHeader } from "@/ui/section";
import { UserAvatar } from "@/ui/user-avatar";
import { RouteMapPreview, formatWaveWhen, useAdminRouteApi } from "./admin-route-shared";
import "./admin-waves-workspace.css";

type Filter = "all" | WaveLifecycle;
const FILTERS: { value: Filter; label: string }[] = [
  { value: "all", label: "All" }, { value: "upcoming", label: "Upcoming" },
  { value: "current", label: "Current" }, { value: "past", label: "Past" },
];
const EVENT_NAMES: Record<WeeklyCompeteEventKey, string> = {
  running: "Running", cycling: "Cycling", walking: "Walking", strength: "Strength", sleep: "Sleep",
};

function preferredEntry(rows: AdminWaveIndexEntry[], now: number) {
  return rows.find(row => waveLifecycle(row, now) === "current")
    ?? [...rows].reverse().find(row => waveLifecycle(row, now) === "upcoming") ?? rows[0];
}

export function AdminWavesWorkspace() {
  const { busy, receipt, notice, setReceipt, setNote, perform, read } = useAdminRouteApi();
  const [rows, setRows] = useState<AdminWaveIndexEntry[] | null>(null);
  const [limited, setLimited] = useState(false);
  const [routes, setRoutes] = useState<{ id: string; name: string; is_active: boolean }[]>([]);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const [detail, setDetail] = useState<AdminWaveDetail | null>(null);
  const [overrideRouteId, setOverrideRouteId] = useState("");
  const [confirmation, setConfirmation] = useState<{ kind: "all" } | { kind: "wave"; row: AdminWaveIndexEntry } | null>(null);
  const [now, setNow] = useState(Date.now);
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 60_000); return () => clearInterval(timer); }, []);

  const selectedRow = rows?.find(row => row.key === selectedKey);
  const visible = (rows ?? []).filter(row => filter === "all" || waveLifecycle(row, now) === filter);
  const lifecycle = selectedRow ? waveLifecycle(selectedRow, now) : null;

  async function fetchDetail(row: AdminWaveIndexEntry, signal: AbortSignal, current: () => boolean) {
    setDetail(null);
    const data = await read(`/api/admin/routes?waveDetail=${encodeURIComponent(row.startsAt)}&kind=${row.kind}`, signal);
    if (current() && data.detail?.key === row.key) setDetail(data.detail as AdminWaveDetail);
  }

  function load(preferred = selectedKey) {
    void perform(async (signal, current) => {
      const data = await read("/api/admin/routes?waveIndex=1", signal);
      if (!current()) return;
      const entries = (data.waveIndex?.entries ?? []) as AdminWaveIndexEntry[];
      const filtered = entries.filter(row => filter === "all" || waveLifecycle(row) === filter);
      const row = filtered.find(row => row.key === preferred) ?? preferredEntry(filtered, Date.now());
      setRows(entries);
      setLimited(Boolean(data.waveIndex?.limited));
      setRoutes(data.routes ?? []);
      setSelectedKey(row?.key ?? null);
      setOverrideRouteId("");
      if (row) await fetchDetail(row, signal, current);
      else setDetail(null);
    }, "read");
  }

  useEffect(() => { load(); }, []);

  function select(row: AdminWaveIndexEntry | undefined) {
    if (busy) return;
    setSelectedKey(row?.key ?? null);
    setOverrideRouteId("");
    setDetail(null);
    if (row) void perform((signal, current) => fetchDetail(row, signal, current), "read");
  }

  function selectFilter(next: Filter) {
    if (busy) return;
    setFilter(next);
    const filtered = (rows ?? []).filter(row => next === "all" || waveLifecycle(row, now) === next);
    if (!filtered.some(row => row.key === selectedKey)) select(preferredEntry(filtered, now));
  }

  function assignWaveRoute() {
    if (!selectedRow || !selectedRow.legacyAssignment || !detail?.legacy || detail.key !== selectedRow.key || busy || !overrideRouteId || overrideRouteId === selectedRow.legacyAssignment.route_id) return;
    if (waveLifecycle(selectedRow) !== "upcoming") { setNote("This wave has started. Reload to see the latest state.", "error"); return; }
    void perform(async (signal, current) => {
      await read("/api/admin/routes/assign", signal, { waveStart: selectedRow.startsAt, routeId: overrideRouteId });
      if (!current()) return;
      setReceipt("Upcoming legacy wave assignment saved.");
      load(selectedRow.key);
    });
  }

  function refreshSnapshots() {
    if (!confirmation || busy) return;
    const selected = confirmation.kind === "wave" ? confirmation.row : null;
    setConfirmation(null);
    if (selected && waveLifecycle(selected) === "past") { setNote("Past weekly snapshots cannot be refreshed.", "error"); return; }
    void perform(async (signal, current) => {
      const { refreshed } = await read("/api/admin/routes/refresh-snapshots", signal, selected ? { waveStart: selected.startsAt } : {});
      if (!current()) return;
      const eventRows = Number(refreshed?.weekly_event_venues ?? 0);
      const waveRows = Number(refreshed?.weekly_race_routes ?? 0);
      setReceipt(`Refreshed ${eventRows} event venue(s) and ${waveRows} legacy wave snapshot(s). Past weeks unchanged.`);
      load();
    });
  }

  return <div className="waves-workspace">
    <AdminRequestFeedback receipt={receipt} notice={notice} busy={busy} />
    <div className="waves-toolbar">
      <AppParagraph className="fb-copy">Browse actual competition waves and weekly event venues. All dates use Eastern time.</AppParagraph>
      <div className="waves-toolbar-actions">
        <AdminButton disabled={busy} onClick={() => load()}>Refresh</AdminButton>
        <AdminButton disabled={busy} onClick={() => setConfirmation({ kind: "all" })}>Apply catalog maps to non-past weeks</AdminButton>
      </div>
    </div>
    {rows === null ? <AppParagraph role="status">{busy ? "Loading waves…" : "Waves unavailable. Refresh to try again."}</AppParagraph> :
      <div className="waves-layout">
        <section className="waves-index" aria-label="Competition waves">
          <AppHeading level={2} role="heading">Competition waves</AppHeading>
          <div className="waves-filters" role="group" aria-label="Wave lifecycle">
            {FILTERS.map(item => <button key={item.value} type="button" disabled={busy} aria-pressed={filter === item.value} onClick={() => selectFilter(item.value)} className="waves-filter">
              <AppText role="label">{item.label}</AppText><AppText role="caption" secondary>{item.value === "all" ? rows.length : rows.filter(row => waveLifecycle(row, now) === item.value).length}</AppText>
            </button>)}
          </div>
          {limited && <AppParagraph className="fb-copy">Showing recent records; older waves or fields may be outside the loaded range.</AppParagraph>}
          {visible.length ? <div className="waves-list">
            {visible.map(row => <button key={row.key} type="button" disabled={busy} aria-pressed={row.key === selectedKey} className="waves-list-item" onClick={() => select(row)}>
              <div className="waves-list-meta"><AppText role="label">{row.kind === "week" ? "Event week" : "Wave"}</AppText><WaveStatus status={waveLifecycle(row, now)} /></div>
              <AppText role="row">{formatWaveWhen(row.startsAt)}</AppText>
              <AppText role="caption" secondary>{row.kind === "wave" ? `${row.fieldCount} fields · ` : ""}{row.eventVenueCount} weekly venues{row.legacyAssignment ? " · legacy assignment" : ""}</AppText>
            </button>)}
          </div> : <AdminEmptyState title={rows.length ? `No ${filter} waves` : "No recorded waves"} description="Waves and venues appear as registration fields and course snapshots are stored." />}
        </section>
        {selectedRow ? <div className="waves-detail">
          <AdminDetailPanel title={selectedRow.kind === "week" ? "Weekly event venues" : `Wave · ${formatWaveWhen(selectedRow.startsAt)} ET`}>
            <div className="waves-detail-summary">
              <WaveStatus status={lifecycle!} />
              <AppText role="caption" secondary>Eastern week: {formatWaveWhen(selectedRow.periodStart)} – {formatWaveWhen(selectedRow.endsAt)} (exclusive)</AppText>
            </div>
            {selectedRow.kind === "wave" && lifecycle !== "past" && <div className="waves-scope-action">
              <AppParagraph className="fb-copy">Refresh stored geometry for this legacy wave and all existing event venues in its Eastern week. Route IDs and past weeks stay unchanged.</AppParagraph>
              <AdminButton disabled={busy} onClick={() => setConfirmation({ kind: "wave", row: selectedRow })}>Apply catalog maps to this wave and week</AdminButton>
            </div>}
            {!detail || detail.key !== selectedRow.key ? <AppParagraph role="status">{busy ? "Loading stored venues and participants…" : "Details unavailable. Refresh to try again."}</AppParagraph> : <>
              <div className="waves-section">
                <SectionHeader title="Weekly event venues" />
                <AppParagraph className="fb-copy">These snapshots are shared by event across the Eastern week, not tied to an individual daily wave.</AppParagraph>
                {detail.eventVenues.length ? <div className="waves-maps">
                  {[...detail.eventVenues].sort((a, b) => (WEEKLY_COMPETE_EVENT_KEYS as readonly string[]).indexOf(a.eventKey) - (WEEKLY_COMPETE_EVENT_KEYS as readonly string[]).indexOf(b.eventKey)).map(venue =>
                    <StoredCourse key={venue.eventKey} label={EVENT_NAMES[venue.eventKey as WeeklyCompeteEventKey] ?? venue.eventKey} course={venue} />)}
                </div> : <AdminEmptyState title="No stored event venues" description="No frozen event course has been recorded for this week. Catalog routes are not substituted here." />}
              </div>
              {selectedRow.kind === "wave" && <div className="waves-section">
                <SectionHeader title="Legacy wave assignment" />
                <AppParagraph className="fb-copy">This separate assignment does not override the per-event weekly venues above.</AppParagraph>
                {detail.legacy ? <StoredCourse label="Stored legacy wave snapshot" course={detail.legacy} /> :
                  <AdminEmptyState title="No stored legacy assignment" description="No legacy snapshot was recorded for this wave." />}
                {selectedRow.legacyAssignment && detail.legacy && <>
                  <AppText role="caption" secondary>{selectedRow.legacyAssignment.matchesRotation ? "Matches current legacy rotation" : "Differs from current legacy rotation"}{selectedRow.legacyAssignment.autoRouteId ? ` · rotation: ${selectedRow.legacyAssignment.autoRouteId}` : ""}</AppText>
                  {lifecycle === "upcoming" ? <div className="waves-assignment">
                    <label className="fb-copy">Override legacy route
                      <select aria-label="Override catalog route" className="fb-input" disabled={busy} value={overrideRouteId || selectedRow.legacyAssignment.route_id} onChange={event => setOverrideRouteId(event.target.value)}>
                        {routes.map(route => <option key={route.id} value={route.id}>{route.name} ({route.id}){route.is_active ? "" : " · inactive"}</option>)}
                      </select>
                    </label>
                    <AdminButton variant="primary" disabled={busy || !overrideRouteId || overrideRouteId === selectedRow.legacyAssignment.route_id} onClick={assignWaveRoute}>Save wave assignment</AdminButton>
                  </div> : <AppParagraph className="fb-copy">Route ID overrides are locked once the wave starts.</AppParagraph>}
                </>}
              </div>}
              {selectedRow.kind === "wave" && <div className="waves-section">
                <SectionHeader title="Seated athletes" />
                {detail.participants.length ? detail.participants.map(field => <FieldAthletesCard key={field.fieldId} field={field} />) : <AdminEmptyState title="No seated fields" description="No participant fields have been recorded for this wave." />}
              </div>}
            </>}
          </AdminDetailPanel>
        </div> : <AdminEmptyState title="Select a wave" description="Choose a wave or event week to inspect its stored courses." />}
      </div>}
    {confirmation && <AdminConfirmDialog open title="Refresh stored course geometry?" description={confirmation.kind === "all"
      ? "Apply current catalog geometry to every existing non-past event venue and legacy wave snapshot, including future weeks. This can change the map athletes see. Past weeks and route IDs are not changed."
      : `Apply catalog geometry to the selected legacy wave and every existing event venue for its Eastern week beginning ${formatWaveWhen(confirmation.row.periodStart)} ET. This can change the map athletes see. Past weeks and route IDs stay unchanged.`}
      confirmLabel="Refresh snapshots" onCancel={() => setConfirmation(null)} onConfirm={refreshSnapshots} />}
  </div>;
}

function WaveStatus({ status }: { status: WaveLifecycle }) {
  return <AppText role="caption" className={`wave-status is-${status}`}>{status === "current" ? "Current" : status === "upcoming" ? "Upcoming" : "Past"}</AppText>;
}

function StoredCourse({ label, course }: { label: string; course: AdminStoredCourse }) {
  return <article className="waves-map-card">
    <div><AppText role="label" secondary>{label}</AppText><AppHeading level={3} role="heading">{course.routeName}</AppHeading>
      {course.location && <AppText role="caption" secondary>{course.location}</AppText>}</div>
    {course.coordinates && course.coordinates.length >= 2 ?
      <RouteMapPreview coordinates={course.coordinates} name={`${course.routeName} · ${label} stored geometry`} height={280} /> :
      <AppParagraph className="fb-copy">Stored geometry unavailable. No catalog substitute is shown.</AppParagraph>}
    <div className="waves-map-meta">
      <AppText role="caption">{course.distanceM !== null ? `${(course.distanceM / 1000).toFixed(2)} km · ` : ""}Stored snapshot preview</AppText>
      <AppText role="caption" secondary>Recorded {formatWaveWhen(course.createdAt)} ET</AppText>
      <code className="fb-copy">{course.routeId}</code>
    </div>
  </article>;
}

function FieldAthletesCard({ field }: { field: AdminWaveFieldParticipants }) {
  return <div className="waves-field">
    <div className="waves-field-heading"><AppHeading level={3} role="heading">{field.fieldName}</AppHeading><AppText role="caption" secondary>{field.sport} · {field.members.length} athletes</AppText></div>
    <AdminTable ariaLabel={`Athletes in ${field.fieldName}`}>
      <thead><tr><th scope="col">Athlete</th><th scope="col">Account ID</th><th scope="col">Email</th></tr></thead>
      <tbody>{field.members.map(member => <tr key={member.id}>
        <td><div className="waves-athlete"><UserAvatar name={member.displayName} size={32} /><AppText role="row">{member.displayName}</AppText></div></td>
        <td><code className="fb-copy">{member.id}</code></td><td>{member.email ?? "—"}</td>
      </tr>)}</tbody>
    </AdminTable>
    <AppText role="caption" secondary>{field.fieldId}</AppText>
  </div>;
}
