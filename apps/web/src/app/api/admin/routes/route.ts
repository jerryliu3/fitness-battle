import { NextResponse } from "next/server";
import { downsampleRouteCoordinates, effectiveRaceRouteCoordinates, polylineLengthMetres, weeklyPeriodBounds, type LngLat, type RaceRouteGeometryRow } from "@fitness-battle/shared";
import { authorizeAdmin, adminDatabase } from "@/lib/admin-auth";
import { buildAdminRouteOverview } from "@/lib/admin-route-overview";
import { buildAdminWaveIndex, type AdminStoredCourse } from "@/lib/admin-wave-overview";
import { loadAdminWaveParticipants } from "@/lib/admin-wave-participants";
import { MAX_ADMIN_ROUTE_BYTES, ROUTE_ID, validateAdminRoute, type AdminRaceRouteSummary } from "@/lib/admin-route-input";

export async function GET(request: Request) {
  if (!await authorizeAdmin(request)) return NextResponse.json({ error: "admin_required" }, { status: 403 });
  const params = new URL(request.url).searchParams;
  const id = params.get("id");
  const waveDetail = params.get("waveDetail");
  const kind = params.get("kind") ?? "wave";
  if (waveDetail !== null && (!Number.isFinite(Date.parse(waveDetail)) || !["wave", "week"].includes(kind) || id !== null)) {
    return NextResponse.json({ error: "invalid_wave" }, { status: 400 });
  }
  const preview = params.get("preview") === "1";
  if (preview && !id) return NextResponse.json({ error: "route_id_required" }, { status: 400 });
  if (id !== null && !ROUTE_ID.test(id)) return NextResponse.json({ error: "invalid_route_id" }, { status: 400 });
  const db = adminDatabase();
  if (!db) return NextResponse.json({ error: "admin_not_configured" }, { status: 503 });
  try {
    if (waveDetail !== null) {
      const start = new Date(waveDetail).toISOString();
      const periodStart = weeklyPeriodBounds(new Date(start)).startsAt.toISOString();
      if (kind === "week" && start !== periodStart) return NextResponse.json({ error: "invalid_week_start" }, { status: 400 });
      const { data: venues, error: venueError } = await db.from("weekly_event_venues")
        .select("period_start,event_key,route_id,route_name,route_location,coordinates,created_at")
        .eq("period_start", periodStart).order("event_key");
      if (venueError) throw venueError;
      let legacy: AdminStoredCourse | null = null;
      if (kind === "wave") {
        const { data: assignment, error } = await db.from("weekly_race_routes")
          .select("wave_start,route_id,route_name,coordinates,created_at").eq("wave_start", start).maybeSingle();
        if (error) throw error;
        if (assignment) legacy = storedCourse(assignment);
      }
      const participants = kind === "wave" ? (await loadAdminWaveParticipants(db, [start]))[start] ?? [] : [];
      return NextResponse.json({ detail: {
        key: `${kind}:${start}`, legacy, eventVenues: (venues ?? []).map(row => ({ ...storedCourse(row), eventKey: row.event_key })), participants,
      } }, { headers: { "Cache-Control": "private, no-store" } });
    }
    if (id && preview) {
      const { data, error } = await db.from("race_routes")
        .select("coordinates,matched_geometry,match_status,active_geometry_source")
        .eq("id", id).maybeSingle();
      if (error) throw error;
      if (!data) return NextResponse.json({ error: "Route not found. Reload the catalog." }, { status: 404 });
      const row = data as RaceRouteGeometryRow;
      const points = effectiveRaceRouteCoordinates(row);
      if (!Array.isArray(points) || points.length < 2) return NextResponse.json({ error: "Route geometry unavailable." }, { status: 422 });
      const source = points === row.matched_geometry ? "matched" : "raw";
      return NextResponse.json({ preview: { coordinates: downsampleRouteCoordinates(points, 128), source, distanceM: polylineLengthMetres(points) } }, { headers: { "Cache-Control": "private, no-store" } });
    }
    if (id) {
      const { data, error } = await db.from("race_routes")
        .select(
          "id,name,location,coordinates,is_active,updated_at,matched_geometry,matched_distance_m,match_provider,match_mode,match_status,match_metrics,active_geometry_source,matched_at",
        )
        .eq("id", id).maybeSingle();
      if (error) throw error;
      if (!data) return NextResponse.json({ error: "Route not found. Reload the catalog." }, { status: 404 });
      return NextResponse.json({ route: data }, { headers: { "Cache-Control": "private, no-store" } });
    }
    const { data: routes, error } = await db.from("race_routes")
      .select("id,name,location,is_active,updated_at,match_status,active_geometry_source,matched_at")
      .order("id");
    if (error) throw error;
    const { data: assignments, error: assignmentError } = await db
      .from("weekly_race_routes")
      .select("wave_start,route_id,route_name,created_at")
      .order("wave_start", { ascending: false })
      .limit(120);
    if (assignmentError) throw assignmentError;
    const { data: surfaceAssignments, error: surfaceError } = await db
      .from("route_surface_assignments")
      .select("surface_id,route_id,updated_at");
    if (surfaceError) throw surfaceError;
    const catalog = (routes ?? []) as AdminRaceRouteSummary[];
    const overview = buildAdminRouteOverview(catalog, assignments ?? [], surfaceAssignments ?? []);
    const waveParticipants = params.get("waveParticipants") === "1"
      ? await loadAdminWaveParticipants(db, overview.assignments.map(row => row.wave_start))
      : undefined;
    let waveIndex;
    if (params.get("waveIndex") === "1") {
      const { data: fields, error: fieldError } = await db.from("week_fields")
        .select("wave_start").order("wave_start", { ascending: false }).limit(1000);
      if (fieldError) throw fieldError;
      const { data: venues, error: venueError } = await db.from("weekly_event_venues")
        .select("period_start,event_key").order("period_start", { ascending: false }).limit(120);
      if (venueError) throw venueError;
      waveIndex = {
        entries: buildAdminWaveIndex(fields ?? [], overview.assignments, venues ?? []),
        limited: (fields?.length ?? 0) >= 1000 || (venues?.length ?? 0) >= 120 || (assignments?.length ?? 0) >= 120,
      };
    }
    return NextResponse.json({
      routes: catalog,
      ...(waveIndex ? { waveIndex } : {}),
      overview: { ...overview, ...(waveParticipants ? { participantsByWave: waveParticipants } : {}) },
    }, { headers: { "Cache-Control": "private, no-store" } });
  } catch { return NextResponse.json({ error: "Route catalog is unavailable. Please try again." }, { status: 503 }); }
}

