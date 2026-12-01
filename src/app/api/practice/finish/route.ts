import { errorResponse, HttpError, requireUserId, supabaseAdmin } from "@/lib/supabase/server";

/** Closes a practice test and stores the final score (unanswered problems count as 0). */
export async function POST(req: Request) {
  try {
    const userId = await requireUserId();
    const { testId } = (await req.json()) as { testId: string };
    const admin = supabaseAdmin();
    const { data: test } = await admin
      .from("practice_tests")
      .select("id,problems,results,finished_at,score_percent")
      .eq("id", testId)
      .eq("user_id", userId)
      .single();
    if (!test) throw new HttpError(404, "Couldn't find that test.");

    const problems = test.problems as unknown[];
    const results = (test.results as ({ score: number } | null)[]) ?? [];
    const earned = problems.reduce<number>((sum, _, i) => sum + (results[i]?.score ?? 0), 0);
    const score = Math.round((earned / (problems.length * 5)) * 1000) / 10;

    if (!test.finished_at) {
      await admin
        .from("practice_tests")
        .update({ finished_at: new Date().toISOString(), score_percent: score })
        .eq("id", test.id);
    }
    return Response.json({ score_percent: test.finished_at ? test.score_percent : score });
  } catch (e) {
    return errorResponse(e);
  }
}
