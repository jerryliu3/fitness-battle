import { NextResponse } from "next/server";
import { authorizeAdmin, adminDatabase } from "@/lib/admin-auth";

export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin) {
    return NextResponse.json({ error: "invalid_origin" }, { status: 403 });
  }
  if (!await authorizeAdmin(request)) {
    return NextResponse.json({ error: "admin_required" }, { status: 403 });
  }

  let body: Record<string, unknown> = {};
  try {
    body = await request.json() as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Enter valid JSON." }, { status: 400 });
  }

  const routeId = typeof body.routeId === "string" ? body.routeId.trim() : "";
  if (!routeId) return NextResponse.json({ error: "Provide routeId." }, { status: 400 });

  const db = adminDatabase();
  if (!db) return NextResponse.json({ error: "admin_not_configured" }, { status: 503 });

  const { data: row, error: readError } = await db
    .from("race_routes")
    .select("id,matched_geometry,match_status")
    .eq("id", routeId)
    .maybeSingle();
  if (readError) throw readError;
  if (!row) return NextResponse.json({ error: "Route not found." }, { status: 404 });
  const geometry = row.matched_geometry as unknown[] | null;
  if (!Array.isArray(geometry) || geometry.length < 2) {
    return NextResponse.json({ error: "Run map matching before activating snapped geometry." }, { status: 400 });
  }

  const { data: route, error: updateError } = await db
    .from("race_routes")
    .update({ match_status: "matched", active_geometry_source: "matched" })
    .eq("id", routeId)
    .select("id,name,match_status,active_geometry_source,matched_geometry,match_metrics,matched_at")
    .single();
  if (updateError) throw updateError;

  return NextResponse.json({ route }, { headers: { "Cache-Control": "private, no-store" } });
}