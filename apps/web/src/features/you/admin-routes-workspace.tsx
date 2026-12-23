"use client";

import { useEffect, useMemo, useState } from "react";
import {
  createRaceCourse,
  ONBOARDING_OVERTAKE_SURFACE_ID,
  type LngLat,
  type MapMatchMode,
  type RaceRouteMatchStatus,
} from "@fitness-battle/shared";
import type { AdminRaceRoute } from "@/lib/admin-route-input";
import { MAX_ADMIN_ROUTE_BYTES, parseAdminRouteGpx } from "@/lib/admin-route-input";
import { AdminButton, AdminConfirmDialog, AdminDetailPanel, AdminEmptyState, AdminFilterBar, AdminFormSection, AdminRequestFeedback } from "@/features/admin/components/admin-primitives";
import { AppParagraph, AppText, SectionHeader } from "@/ui/section";
import {
  AdminTable,
  RouteMapComparePreview,
  RouteMapPreview,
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
  const [bulkConfirmation, setBulkConfirmation] = useState<{ count: number; mode: MapMatchMode } | null>(null);
  const [matchMode, setMatchMode] = useState<MapMatchMode>("walk");
  const [matchMeta, setMatchMeta] = useState<{
    status: RaceRouteMatchStatus;
    metrics?: AdminRaceRoute["match_metrics"];
    matched_geometry?: LngLat[] | null;
    active_geometry_source?: AdminRaceRoute["active_geometry_source"];
    matched_at?: string | null;
  } | null>(null);

  const coordPreview = useMemo(() => {
    if (!coordinates.trim()) return { error: "Import a GPX file or paste coordinates to preview." };
    try {
      const points = JSON.parse(coordinates) as LngLat[];
      if (!Array.isArray(points)) throw new Error("Enter an array of longitude, latitude pairs.");
      const course = createRaceCourse(draft?.name || "Preview", points);
      return { course, points };
    } catch (error) {
      return { error: error instanceof Error ? error.message : "Enter valid coordinates." };
    }
  }, [coordinates, draft?.name]);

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
    setDraft(emptyRouteDraft());
    setCoordinates("");
    setMatchMeta(null);
    setEditorOpen(true);
    setNote("");
  }

  async function fetchEditor(id: string, signal: AbortSignal, current: () => boolean) {
    const { route } = await read(`/api/admin/routes?id=${encodeURIComponent(id)}`, signal);
    if (!current()) return;
    const { coordinates: points, ...metadata } = route as AdminRaceRoute;
    setDraft(metadata);
    setCoordinates(JSON.stringify(points));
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
    void perform((signal, current) => fetchEditor(id, signal, current), "read");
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
    if (!draft || busy) return;
    void perform(async (signal, current) => {
      const route = await saveRouteDraft(read, draft, coordinates, signal);
      if (!current()) return;
      const { coordinates: points, ...metadata } = route as AdminRaceRoute;
      setDraft(metadata);
      setCoordinates(JSON.stringify(points));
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
    if (busy) return;
    const activeCount = routes.filter((route) => route.inRotation).length;
    if (!activeCount) {
      setNote("No active routes in the catalog.");
      return;
    }
    setBulkConfirmation({ count: activeCount, mode: matchMode });
  }

  function confirmBulkMapMatch() {
    if (!bulkConfirmation || busy) return;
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
    if (!draft?.id || busy) return;
    void perform(async (signal, current) => {
      const { route } = await read("/api/admin/routes/activate-match", signal, { routeId: draft.id });
      if (!current()) return;
      const saved = route as AdminRaceRoute;
      setMatchMeta({
        status: saved.match_status ?? "matched",
        metrics: saved.match_metrics ?? matchMeta?.metrics,
        matched_geometry: saved.matched_geometry ?? matchMeta?.matched_geometry ?? null,
        active_geometry_source: saved.active_geometry_source ?? "matched",
        matched_at: saved.matched_at ?? matchMeta?.matched_at ?? null,
      });
      setNote("Matched geometry is active for compete and future snapshots. Refresh in-progress weeks on the Waves page if needed.");
    });
  }

  function runMapMatch() {
    if (!draft?.id || busy) return;
    void perform(async (signal, current) => {
      const { route, match } = await read("/api/admin/routes/match", signal, { routeId: draft.id, mode: matchMode });
      if (!current()) return;
      const saved = route as AdminRaceRoute;
      setMatchMeta({
        status: saved.match_status ?? match.status,
        metrics: saved.match_metrics ?? match.metrics,
        matched_geometry: saved.matched_geometry ?? match.matchedCoordinates,
        active_geometry_source: saved.active_geometry_source ?? match.activeGeometrySource,
        matched_at: saved.matched_at ?? new Date().toISOString(),
      });
      setReceipt(
        saved.match_status === "matched"
          ? "Map match succeeded. Future wave assignments use matched geometry."
          : saved.match_status === "flagged"
            ? "Map match finished with QA flags. Production keeps the raw path."
            : "Map match failed. Raw geometry unchanged.",
        saved.match_status === "matched" ? "success" : "warning",
      );
    });
  }

  const onboardingValue = assignOnboardingRouteId || onboardingSurfaceRouteId(overview?.surfaces ?? []);

  return (
    <div style={{ display: "grid", gap: 20 }}>
      <AdminRequestFeedback receipt={receipt} notice={notice} busy={busy} />
      <section className="fb-card" style={{ padding: 16, display: "grid", gap: 12 }}>
        <SectionHeader title="Catalog" action={
          <div className="focus-actions">
            <AdminButton disabled={busy} onClick={() => loadCatalog()}>Refresh</AdminButton>
            <AdminButton variant="primary" disabled={busy} onClick={beginNewRoute}>New route</AdminButton>
          </div>
        } />
        <AppParagraph typographyRole="body">
          Active rotation{overview?.activeIds.length ? `: ${overview.activeIds.join(" → ")}` : " is empty."} New competition waves pick from active routes unless overridden on the Waves page.
        </AppParagraph>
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
          <AdminButton disabled={busy || !routes.some(route => route.inRotation)} onClick={runBulkMapMatch}>
            Snap all active routes
          </AdminButton>
        </AdminFilterBar>
        {overview && !overview.catalog.length ? (
          <AdminEmptyState title="No routes yet" description="Create a route to enable 3D course assignment." />
        ) : overview ? (
          <AdminTable ariaLabel="Route catalog">
            <thead>
              <tr>
                <th style={adminCell}>Route</th>
                <th style={adminCell}>Rotation</th>
                <th style={adminCell}>Frozen</th>
                <th style={adminCell}>Upcoming</th>
                <th style={adminCell}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {overview.catalog.map(route => (
                <tr key={route.id} style={draft?.id === route.id && editorOpen ? { background: "var(--app-accent-secondary-soft)" } : undefined}>
                  <td style={adminCell}>
                    <strong>{route.name}</strong>
                    <br />
                    <code className="fb-copy">{route.id}</code>
                    {route.location ? <><br />{route.location}</> : null}
                  </td>
                  <td style={adminCell}>{route.inRotation ? "Active" : "Inactive"}</td>
                  <td style={adminCell}>{route.frozenWeeks}</td>
                  <td style={adminCell}>{route.upcomingWeeks}</td>
                  <td style={adminCell}>
                    <button type="button" className="fb-btn-line" disabled={busy} onClick={() => beginEditRoute(route.id)}>Edit</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </AdminTable>
        ) : (
          <AppParagraph typographyRole="body">{busy ? "Loading catalog…" : "Catalog unavailable. Refresh to try again."}</AppParagraph>
        )}
      </section>

      {editorOpen && draft ? (
        <AdminDetailPanel title={draft.updated_at ? `Edit · ${draft.name || draft.id}` : "New route"}>
          <p className="fb-copy" style={{ margin: 0 }}>
            {draft.updated_at ? "Changes apply to the catalog and future waves. Started waves keep their frozen geometry." : "Define an ID, name, and GPS path, then save to add it to the catalog."}
          </p>
          <div className="admin-split" style={{ display: "grid", gap: 16, gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1fr)" }}>
            <form onSubmit={event => { event.preventDefault(); save(); }} style={{ display: "grid", gap: 12, alignContent: "start" }}>
              <AdminFormSection title="Route details">
              <label className="fb-copy">Route ID<input className="fb-input" style={{ display: "block", width: "100%" }} value={draft.id} required pattern="[a-z0-9-]{3,80}" maxLength={80} disabled={busy || draft.updated_at !== null} onChange={event => setDraft({ ...draft, id: event.target.value })} /></label>
              <label className="fb-copy">Name<input className="fb-input" style={{ display: "block", width: "100%" }} value={draft.name} required maxLength={120} disabled={busy} onChange={event => setDraft({ ...draft, name: event.target.value })} /></label>
              <label className="fb-copy">Location<input className="fb-input" style={{ display: "block", width: "100%" }} value={draft.location} maxLength={160} disabled={busy} onChange={event => setDraft({ ...draft, location: event.target.value })} /></label>
              <label className="fb-copy"><input type="checkbox" checked={draft.is_active} disabled={busy} onChange={event => setDraft({ ...draft, is_active: event.target.checked })} /> Active for new assignments</label>
              <label className="fb-copy">Import GPX<input type="file" accept=".gpx,application/gpx+xml" disabled={busy} onChange={event => {
                const file = event.target.files?.[0];
                event.target.value = "";
                if (!file) return;
                void perform(async (_signal, current) => {
                  if (file.size > MAX_ADMIN_ROUTE_BYTES) throw new Error("Use a GPX under 4 MB.");
                  const points = parseAdminRouteGpx(await file.text());
                  if (current()) {
                    setCoordinates(JSON.stringify(points));
                    setNote("GPX loaded. Review the map and save.");
                  }
                });
              }} /></label>
              <label className="fb-copy">Coordinates · longitude, latitude<textarea className="fb-input" style={{ display: "block", width: "100%", minHeight: 120 }} value={coordinates} maxLength={MAX_ADMIN_ROUTE_BYTES} disabled={busy} placeholder="[[-73.97,40.76],[-73.96,40.77]]" onChange={event => setCoordinates(event.target.value)} /></label>
              </AdminFormSection>
              <div className="focus-actions">
                <button type="submit" className="fb-btn" disabled={busy || !("course" in coordPreview && coordPreview.course) || !draft.name.trim() || !draft.id.trim()}>{busy ? "Working…" : draft.updated_at ? "Save changes" : "Add route"}</button>
                <button type="button" className="fb-btn-line" disabled={busy} onClick={() => { setEditorOpen(false); setDraft(null); }}>Close</button>
              </div>
            </form>
            <div style={{ display: "grid", gap: 8, alignContent: "start" }}>
              {coordPreview.course ? (
                <>
                  <AppText role="label">Raw catalog geometry</AppText>
                  <RouteMapPreview coordinates={coordPreview.course.coordinates} name={draft.name || "route"} height={220} />
                  <AppParagraph typographyRole="body">
                    {(coordPreview.course.length / 1000).toFixed(2)} km · {coordPreview.course.coordinates.length.toLocaleString()} points
                  </AppParagraph>
                  {draft.updated_at ? (
                    <div style={{ display: "grid", gap: 8 }}>
                      <label className="fb-copy">
                        Match mode
                        <select
                          className="fb-input"
                          style={{ display: "block", width: "100%" }}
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
                      <div className="focus-actions">
                        <button type="button" className="fb-btn-line" disabled={busy} onClick={runMapMatch}>
                          Snap to roads (Geoapify)
                        </button>
                      </div>
                      {matchMeta ? (
                        <AppParagraph typographyRole="body">
                          Match {matchMeta.status}
                          {matchMeta.matched_at ? ` · ${new Date(matchMeta.matched_at).toLocaleString()}` : ""}
                        </AppParagraph>
                      ) : null}
                    </div>
                  ) : (
                    <AppParagraph typographyRole="body">Save the route before running map matching.</AppParagraph>
                  )}
                </>
              ) : (
                <AppParagraph typographyRole="body">{coordPreview.error}</AppParagraph>
              )}
            </div>
          </div>
        </AdminDetailPanel>
      ) : null}

      {editorOpen && draft?.updated_at && matchMeta?.matched_geometry && matchMeta.matched_geometry.length >= 2 && coordPreview.course ? (
        <section className="fb-card" style={{ padding: 16, display: "grid", gap: 12 }}>
          <SectionHeader title="Compare raw vs matched" />
          <RouteMapComparePreview
            raw={coordPreview.course.coordinates}
            matched={matchMeta.matched_geometry}
            name={draft.name || draft.id}
            height={280}
          />
          <AppParagraph typographyRole="body">
            Status {matchMeta.status}
            {matchMeta.active_geometry_source ? ` · compete uses ${matchMeta.active_geometry_source}` : null}
            {matchMeta.metrics ? ` · ${matchMeta.metrics.output_points} pts · unmatched ${(matchMeta.metrics.unmatched_ratio * 100).toFixed(1)}%` : null}
          </AppParagraph>
          {matchMeta.metrics?.flag_reasons?.length ? (
            <AppParagraph typographyRole="body">QA flags: {matchMeta.metrics.flag_reasons.join(", ")}</AppParagraph>
          ) : null}
          {matchMeta.status === "flagged" ? (
            <div className="focus-actions">
              <button type="button" className="fb-btn" disabled={busy} onClick={activateMatchedGeometry}>
                Use matched geometry in compete
              </button>
            </div>
          ) : null}
        </section>
      ) : null}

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

      {bulkConfirmation && <AdminConfirmDialog open title="Snap active routes?" description={`Snap ${bulkConfirmation.count} active route(s) to roads (${bulkConfirmation.mode}). Raw GPS is unchanged; this calls Geoapify for each route.`} confirmLabel="Snap routes" onCancel={() => setBulkConfirmation(null)} onConfirm={confirmBulkMapMatch} />}
    </div>
  );
}
