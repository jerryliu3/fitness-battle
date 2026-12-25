import { NextResponse } from "next/server";
import { isMessageReactionKey } from "@fitness-battle/shared";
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
    reactionKey?: unknown;
  } | null;
  if (!isMessageReactionKey(body?.reactionKey)) {
    return NextResponse.json({ error: "invalid_reaction" }, { status: 400 });
  }

  const db = await createRequestClient(request);
  const { data, error } = await db.rpc("toggle_message_reaction", {
    p_message_id: id,
    p_reaction_key: body.reactionKey,
  });

  if (error || !data) {
    const msg = error?.message ?? "";
    if (msg.includes("message_not_found")) {
      return NextResponse.json({ error: "message_not_found" }, { status: 404 });
    }
    return NextResponse.json(
      { error: "reaction_not_saved" },
      { status: 400 },
    );
  }

  return NextResponse.json(data);
}
