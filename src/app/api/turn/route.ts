import { errorResponse, HttpError, requireUserId, spend, supabaseAdmin } from "@/lib/supabase/server";
import { FAST, SMART, generateJSON, type Part } from "@/lib/gemini";
import { deepDivePrompt, gradePrompt, gradeProblemPrompt, type Concept, type Grade } from "@/lib/prompts";
import { afterReexplain, nextReview } from "@/lib/srs";

export const maxDuration = 60;

type Body = {
  conceptId: string;
  mode: "explain" | "quiz" | "reexplain" | "problem";
  prompt: string;
  response: string;
  imageBase64?: string; // photo of handwritten work (jpeg, already resized on the phone)
};

/** One turn of the loop: grade -> update spaced repetition -> lesson on gaps -> score, streak, badges. */
export async function POST(req: Request) {
  try {
    const userId = await requireUserId();
    const body = (await req.json()) as Body;
    const response = (body.response ?? "").slice(0, 8000);
    if (!response.trim() && !body.imageBase64) throw new HttpError(400, "Say or write something first.");
    if (body.imageBase64 && body.imageBase64.length > 5_500_000) throw new HttpError(413, "That photo is too big.");

    const admin = supabaseAdmin();
    const { data: c } = await admin
      .from("concepts")
      .select("*, exams(kind,exam_date)")
      .eq("id", body.conceptId)
      .eq("user_id", userId)
      .single();
    if (!c) throw new HttpError(404, "Couldn't find that concept.");
    const exam = c.exams as { kind: "concepts" | "problems"; exam_date: string } | null;
    const kind = exam?.kind ?? "concepts";

    await spend(userId, "ai_calls");

    // ---- Diagnose
    let grade: Grade;
    if (body.mode === "problem") {
      const parts: Part[] = [{ text: gradeProblemPrompt(c as Concept, body.prompt, response, !!body.imageBase64) }];
      if (body.imageBase64) parts.push({ inline_data: { mime_type: "image/jpeg", data: body.imageBase64 } });
      grade = await generateJSON(SMART, parts, 0.1);
    } else {
      grade = await generateJSON(FAST, [{ text: gradePrompt(c as Concept, body.prompt, response, body.mode) }], 0.1);
    }
    grade.score = Math.max(0, Math.min(5, Math.round(Number(grade.score) || 0)));
    for (const k of ["covered", "missing", "incorrect"] as const) grade[k] = Array.isArray(grade[k]) ? grade[k] : [];
    for (const k of ["feedback", "correct_answer", "solution"] as const) {
      if (grade[k] !== undefined && typeof grade[k] !== "string") grade[k] = String(grade[k]);
    }

    // ---- Spaced repetition
    const now = new Date();
    const update =
      body.mode === "reexplain"
        ? afterReexplain(c, grade.score)
        : nextReview(c, grade.score, now, exam ? new Date(exam.exam_date + "T12:00:00") : null);
    await admin.from("concepts").update(update).eq("id", c.id);

    // ---- Dig deeper on gaps (not after a re-explain, so the loop ends).
    // Practice problems skip this: the grade already came back with a full worked solution.
    let lesson: string | null = null;
    if (grade.score <= 3 && body.mode !== "reexplain" && body.mode !== "problem") {
      try {
        await spend(userId, "ai_calls");
        const d = await generateJSON<{ lesson: string }>(FAST, [{ text: deepDivePrompt(c as Concept, grade, kind) }], 0.5);
        lesson = d.lesson;
      } catch {
        lesson = null; // a missing lesson shouldn't lose the graded attempt
      }
    }

    await admin.from("attempts").insert({
      user_id: userId,
      concept_id: c.id,
      mode: body.mode,
      prompt: body.prompt.slice(0, 2000),
      response: response || "(photo of work)",
      score: grade.score,
      feedback: grade,
      deep_dive: lesson,
    });

    // ---- Score, streak, badges
    const { data: before } = await admin.from("badges").select("code").eq("user_id", userId);
    await admin.rpc("refresh_profile", { p_user: userId });
    const [{ data: after }, { data: profile }] = await Promise.all([
      admin.from("badges").select("code").eq("user_id", userId),
      admin.from("profiles").select("streak_days,bongo_score,tier,timezone").eq("id", userId).single(),
    ]);
    const had = new Set((before ?? []).map((b) => b.code));
    const newBadges = (after ?? []).map((b) => b.code).filter((code) => !had.has(code));

    // ---- Mark today's planned session done once nothing for this exam is due
    if (c.exam_id) {
      const { count } = await admin
        .from("concepts")
        .select("id", { count: "exact", head: true })
        .eq("exam_id", c.exam_id)
        .lte("due_at", now.toISOString());
      if (!count) {
        const today = new Intl.DateTimeFormat("en-CA", { timeZone: profile?.timezone || "America/New_York" }).format(now);
        await admin
          .from("sessions")
          .update({ completed_at: now.toISOString() })
          .eq("exam_id", c.exam_id)
          .lte("scheduled_for", today)
          .is("completed_at", null);
      }
    }

    return Response.json({
      grade,
      lesson,
      next: lesson && kind === "concepts" ? "reexplain" : null,
      newBadges,
      profile,
    });
  } catch (e) {
    return errorResponse(e);
  }
}
