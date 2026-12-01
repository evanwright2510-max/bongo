import { supabaseAdmin } from "@/lib/supabase/server";
import { cronAuthorized, pushToUser } from "@/lib/push";

export const maxDuration = 300;

/**
 * Two daily jobs (see vercel.json):
 *  ?type=due    morning: "4 due today, about 12 minutes", and missed-day rank decay for everyone placed
 *  ?type=streak evening: streak reminder for anyone who studied yesterday but not today
 */
export async function GET(req: Request) {
  if (!cronAuthorized(req)) return new Response("Unauthorized", { status: 401 });
  const type = new URL(req.url).searchParams.get("type") === "streak" ? "streak" : "due";
  const admin = supabaseAdmin();

  if (type === "due") {
    // Missed days cost rank points even for people without notifications, so the board stays honest.
    const { data: placed } = await admin.from("profiles").select("id").gte("matches_played", 5);
    for (const p of placed ?? []) await admin.rpc("apply_rank_decay", { p_user: p.id });
  }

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
        title: `${count} due today`,
        body: `About ${minutes} minutes.`,
        url: "/study",
        tag: "due",
      });
    } else {
      const yesterday = new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(new Date(Date.now() - 86_400_000));
      if (!p || p.streak_days < 1 || p.last_study_date === today || p.last_study_date !== yesterday) continue;
      sent += await pushToUser(userId, {
        title: `${p.streak_days}-day streak`,
        body: "Study before midnight to keep it.",
        url: "/study",
        tag: "streak",
      });
    }
  }
  return Response.json({ type, users: userIds.length, sent });
}
