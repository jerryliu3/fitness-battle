import { NextResponse } from "next/server";
import { authorizeAdmin, adminDatabase } from "@/lib/admin-auth";
import { competitionEasternWeekStartIso, weeklyPeriodBounds } from "@fitness-battle/shared";

export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin) {
    return NextResponse.json({ error: "invalid_origin" }, { status: 403 });
  }
  const actor = await authorizeAdmin(request);
  if (!actor) return NextResponse.json({ error: "admin_required" }, { status: 403 });

  let body: { waveStart?: unknown } = {};
  try {
    const raw = await request.text();
    if (raw.trim()) {
      const parsed: unknown = JSON.parse(raw);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("invalid_payload");
      if (Object.keys(parsed).some(key => key !== "waveStart")) throw new Error("invalid_payload");
      body = parsed as { waveStart?: unknown };
    }
  } catch {
    return NextResponse.json({ error: "Enter valid snapshot refresh JSON." }, { status: 400 });
  }
  if (body.waveStart !== undefined && (typeof body.waveStart !== "string" || !Number.isFinite(Date.parse(body.waveStart)))) {
    return NextResponse.json({ error: "Enter a valid wave start timestamp." }, { status: 400 });
  }
  const waveStart = typeof body.waveStart === "string" ? body.waveStart : null;
  if (waveStart && weeklyPeriodBounds(new Date(waveStart)).endsAt.getTime() <= Date.now()) {
    return NextResponse.json({ error: "Past weekly snapshots cannot be refreshed." }, { status: 409 });
  }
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