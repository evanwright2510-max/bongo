import { errorResponse, HttpError, requireUserId, spend, supabaseAdmin } from "@/lib/supabase/server";
import { bytesToPart, generateJSON, INLINE_LIMIT, SMART, type Part } from "@/lib/gemini";
import { extractPrompt, type ExamKind, type ExtractedConcept } from "@/lib/prompts";
import { buildPlan } from "@/lib/srs";

export const maxDuration = 300;

type Body = {
  courseId?: string;
  courseName?: string;
  examId?: string;
  examTitle?: string;
  examDate?: string; // YYYY-MM-DD
  examKind?: ExamKind;
  inputKind: "pdf" | "text" | "image" | "audio";
  title?: string;
  text?: string;
  storagePaths?: string[]; // uploads/{userId}/...
  mimeTypes?: string[];
};

const MAX_TEXT = 200_000;

/** Adds class material: creates course/exam if needed, reads it with Gemini, builds concepts + plan. */
export async function POST(req: Request) {
  let docId: string | null = null;
  const admin = supabaseAdmin();
  const cleanups: (() => Promise<void>)[] = [];
  let paths: string[] = [];

  try {
    const userId = await requireUserId();
    const body = (await req.json()) as Body;
    paths = body.storagePaths ?? [];

    // Every storage path must live in this user's folder
    if (paths.some((p) => !p.startsWith(`${userId}/`))) throw new HttpError(403, "That file isn't yours.");
    if (body.inputKind === "text" && !body.text?.trim()) throw new HttpError(400, "Paste some notes first.");
    if (body.inputKind !== "text" && paths.length === 0) throw new HttpError(400, "Add a file first.");

    await spend(userId, "uploads");

    // ---- Course
    let courseId = body.courseId;
    let courseName = body.courseName?.trim() || "";
    if (courseId) {
      const { data } = await admin.from("courses").select("id,name").eq("id", courseId).eq("user_id", userId).single();
      if (!data) throw new HttpError(404, "Couldn't find that class.");
      courseName = data.name;
    } else {
      if (!courseName) throw new HttpError(400, "Name the class.");
      const { data, error } = await admin.from("courses").insert({ user_id: userId, name: courseName }).select("id").single();
      if (error) throw error;
      courseId = data.id;
    }

    // ---- Exam
    let examId = body.examId;
    let kind: ExamKind = body.examKind ?? "concepts";
    let examDate: Date | null = null;
    if (examId) {
      const { data } = await admin.from("exams").select("id,kind,exam_date").eq("id", examId).eq("user_id", userId).single();
      if (!data) throw new HttpError(404, "Couldn't find that exam.");
      kind = data.kind;
      examDate = new Date(data.exam_date + "T12:00:00");
    } else {
      if (!body.examTitle?.trim() || !body.examDate) throw new HttpError(400, "Give the exam a name and a date.");
      const { data, error } = await admin
        .from("exams")
        .insert({ user_id: userId, course_id: courseId, title: body.examTitle.trim(), exam_date: body.examDate, kind })
        .select("id")
        .single();
      if (error) throw error;
      examId = data.id;
      examDate = new Date(body.examDate + "T12:00:00");
    }

    // ---- Document row
    const { data: doc, error: docErr } = await admin
      .from("documents")
      .insert({
        user_id: userId,
        course_id: courseId,
        exam_id: examId,
        title: body.title?.trim() || defaultTitle(body.inputKind),
        kind: body.inputKind,
        raw_text: body.inputKind === "text" ? body.text!.slice(0, MAX_TEXT) : null,
        status: "processing",
      })
      .select("id")
      .single();
    if (docErr) throw docErr;
    docId = doc.id;

    // ---- Read the material
    const parts: Part[] = [];
    if (body.inputKind === "text") {
      parts.push({ text: extractPrompt(kind, "text", courseName, body.text!.slice(0, MAX_TEXT)) });
    } else {
      parts.push({ text: extractPrompt(kind, body.inputKind, courseName, undefined, paths.length) });
      // Inline parts share one request, so keep their total under the inline limit; the rest go through the Files API.
      let inlineBytes = 0;
      for (let i = 0; i < paths.length; i++) {
        const { data: blob, error } = await admin.storage.from("uploads").download(paths[i]);
        if (error || !blob) throw new Error("Couldn't read the uploaded file.");
        const mime = body.mimeTypes?.[i] || blob.type || "application/octet-stream";
        const bytes = await blob.arrayBuffer();
        const allowInline = inlineBytes + bytes.byteLength <= INLINE_LIMIT;
        if (allowInline) inlineBytes += bytes.byteLength;
        const { part, cleanup } = await bytesToPart(bytes, normalizeMime(mime), paths[i], allowInline);
        parts.push(part);
        cleanups.push(cleanup);
      }
    }

    const result = await generateJSON<{ concepts: ExtractedConcept[] }>(SMART, parts, 0.2);
    const concepts = (result.concepts ?? []).filter((c) => c?.title && c?.summary).slice(0, paths.length > 1 ? 100 : 40);
    if (concepts.length === 0) {
      throw new HttpError(422, "Bongo couldn't find study material in that. Try clearer notes or a different file.");
    }

    const now = new Date();
    const { error: cErr } = await admin.from("concepts").insert(
      concepts.map((c) => ({
        user_id: userId,
        course_id: courseId,
        exam_id: examId,
        document_id: docId,
        title: c.title.slice(0, 200),
        summary: c.summary.slice(0, 1000),
        key_points: (c.key_points ?? []).slice(0, 8),
        misconceptions: (c.misconceptions ?? []).slice(0, 4),
        source_excerpt: c.source_excerpt?.slice(0, 400) ?? null,
        importance: [1, 2, 3].includes(c.importance) ? c.importance : 2,
        due_at: now.toISOString(),
      }))
    );
    if (cErr) throw cErr;

    // ---- Rebuild the plan for this exam
    if (examDate) {
      const { count } = await admin.from("concepts").select("id", { count: "exact", head: true }).eq("exam_id", examId);
      await admin.from("sessions").delete().eq("exam_id", examId).is("completed_at", null);
      const plan = buildPlan(now, examDate, count ?? concepts.length);
      await admin.from("sessions").insert(plan.map((s) => ({ ...s, user_id: userId, exam_id: examId })));
    }

    await admin.from("documents").update({ status: "ready" }).eq("id", docId);
    return Response.json({ examId, courseId, added: concepts.length, kind });
  } catch (e) {
    if (docId) {
      await admin
        .from("documents")
        .update({ status: "failed", error: e instanceof Error ? e.message.slice(0, 500) : "failed" })
        .eq("id", docId);
    }
    return errorResponse(e);
  } finally {
    // Uploaded files are only needed for reading. Delete them to save space.
    await Promise.all(cleanups.map((c) => c()));
    if (paths.length) await admin.storage.from("uploads").remove(paths).catch(() => {});
  }
}

function defaultTitle(kind: string) {
  return { pdf: "Slides", text: "Pasted notes", image: "Photos of notes", audio: "Lecture recording" }[kind] ?? "Notes";}

function normalizeMime(m: string) {
  // Browsers record lectures as webm/mp4 containers; Gemini wants the audio type.
  if (m.startsWith("audio/webm") || m === "video/webm") return "audio/webm";
  if (m.startsWith("audio/mp4") || m === "video/mp4" || m === "audio/x-m4a" || m === "audio/m4a") return "audio/mp4";
  if (m === "image/heic" || m === "image/heif") return m;
  return m.split(";")[0];
}
