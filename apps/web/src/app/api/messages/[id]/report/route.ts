import { NextResponse } from "next/server";
import { isMessageReportReason } from "@fitness-battle/shared";
import { resolveRequestUserId } from "@/lib/auth/request-user";
import { createRequestClient } from "@/lib/supabase/request";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const userId = await resolveRequestUserId(request);
  if (!userId) {
    return NextResponse.json(
      { error: "authentication_required" },
      { status: 401 },
    );
  }

  const { id } = await context.params;
  if (!UUID_RE.test(id)) {
    return NextResponse.json({ error: "invalid_message" }, { status: 400 });
  }

  const body = (await request.json().catch(() => null)) as {
    reason?: unknown;
    details?: unknown;
  } | null;

  if (!isMessageReportReason(body?.reason)) {
    return NextResponse.json({ error: "invalid_reason" }, { status: 400 });
  }
  const details =
    typeof body?.details === "string" && body.details.trim()
      ? body.details.trim().slice(0, 500)
      : null;

  const db = await createRequestClient(request);
  const { data, error } = await db.rpc("report_contextual_message", {
    p_message_id: id,
    p_reason: body.reason,
    p_details: details,
  });

  if (error || !data) {
    const msg = error?.message ?? "";
    if (msg.includes("message_not_found")) {
      return NextResponse.json({ error: "message_not_found" }, { status: 404 });
    }
    if (msg.includes("cannot_report_own_message")) {
      return NextResponse.json(
        { error: "cannot_report_own_message" },
        { status: 400 },
      );
    }
    return NextResponse.json({ error: "report_not_saved" }, { status: 400 });
  }

  return NextResponse.json({ reportId: String(data) }, { status: 201 });
}
