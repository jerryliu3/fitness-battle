"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  ONBOARDING_OVERTAKE_SURFACE_ID,
  type MapMatchMode,
} from "@fitness-battle/shared";
import type { AdminRaceRoute } from "@/lib/admin-route-input";
import { MAX_ADMIN_ROUTE_BYTES, parseAdminRouteGpx } from "@/lib/admin-route-input";
import { AdminButton, AdminConfirmDialog, AdminFilterBar, AdminRequestFeedback } from "@/features/admin/components/admin-primitives";
import { CourseEditor, draftFingerprint, previewCourse, type CourseMatch } from "@/features/admin/components/course-editor";
import { CourseLibrary } from "@/features/admin/components/course-library";
import { AppParagraph, AppText, SectionHeader } from "@/ui/section";
import {
  AdminTable,
  adminCell,
  emptyRouteDraft,
  onboardingSurfaceRouteId,
  saveRouteDraft,
  type RouteOverview,
  useAdminRouteApi,
} from "./admin-route-shared";

type Draft = ReturnType<typeof emptyRouteDraft>;

export function AdminRoutesWorkspace() {
  const { busy, receipt, notice, setNote, setReceipt, perform, read } = useAdminRouteApi();
  const [routes, setRoutes] = useState<RouteOverview["catalog"]>([]);
  const [overview, setOverview] = useState<RouteOverview | null>(null);
  const [assignOnboardingRouteId, setAssignOnboardingRouteId] = useState("");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [coordinates, setCoordinates] = useState("");
  const [editorOpen, setEditorOpen] = useState(false);
  const editorRef = useRef<HTMLDivElement>(null);
  const [editorFocusKey, setEditorFocusKey] = useState(0);
  useEffect(() => {
    if (editorOpen && editorFocusKey) {
      editorRef.current?.focus({ preventScroll: true });
      editorRef.current?.scrollIntoView({ block: "start" });
    }
  }, [editorFocusKey, editorOpen]);
  const [activation, setActivation] = useState<string | null>(null);
  const [bulkConfirmation, setBulkConfirmation] = useState<{ count: number; mode: MapMatchMode } | null>(null);
  const [matchMode, setMatchMode] = useState<MapMatchMode>("walk");
  const [matchMeta, setMatchMeta] = useState<CourseMatch | null>(null);
  const [baseline, setBaseline] = useState<{ fingerprint: string; coordinates: string } | null>(null);
  const [importedFile, setImportedFile] = useState<string | null>(null);
  const [discardAction, setDiscardAction] = useState<(() => void) | null>(null);
  const dirty = Boolean(draft && baseline && draftFingerprint(draft, coordinates) !== baseline.fingerprint);
  const geometryDirty = Boolean(baseline && coordinates !== baseline.coordinates);
  const coordPreview = useMemo(() => previewCourse(draft, coordinates), [coordinates, draft]);

  // Avoid dropping a draft on an ordinary link navigation or page reload.
  useEffect(() => {
    if (!dirty || typeof window === "undefined" || typeof document === "undefined") return;
    const beforeUnload = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    const beforeLink = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = event.target instanceof Element ? event.target.closest("a[href]") : null;
      if (!(link instanceof HTMLAnchorElement) || link.hasAttribute("download") || (link.target && link.target !== "_self")) return;
      const target = new URL(link.href);
      if (target.origin !== window.location.origin || (target.pathname === window.location.pathname && target.search === window.location.search)) return;
      if (!window.confirm("Discard unsaved course changes and leave this page?")) {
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

  function guardDraft(action: () => void) {
    if (busy) return;
    if (dirty) setDiscardAction(() => action);
    else action();
  }

  function installDraft(next: Draft, text: string) {
    setDraft(next);
    setCoordinates(text);
    setBaseline({ fingerprint: draftFingerprint(next, text), coordinates: text });
    setImportedFile(null);
  }

  function closeEditor() {
    setEditorOpen(false);
    setDraft(null);
    setBaseline(null);
    setMatchMeta(null);
    setImportedFile(null);
    setNote("");
  }

  function importGpx(file: File) {
    if (busy) return;
    void perform(async (_signal, current) => {
      if (file.size > MAX_ADMIN_ROUTE_BYTES) throw new Error("Use a GPX under 4 MB.");
      const points = parseAdminRouteGpx(await file.text());
      if (current()) {
        setCoordinates(JSON.stringify(points));
        setImportedFile(file.name || "GPX imported");
        setNote("GPX loaded. Review the map and save.");
      }
    });
  }

  function loadCatalog(refreshEditorId?: string) {
    void perform(async (signal, current) => {
      const data = await read("/api/admin/routes", signal);
      if (!current()) return;
      setRoutes(data.overview?.catalog ?? data.routes ?? []);
      setOverview(data.overview ?? null);
      if (refreshEditorId) await fetchEditor(refreshEditorId, signal, current);
    }, "read");
  }

  useEffect(() => { loadCatalog(); }, []);

  function beginNewRoute() {
    installDraft(emptyRouteDraft(), "");
    setMatchMeta(null);
    setEditorOpen(true);
    setEditorFocusKey(key => key + 1);
    setNote("");
  }

  async function fetchEditor(id: string, signal: AbortSignal, current: () => boolean) {
    const { route } = await read(`/api/admin/routes?id=${encodeURIComponent(id)}`, signal);
    if (!current()) return;
    const { coordinates: points, ...metadata } = route as AdminRaceRoute;
    installDraft(metadata, JSON.stringify(points));
    setMatchMeta({
      status: metadata.match_status ?? "pending",
      metrics: metadata.match_metrics ?? undefined,
      matched_geometry: metadata.matched_geometry ?? null,
      active_geometry_source: metadata.active_geometry_source ?? "raw",
      matched_at: metadata.matched_at ?? null,
    });
    if (metadata.match_mode && ["walk", "hike", "bicycle", "road_bike", "drive"].includes(metadata.match_mode)) {
      setMatchMode(metadata.match_mode as MapMatchMode);
    }
    setEditorOpen(true);
  }

  function beginEditRoute(id: string) {
    if (!id || busy) return;
    void perform(async (signal, current) => {
      await fetchEditor(id, signal, current);
      if (current()) setEditorFocusKey(key => key + 1);
    }, "read");
  }

  function assignOnboardingSurface() {
    const routeId = assignOnboardingRouteId || onboardingSurfaceRouteId(overview?.surfaces ?? []);
    if (!routeId.trim() || busy) return;
    void perform(async (signal, current) => {
      await read("/api/admin/routes/surface", signal, { surfaceId: ONBOARDING_OVERTAKE_SURFACE_ID, routeId: routeId.trim() });
      if (!current()) return;
      setReceipt("Onboarding overtake surface updated.");
      loadCatalog();
    });
  }

  function save() {
    if (!draft || busy || !dirty) return;
    void perform(async (signal, current) => {
      const route = await saveRouteDraft(read, draft, coordinates, signal);
      if (!current()) return;
      const { coordinates: points, ...metadata } = route as AdminRaceRoute;
      installDraft(metadata, JSON.stringify(points));
      setMatchMeta({
        status: metadata.match_status ?? "pending",
        metrics: metadata.match_metrics ?? undefined,
        matched_geometry: metadata.matched_geometry ?? null,
        active_geometry_source: metadata.active_geometry_source ?? "raw",
        matched_at: metadata.matched_at ?? null,
      });
      setReceipt(draft.updated_at ? "Route saved." : "Route added to the catalog.");
      loadCatalog();
    });
  }

  function runBulkMapMatch() {
    if (busy || dirty) return;
    const activeCount = routes.filter((route) => route.inRotation).length;
    if (!activeCount) {
      setNote("No active routes in the catalog.");
      return;
    }
    setBulkConfirmation({ count: activeCount, mode: matchMode });
  }

  function confirmBulkMapMatch() {
    if (!bulkConfirmation || busy || dirty) return;
    const { mode } = bulkConfirmation;
    setBulkConfirmation(null);
    void perform(async (signal, current) => {
      const { reports } = await read("/api/admin/routes/match", signal, { allActive: true, mode });
      if (!current()) return;
      const rows = (reports ?? []) as { routeId: string; status: string; error?: string }[];
      const matched = rows.filter((row) => row.status === "matched").length;
      const flagged = rows.filter((row) => row.status === "flagged").length;
      const failed = rows.filter((row) => row.status === "failed").length;
      setReceipt(
        `Bulk match (${mode}): ${matched} matched, ${flagged} flagged, ${failed} failed of ${rows.length}.`,
        failed || flagged ? "warning" : "success",
      );
      loadCatalog(draft?.id && editorOpen ? draft.id : undefined);
    });
  }

  function activateMatchedGeometry() {
    const id = activation;
    setActivation(null);
    if (!id || draft?.id !== id || busy || dirty || matchMeta?.status !== "flagged") return;
    void perform(async (signal, current) => {
      const { route } = await read("/api/admin/routes/activate-match", signal, { routeId: id });
      if (!current()) return;
      if (route?.id !== id || route.active_geometry_source !== "matched") throw new Error("Activation not confirmed. Refresh before retrying.");
      setMatchMeta({ status: route.match_status, metrics: route.match_metrics, matched_geometry: route.matched_geometry, active_geometry_source: route.active_geometry_source, matched_at: route.matched_at });
      setReceipt("Matched geometry activated. Existing frozen snapshots are unchanged.");
      loadCatalog(id);
    });
  }

  function runMapMatch() {
    if (!draft?.id || !draft.updated_at || busy || dirty) return;
    void perform(async (signal, current) => {
      const { route, match } = await read("/api/admin/routes/match", signal, { routeId: draft.id, mode: matchMode });
      if (!current()) return;
      const saved = route as AdminRaceRoute;
      const status = saved.match_status ?? match.status;
      setMatchMeta({
        status,
        metrics: saved.match_metrics ?? match.metrics,
        matched_geometry: saved.matched_geometry ?? match.matchedCoordinates,
        active_geometry_source: saved.active_geometry_source ?? match.activeGeometrySource,
        matched_at: saved.matched_at ?? null,
      });
      setReceipt(
        status === "matched"
          ? "Map match succeeded. Future wave assignments use matched geometry."
           : status === "flagged"
            ? "Map match finished with QA flags. Production keeps the raw path."
            : "Map match failed. Raw geometry unchanged.",
        status === "matched" ? "success" : "warning",
      );
      loadCatalog(draft.id);
    });
  }

  const feedback = <AdminRequestFeedback receipt={receipt} notice={notice} busy={busy} />;
  const onboardingValue = assignOnboardingRouteId || onboardingSurfaceRouteId(overview?.surfaces ?? []);

  return (
    <div style={{ display: "grid", gap: 20 }}>
      {!editorOpen && feedback}
      {editorOpen && draft ? (
        <div tabIndex={-1} ref={editorRef} className="course-editor-anchor" aria-label="Route editor">
          <CourseEditor key={draft.updated_at ? draft.id : "new"} draft={draft} coordinates={coordinates}
            preview={coordPreview} match={matchMeta} mode={matchMode} dirty={dirty} geometryDirty={geometryDirty}
            busy={busy} importedFile={importedFile} feedback={feedback}
            onDraft={setDraft} onCoordinates={value => { setCoordinates(value); setImportedFile(null); }}
            onImport={importGpx} onMode={setMatchMode} onMatch={runMapMatch} onActivate={() => { if (!busy && !dirty && matchMeta?.status === "flagged") setActivation(draft.id); }} onSave={save} onClose={() => guardDraft(closeEditor)} />
        </div>
      ) : null}

      <section className="fb-card" style={{ padding: 16, display: "grid", gap: 12 }}>
        <SectionHeader title="Course library" action={
          <div className="focus-actions">
            <AdminButton disabled={busy} onClick={() => loadCatalog()}>Refresh</AdminButton>
            <AdminButton variant="primary" disabled={busy} onClick={() => guardDraft(beginNewRoute)}>New route</AdminButton>
          </div>
        } />
        {overview && <details className="course-rotation-details">
          <summary>Rotation order · {overview.activeIds.length} active</summary>
          <AppParagraph>{overview.activeIds.length ? overview.activeIds.join(" → ") : "No active courses."} New waves use rotation unless overridden on the Waves page.</AppParagraph>
        </details>}
        {overview ? <CourseLibrary courses={overview.catalog} selectedId={editorOpen ? draft?.id : undefined} busy={busy} onEdit={id => guardDraft(() => beginEditRoute(id))} /> : (
          <AppParagraph typographyRole="body">{busy ? "Loading catalog…" : "Catalog unavailable. Refresh to try again."}</AppParagraph>
        )}
        <SectionHeader title="Bulk map matching" />
        <AdminFilterBar label="Bulk route actions">
          <label className="fb-copy" style={{ margin: 0 }}>
            Bulk match mode
            <select
              className="fb-input"
              style={{ display: "block", minWidth: 140 }}
              value={matchMode}
              disabled={busy}
              onChange={event => setMatchMode(event.target.value as MapMatchMode)}
            >
              <option value="walk">walk</option>
              <option value="hike">hike</option>
              <option value="bicycle">bicycle</option>
              <option value="road_bike">road_bike</option>
              <option value="drive">drive</option>
            </select>
          </label>
          <AdminButton disabled={busy || dirty || !routes.some(route => route.inRotation)} onClick={runBulkMapMatch}>
            Snap all active routes
          </AdminButton>
        </AdminFilterBar>
        {dirty && <AppParagraph className="fb-copy">Save or discard course edits before bulk matching.</AppParagraph>}
      </section>

      {overview ? (
        <section className="fb-card" style={{ padding: 16, display: "grid", gap: 12 }}>
          <SectionHeader title="Surface paths" />
          <AdminTable ariaLabel="Route surfaces">
            <thead><tr><th style={adminCell}>Surface</th><th style={adminCell}>Managed on</th><th style={adminCell}>Assigned route</th></tr></thead>
            <tbody>
              {overview.surfaces.map(surface => (
                <tr key={surface.id}>
                  <td style={adminCell}>{surface.label}<br /><AppText as="small" role="caption" secondary>{surface.notes}</AppText></td>
                  <td style={adminCell}>{surface.managedOn === "server" ? "Server" : "Client bundle"}</td>
                  <td style={adminCell}>
                    {surface.assignedRouteName ? <>{surface.assignedRouteName} · <code className="fb-copy">{surface.assignedRouteId}</code></> : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </AdminTable>
          <SectionHeader title="Onboarding overtake route" />
          <label className="fb-copy">Catalog route
            <select aria-label="Onboarding surface route" className="fb-input" style={{ display: "block", width: "100%" }} disabled={busy} value={onboardingValue} onChange={event => setAssignOnboardingRouteId(event.target.value)}>
              <option value="">Select a route</option>
              {routes.map(route => <option key={route.id} value={route.id}>{route.name} ({route.id})</option>)}
            </select>
          </label>
          <button type="button" className="fb-btn-line" disabled={busy || !onboardingValue} onClick={assignOnboardingSurface}>Save onboarding route</button>
        </section>
      ) : null}

      {activation && <AdminConfirmDialog open title="Activate flagged matched geometry?" description={`Route ${activation}: override the QA flags for future assignments. Existing frozen snapshots are unchanged.`} confirmLabel="Activate matched path" onCancel={() => setActivation(null)} onConfirm={activateMatchedGeometry} />}
      {discardAction && <AdminConfirmDialog open title="Discard unsaved changes?" description="Your changes to this course have not been saved." confirmLabel="Discard changes" onCancel={() => setDiscardAction(null)} onConfirm={() => { const action = discardAction; setDiscardAction(null); action?.(); }} />}
      {bulkConfirmation && <AdminConfirmDialog open title="Snap active routes?" description={`Snap ${bulkConfirmation.count} active route(s) to roads (${bulkConfirmation.mode}). Raw GPS is unchanged; this calls Geoapify for each route.`} confirmLabel="Snap routes" onCancel={() => setBulkConfirmation(null)} onConfirm={confirmBulkMapMatch} />}
    </div>
  );
}
