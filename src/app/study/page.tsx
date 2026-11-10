"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";
import { api, getDueQueue, type ConceptRow } from "@/lib/data";
import { useVoice } from "@/lib/voice";
import { blobToBase64, shrinkImage } from "@/lib/media";
import { BADGES } from "@/lib/badges";
import { ErrorNote, Screen, Thinking, TierChip } from "@/components/ui";

type Mode = "explain" | "quiz" | "reexplain" | "problem";
type Phase = "start" | "loading" | "asking" | "ready" | "listening" | "grading" | "feedback" | "done";
type Msg = { who: "bongo" | "me"; text: string; score?: number; kind?: "lesson" | "prompt" | "feedback" };
type Grade = { score: number; covered: string[]; missing: string[]; incorrect: string[]; feedback: string; correct_answer?: string };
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

  function say(text: string, kind?: Msg["kind"], score?: number) {
    setMsgs((m) => [...m, { who: "bongo", text, kind, score }]);
  }

  async function loadConcept(i: number) {
    const c = queue?.[i];
    if (!c) return finish();
    setPhase("loading");
    setError("");
    setDraft("");
    setPhoto(null);
    try {
      const next = await api<{ mode: Mode; prompt: string; spoken: string }>("/api/next", { conceptId: c.id });
      setMode(next.mode);
      setPrompt(next.prompt);
      setTyping(next.mode === "problem" || voice.mode === "none");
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
    // First speech must come from a tap on iPhone, so warm the voice here
    await voice.speak(queue && queue.length > 1 ? `Let's go. ${queue.length} today.` : "Let's go.");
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

  async function submit(text: string) {
    if (!concept) return;
    setMsgs((m) => [...m, { who: "me", text: text || "(photo of my work)" }]);
    setPhase("grading");
    setDraft("");
    try {
      const imageBase64 = photo ? await blobToBase64(await shrinkImage(photo, 1600, 0.8)) : undefined;
      const r = await api<TurnResult>("/api/turn", { conceptId: concept.id, mode, prompt, response: text, imageBase64 });
      setPhoto(null);
      setProfile(r.profile);
      if (r.newBadges.length) setBadges((b) => [...b, ...r.newBadges]);
      if (mode !== "reexplain") setScores((s) => [...s, r.grade.score]);
      else setScores((s) => [...s.slice(0, -1), Math.max(s[s.length - 1] ?? 0, r.grade.score)]);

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
    voice.speak(scores.length ? `Session done. You averaged ${avg.toFixed(1)}. See you tomorrow.` : "Session done.");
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
          <p className="mt-2">across {scores.length} concept{scores.length === 1 ? "" : "s"}.</p>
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
          <div className="flex gap-1.5" aria-label={`Concept ${index + 1} of ${queue.length}`}>
            {queue.map((q, i) => (
              <span
                key={q.id}
                className="h-3 w-3 rounded-full border-2 border-line"
                style={{ background: i < index ? "var(--tang)" : i === index ? "var(--pink)" : "transparent" }}
              />
            ))}
          </div>
          <button onClick={voice.toggleMute} className="font-bold" aria-pressed={voice.muted}>
            {voice.muted ? "Voice off" : "Voice on"}
          </button>
        </header>

        <div className="mt-2">
          <p className="text-sm font-bold text-ink-soft">
            {mode === "problem" ? "Practice problem" : mode === "quiz" ? "Quiz" : mode === "reexplain" ? "Try again" : "Explain"}
          </p>
          <h1 className="font-display text-2xl font-extrabold leading-tight">{concept?.title}</h1>
        </div>

        {/* Conversation */}
        <section className="mt-4 flex-1 space-y-3 pb-72" aria-live="polite">
          {msgs.map((m, i) =>
            m.who === "me" ? (
              <p key={i} className="ml-10 rounded-[18px] rounded-br-md border-[2.5px] border-line bg-grape px-4 py-3 text-white">
                {m.text}
              </p>
            ) : (
              <div
                key={i}
                className={`mr-6 rounded-[18px] rounded-bl-md border-[2.5px] border-line px-4 py-3 ${
                  m.kind === "lesson" ? "bg-sun text-[#2a1d00]" : "bg-card"
                } ${m.kind === "prompt" && isProblem ? "font-display text-lg font-bold" : ""}`}
              >
                {m.score !== undefined && <ScorePips score={m.score} />}
                {m.kind === "lesson" && <p className="mb-1 text-sm font-bold">What you missed</p>}
                <p className="whitespace-pre-wrap">{m.text}</p>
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
              <Thinking label={phase === "grading" ? "Checking" : "Thinking"} />
            </div>
          )}
          <ErrorNote>{error}</ErrorNote>
          <div ref={bottom} />
        </section>
      </main>

      {/* Controls dock */}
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
    </>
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
