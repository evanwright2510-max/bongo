import { errorResponse, requireUserId, supabaseAdmin } from "@/lib/supabase/server";

export type MatchResult =
  | { recorded: false; items: number; needed: number }
  | {
      recorded: true;
      items: number;
      avg: number;
      delta: number;
      mmr: number;
      placement: boolean;
      matches_played: number;
      rerated: boolean;
    };

/**
 * Rates today's study as a ranked match (one per local day; later sessions re-rate the day).
 * All math is in the `rate_today` database function so it can't be changed from the browser.
 */
export async function POST() {
  try {
    const userId = await requireUserId();
    const { data, error } = await supabaseAdmin().rpc("rate_today", { p_user: userId });
    if (error) throw error;
    return Response.json(data as MatchResult);
  } catch (e) {
    return errorResponse(e);
  }
}
