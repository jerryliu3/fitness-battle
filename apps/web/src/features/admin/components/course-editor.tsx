"use client";

import { useMemo, useState, type ReactNode } from "react";
import { createRaceCourse, MAX_COURSE_POINTS, polylineLengthMetres, type LngLat, type MapMatchMode, type RaceRouteMatchStatus } from "@fitness-battle/shared";
import { MAX_ADMIN_ROUTE_BYTES, ROUTE_ID, type AdminRaceRoute } from "@/lib/admin-route-input";
import { RouteMapPreview, formatWaveWhen, type emptyRouteDraft } from "@/features/you/admin-route-shared";
import { AppHeading, AppParagraph, AppText } from "@/ui/section";
import { AdminButton, AdminDetailPanel, AdminFormSection } from "./admin-primitives";
import "./course-editor.css";

export type CourseDraft = ReturnType<typeof emptyRouteDraft>;
export type CourseMatch = {
  status: RaceRouteMatchStatus;
  metrics?: AdminRaceRoute["match_metrics"];
  matched_geometry?: LngLat[] | null;
  active_geometry_source?: AdminRaceRoute["active_geometry_source"];
  matched_at?: string | null;
};

export function draftFingerprint(draft: CourseDraft, coordinates: string) {
  return JSON.stringify([draft.id, draft.name, draft.location, draft.is_active, coordinates]);
}

export function previewCourse(draft: CourseDraft | null, coordinates: string): { course?: ReturnType<typeof createRaceCourse>; error?: string } {
  if (!coordinates.trim()) return { error: "Import a GPX file to preview the course." };
  try {
    if (coordinates.length > MAX_ADMIN_ROUTE_BYTES) throw new Error("Use coordinates under 4 MB.");
    const points = JSON.parse(coordinates) as LngLat[];
    if (!Array.isArray(points) || points.length > MAX_COURSE_POINTS) throw new Error("Enter a valid route with at most 20,000 points.");
    return { course: createRaceCourse(draft?.name || "Preview", points) };
  } catch (error) { return { error: error instanceof Error ? error.message : "Enter valid coordinates." }; }
}

const QA_LABELS: Record<RaceRouteMatchStatus, string> = {
  pending: "Pending", matched: "Matched", flagged: "QA flagged", failed: "Match failed",
};

function MapPanel({ name, label, coordinates, distanceM }: { name: string; label: string; coordinates: LngLat[]; distanceM?: number }) {
  return <div className="course-editor-map">
    <div className="course-editor-map-heading">
      <AppText role="label">{label}</AppText>
      <AppText role="caption" secondary>{coordinates.length.toLocaleString()} points{typeof distanceM === "number" && Number.isFinite(distanceM) ? ` · ${(distanceM / 1000).toFixed(2)} km` : ""}</AppText>
    </div>
    <RouteMapPreview coordinates={coordinates} name={name} height={320} />
  </div>;
}

