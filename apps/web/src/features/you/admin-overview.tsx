"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import type { SpecialEventEdition } from "@fitness-battle/shared";
import { waveLifecycle, type AdminWaveIndexEntry, type AdminWaveDetail } from "@/lib/admin-wave-overview";
import type { AdminRaceRouteSummary } from "@/lib/admin-route-input";
import { AdminButton, AdminRequestFeedback } from "@/features/admin/components/admin-primitives";
import { AppParagraph, SectionHeader } from "@/ui/section";
import { adminEventPhase } from "./admin-event-lifecycle";
import { formatWaveWhen, RouteMapPreview, useAdminRouteApi } from "./admin-route-shared";

export function AdminOverview() {
  const waves = useAdminRouteApi(), events = useAdminRouteApi(), detailApi = useAdminRouteApi();
  const [index, setIndex] = useState<{ entries: AdminWaveIndexEntry[]; limited: boolean } | null>(null);
  const [routes, setRoutes] = useState<AdminRaceRouteSummary[] | null>(null);
  const [editions, setEditions] = useState<SpecialEventEdition[] | null>(null);
  const [detail, setDetail] = useState<AdminWaveDetail | null>(null);
  const [asOf, setAsOf] = useState(() => Date.now());
  const current = index?.entries.find(row => row.kind === "wave" && waveLifecycle(row, asOf) === "current") ?? index?.entries.find(row => waveLifecycle(row, asOf) === "current");
  const upcoming = (index?.entries ?? []).filter(row => waveLifecycle(row, asOf) === "upcoming").sort((a,b) => Date.parse(a.startsAt) - Date.parse(b.startsAt)).slice(0, 3);
  const nextEvents = (editions ?? []).filter(e => e.published && !e.settledAt && Date.parse(e.startsAt) > asOf).sort((a,b) => Date.parse(a.startsAt) - Date.parse(b.startsAt)).slice(0, 3);
  const unsettled = (editions ?? []).filter(e => adminEventPhase(e, new Date(asOf)) === "Ended · awaiting settlement");
  const flags = (routes ?? []).filter(r => r.match_status === "failed");
  function load() {
    setAsOf(Date.now()); setIndex(null); setRoutes(null); setEditions(null); setDetail(null);
    void waves.perform(async (signal, valid) => {
      const data = await waves.read("/api/admin/routes?waveIndex=1", signal);
      if (valid()) { setIndex(data.waveIndex); setRoutes(data.routes); }
    }, "read");
    void events.perform(async (signal, valid) => {
      const data = await events.read("/api/admin/special-events", signal);
      if (valid()) setEditions(data.editions);
    }, "read");
  }
  useEffect(() => { load(); }, []);
  useEffect(() => {
    setDetail(null);
    if (!current) return;
    void detailApi.perform(async (signal, valid) => {
      const data = await detailApi.read("/api/admin/routes?waveDetail=" + encodeURIComponent(current.startsAt) + "&kind=" + current.kind, signal);
      if (!valid()) return;
      if (data.detail?.key !== current.key) throw new Error("The returned record does not match the selected wave.");
      setDetail(data.detail);
    }, "read");
  }, [current?.key, asOf]);
  const selected = detail?.key === current?.key ? detail : null;
  const course = selected?.eventVenues.find(v => v.eventKey === "running") ?? selected?.eventVenues[0] ?? selected?.legacy;
  const isEventVenue = course != null && selected?.eventVenues.some(venue => venue === course);
  const waveLink = (row: AdminWaveIndexEntry) => "/app/admin/waves?wave=" + encodeURIComponent(row.key);
  return <div style={{ display: "grid", gap: 20 }}>
    <div className="focus-actions"><AppParagraph>Snapshot as of {formatWaveWhen(new Date(asOf).toISOString())} ET</AppParagraph><AdminButton disabled={waves.busy || events.busy || detailApi.busy} onClick={load}>Refresh overview</AdminButton></div>
    <section style={{ display: "grid", gap: 10 }}>
      <SectionHeader title="Current competition" />
      <AdminRequestFeedback busy={waves.busy} receipt={waves.receipt} notice={waves.notice} />
      {index && (current ? <>
        <AppParagraph>{formatWaveWhen(current.startsAt)} – {formatWaveWhen(current.endsAt)} ET</AppParagraph>
        <AppParagraph>{current.kind === "wave" ? current.fieldCount + " recorded fields in latest current wave" : "Event week; no wave record"}{index.limited ? " · bounded index" : ""}</AppParagraph>
        <AdminRequestFeedback busy={detailApi.busy} receipt={detailApi.receipt} notice={detailApi.notice} />
        {selected && current.kind === "wave" && <AppParagraph>{new Set(selected.participants.flatMap(field => field.members.map(member => member.id))).size} distinct seated athletes in this wave</AppParagraph>}
        {selected && (course ? <><strong>{course.routeName}</strong><AppParagraph>{isEventVenue && "eventKey" in course ? String(course.eventKey) + " weekly venue" : "Legacy wave assignment"} · stored snapshot</AppParagraph>{course.coordinates ? <RouteMapPreview coordinates={course.coordinates} name={course.routeName} /> : <AppParagraph>Stored geometry unavailable.</AppParagraph>}</> : <AppParagraph>No stored course assignment for this record.</AppParagraph>)}
        <Link href={waveLink(current)}>Open current record</Link>
      </> : <AppParagraph>No current record in the loaded index.</AppParagraph>)}
      {routes && <AppParagraph>{routes.filter(r => r.is_active).length} active courses in loaded catalog · <Link href="/app/admin/routes">Course library</Link></AppParagraph>}
    </section>
    <section style={{ display: "grid", gap: 10 }}>
      <SectionHeader title="Coming next" />
      {index && (upcoming.length ? upcoming.map(row => <div key={row.key}><Link href={waveLink(row)}>{formatWaveWhen(row.startsAt)} ET</Link><AppParagraph>{row.kind === "week" ? "Event week" : "Wave"} · {row.eventVenueCount} stored weekly venues</AppParagraph></div>) : <AppParagraph>No upcoming records in loaded wave index.</AppParagraph>)}
      <AdminRequestFeedback busy={events.busy} receipt={events.receipt} notice={events.notice} />
      {editions && (nextEvents.length ? nextEvents.map(e => <div key={e.id}><Link href={"/app/admin/special-events#edition-" + e.id}>{e.title}</Link><AppParagraph>{formatWaveWhen(e.startsAt)} ET</AppParagraph></div>) : <AppParagraph>No upcoming published editions in loaded catalog.</AppParagraph>)}
    </section>
    <section style={{ display: "grid", gap: 10 }}>
      <SectionHeader title="Needs attention" />
      {routes && (flags.length ? flags.slice(0, 5).map(r => <div key={r.id}><Link href="/app/admin/routes">{r.name}</Link><AppParagraph>Route matching failed</AppParagraph></div>) : <AppParagraph>No failed match statuses in loaded catalog.</AppParagraph>)}
      {editions && (unsettled.length ? unsettled.slice(0, 5).map(e => <div key={e.id}><Link href={"/app/admin/special-events#edition-" + e.id}>{e.title}</Link><AppParagraph>Ended · awaiting settlement</AppParagraph></div>) : <AppParagraph>No ended, unsettled published editions in loaded catalog.</AppParagraph>)}
      {(!routes || !editions) && <AppParagraph>Some attention checks are unavailable until their source loads.</AppParagraph>}
      <AppParagraph>Scope: recent wave index, loaded route catalog and up to 100 event editions. Not a complete historical audit.</AppParagraph>
    </section>
    <Link href="/app/admin/legacy">Legacy Round lab</Link>
  </div>;
}
