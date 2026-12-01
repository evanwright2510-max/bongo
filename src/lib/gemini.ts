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

/** Thrown when Gemini stays overloaded after retries; the message is safe to show students. */
export class GeminiBusyError extends Error {
  constructor() {
    super("Bongo's AI is swamped right now. Give it a minute and try again.");
    this.name = "GeminiBusyError";
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const RETRY_WAITS = [1500, 4000]; // per model: try, wait, try, wait, try

/**
 * Calls Gemini and parses a JSON response.
 * Overload (503/429) and server errors retry with backoff, then fall back to the other model tier,
 * since demand spikes usually hit one model at a time. Bad JSON retries too. Other 4xx fail fast.
 */
export async function generateJSON<T>(model: string, parts: Part[], temperature = 0.4): Promise<T> {
  const fallback = model === SMART ? FAST : SMART;
  const models = fallback && fallback !== model ? [model, fallback] : [model];
  let lastErr: unknown;
  let busy = false;

  for (const m of models) {
    for (let attempt = 0; attempt <= RETRY_WAITS.length; attempt++) {
      if (attempt > 0) await sleep(RETRY_WAITS[attempt - 1] + Math.random() * 500);
      let res: Response;
      try {
        res = await fetch(`${BASE}/v1beta/models/${m}:generateContent`, {
          method: "POST",
          headers: { "content-type": "application/json", "x-goog-api-key": key() },
          body: JSON.stringify({
            contents: [{ role: "user", parts }],
            // Gemini 3.x ignores temperature; only send it to older models (e.g. when overridden by env).
            generationConfig: {
              responseMimeType: "application/json",
              ...(m.startsWith("gemini-2") ? { temperature } : {}),
            },
          }),
        });
      } catch (e) {
        lastErr = e; // network hiccup: retry
        continue;
      }

      if (!res.ok) {
        const body = (await res.text()).slice(0, 300);
        lastErr = new Error(`Gemini ${res.status}: ${body}`);
        console.error(`[gemini] ${m} attempt ${attempt + 1}: ${res.status} ${body}`);
        if (res.status === 503 || res.status === 429 || res.status >= 500) {
          busy = busy || res.status === 503 || res.status === 429;
          continue;
        }
        throw lastErr; // bad request, bad key, missing model: retrying won't help
      }

      try {
        const json = await res.json();
        const text: string =
          json?.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text ?? "").join("") ?? "";
        return parseModelJSON<T>(text);
      } catch (e) {
        lastErr = e; // malformed JSON: ask again
      }
    }
  }
  if (busy) throw new GeminiBusyError();
  throw lastErr instanceof Error ? lastErr : new Error("Gemini request failed");
}

function stripFences(s: string) {
  return s.trim().replace(/^```(?:json)?\s*/i, "").replace(/```$/, "").trim();
}

/**
 * Parses model JSON that may contain LaTeX. Models sometimes write "\frac" with one backslash:
 * invalid escapes like \s or \l are doubled before parsing, and escapes that parse as control
 * characters inside $...$ math (\f in \frac, \t in \theta, \b in \beta, \r in \right, \n in \neq)
 * are turned back into LaTeX commands.
 */
export function parseModelJSON<T>(raw: string): T {
  const text = stripFences(raw);
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    parsed = JSON.parse(text.replace(/\\(?!["\\/bfnrt]|u[0-9a-fA-F]{4})/g, "\\\\"));
  }
  return fixMath(parsed) as T;
}

const CONTROL_TO_LATEX: Record<string, string> = { "\f": "\\f", "\t": "\\t", "\b": "\\b", "\r": "\\r", "\n": "\\n", "\v": "\\v" };

function repairMathSpan(span: string) {
  // Inside math, a control character followed by a letter is a LaTeX command that lost its backslash.
  // Display math ($$...$$) can hold real line breaks, so newlines are only repaired in inline math.
  const chars = span.startsWith("$$") ? /[\f\t\b\r\v](?=[a-zA-Z])/g : /[\f\t\b\r\n\v](?=[a-zA-Z])/g;
  return span.replace(chars, (c) => CONTROL_TO_LATEX[c] ?? c);
}

function fixMath(v: unknown): unknown {
  if (typeof v === "string") {
    if (!v.includes("$") && !/[\f\b\v]/.test(v)) return v;
    return v.replace(/\$\$[\s\S]+?\$\$|\$[^$]+?\$/g, repairMathSpan).replace(/[\f\b\v](?=[a-zA-Z])/g, (c) => CONTROL_TO_LATEX[c] ?? c);
  }
  if (Array.isArray(v)) return v.map(fixMath);
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, fixMath(x)]));
  return v;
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
