import { errorResponse, HttpError, requireUserId, spend, supabaseAdmin } from "@/lib/supabase/server";
import { SMART, generateJSON } from "@/lib/gemini";
import { practiceTestPrompt, type Concept } from "@/lib/prompts";

export const maxDuration = 120;

const COUNTS = [5, 8, 10, 12];
const MINUTES = [20, 30, 45, 60, 90];

/** Starts a timed practice test: picks problem types (weakest and most important first) and writes problems. */
export async function POST(req: Request) {
  try {
    const userId = await requireUserId();
    const { examId, count, minutes } = (await req.json()) as { examId: string; count: number; minutes: number };
    if (!COUNTS.includes(count)) throw new HttpError(400, "Pick 5, 8, 10, or 12 problems.");
    if (!MINUTES.includes(minutes)) throw new HttpError(400, "Pick a time limit.");

    const admin = supabaseAdmin();
    const { data: exam } = await admin
      .from("exams")
      .select("id,kind,courses(name)")
      .eq("id", examId)
      .eq("user_id", userId)
      .single();
    if (!exam) throw new HttpError(404, "Couldn't find that exam.");
    if (exam.kind !== "problems") throw new HttpError(400, "Practice tests are for problem-based exams.");

    const { data: concepts } = await admin
      .from("concepts")
      .select("id,title,summary,key_points,misconceptions,source_excerpt,importance,strength,review_count")
      .eq("exam_id", examId)
      .eq("user_id", userId);
    if (!concepts?.length) throw new HttpError(400, "Add notes to this exam first.");

    // Weakest first (unseen counts as weakest), then most important. Cycle if there are fewer types than problems.
    const ordered = [...concepts].sort(
      (a, b) => (a.review_count ? a.strength : -1) - (b.review_count ? b.strength : -1) || b.importance - a.importance
    );
    const slots = Array.from({ length: count }, (_, i) => ordered[i % ordered.length]);

    await spend(userId, "ai_calls");
    const course = (exam.courses as unknown as { name: string } | null)?.name ?? "this class";
    const out = await generateJSON<{ problems: string[] }>(SMART, [
      { text: practiceTestPrompt(course, slots as unknown as Concept[]) },
    ]);
    const texts = Array.isArray(out.problems) ? out.problems : [];
    const problems = slots
      .map((c, i) => ({ concept_id: c.id, title: c.title, problem: String(texts[i] ?? "").trim() }))
      .filter((p) => p.problem);
    if (problems.length < Math.min(3, count)) throw new HttpError(502, "Bongo couldn't write the test. Try again.");

    const { data: test, error } = await admin
      .from("practice_tests")
      .insert({ user_id: userId, exam_id: examId, minutes, problems, results: problems.map(() => null) })
      .select("id,minutes,problems,started_at")
      .single();
    if (error) throw error;
    return Response.json(test);
  } catch (e) {
    return errorResponse(e);
  }
}
