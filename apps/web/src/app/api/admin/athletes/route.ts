import { NextResponse } from "next/server";
import { authorizeAdmin, adminDatabase } from "@/lib/admin-auth";
import { ATHLETE_PAGE_SIZE, athleteDirectoryQuery } from "@/lib/admin-athlete-directory";

const reply = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });

export async function GET(request: Request) {
  if (!await authorizeAdmin(request)) return reply({ error: "admin_required" }, 403);
  const db = adminDatabase();
  if (!db) return reply({ error: "admin_not_configured" }, 503);
  let input: ReturnType<typeof athleteDirectoryQuery>;
  try { input = athleteDirectoryQuery(new URL(request.url).searchParams); }
  catch { return reply({ error: "invalid_directory_query" }, 400); }
  try {
    let lookup = db.from("profiles").select("id,display_name").order("display_name", { ascending: true }).order("id", { ascending: true });
    if (input.exactId) lookup = lookup.eq("id", input.query);
    else if (input.query) lookup = lookup.ilike("display_name", input.pattern);
    const offset = input.page * ATHLETE_PAGE_SIZE;
    const { data, error } = await lookup.range(offset, offset + ATHLETE_PAGE_SIZE);
    if (error) return reply({ error: "directory_unavailable" }, 500);
    const rows = data ?? [];
    return reply({ athletes: rows.slice(0, ATHLETE_PAGE_SIZE).map(row => ({ id: row.id, displayName: row.display_name })), page: input.page, hasMore: rows.length > ATHLETE_PAGE_SIZE && input.page < 400 });
  } catch { return reply({ error: "directory_unavailable" }, 500); }
}
