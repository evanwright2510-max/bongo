"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";
import { api, getDueQueue, type ConceptRow } from "@/lib/data";
import { useVoice } from "@/lib/voice";
import { blobToBase64, shrinkImage } from "@/lib/media";
import { BADGES } from "@/lib/badges";
import { ErrorNote, Screen, Thinking, TierChip } from "@/components/ui";
import { hasMath, MathText } from "@/components/math-text";

type Mode = "explain" | "quiz" | "reexplain" | "problem";
type Phase = "start" | "loading" | "asking" | "ready" | "listening" | "grading" | "feedback" | "done";
type Msg = {
  who: "bongo" | "me";
  text: string;
  score?: number;
  kind?: "lesson" | "prompt" | "feedback";
  answer?: string; // practice problems: final answer (LaTeX)
  image?: string; // object URL of a photo of their work
  solution?: string; // practice problems: worked solution (LaTeX)
  problem?: boolean;
};
type Grade = {
  score: number;
  covered: string[];
  missing: string[];
  incorrect: string[];
  feedback: string;
  correct_answer?: string;
  solution?: string;
};
type TurnResult = {
  grade: Grade;
  lesson: string | null;
  next: "reexplain" | null;
  newBadges: string[];
  profile: { streak_days: number; bongo_score: number; tier: string } | null;
};

export default function StudyPage() {
  return (
    <Suspense>
      <Study />
    </Suspense>
  );
}

