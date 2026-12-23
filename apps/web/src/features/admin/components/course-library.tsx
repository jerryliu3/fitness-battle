"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { LngLat, RaceRouteGeometrySource, RaceRouteMatchStatus } from "@fitness-battle/shared";
import { RouteStaticPreview } from "@/components/routes/route-static-preview";
import type { RouteOverview } from "@/features/you/admin-route-shared";
import { AppHeading, AppParagraph, AppText } from "@/ui/section";
import { AdminButton, AdminEmptyState, AdminFilterBar, AdminTable } from "./admin-primitives";
import "./course-library.css";

type Course = RouteOverview["catalog"][number];
type RotationFilter = "all" | "active" | "inactive";
type QaFilter = "all" | RaceRouteMatchStatus | "unreported";
const PAGE_SIZE = 12;

const QA_LABELS: Record<RaceRouteMatchStatus | "unreported", string> = {
  matched: "Matched", flagged: "QA flagged", failed: "Match failed", pending: "Pending", unreported: "Not reported",
};

function qaStatus(route: Course) { return route.match_status ?? "unreported"; }

export function filterCourses(courses: Course[], search: string, rotation: RotationFilter, qa: QaFilter) {
  const terms = search.trim().toLowerCase().split(/\s+/).filter(Boolean);
  return courses.filter(route => {
    const searchable = [route.name, route.id, route.location].join(" ").toLowerCase();
    return terms.every(term => searchable.includes(term))
      && (rotation === "all" || route.inRotation === (rotation === "active"))
      && (qa === "all" || qaStatus(route) === qa);
  });
}

function CourseStatus({ route }: { route: Course }) {
  const qa = qaStatus(route);
  return <div className="course-status">
    <AppText role="caption" className={`course-pill ${route.inRotation ? "is-active" : ""}`}>{route.inRotation ? "In rotation" : "Inactive"}</AppText>
    <AppText role="caption" className={`course-pill qa-${qa}`}>{QA_LABELS[qa]}</AppText>
  </div>;
}

function CourseId({ id }: { id: string }) {
  const [feedback, setFeedback] = useState("");
  async function copy() {
    try {
      await navigator.clipboard.writeText(id);
      setFeedback("Copied");
    } catch { setFeedback("Select the ID to copy it"); }
  }
  return <div className="course-id">
    <code>{id}</code>
    <button type="button" className="course-copy" aria-label={`Copy route ID ${id}`} onClick={() => void copy()}>Copy</button>
    {feedback && <AppText role="caption" className="course-copy-feedback" aria-live="polite">{feedback}</AppText>}
  </div>;
}

type Preview = { coordinates: LngLat[]; source: RaceRouteGeometrySource; distanceM: number };

function CoursePreview({ id, name }: { id: string; name: string }) {
  const host = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!host.current || visible) return;
    if (typeof IntersectionObserver === "undefined") { setVisible(true); return; }
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) { observer.disconnect(); setVisible(true); }
    }, { rootMargin: "160px" });
    observer.observe(host.current);
    return () => observer.disconnect();
  }, [visible]);
  useEffect(() => {
    if (!visible) return;
    const controller = new AbortController();
    let current = true;
    const timeout = setTimeout(() => controller.abort(), 15_000);
    setFailed(false);
    void fetch(`/api/admin/routes?id=${encodeURIComponent(id)}&preview=1`, { signal: controller.signal, cache: "no-store" })
      .then(async response => {
        if (!response.ok) throw new Error("Preview unavailable");
        const data = await response.json() as { preview?: Preview };
        if (!data.preview || !Array.isArray(data.preview.coordinates) || data.preview.coordinates.length < 2) throw new Error("Preview unavailable");
        if (current) setPreview(data.preview);
      })
      .catch(() => { if (current) setFailed(true); })
      .finally(() => clearTimeout(timeout));
    return () => { current = false; clearTimeout(timeout); controller.abort(); };
  }, [id, visible, attempt]);

  return <div ref={host} className="course-preview">
    {preview ? <>
      <RouteStaticPreview coordinates={preview.coordinates} width={420} height={240} alt={`${name}, ${preview.source} route outline`} showPlayBadge={false} showMarkers />
      <div className="course-preview-caption"><AppText role="caption">{Number.isFinite(preview.distanceM) ? `${(preview.distanceM / 1000).toFixed(1)} km` : "Distance unavailable"}</AppText><AppText role="caption" secondary>{preview.source === "matched" ? "Matched path" : "Raw path"}</AppText></div>
    </> : <div className="course-preview-placeholder">
      <AppText role="caption" secondary>{failed ? "Route preview unavailable" : visible ? "Loading route…" : "Route preview"}</AppText>
      {failed && <AdminButton onClick={() => setAttempt(n => n + 1)}>Retry</AdminButton>}
    </div>}
  </div>;
}

