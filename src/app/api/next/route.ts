import { errorResponse, HttpError, requireUserId, spend, supabaseAdmin } from "@/lib/supabase/server";
import { FAST, SMART, generateJSON } from "@/lib/gemini";
import { explainQuestion, problemPrompt, quizPrompt, type Concept } from "@/lib/prompts";

/** Picks how Bongo asks about a concept next: explain it, a quiz question, or a practice problem. */
export async function POST(req: Request) {
  try {
    const userId = await requireUserId();
    const { conceptId } = (await req.json()) as { conceptId: string };
    const admin = supabaseAdmin();

    const { data: concept } = await admin
      .from("concepts")
      .select("id,title,summary,key_points,misconceptions,source_excerpt,importance,review_count,exam_id,exams(kind)")
      .eq("id", conceptId)
      .eq("user_id", userId)
      .single();
    if (!concept) throw new HttpError(404, "Couldn't find that concept.");

    const kind = (concept.exams as unknown as { kind: string } | null)?.kind ?? "concepts";
    const { data: recent } = await admin
      .from("attempts")
      .select("mode,feedback")
      .eq("concept_id", conceptId)
      .order("created_at", { ascending: false })
      .limit(4);

    const gaps = (recent ?? [])
      .flatMap((a) => {
        const f = a.feedback as { missing?: string[]; incorrect?: string[] } | null;
        return [...(f?.missing ?? []), ...(f?.incorrect ?? [])];
      })
      .slice(0, 6);

    if (kind === "problems") {
      await spend(userId, "ai_calls");
      const p = await generateJSON<{ problem: string }>(SMART, [
        { text: problemPrompt(concept as unknown as Concept, gaps) },
      ], 0.8);
      if (!p.problem?.trim()) throw new HttpError(502, "Bongo couldn't write a problem. Tap Skip or try again.");
      // Practice problems are on-screen only (no voice), so there's nothing to speak.
      return Response.json({ mode: "problem", prompt: p.problem, spoken: "", kind });
    }

    const lastMode = recent?.find((a) => a.mode !== "reexplain")?.mode;
    const useQuiz = concept.review_count > 0 && lastMode === "explain";

    if (useQuiz) {
      await spend(userId, "ai_calls");
      const q = await generateJSON<{ question: string }>(FAST, [
        { text: quizPrompt(concept as unknown as Concept, gaps) },
      ], 0.7);
      return Response.json({ mode: "quiz", prompt: q.question, spoken: q.question, kind });
    }

    const prompt = explainQuestion(concept.title, concept.review_count);
    return Response.json({ mode: "explain", prompt, spoken: prompt, kind });
  } catch (e) {
    return errorResponse(e);
  }
}
