import { NextResponse } from "next/server";
import { authorizeAdmin, adminDatabase } from "@/lib/admin-auth";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const VALID_STATUSES = new Set(["open", "reviewed", "actioned", "dismissed"]);
const ACTION_MAP = {
  dismiss: { reportStatus: "dismissed", moderationStatus: null },
  approve: { reportStatus: "reviewed", moderationStatus: "approved" },
  flag: { reportStatus: "actioned", moderationStatus: "flagged" },
  hide: { reportStatus: "actioned", moderationStatus: "hidden" },
  remove: { reportStatus: "actioned", moderationStatus: "removed" },
} as const;

type ModerationAction = keyof typeof ACTION_MAP;

const reply = (body: unknown, status = 200) =>
  NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });

export async function GET(request: Request) {
  if (!(await authorizeAdmin(request))) {
    return reply({ error: "admin_required" }, 403);
  }
  const db = adminDatabase();
  if (!db) return reply({ error: "admin_not_configured" }, 503);

  const statusParam = new URL(request.url).searchParams.get("status") ?? "open";
  if (!VALID_STATUSES.has(statusParam)) {
    return reply({ error: "invalid_status" }, 400);
  }

  const { data, error } = await db
    .from("message_reports")
    .select(
      "id, message_id, reporter_id, reason, details, status, created_at, contextual_messages(id, scope_type, scope_id, sender_athlete_id, body, moderation_status, deleted_at, created_at)",
    )
    .eq("status", statusParam)
    .order("created_at", { ascending: true })
    .limit(50);

  if (error) {
    return reply({ error: "reports_unavailable" }, 500);
  }
  return reply({ reports: data ?? [] });
}

export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin) {
    return reply({ error: "invalid_origin" }, 403);
  }
  if (!(await authorizeAdmin(request))) {
    return reply({ error: "admin_required" }, 403);
  }
  const db = adminDatabase();
  if (!db) return reply({ error: "admin_not_configured" }, 503);

  const body = (await request.json().catch(() => null)) as {
    reportId?: unknown;
    action?: unknown;
  } | null;

  const reportId =
    typeof body?.reportId === "string" ? body.reportId.trim() : "";
  const action =
    typeof body?.action === "string" && body.action in ACTION_MAP
      ? (body.action as ModerationAction)
      : null;

  if (!UUID_RE.test(reportId) || !action) {
    return reply({ error: "invalid_moderation_request" }, 400);
  }

  const { data: report, error: lookupError } = await db
    .from("message_reports")
    .select("id, message_id")
    .eq("id", reportId)
    .maybeSingle();

  if (lookupError) return reply({ error: "moderation_failed" }, 500);
  if (!report) return reply({ error: "report_not_found" }, 404);

  const mapping = ACTION_MAP[action];
  if (mapping.moderationStatus) {
    const { error: msgErr } = await db
      .from("contextual_messages")
      .update({ moderation_status: mapping.moderationStatus })
      .eq("id", report.message_id);
    if (msgErr) return reply({ error: "moderation_failed" }, 500);
  }

  const { error: repErr } = await db
    .from("message_reports")
    .update({ status: mapping.reportStatus })
    .eq("id", reportId);
  if (repErr) return reply({ error: "moderation_failed" }, 500);

  return reply({
    ok: true,
    reportId,
    reportStatus: mapping.reportStatus,
    moderationStatus: mapping.moderationStatus,
  });
}
