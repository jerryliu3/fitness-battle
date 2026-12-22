import { NextResponse } from "next/server";
import { authorizeAdmin, adminDatabase } from "@/lib/admin-auth";
import { loadCompeteAccount } from "@/lib/compete-persist";

export async function GET(request: Request) {
  const headers = { "Cache-Control": "private, no-store" };
  const actor = await authorizeAdmin(request);
  if (!actor) return NextResponse.json({ error: "admin_required" }, { status: 403, headers });
  const db = adminDatabase();
  if (!db) return NextResponse.json({ error: "admin_not_configured" }, { status: 503, headers });
  try {
    const account = await loadCompeteAccount(db, actor);
    if (!account) return NextResponse.json({ error: "account_not_found" }, { status: 404, headers });
    return NextResponse.json({ state: account.state }, { headers });
  } catch {
    return NextResponse.json({ error: "account_unavailable" }, { status: 500, headers });
  }
}