function Study() {
  const examId = useSearchParams().get("exam");
  const voice = useVoice();
  const [queue, setQueue] = useState<ConceptRow[] | null>(null);
  const [index, setIndex] = useState(0);
  const [phase, setPhase] = useState<Phase>("start");
  const [mode, setMode] = useState<Mode>("explain");
  const [prompt, setPrompt] = useState("");
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [typing, setTyping] = useState(false);
  const [draft, setDraft] = useState("");
  const [photo, setPhoto] = useState<Blob | null>(null);
  const [error, setError] = useState("");
  const [scores, setScores] = useState<number[]>([]);
  const [badges, setBadges] = useState<string[]>([]);
  const [profile, setProfile] = useState<TurnResult["profile"]>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const photoInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    getDueQueue(examId, 8).then(setQueue);
  }, [examId]);

  useEffect(() => {
    bottom.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [msgs, phase, voice.interim]);

  const concept = queue?.[index];
  const isProblem = mode === "problem";
  // A practice set: every due item is from a problem-based exam, so the whole session is quiet.
  const allProblems = !!queue?.length && queue.every((q) => q.exams?.kind === "problems");
  const answerBox = useRef<HTMLTextAreaElement>(null);
  // Quiet UI (no drum, no voice toggle) for practice problems, including while the first one loads.
  const quiet = isProblem || allProblems;

  function say(text: string, kind?: Msg["kind"], score?: number, extra?: Partial<Msg>) {
    setMsgs((m) => [...m, { who: "bongo", text, kind, score, ...extra }]);
  }

  async function loadConcept(i: number) {
    const c = queue?.[i];
    if (!c) return finish();
    if (allProblems) setMsgs([]); // one problem on screen at a time
    setPhase("loading");
    setError("");
    setDraft("");
    setPhoto(null);
    try {
      const next = await api<{ mode: Mode; prompt: string; spoken: string }>("/api/next", { conceptId: c.id });
      setMode(next.mode);
      setPrompt(next.prompt);
      setTyping(next.mode === "problem" || voice.mode === "none");
      if (next.mode === "problem") {
        // Practice problems are quiet: show the problem and let them work.
        voice.stopSpeaking();
        setMsgs([]);
        say(next.prompt, "prompt", undefined, { problem: true });
        setPhase("ready");
        return;
      }
      say(next.prompt, "prompt");
      setPhase("asking");
      await voice.speak(next.spoken);
      setPhase("ready");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't load the next concept.");
      setPhase("ready");
    }
  }

  async function begin() {
    setMsgs([]);
    setIndex(0);
    // First speech must come from a tap on iPhone, so warm the voice here (not needed for a quiet practice set)
    if (!allProblems) await voice.speak(queue && queue.length > 1 ? `Let's go. ${queue.length} today.` : "Let's go.");
    loadConcept(0);
  }

  async function onDrum() {
    if (phase === "asking") {
      voice.stopSpeaking();
      setPhase("ready");
      return;
    }
    if (phase === "feedback") return goNext();
    if (phase === "ready") {
      setError("");
      try {
        await voice.startListening();
        setPhase("listening");
      } catch {
        setError("Bongo needs your microphone. Allow it, or type your answer instead.");
      }
      return;
    }
    if (phase === "listening") {
      try {
        const said = await voice.stopListening();
        if (isProblem) {
          setDraft((d) => (d ? d + " " : "") + said);
          setPhase("ready");
          return;
        }
        if (!said) {
          setError("I didn't catch anything. Tap the drum and try again.");
          setPhase("ready");
          return;
        }
        submit(said);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Couldn't hear that.");
        setPhase("ready");
      }
    }
  }

  /** Grades a response. Pass a photo to send it right away (the one-tap camera flow). */
  async function submit(text: string, photoNow?: Blob) {
    if (!concept) return;
    const pic = photoNow ?? photo;
    const image = pic ? URL.createObjectURL(pic) : undefined;
    setMsgs((m) => [...m, { who: "me", text: text || (pic ? "" : "(no answer)"), image }]);
    setPhase("grading");
    setDraft("");
    setError("");
    try {
      // 2000px keeps handwriting legible for grading while staying a few hundred KB
      const imageBase64 = pic ? await blobToBase64(await shrinkImage(pic, 2000, 0.85)) : undefined;
      const r = await api<TurnResult>("/api/turn", { conceptId: concept.id, mode, prompt, response: text, imageBase64 });
      setPhoto(null);
      setProfile(r.profile);
      if (r.newBadges.length) setBadges((b) => [...b, ...r.newBadges]);
      if (mode !== "reexplain") setScores((s) => [...s, r.grade.score]);
      else setScores((s) => [...s.slice(0, -1), Math.max(s[s.length - 1] ?? 0, r.grade.score)]);

      if (mode === "problem") {
        say(r.grade.feedback, "feedback", r.grade.score, {
          answer: r.grade.correct_answer,
          solution: r.grade.solution,
          problem: true,
        });
        setPhase("feedback");
        return;
      }

      say(r.grade.feedback, "feedback", r.grade.score);
      setPhase("feedback");
      await voice.speak(`${r.grade.score} out of 5. ${r.grade.feedback}`);

      if (r.lesson) {
        say(r.lesson, "lesson");
        await voice.speak(r.lesson);
      }
      if (r.next === "reexplain") {
        setMode("reexplain");
        setPrompt(`Explain ${concept.title} again, in your own words.`);
        setPhase("ready");
        return;
      }
      setPhase("feedback");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Grading failed. Try again.");
      setPhase("ready");
    }
  }

  function goNext() {
    voice.stopSpeaking();
    const n = index + 1;
    setIndex(n);
    if (queue && n >= queue.length) finish();
    else loadConcept(n);
  }

  function finish() {
    voice.stopSpeaking();
    setPhase("done");
    const avg = scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : 0;
    if (!allProblems) voice.speak(scores.length ? `Session done. You averaged ${avg.toFixed(1)}. See you tomorrow.` : "Session done.");
  }

  // ---------- Screens ----------
  if (queue === null) {
    return (
      <Screen>
        <div className="py-16">
          <Thinking label="Finding what's due" />
        </div>
      </Screen>
    );
  }

  if (queue.length === 0) {
    return (
      <Screen title="Study">
        <section className="sticker p-6">
          <h2 className="font-display text-2xl font-extrabold">Nothing is due right now.</h2>
          <p className="mt-2 text-ink-soft">
            That&apos;s the point of spacing it out. Concepts come back right when you&apos;re about to forget them.
          </p>
          <Link href="/add" className="btn btn-tang mt-5">
            Add notes for an exam
          </Link>
        </section>
      </Screen>
    );
  }

  if (phase === "start" && allProblems) {
    return (
      <Screen>
        <div className="flex min-h-[70dvh] flex-col items-center justify-center text-center">
          <p className="font-bold text-ink-soft">
            {queue.length} practice problem{queue.length === 1 ? "" : "s"}
          </p>
          <h1 className="mt-1 font-display text-4xl font-extrabold leading-tight">Pencil out. Let&apos;s go.</h1>
          <p className="mt-3 max-w-[32ch] text-ink-soft">
            Bongo gives you a problem. Work it out on paper, then tap once to take a photo of your work (or type it). You
            get the full solution after each one.
          </p>
          <button onClick={begin} className="btn btn-tang mt-10 px-10 py-4 text-xl">
            Start
          </button>
        </div>
      </Screen>
    );
  }

  if (phase === "start") {
    return (
      <Screen>
        <div className="flex min-h-[70dvh] flex-col items-center justify-center text-center">
          <p className="font-bold text-ink-soft">{queue.length} concepts due</p>
          <h1 className="mt-1 font-display text-4xl font-extrabold leading-tight">Ready when you are.</h1>
          <p className="mt-3 max-w-[30ch] text-ink-soft">
            Bongo asks, you explain out loud. Tap the drum to talk, tap it again when you&apos;re done.
          </p>
          <button onClick={begin} className="drum mt-10 grid h-44 w-44 place-items-center" aria-label="Start the session">
            <span className="font-display text-2xl font-extrabold text-[#1a0b38]">Start</span>
          </button>
          {voice.mode === "none" && (
            <p className="mt-6 max-w-[34ch] text-sm text-ink-soft">
              This browser can&apos;t use the microphone, so you&apos;ll type your answers.
            </p>
          )}
        </div>
      </Screen>
    );
  }

  if (phase === "done") {
    const avg = scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : 0;
    return (
      <Screen title="Session done">
        <section className="rounded-[24px] border-[2.5px] border-line bg-mint p-6 text-[#03261b] shadow-[4px_4px_0_var(--line)]">
          <p className="font-bold">You averaged</p>
          <p className="font-display text-6xl font-extrabold leading-none">{avg.toFixed(1)} / 5</p>
          <p className="mt-2">
            across {scores.length} {allProblems ? "problem" : "concept"}
            {scores.length === 1 ? "" : "s"}.
          </p>
          {profile && (
            <div className="mt-4 flex items-center gap-2">
              <span className="rounded-full border-2 border-line bg-card px-3 py-1 font-display text-sm font-extrabold text-ink">
                {profile.streak_days} day streak
              </span>
              <TierChip tier={profile.tier} />
            </div>
          )}
        </section>
        {badges.length > 0 && (
          <section className="sticker mt-5 p-5">
            <h2 className="font-display text-xl font-extrabold">New badge{badges.length > 1 ? "s" : ""}</h2>
            <ul className="mt-3 space-y-2">
              {badges.map((b) => (
                <li key={b} className="flex items-center gap-3">
                  <span
                    className="grid h-11 w-11 place-items-center rounded-full border-[2.5px] border-line font-display font-extrabold"
                    style={{ background: BADGES[b]?.color }}
                  >
                    {BADGES[b]?.glyph}
                  </span>
                  <span>
                    <b className="font-display">{BADGES[b]?.name ?? b}</b>
                    <span className="block text-sm text-ink-soft">{BADGES[b]?.how}</span>
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}
        <div className="mt-5 flex gap-3">
          <Link href="/home" className="btn btn-tang flex-1">
            Done
          </Link>
          <Link href="/progress" className="btn btn-plain flex-1">
            See rank
          </Link>
        </div>
      </Screen>
    );
  }

  const drumState =
    phase === "listening" ? "listening" : phase === "grading" || phase === "loading" ? "thinking" : voice.speaking ? "speaking" : "idle";
  const drumLabel =
    phase === "listening"
      ? "Done"
      : phase === "grading" || phase === "loading"
        ? "…"
        : phase === "feedback"
          ? "Next"
          : phase === "asking"
            ? "Skip"
            : isProblem
              ? "Talk"
              : "Talk";

  return (
    <>
      <main className="mx-auto flex min-h-dvh w-full max-w-xl flex-col px-4 pt-[max(0.75rem,env(safe-area-inset-top))]">
        {/* Top bar */}
        <header className="flex items-center justify-between py-2">
          <Link href="/home" className="font-bold" onClick={() => voice.stopSpeaking()}>
            End
          </Link>
          <div className="flex gap-1.5" aria-label={`${quiet ? "Problem" : "Concept"} ${index + 1} of ${queue.length}`}>
            {queue.map((q, i) => (
              <span
                key={q.id}
                className="h-3 w-3 rounded-full border-2 border-line"
                style={{ background: i < index ? "var(--tang)" : i === index ? "var(--pink)" : "transparent" }}
              />
            ))}
          </div>
          {quiet ? (
            <span className="w-16" aria-hidden="true" />
          ) : (
            <button onClick={voice.toggleMute} className="font-bold" aria-pressed={voice.muted}>
              {voice.muted ? "Voice off" : "Voice on"}
            </button>
          )}
        </header>

        <div className="mt-2">
          <p className="text-sm font-bold text-ink-soft">
            {quiet ? "Practice problem" : mode === "quiz" ? "Quiz" : mode === "reexplain" ? "Try again" : "Explain"}
          </p>
          <h1 className="font-display text-2xl font-extrabold leading-tight">{concept?.title}</h1>
        </div>

        {/* Conversation */}
        <section className={`mt-4 flex-1 space-y-3 ${quiet ? "pb-96" : "pb-72"}`} aria-live="polite">
          {msgs.map((m, i) =>
            m.who === "me" ? (
              <div key={i} className="ml-10 rounded-[18px] rounded-br-md border-[2.5px] border-line bg-grape px-4 py-3 text-white">
                {m.image && (
                  // eslint-disable-next-line @next/next/no-img-element -- local object URL of the student's photo
                  <img src={m.image} alt="Photo of my work" className="mb-2 max-h-64 w-full rounded-xl border-2 border-line object-contain bg-white" />
                )}
                {m.text ? <MathText text={m.text} /> : m.image ? null : <p>(no answer)</p>}
              </div>
            ) : m.problem && m.kind === "prompt" ? (
              <div key={i} className="sticker p-5">
                <p className="mb-2 text-sm font-bold text-ink-soft">Problem {index + 1}</p>
                <MathText text={m.text} className="text-lg leading-relaxed" />
              </div>
            ) : m.problem && m.kind === "feedback" ? (
              <div key={i} className="rounded-[18px] border-[2.5px] border-line bg-card px-4 py-3">
                {m.score !== undefined && <ScorePips score={m.score} />}
                <MathText text={m.text} />
                {m.answer && (
                  <div className="mt-3 rounded-xl border-2 border-line bg-paper px-3 py-2">
                    <p className="text-sm font-bold text-ink-soft">Answer</p>
                    <MathText text={m.answer} className="text-lg" />
                  </div>
                )}
                {m.solution && (
                  <details className="mt-3" open={(m.score ?? 5) <= 3}>
                    <summary className="cursor-pointer font-display font-extrabold">Worked solution</summary>
                    <MathText text={m.solution} className="mt-2 leading-relaxed" />
                  </details>
                )}
              </div>
            ) : (
              <div
                key={i}
                className={`mr-6 rounded-[18px] rounded-bl-md border-[2.5px] border-line px-4 py-3 ${
                  m.kind === "lesson" ? "bg-sun text-[#2a1d00]" : "bg-card"
                }`}
              >
                {m.score !== undefined && <ScorePips score={m.score} />}
                {m.kind === "lesson" && <p className="mb-1 text-sm font-bold">What you missed</p>}
                <MathText text={m.text} />
              </div>
            )
          )}
          {phase === "listening" && (
            <p className="ml-10 rounded-[18px] rounded-br-md border-[2.5px] border-dashed border-line px-4 py-3 text-ink-soft">
              {voice.interim || "Listening…"}
            </p>
          )}
          {(phase === "grading" || phase === "loading") && (
            <div className="mr-6 rounded-[18px] border-[2.5px] border-line bg-card px-4 py-3">
              <Thinking label={phase === "grading" ? (quiet ? "Checking your work" : "Checking") : quiet ? "Writing a problem" : "Thinking"} />
            </div>
          )}
          <ErrorNote>{error}</ErrorNote>
          <div ref={bottom} />
        </section>
      </main>

      {/* Controls dock */}
      {quiet ? (
        <ProblemDock
          phase={phase}
          draft={draft}
          setDraft={setDraft}
          photo={photo}
          answerBox={answerBox}
          onCheck={() => submit(draft.trim())}
          onPhoto={(pic) => submit(draft.trim(), pic)}
          onNext={goNext}
          isLast={!!queue && index >= queue.length - 1}
        />
      ) : (
      <div
        className="fixed inset-x-0 bottom-0 z-20 border-t-[2.5px] border-line bg-paper/95 backdrop-blur"
        style={{ paddingBottom: "max(1rem, env(safe-area-inset-bottom))" }}
      >
        <div className="mx-auto max-w-xl px-4 pt-3">
          {(typing || isProblem) && (phase === "ready" || phase === "listening") && (
            <div className="mb-3">
              <textarea
                className="field min-h-24"
                placeholder={isProblem ? "Your answer and steps (or tap Talk to say your reasoning)" : "Type your explanation"}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                aria-label="Your answer"
              />
              <div className="mt-2 flex items-center gap-2">
                {isProblem && (
                  <>
                    <input
                      ref={photoInput}
                      type="file"
                      accept="image/*"
                      capture="environment"
                      className="sr-only"
                      onChange={(e) => setPhoto(e.target.files?.[0] ?? null)}
                    />
                    <button className="btn btn-plain px-4 py-2 text-sm" onClick={() => photoInput.current?.click()}>
                      {photo ? "Photo added" : "Snap my work"}
                    </button>
                  </>
                )}
                <button
                  className="btn btn-grape ml-auto px-4 py-2 text-sm"
                  disabled={!draft.trim() && !photo}
                  onClick={() => submit(draft.trim())}
                >
                  {isProblem ? "Check my work" : "Send"}
                </button>
              </div>
            </div>
          )}

          <div className="flex items-center justify-between">
            <button
              className="w-24 text-left text-sm font-bold text-ink-soft"
              onClick={() => setTyping((t) => !t)}
              disabled={isProblem}
            >
              {isProblem ? "" : typing ? "Hide typing" : "Type instead"}
            </button>
            <button
              onClick={onDrum}
              disabled={phase === "grading" || phase === "loading" || (voice.mode === "none" && phase === "ready")}
              data-state={drumState}
              className="drum grid h-24 w-24 place-items-center"
              aria-label={drumLabel === "Talk" ? "Tap to talk" : drumLabel}
            >
              <span className="drum-ring" />
              <span className="drum-ring two" />
              <span className={`font-display text-lg font-extrabold ${drumState === "speaking" ? "text-white" : "text-[#1a0b38]"}`}>
                {drumLabel}
              </span>
            </button>
            <button
              className="w-24 text-right text-sm font-bold text-ink-soft"
              onClick={goNext}
              disabled={phase === "grading" || phase === "loading"}
            >
              {phase === "feedback" ? "" : "Skip"}
            </button>
          </div>
        </div>
      </div>
      )}
    </>
  );
}

// Snippets insert LaTeX; "|" marks where the cursor lands. Outside math they get wrapped in $...$.
const SYMBOLS: [string, string][] = [
  ["a⁄b", "\\frac{|}{}"],
  ["x²", "^{|}"],
  ["xₙ", "_{|}"],
  ["√", "\\sqrt{|}"],
  ["∫", "\\int_{|}^{} \\,dx"],
  ["Σ", "\\sum_{n=1}^{\\infty} |"],
  ["lim", "\\lim_{x \\to |}"],
  ["π", "\\pi|"],
  ["∞", "\\infty|"],
  ["≤", "\\le |"],
  ["≥", "\\ge |"],
  ["≠", "\\ne |"],
  ["→", "\\to |"],
  ["θ", "\\theta|"],
];

function insideMath(text: string, at: number) {
  const before = text.slice(0, at).replace(/\\\$/g, "");
  return (before.match(/\$/g)?.length ?? 0) % 2 === 1;
}

function ProblemDock({
  phase,
  draft,
  setDraft,
  photo,
  answerBox,
  onCheck,
  onPhoto,
  onNext,
  isLast,
}: {
  phase: Phase;
  draft: string;
  setDraft: (v: string) => void;
  photo: Blob | null;
  answerBox: React.RefObject<HTMLTextAreaElement | null>;
  onCheck: () => void;
  onPhoto: (pic: Blob) => void;
  onNext: () => void;
  isLast: boolean;
}) {
  const cameraInput = useRef<HTMLInputElement>(null);
  const libraryInput = useRef<HTMLInputElement>(null);

  function picked(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = ""; // so the same photo can be picked again
    if (file) onPhoto(file);
  }

  function insert(snippet: string) {
    const el = answerBox.current;
    const start = el?.selectionStart ?? draft.length;
    const end = el?.selectionEnd ?? draft.length;
    const wrap = !insideMath(draft, start);
    let text = snippet;
    if (wrap) text = "$" + text + "$";
    const caret = text.indexOf("|");
    text = text.replace("|", "");
    const next = draft.slice(0, start) + text + draft.slice(end);
    setDraft(next);
    requestAnimationFrame(() => {
      if (!el) return;
      el.focus();
      const pos = start + (caret === -1 ? text.length : caret);
      el.setSelectionRange(pos, pos);
    });
  }

  return (
    <div
      className="fixed inset-x-0 bottom-0 z-20 border-t-[2.5px] border-line bg-paper/95 backdrop-blur"
      style={{ paddingBottom: "max(1rem, env(safe-area-inset-bottom))" }}
    >
      <div className="mx-auto max-w-xl px-4 pt-3">
        {phase === "feedback" ? (
          <div className="flex gap-2">
            <button className="btn btn-tang flex-1 text-lg" onClick={onNext}>
              {isLast ? "Finish" : "Next problem"}
            </button>
          </div>
        ) : phase === "ready" || phase === "grading" ? (
          <div>
            {/* One tap: open the camera, take the photo, it's sent for grading right away. */}
            <input ref={cameraInput} type="file" accept="image/*" capture="environment" className="sr-only" onChange={picked} />
            <input ref={libraryInput} type="file" accept="image/*" className="sr-only" onChange={picked} />
            <button
              className="btn btn-tang w-full py-3 text-lg"
              onClick={() => cameraInput.current?.click()}
              disabled={phase === "grading"}
            >
              {phase === "grading" ? "Checking your work…" : "Take a photo of my work"}
            </button>
            <div className="mb-3 mt-1.5 flex justify-center gap-1 text-sm text-ink-soft">
              <span>Already took one?</span>
              <button
                className="font-bold underline"
                onClick={() => libraryInput.current?.click()}
                disabled={phase === "grading"}
              >
                Choose from photos
              </button>
            </div>
            <p className="mb-1.5 text-xs font-bold text-ink-soft">Or type it</p>
            <div className="-mx-1 mb-2 flex gap-1.5 overflow-x-auto px-1 pb-1" role="toolbar" aria-label="Math symbols">
              {SYMBOLS.map(([label, snippet]) => (
                <button
                  key={label}
                  type="button"
                  className="symbol-key shrink-0"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => insert(snippet)}
                  disabled={phase === "grading"}
                >
                  {label}
                </button>
              ))}
            </div>
            <textarea
              ref={answerBox}
              className="field min-h-20"
              placeholder="Your answer and steps. Tap a symbol for math."
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              aria-label="Your answer"
              disabled={phase === "grading"}
              autoCapitalize="off"
              autoCorrect="off"
              spellCheck={false}
            />
            {hasMath(draft) && (
              <div className="mt-2 max-h-28 overflow-y-auto rounded-xl border-2 border-dashed border-line bg-card px-3 py-2">
                <p className="text-xs font-bold text-ink-soft">Preview</p>
                <MathText text={draft} />
              </div>
            )}
            <div className="mt-2 flex items-center gap-2">
              <button className="px-1 text-sm font-bold text-ink-soft" onClick={onNext} disabled={phase === "grading"}>
                Skip
              </button>
              <button
                className="btn btn-grape ml-auto px-4 py-2 text-sm"
                disabled={phase === "grading" || (!draft.trim() && !photo)}
                onClick={onCheck}
              >
                {phase === "grading" ? "Checking…" : "Check typed answer"}
              </button>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}

function ScorePips({ score }: { score: number }) {
  return (
    <div className="mb-1.5 flex items-center gap-1" aria-label={`${score} out of 5`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <span
          key={n}
          className="h-3.5 w-3.5 rounded-full border-2 border-line"
          style={{ background: n <= score ? (score >= 4 ? "var(--mint)" : score >= 3 ? "var(--sun)" : "var(--pink)") : "transparent" }}
        />
      ))}
      <span className="ml-1 font-display text-sm font-extrabold">{score}/5</span>
    </div>
  );
}