/** Read the persisted snapshot only; never synthesize it from the current catalog. */
function storedCourse(row: { route_id: string; route_name: string; route_location?: string; coordinates: unknown; created_at: string }): AdminStoredCourse {
  const points = row.coordinates;
  const valid = Array.isArray(points) && points.length >= 2 && points.every(point =>
    Array.isArray(point) && point.length === 2 && Number.isFinite(point[0]) && Number.isFinite(point[1]) && Math.abs(point[0]) <= 180 && Math.abs(point[1]) <= 85);
  return {
    routeId: row.route_id, routeName: row.route_name, location: row.route_location, createdAt: row.created_at,
    coordinates: valid ? downsampleRouteCoordinates(points as LngLat[], 256) : null,
    distanceM: valid ? polylineLengthMetres(points as LngLat[]) : null,
  };
}

export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin) return NextResponse.json({ error: "invalid_origin" }, { status: 403 });
  const actor = await authorizeAdmin(request);
  if (!actor) return NextResponse.json({ error: "admin_required" }, { status: 403 });
  let input: ReturnType<typeof validateAdminRoute>;
  try {
    const reader = request.body?.getReader();
    if (!reader) throw new Error("Enter a route.");
    const decoder = new TextDecoder(); let text = "", bytes = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        bytes += value.byteLength;
        if (bytes > MAX_ADMIN_ROUTE_BYTES) { await reader.cancel(); return NextResponse.json({ error: "Use a route under 4 MB." }, { status: 413 }); }
        text += decoder.decode(value, { stream: true });
      }
      text += decoder.decode();
    } finally { reader.releaseLock(); }
    input = validateAdminRoute(JSON.parse(text));
  } catch (error) { return NextResponse.json({ error: error instanceof SyntaxError ? "Enter valid route JSON." : error instanceof Error ? error.message : "Invalid route." }, { status: 400 }); }
  const db = adminDatabase();
  if (!db) return NextResponse.json({ error: "admin_not_configured" }, { status: 503 });
  try {
    const { data, error } = await db.rpc("admin_save_race_route", {
      p_actor_id: actor, p_route_id: input.id, p_name: input.name, p_location: input.location,
      p_coordinates: input.coordinates, p_is_active: input.is_active, p_expected_updated_at: input.updatedAt,
    });
    if (error) {
      if (["40001", "23505"].includes(error.code)) return NextResponse.json({ error: "Route changed or its ID is already in use. Reload before saving." }, { status: 409 });
      throw error;
    }
    if (!data) throw new Error("missing_route");
    return NextResponse.json({ route: data }, { headers: { "Cache-Control": "private, no-store" } });
  } catch { return NextResponse.json({ error: "Route was not saved. Please reload and try again." }, { status: 503 }); }
}
