import "server-only";

/**
 * Minimal Gemini REST client. No SDK, so nothing breaks when SDK versions change.
 * Two model tiers keep costs low:
 *  - FAST  (default gemini-3.5-flash-lite): grading explanations, quiz questions, lessons
 *  - SMART (default gemini-3.8-flash): reading notes/lectures, math problems
 * Google closed the 2.5 models to new API users, so these are the current replacements.
 */
const BASE = "https://generativelanguage.googleapis.com";
export const FAST = process.env.GEMINI_MODEL_FAST || "gemini-3.5-flash-lite";
export const SMART = process.env.GEMINI_MODEL_SMART || "gemini-3.8-flash";

export const INLINE_LIMIT = 14 * 1024 * 1024; // above this, use the Files API

export type Part =
  | { text: string }
  | { inline_data: { mime_type: string; data: string } }
  | { file_data: { mime_type: string; file_uri: string } };

function key() {
  const k = process.env.GEMINI_API_KEY;
  if (!k) throw new Error("GEMINI_API_KEY is not set");
  return k;
}

/** Calls Gemini and parses a JSON response. Retries once on bad JSON or a 5xx. */
export async function generateJSON<T>(model: string, parts: Part[], temperature = 0.4): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetch(`${BASE}/v1beta/models/${model}:generateContent`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-goog-api-key": key() },
        body: JSON.stringify({
          contents: [{ role: "user", parts }],
          // Gemini 3.x ignores temperature; only send it to older models (e.g. when overridden by env).
          generationConfig: {
            responseMimeType: "application/json",
            ...(model.startsWith("gemini-2") ? { temperature } : {}),
          },
        }),
      });
      if (!res.ok) {
        const body = await res.text();
        if (res.status >= 500 || res.status === 429) {
          lastErr = new Error(`Gemini ${res.status}: ${body.slice(0, 300)}`);
          await new Promise((r) => setTimeout(r, 1500));
          continue;
        }
        throw new Error(`Gemini ${res.status}: ${body.slice(0, 300)}`);
      }
      const json = await res.json();
      const text: string =
        json?.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text ?? "").join("") ?? "";
      return JSON.parse(stripFences(text)) as T;
    } catch (e) {
      lastErr = e;
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error("Gemini request failed");
}

function stripFences(s: string) {
  return s.trim().replace(/^```(?:json)?\s*/i, "").replace(/```$/, "").trim();
}

/**
 * Turns raw bytes into a Gemini part, uploading through the Files API when large.
 * Pass allowInline=false when other inline parts would push the request past Gemini's size limit.
 */
export async function bytesToPart(
  bytes: ArrayBuffer,
  mimeType: string,
  name: string,
  allowInline = true
): Promise<{ part: Part; cleanup: () => Promise<void> }> {
  if (allowInline && bytes.byteLength <= INLINE_LIMIT) {
    return {
      part: { inline_data: { mime_type: mimeType, data: Buffer.from(bytes).toString("base64") } },
      cleanup: async () => {},
    };
  }

  // Resumable upload: start, then upload + finalize
  const start = await fetch(`${BASE}/upload/v1beta/files`, {
    method: "POST",
    headers: {
      "x-goog-api-key": key(),
      "X-Goog-Upload-Protocol": "resumable",
      "X-Goog-Upload-Command": "start",
      "X-Goog-Upload-Header-Content-Length": String(bytes.byteLength),
      "X-Goog-Upload-Header-Content-Type": mimeType,
      "content-type": "application/json",
    },
    body: JSON.stringify({ file: { display_name: name } }),
  });
  const uploadUrl = start.headers.get("x-goog-upload-url");
  if (!start.ok || !uploadUrl) throw new Error(`Gemini upload start failed (${start.status})`);

  const up = await fetch(uploadUrl, {
    method: "POST",
    headers: {
      "Content-Length": String(bytes.byteLength),
      "X-Goog-Upload-Offset": "0",
      "X-Goog-Upload-Command": "upload, finalize",
    },
    body: Buffer.from(bytes),
  });
  if (!up.ok) throw new Error(`Gemini upload failed (${up.status})`);
  let file = (await up.json()).file as { name: string; uri: string; state: string; mimeType: string };

  // Audio/video files need processing before use
  for (let i = 0; i < 90 && file.state === "PROCESSING"; i++) {
    await new Promise((r) => setTimeout(r, 2000));
    const poll = await fetch(`${BASE}/v1beta/${file.name}`, { headers: { "x-goog-api-key": key() } });
    file = await poll.json();
  }
  if (file.state !== "ACTIVE") throw new Error("Gemini couldn't process that file.");

  return {
    part: { file_data: { mime_type: file.mimeType || mimeType, file_uri: file.uri } },
    cleanup: async () => {
      await fetch(`${BASE}/v1beta/${file.name}`, {
        method: "DELETE",
        headers: { "x-goog-api-key": key() },
      }).catch(() => {});
    },
  };
}