export function CourseEditor({ draft, coordinates, preview, match, mode, dirty, geometryDirty, busy, importedFile, feedback, onDraft, onCoordinates, onImport, onMode, onMatch, onActivate, onSave, onClose }: {
  draft: CourseDraft; coordinates: string; preview: ReturnType<typeof previewCourse>; match: CourseMatch | null;
  mode: MapMatchMode; dirty: boolean; geometryDirty: boolean; busy: boolean; importedFile: string | null; feedback: ReactNode;
  onDraft: (draft: CourseDraft) => void; onCoordinates: (value: string) => void; onImport: (file: File) => void;
  onMode: (mode: MapMatchMode) => void; onMatch: () => void; onActivate?: () => void; onSave: () => void; onClose: () => void;
}) {
  const [dragging, setDragging] = useState(false);
  const editing = draft.updated_at !== null;
  const matched = !geometryDirty && match?.matched_geometry && match.matched_geometry.length >= 2 ? match.matched_geometry : null;
  const matchedDistance = useMemo(() => matched ? polylineLengthMetres(matched) : undefined, [matched]);
  const canSave = Boolean(preview.course && ROUTE_ID.test(draft.id) && draft.name.trim() && draft.name.trim().length <= 120 && draft.location.trim().length <= 160);
  const [view, setView] = useState<"compare" | "raw" | "matched">("compare");

  return <AdminDetailPanel title={editing ? `Edit · ${draft.name || draft.id}` : "New route"}>
    <div className="course-editor-context">
      <AppText role="label" className={`course-editor-pill${draft.is_active ? " is-active" : ""}`}>{draft.is_active ? "In rotation" : "Inactive"}</AppText>
      {editing && <AppText role="caption" secondary>Last saved {formatWaveWhen(draft.updated_at!)}</AppText>}
    </div>
    <AppParagraph className="fb-copy">Catalog changes apply to future assignments. Started waves retain their frozen course geometry.</AppParagraph>
    <form className="course-editor-form" onSubmit={event => { event.preventDefault(); if (!busy && canSave && dirty) onSave(); }}>
      <div className="course-editor-grid">
        <div className="course-editor-geometry">
          <div className="course-editor-map-top">
            <AppHeading role="heading" level={3}>Course geometry</AppHeading>
            {matched && <div className="course-editor-map-switch" role="group" aria-label="Geometry view">
              <AdminButton aria-pressed={view === "compare"} onClick={() => setView("compare")}>Compare</AdminButton>
              <AdminButton aria-pressed={view === "raw"} onClick={() => setView("raw")}>Raw</AdminButton>
              <AdminButton aria-pressed={view === "matched"} onClick={() => setView("matched")}>Matched</AdminButton>
            </div>}
          </div>
          {preview.course ? <div className={`course-editor-maps${matched && view === "compare" ? " is-comparing" : ""}`}>
            {(!matched || view !== "matched") && <MapPanel label={geometryDirty ? "Draft raw path" : "Raw path"} name={`${draft.name || "Course"} · raw`} coordinates={preview.course.coordinates} distanceM={preview.course.length} />}
            {matched && view !== "raw" && <MapPanel label="Saved matched path" name={`${draft.name || "Course"} · matched`} coordinates={matched} distanceM={matchedDistance} />}
          </div> : <div className="course-editor-map-empty"><AppParagraph>{preview.error}</AppParagraph></div>}
          <div className="course-editor-qa">
            <AppHeading level={3} role="heading">Map matching</AppHeading>
            {!editing ? <AppParagraph>Save the course before running map matching.</AppParagraph> : <>
              <div className="course-editor-context">
                <AppText role="label" className={`course-editor-pill qa-${match?.status ?? "unknown"}`}>{match ? QA_LABELS[match.status] : "Not reported"}</AppText>
                {match?.active_geometry_source && !geometryDirty && <AppText role="caption">Active path: {match.active_geometry_source}</AppText>}
                {match?.matched_at && <AppText role="caption" secondary>Last matched {formatWaveWhen(match.matched_at)}</AppText>}
              </div>
              {geometryDirty ? <AppParagraph className="fb-copy">Save the new raw geometry before comparing or matching it. Previous QA describes the saved route.</AppParagraph> : <>
                {match?.metrics && <dl className="course-editor-metrics">
                  <div><dt>Output points</dt><dd>{match.metrics.output_points.toLocaleString()}</dd></div>
                  <div><dt>Unmatched</dt><dd>{(match.metrics.unmatched_ratio * 100).toFixed(1)}%</dd></div>
                  <div><dt>Distance change</dt><dd>{match.metrics.distance_delta_pct.toFixed(1)}%</dd></div>
                </dl>}
                {!!match?.metrics?.flag_reasons?.length && <div className="course-editor-flags"><AppText role="label">Quality flags</AppText><ul>{match.metrics.flag_reasons.map((reason, i) => <li key={i}>{reason}</li>)}</ul></div>}
              </>}
              <div className="course-editor-match-actions">
                <label className="fb-copy">Match mode
                  <select className="fb-input" value={mode} disabled={busy || dirty} onChange={event => onMode(event.target.value as MapMatchMode)}>
                    <option value="walk">walk</option><option value="hike">hike</option><option value="bicycle">bicycle</option><option value="road_bike">road_bike</option><option value="drive">drive</option>
                  </select>
                </label>
                <AdminButton disabled={busy || dirty} onClick={onMatch}>Snap to roads (Geoapify)</AdminButton>
                {matched && match?.status === "flagged" && onActivate && <AdminButton disabled={busy || dirty} onClick={onActivate}>Use matched geometry in compete</AdminButton>}
              </div>
              {dirty && !geometryDirty && <AppParagraph className="fb-copy">Save or discard edits before matching.</AppParagraph>}
            </>}
          </div>
        </div>
        <div className="course-editor-fields">
          <AdminFormSection title="GPX import">
            <label className={`course-editor-drop${dragging ? " is-dragging" : ""}`} onDragOver={event => { event.preventDefault(); if (!busy) setDragging(true); }} onDragLeave={() => setDragging(false)} onDrop={event => {
              event.preventDefault(); setDragging(false);
              const file = event.dataTransfer.files[0];
              if (!busy && file) onImport(file);
            }}>Import GPX
              <input type="file" accept=".gpx,application/gpx+xml" disabled={busy} onChange={event => {
                const file = event.target.files?.[0]; event.target.value = "";
                if (file) onImport(file);
              }} />
              <AppText role="caption" secondary>Drop a GPX file or choose one. One continuous track, up to 4 MB.</AppText>
            </label>
            {importedFile && <AppParagraph role="status">Imported: {importedFile}</AppParagraph>}
          </AdminFormSection>
          <AdminFormSection title="Course details">
            <label className="fb-copy">Route ID<input className="fb-input" value={draft.id} required pattern="[a-z0-9-]{3,80}" maxLength={80} disabled={busy || editing} onChange={event => onDraft({ ...draft, id: event.target.value })} /></label>
            <label className="fb-copy">Name<input className="fb-input" value={draft.name} required maxLength={120} disabled={busy} onChange={event => onDraft({ ...draft, name: event.target.value })} /></label>
            <label className="fb-copy">Location<input className="fb-input" value={draft.location} maxLength={160} disabled={busy} onChange={event => onDraft({ ...draft, location: event.target.value })} /></label>
            <label className="course-editor-rotation"><input type="checkbox" checked={draft.is_active} disabled={busy} onChange={event => onDraft({ ...draft, is_active: event.target.checked })} /> Active for new assignments</label>
          </AdminFormSection>
          <details className="course-editor-advanced">
            <summary>Advanced · raw coordinates</summary>
            <label className="fb-copy">Coordinates · longitude, latitude<textarea className="fb-input" rows={6} aria-invalid={Boolean(coordinates.trim() && preview.error)} value={coordinates} maxLength={MAX_ADMIN_ROUTE_BYTES} disabled={busy} placeholder="[[-73.97,40.76],[-73.96,40.77]]" onChange={event => onCoordinates(event.target.value)} /></label>
          </details>
        </div>
      </div>
      <div className="course-editor-footer">
        {feedback}
        <div className="course-editor-actions">
          <AppText role="caption" secondary>{dirty ? "Unsaved changes" : editing ? "All changes saved" : "No changes yet"}</AppText>
          <div><AdminButton disabled={busy} onClick={onClose}>Close</AdminButton>
          <AdminButton variant="primary" type="submit" disabled={busy || !canSave || !dirty}>{busy ? "Working…" : editing ? "Save changes" : "Add route"}</AdminButton></div>
        </div>
      </div>
    </form>
  </AdminDetailPanel>;
}
