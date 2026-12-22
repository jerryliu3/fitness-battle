import { NextResponse } from "next/server";
import { authorizeAdmin, adminDatabase } from "@/lib/admin-auth";
import { competitionEasternWeekStartIso } from "@fitness-battle/shared";

export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin) {
    return NextResponse.json({ error: "invalid_origin" }, { status: 403 });
  }
  const actor = await authorizeAdmin(request);
  if (!actor) return NextResponse.json({ error: "admin_required" }, { status: 403 });

  let body: { waveStart?: unknown } = {};
  try {
    body = await request.json();
  } catch {
    /* empty body = refresh all in-progress non-past weeks */
  }

  const waveStart = typeof body.waveStart === "string" && Number.isFinite(Date.parse(body.waveStart))
    ? body.waveStart
    : null;
  const periodStart = waveStart ? competitionEasternWeekStartIso(waveStart) : null;

  const db = adminDatabase();
  if (!db) return NextResponse.json({ error: "admin_not_configured" }, { status: 503 });

  try {
    const { data, error } = await db.rpc("admin_refresh_frozen_route_snapshots", {
      p_actor_id: actor,
      p_period_start: periodStart,
      p_wave_start: waveStart,
    });
    if (error) throw error;
    return NextResponse.json({ refreshed: data }, { headers: { "Cache-Control": "private, no-store" } });
  } catch {
    return NextResponse.json({ error: "Snapshots were not refreshed. Apply the latest migrations and try again." }, { status: 503 });
  }
}