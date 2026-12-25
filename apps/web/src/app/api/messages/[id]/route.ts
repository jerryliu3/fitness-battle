import { NextResponse } from "next/server";
import { resolveRequestUserId } from "@/lib/auth/request-user";
import { createRequestClient } from "@/lib/supabase/request";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function DELETE(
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

  const db = await createRequestClient(request);
  const { data, error } = await db.rpc("soft_delete_contextual_message", {
    p_message_id: id,
  });

  if (error) {
    return NextResponse.json({ error: "message_not_deleted" }, { status: 400 });
  }
  if (!data) {
    return NextResponse.json({ error: "message_not_found" }, { status: 404 });
  }
  return NextResponse.json({ deleted: true });
}
