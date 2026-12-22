import { NextResponse } from "next/server";
import { authorizeAdmin, adminDatabase } from "@/lib/admin-auth";
import { matchRaceRouteCatalogEntriesFromEnv, matchRaceRouteCatalogEntryFromEnv } from "@/lib/map-matching/match-race-route";
import { serverEnv } from "@/lib/env";
import type { MapMatchMode } from "@fitness-battle/shared";

const MODES = new Set<MapMatchMode>(["walk", "hike", "bicycle", "road_bike", "drive"]);

function parseMode(value: unknown): MapMatchMode {
  return typeof value === "string" && MODES.has(value as MapMatchMode)
    ? value as MapMatchMode
    : "walk";
}

export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin) {
    return NextResponse.json({ error: "invalid_origin" }, { status: 403 });
  }
  if (!await authorizeAdmin(request)) {
    return NextResponse.json({ error: "admin_required" }, { status: 403 });
  }
  if (!serverEnv.geoapifyApiKey) {
    return NextResponse.json({ error: "Geoapify is not configured. Set GEOAPIFY_API_KEY." }, { status: 503 });
  }

  let body: Record<string, unknown> = {};
  try {
    body = await request.json() as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Enter valid JSON." }, { status: 400 });
  }

  const mode = parseMode(body.mode);
  const routeId = typeof body.routeId === "string" ? body.routeId.trim() : "";
  const routeIds = Array.isArray(body.routeIds)
    ? body.routeIds.filter((id): id is string => typeof id === "string" && id.trim().length > 0)
    : [];
  const allActive = body.allActive === true;

  if (!routeId && !routeIds.length && !allActive) {
    return NextResponse.json({ error: "Provide routeId, routeIds, or allActive." }, { status: 400 });
  }

  const db = adminDatabase();
  if (!db) return NextResponse.json({ error: "admin_not_configured" }, { status: 503 });

  try {
    if (routeId && !routeIds.length && !allActive) {
      const { route, result } = await matchRaceRouteCatalogEntryFromEnv(db, routeId, mode);
      return NextResponse.json({ route, match: result }, { headers: { "Cache-Control": "private, no-store" } });
    }
    const reports = await matchRaceRouteCatalogEntriesFromEnv(db, {
      routeIds: routeIds.length ? routeIds : routeId ? [routeId] : undefined,
      activeOnly: allActive,
      mode,
    });
    return NextResponse.json({ reports, mode }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "match_failed";
    if (message === "route_not_found") {
      return NextResponse.json({ error: "Route not found." }, { status: 404 });
    }
    return NextResponse.json(
      { error: "Map matching failed.", detail: message },
      { status: 502 },
    );
  }
}