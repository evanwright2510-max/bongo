import { errorResponse, HttpError, requireUserId, spend, supabaseAdmin } from "@/lib/supabase/server";
import { SMART, generateJSON, type Part } from "@/lib/gemini";
import { gradeProblemPrompt, type Concept, type Grade } from "@/lib/prompts";
import { nextReview } from "@/lib/srs";

export const maxDuration = 60;

type Body = { testId: string; index: number; response: string; imageBase64?: string };

/** Grades one practice-test answer. It also counts as a practice attempt (schedule, streak, daily match). */
export async function POST(req: Request) {
  try {
    const userId = await requireUserId();
    const body = (await req.json()) as Body;
    const response = (body.response ?? "").slice(0, 8000);
    if (body.imageBase64 && body.imageBase64.length > 5_500_000) throw new HttpError(413, "That photo is too big.");

    const admin = supabaseAdmin();
    const { data: test } = await admin
      .from("practice_tests")
      .select("id,problems,finished_at")
      .eq("id", body.testId)
      .eq("user_id", userId)
      .single();
    if (!test) throw new HttpError(404, "Couldn't find that test.");
    const problems = test.problems as { concept_id: string; problem: string }[];
    const item = problems[body.index];
    if (!item) throw new HttpError(400, "That problem isn't on this test.");

    const blank: Grade = {
      score: 0,
      covered: [],
      missing: [],
      incorrect: [],
      feedback: "No answer was handed in for this one.",
      follow_up_question: "",
    };

    let grade: Grade = blank;
    const { data: c } = await admin
      .from("concepts")
      .select("*, exams(exam_date)")
      .eq("id", item.concept_id)
      .eq("user_id", userId)
      .single();

    if (response.trim() || body.imageBase64) {
      if (!c) throw new HttpError(404, "Couldn't find that problem type.");
      await spend(userId, "ai_calls");
      const parts: Part[] = [{ text: gradeProblemPrompt(c as Concept, item.problem, response, !!body.imageBase64) }];
      if (body.imageBase64) parts.push({ inline_data: { mime_type: "image/jpeg", data: body.imageBase64 } });
      grade = await generateJSON<Grade>(SMART, parts, 0.1);
      grade.score = Math.max(0, Math.min(5, Math.round(Number(grade.score) || 0)));
      for (const k of ["covered", "missing", "incorrect"] as const) grade[k] = Array.isArray(grade[k]) ? grade[k] : [];
      for (const k of ["feedback", "correct_answer", "solution"] as const) {
        if (grade[k] !== undefined && typeof grade[k] !== "string") grade[k] = String(grade[k]);
      }

      const now = new Date();
      const examDate = (c.exams as { exam_date: string } | null)?.exam_date;
      await admin
        .from("concepts")
        .update(nextReview(c, grade.score, now, examDate ? new Date(examDate + "T12:00:00") : null))
        .eq("id", c.id);
      await admin.from("attempts").insert({
        user_id: userId,
        concept_id: c.id,
        mode: "problem",
        prompt: item.problem.slice(0, 2000),
        response: response || "(photo of work)",
        score: grade.score,
        feedback: grade,
      });
      await admin.rpc("refresh_profile", { p_user: userId });
    }

    // Read-modify-write the one slot; answers are graded one at a time from the same device.
    const { data: fresh } = await admin.from("practice_tests").select("results").eq("id", test.id).single();
    const results = Array.isArray(fresh?.results) ? [...fresh.results] : problems.map(() => null);
    results[body.index] = grade;
    await admin.from("practice_tests").update({ results }).eq("id", test.id);

    return Response.json({ grade });
  } catch (e) {
    return errorResponse(e);
  }
}
