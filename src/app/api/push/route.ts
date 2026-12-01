import { errorResponse, HttpError, requireUserId, supabaseAdmin } from "@/lib/supabase/server";
import { pushToUser } from "@/lib/push";

type Sub = { endpoint: string; keys: { p256dh: string; auth: string } };

/** Saves this phone's push subscription and sends a welcome notification. */
export async function POST(req: Request) {
  try {
    const userId = await requireUserId();
    const sub = (await req.json()) as Sub;
    if (!sub?.endpoint?.startsWith("https://") || !sub.keys?.p256dh || !sub.keys?.auth) {
      throw new HttpError(400, "That notification setup didn't come through.");
    }
    const admin = supabaseAdmin();
    await admin
      .from("push_subscriptions")
      .upsert(
        { user_id: userId, endpoint: sub.endpoint, p256dh: sub.keys.p256dh, auth: sub.keys.auth },
        { onConflict: "endpoint" }
      );
    await pushToUser(userId, {
      title: "Reminders are on",
      body: "You'll get one when reviews are due, and one in the evening if your streak is at risk.",
      url: "/home",
      tag: "welcome",
    });
    return Response.json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function DELETE(req: Request) {
  try {
    const userId = await requireUserId();
    const { endpoint } = (await req.json()) as { endpoint: string };
    await supabaseAdmin().from("push_subscriptions").delete().eq("user_id", userId).eq("endpoint", endpoint);
    return Response.json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}
