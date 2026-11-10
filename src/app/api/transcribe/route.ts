import { errorResponse, HttpError, requireUserId, spend } from "@/lib/supabase/server";
import { FAST, generateJSON } from "@/lib/gemini";
import { transcribePrompt } from "@/lib/prompts";

/** Backup speech-to-text for phones without built-in speech recognition. */
export async function POST(req: Request) {
  try {
    const userId = await requireUserId();
    const form = await req.formData();
    const audio = form.get("audio");
    if (!(audio instanceof Blob) || audio.size === 0) throw new HttpError(400, "No audio came through.");
    if (audio.size > 4_000_000) throw new HttpError(413, "That recording is too long. Keep answers under 3 minutes.");

    await spend(userId, "ai_calls");
    const mime = (audio.type || "audio/webm").split(";")[0].replace("video/", "audio/");
    const data = Buffer.from(await audio.arrayBuffer()).toString("base64");
    const out = await generateJSON<{ text: string }>(FAST, [
      { text: transcribePrompt() },
      { inline_data: { mime_type: mime, data } },
    ], 0);
    return Response.json({ text: out.text ?? "" });
  } catch (e) {
    return errorResponse(e);
  }
}