export function CourseLibrary({ courses, selectedId, busy, onEdit }: {
  courses: Course[]; selectedId?: string; busy: boolean; onEdit: (id: string) => void;
}) {
  const [search, setSearch] = useState("");
  const [rotation, setRotation] = useState<RotationFilter>("all");
  const [qa, setQa] = useState<QaFilter>("all");
  const [view, setView] = useState<"gallery" | "table">("gallery");
  const [page, setPage] = useState(0);
  const filtered = useMemo(() => filterCourses(courses, search, rotation, qa), [courses, search, rotation, qa]);
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, pages - 1);
  const shown = filtered.slice(currentPage * PAGE_SIZE, (currentPage + 1) * PAGE_SIZE);
  function resetFilters() { setSearch(""); setRotation("all"); setQa("all"); setPage(0); }
  const activeCount = courses.filter(route => route.inRotation).length;
  return <div className="course-library">
    <div className="course-library-summary">
      <AppText role="body">{courses.length} {courses.length === 1 ? "course" : "courses"} · {activeCount} in rotation</AppText>
      <div className="course-view-switch" role="group" aria-label="Course view">
        <AdminButton aria-pressed={view === "gallery"} onClick={() => setView("gallery")}>Gallery</AdminButton>
        <AdminButton aria-pressed={view === "table"} onClick={() => setView("table")}>Table</AdminButton>
      </div>
    </div>
    <AdminFilterBar label="Course filters">
      <label className="course-search">Search courses
        <input type="search" className="fb-input" placeholder="Name, location or ID" value={search} onChange={event => { setSearch(event.target.value); setPage(0); }} />
      </label>
      <label>Rotation
        <select className="fb-input" value={rotation} onChange={event => { setRotation(event.target.value as RotationFilter); setPage(0); }}>
          <option value="all">All courses</option><option value="active">In rotation</option><option value="inactive">Inactive</option>
        </select>
      </label>
      <label>Map matching
        <select className="fb-input" value={qa} onChange={event => { setQa(event.target.value as QaFilter); setPage(0); }}>
          <option value="all">All statuses</option>{Object.entries(QA_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </label>
      {filtered.length > 0 && (search || rotation !== "all" || qa !== "all") && <AdminButton onClick={resetFilters}>Clear filters</AdminButton>}
    </AdminFilterBar>
    {!courses.length ? <AdminEmptyState title="No routes yet" description="Create a route to enable 3D course assignment." /> :
      !shown.length ? <AdminEmptyState title="No matching courses" description="Try a different search or filter." action={<AdminButton onClick={resetFilters}>Clear filters</AdminButton>} /> :
      view === "gallery" ? <div className="course-gallery">
        {shown.map(route => <article key={route.id} className="course-card" data-selected={selectedId === route.id}>
          <CoursePreview key={[route.id, route.updated_at, route.matched_at, route.active_geometry_source, route.match_status].join(":")} id={route.id} name={route.name} />
          <div className="course-card-body">
            <AppHeading level={3} role="heading">{route.name}</AppHeading>
            {route.location && <AppText role="support" secondary>{route.location}</AppText>}
            <CourseStatus route={route} />
            <CourseId id={route.id} />
            <div className="course-counts"><AppText role="caption" secondary>{route.frozenWeeks} frozen · {route.upcomingWeeks} upcoming</AppText></div>
            <AdminButton disabled={busy} aria-label={`Edit ${route.name}`} onClick={() => onEdit(route.id)}>Edit</AdminButton>
          </div>
        </article>)}
      </div> : <AdminTable ariaLabel="Route catalog">
        <thead><tr><th scope="col">Course</th><th scope="col">Rotation / QA</th><th scope="col">Frozen</th><th scope="col">Upcoming</th><th scope="col">Actions</th></tr></thead>
        <tbody>{shown.map(route => <tr key={route.id} data-selected={selectedId === route.id}>
          <td><AppText role="row">{route.name}</AppText>{route.location && <div><AppText role="caption" secondary>{route.location}</AppText></div>}<CourseId id={route.id} /></td>
          <td><CourseStatus route={route} /></td><td>{route.frozenWeeks}</td><td>{route.upcomingWeeks}</td>
          <td><AdminButton disabled={busy} aria-label={`Edit ${route.name}`} onClick={() => onEdit(route.id)}>Edit</AdminButton></td>
        </tr>)}</tbody>
      </AdminTable>}
    {filtered.length > 0 && <div className="course-pagination">
      <AppParagraph role="status">{currentPage * PAGE_SIZE + 1}–{Math.min((currentPage + 1) * PAGE_SIZE, filtered.length)} of {filtered.length} matching courses</AppParagraph>
      {pages > 1 && <div><AdminButton disabled={busy || currentPage === 0} onClick={() => setPage(currentPage - 1)}>Previous</AdminButton> <AdminButton disabled={busy || currentPage === pages - 1} onClick={() => setPage(currentPage + 1)}>Next</AdminButton></div>}
    </div>}
  </div>;
}
