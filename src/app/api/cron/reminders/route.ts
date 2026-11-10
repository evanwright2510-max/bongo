import { supabaseAdmin } from "@/lib/supabase/server";
import { cronAuthorized, pushToUser } from "@/lib/push";

export const maxDuration = 300;

/**
 * Two daily jobs (see vercel.json):
 *  ?type=due    morning: "4 concepts due today, about 12 minutes"
 *  ?type=streak evening: streak-saver for anyone who studied yesterday but not today
 */
export async function GET(req: Request) {
  if (!cronAuthorized(req)) return new Response("Unauthorized", { status: 401 });
  const type = new URL(req.url).searchParams.get("type") === "streak" ? "streak" : "due";
  const admin = supabaseAdmin();

  const { data: subs } = await admin.from("push_subscriptions").select("user_id");
  const userIds = [...new Set((subs ?? []).map((s) => s.user_id))];
  let sent = 0;

  for (const userId of userIds) {
    const { data: p } = await admin
      .from("profiles")
      .select("streak_days,last_study_date,timezone")
      .eq("id", userId)
      .single();
    const tz = p?.timezone || "America/New_York";
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(new Date());

    if (type === "due") {
      const { count } = await admin
        .from("concepts")
        .select("id", { count: "exact", head: true })
        .eq("user_id", userId)
        .lte("due_at", new Date().toISOString());
      if (!count) continue;
      const minutes = Math.max(5, Math.min(30, count * 2));
      sent += await pushToUser(userId, {
        title: `${count} concept${count === 1 ? "" : "s"} due today`,
        body: `About ${minutes} minutes. Knock it out between classes.`,
        url: "/study",
        tag: "due",
      });
    } else {
      const yesterday = new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(new Date(Date.now() - 86_400_000));
      if (!p || p.streak_days < 1 || p.last_study_date === today || p.last_study_date !== yesterday) continue;
      sent += await pushToUser(userId, {
        title: `Your ${p.streak_days}-day streak ends at midnight`,
        body: "One quick explain keeps it alive. Two minutes.",
        url: "/study",
        tag: "streak",
      });
    }
  }
  return Response.json({ type, users: userIds.length, sent });
}
