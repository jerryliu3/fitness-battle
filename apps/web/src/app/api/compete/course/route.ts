import { NextResponse } from "next/server";
import {
  isGeographicWeeklyEvent,
  isWeeklyCompeteEventKey,
  raceCourseFromAssignment,
} from "@fitness-battle/shared";
import { resolveRequestUserId } from "@/lib/auth/request-user";
import { hasRegisteredVenueAccess, registeredCompetitionVenue } from "@/lib/competition-course";
import { createRequestClient } from "@/lib/supabase/request";

/** Registration authorizes course access independently of roster assignment. */
export async function GET(request: Request) {
  const userId = await resolveRequestUserId(request);
  if (!userId) return NextResponse.json({ error: "authentication_required" }, { status: 401 });
  const params = new URL(request.url).searchParams;
  const sport = params.get("sport");
  const start = params.get("start");
  const end = params.get("end");
  if (!sport || !isWeeklyCompeteEventKey(sport)
    || !start || !end || !Number.isFinite(Date.parse(start)) || !Number.isFinite(Date.parse(end))
    || Date.parse(end) <= Date.parse(start)) {
    return NextResponse.json({ error: "invalid_competition_route" }, { status: 400 });
  }
  try {
    const db = await createRequestClient(request);
    const authorized = await hasRegisteredVenueAccess(db, userId, sport, start, end);
    let venue;
    if (authorized) {
      venue = await registeredCompetitionVenue(sport, start, end);
    } else {
      const { data, error } = await db.rpc("competition_route", { p_sport: sport, p_start: start, p_end: end });
      if (error || !data) {
        return NextResponse.json(
          { error: "Weekly course is unavailable. Please try again." },
          { status: error?.code === "42501" ? 404 : 503 },
        );
      }
      const payload = data as Record<string, unknown>;
      const course = raceCourseFromAssignment(
        { ...payload, periodStart: start, periodEnd: end },
        start,
        end,
      );
      venue = {
        routeId: String(payload.id ?? ""),
        location: typeof payload.location === "string" ? payload.location : course.name,
        course,
      };
    }
    return NextResponse.json({
      id: venue.routeId,
      name: venue.course.name,
      location: venue.location,
      coordinates: venue.course.coordinates,
      elevation: venue.course.elevation,
      periodStart: start,
      periodEnd: end,
      geographic: isGeographicWeeklyEvent(sport),
    }, { headers: { "Cache-Control": "private, no-store" } });
  } catch {
    return NextResponse.json({ error: "Weekly course is unavailable. Please try again." }, { status: 503 });
  }
}