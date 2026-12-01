import katex from "katex";
import "katex/dist/katex.min.css";
import { Fragment, useMemo } from "react";

/**
 * Renders text with LaTeX math: $inline$, $$display$$, \(inline\), \[display\].
 * Everything else stays plain text (line breaks kept). **bold** is supported for step labels.
 * KaTeX escapes its input and runs with trust off, so model output can't inject HTML.
 */
const MATH = /(\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\\\([\s\S]+?\\\)|\$(?=\S)(?:\\\$|[^$\n])+?(?<=\S)\$)/g;

type Piece = { math: false; text: string } | { math: true; html: string; display: boolean };

export function splitMath(text: string): Piece[] {
  const out: Piece[] = [];
  let last = 0;
  for (const m of text.matchAll(MATH)) {
    const raw = m[0];
    const at = m.index ?? 0;
    if (at > last) out.push({ math: false, text: text.slice(last, at) });
    const display = raw.startsWith("$$") || raw.startsWith("\\[");
    const src = display || raw.startsWith("\\(") ? raw.slice(2, -2) : raw.slice(1, -1);
    out.push({
      math: true,
      display,
      html: katex.renderToString(src.trim(), {
        displayMode: display,
        throwOnError: false,
        strict: "ignore",
        output: "htmlAndMathml",
      }),
    });
    last = at + raw.length;
  }
  if (last < text.length) out.push({ math: false, text: text.slice(last) });
  // Display math is already its own block, so drop the line break right before and after it
  // (otherwise pre-wrap turns those into extra blank lines).
  for (let i = 0; i < out.length; i++) {
    const p = out[i];
    if (!p.math || !p.display) continue;
    const prev = out[i - 1];
    const next = out[i + 1];
    if (prev && !prev.math) prev.text = prev.text.replace(/[ \t]*\n?[ \t]*$/, "");
    if (next && !next.math) next.text = next.text.replace(/^[ \t]*\n?[ \t]*/, "");
  }
  return out.filter((p) => p.math || p.text.length > 0);
}

function Plain({ text }: { text: string }) {
  const parts = text.split(/(\*\*[^*\n]+\*\*)/g);
  return (
    <>
      {parts.map((p, i) =>
        p.startsWith("**") && p.endsWith("**") && p.length > 4 ? <b key={i}>{p.slice(2, -2)}</b> : <Fragment key={i}>{p}</Fragment>
      )}
    </>
  );
}

export function MathText({ text, className = "" }: { text: string; className?: string }) {
  const pieces = useMemo(() => splitMath(text ?? ""), [text]);
  return (
    <div className={`math-text whitespace-pre-wrap break-words ${className}`}>
      {pieces.map((p, i) =>
        p.math ? (
          <span
            key={i}
            className={p.display ? "math-display" : "math-inline"}
            dangerouslySetInnerHTML={{ __html: p.html }}
          />
        ) : (
          <Plain key={i} text={p.text} />
        )
      )}
    </div>
  );
}

/** True when text has something MathText would render as math. */
export function hasMath(text: string) {
  return new RegExp(MATH.source).test(text);
}
