import { errorResponse, HttpError, requireUserId, supabaseAdmin } from "@/lib/supabase/server";

/** Logs a real test score. */
export async function POST(req: Request) {
  try {
    const userId = await requireUserId();
    const b = (await req.json()) as {
      title: string;
      courseName?: string;
      examId?: string;
      scorePercent: number;
      takenOn?: string;
    };
    const score = Number(b.scorePercent);
    if (!b.title?.trim()) throw new HttpError(400, "Name the test.");
    if (!Number.isFinite(score) || score < 0 || score > 100) throw new HttpError(400, "Enter a score from 0 to 100.");

    const admin = supabaseAdmin();
    if (b.examId) {
      const { data } = await admin.from("exams").select("id").eq("id", b.examId).eq("user_id", userId).single();
      if (!data) throw new HttpError(404, "Couldn't find that exam.");
    }

    const { error } = await admin.from("test_results").insert({
      user_id: userId,
      exam_id: b.examId || null,
      title: b.title.trim().slice(0, 120),
      course_name: b.courseName?.trim().slice(0, 80) || null,
      score_percent: Math.round(score * 10) / 10,
      taken_on: b.takenOn || new Date().toISOString().slice(0, 10),
    });
    if (error) throw error;

    await admin.rpc("refresh_profile", { p_user: userId });
    return Response.json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}
