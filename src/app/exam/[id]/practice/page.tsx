"use client";

import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { api } from "@/lib/data";
import { blobToBase64, shrinkImage } from "@/lib/media";
import { plural } from "@/lib/words";
import { ErrorNote, Thinking } from "@/components/ui";
import { MathText } from "@/components/math-text";

type Problem = { concept_id: string; title: string; problem: string };
type Grade = { score: number; feedback: string; correct_answer?: string; solution?: string };
type Answer = { text: string; photo: Blob | null; preview: string | null };
type Phase = "setup" | "writing" | "running" | "grading" | "results";

const COUNTS = [5, 8, 10, 12];
const MINUTES = [20, 30, 45, 60, 90];

export default function PracticePage() {
  return (
    <Suspense>
      <Practice />
    </Suspense>
  );
}

function Practice() {
  const { id: examId } = useParams<{ id: string }>();
  const reviewId = useSearchParams().get("test");
  const [phase, setPhase] = useState<Phase>(reviewId ? "grading" : "setup");
  const [count, setCount] = useState(8);
  const [minutes, setMinutes] = useState(45);
  const [testId, setTestId] = useState<string | null>(null);
  const [problems, setProblems] = useState<Problem[]>([]);
  const [answers, setAnswers] = useState<Answer[]>([]);
  const [grades, setGrades] = useState<(Grade | null)[]>([]);
  const [endsAt, setEndsAt] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const [graded, setGraded] = useState(0);
  const [score, setScore] = useState<number | null>(null);
  const [error, setError] = useState("");
  const handingIn = useRef(false);

  // Reviewing a finished test from the exam page
  useEffect(() => {
    if (!reviewId) return;
    (async () => {
      const { data } = await supabaseBrowser()
        .from("practice_tests")
        .select("id,problems,results,score_percent")
        .eq("id", reviewId)
        .maybeSingle();
      if (!data) {
        setError("Couldn't find that practice exam.");
        setPhase("setup");
        return;
      }
      setTestId(data.id);
      setProblems(data.problems as Problem[]);
      setGrades((data.results as (Grade | null)[]) ?? []);
      setScore(data.score_percent);
      setPhase("results");
    })();
  }, [reviewId]);

  async function start() {
    setError("");
    setPhase("writing");
    try {
      const t = await api<{ id: string; minutes: number; problems: Problem[]; started_at: string }>("/api/practice/start", {
        examId,
        count,
        minutes,
      });
      setTestId(t.id);
      setProblems(t.problems);
      setAnswers(t.problems.map(() => ({ text: "", photo: null, preview: null })));
      setEndsAt(Date.now() + t.minutes * 60_000);
      setNow(Date.now());
      setPhase("running");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't write the exam. Try again.");
      setPhase("setup");
    }
  }

  const handIn = useCallback(async () => {
    if (!testId || handingIn.current) return;
    handingIn.current = true;
    setPhase("grading");
    setGraded(0);
    const results: (Grade | null)[] = problems.map(() => null);
    let next = 0;
    // Grade three at a time: fast, but gentle on the AI's rate limits.
    async function worker() {
      while (next < problems.length) {
        const i = next++;
        const a = answers[i];
        try {
          const imageBase64 = a?.photo ? await blobToBase64(await shrinkImage(a.photo, 2000, 0.85)) : undefined;
          const r = await api<{ grade: Grade }>("/api/practice/answer", {
            testId,
            index: i,
            response: a?.text.trim() ?? "",
            imageBase64,
          });
          results[i] = r.grade;
        } catch (e) {
          results[i] = { score: 0, feedback: e instanceof Error ? `Couldn't grade this one: ${e.message}` : "Couldn't grade this one." };
        }
        setGraded((g) => g + 1);
      }
    }
    await Promise.all([worker(), worker(), worker()]);
    setGrades(results);
    try {
      const f = await api<{ score_percent: number }>("/api/practice/finish", { testId });
      setScore(f.score_percent);
    } catch {
      setScore(Math.round((results.reduce((s, g) => s + (g?.score ?? 0), 0) / (problems.length * 5)) * 100));
    }
    api("/api/match").catch(() => {}); // practice answers count toward today's ranked match
    setPhase("results");
  }, [answers, problems, testId]);

  // Timer: ticks once a second and hands in automatically when time runs out
  const handInRef = useRef(handIn);
  useEffect(() => {
    handInRef.current = handIn;
  }, [handIn]);
  useEffect(() => {
    if (phase !== "running") return;
    const t = setInterval(() => {
      const n = Date.now();
      setNow(n);
      if (endsAt && n >= endsAt) handInRef.current();
    }, 1000);
    return () => clearInterval(t);
  }, [phase, endsAt]);

  function setAnswer(i: number, patch: Partial<Answer>) {
    setAnswers((list) => list.map((a, j) => (j === i ? { ...a, ...patch } : a)));
  }

  // ---------- Setup ----------
  if (phase === "setup" || phase === "writing") {
    return (
      <main className="mx-auto w-full max-w-xl px-4 pb-16 pt-[max(1rem,env(safe-area-inset-top))]">
        <Link href={`/exam/${examId}`} className="text-sm text-ink-soft">
          Back to exam
        </Link>
        <h1 className="mt-4 font-display text-4xl font-medium leading-tight">Timed practice exam</h1>
        <p className="mt-3 max-w-[46ch] text-ink-soft">
          New problems from this exam&apos;s material, weighted toward your weakest topics. Work on paper like it&apos;s
          the real thing. When you hand in, take a photo of each answer or type it.
        </p>

        <fieldset className="mt-8" disabled={phase === "writing"}>
          <legend className="font-bold">Problems</legend>
          <div className="mt-2 grid grid-cols-4 gap-2">
            {COUNTS.map((n) => (
              <Choice key={n} on={count === n} onClick={() => setCount(n)}>
                {n}
              </Choice>
            ))}
          </div>
        </fieldset>
        <fieldset className="mt-6" disabled={phase === "writing"}>
          <legend className="font-bold">Time limit</legend>
          <div className="mt-2 grid grid-cols-5 gap-2">
            {MINUTES.map((m) => (
              <Choice key={m} on={minutes === m} onClick={() => setMinutes(m)}>
                {m} min
              </Choice>
            ))}
          </div>
        </fieldset>

        <div className="mt-8">
          <ErrorNote>{error}</ErrorNote>
        </div>
        <button className="btn btn-tang mt-3 w-full text-lg" onClick={start} disabled={phase === "writing"}>
          {phase === "writing" ? "Writing your exam…" : `Start the ${minutes}-minute exam`}
        </button>
        {phase === "writing" && <p className="mt-3 text-center text-sm text-ink-soft">This takes about 20 seconds.</p>}
      </main>
    );
  }

  // ---------- Grading ----------
  if (phase === "grading") {
    return (
      <main className="mx-auto grid min-h-dvh w-full max-w-xl place-items-center px-4">
        <div className="text-center">
          <Thinking label={problems.length ? `Grading ${Math.min(graded + 1, problems.length)} of ${problems.length}` : "Loading"} />
          {problems.length > 0 && (
            <div className="mx-auto mt-4 h-1 w-56 overflow-hidden rounded-full bg-rule">
              <div className="h-full bg-blue transition-[width]" style={{ width: `${(graded / problems.length) * 100}%` }} />
            </div>
          )}
        </div>
      </main>
    );
  }

  // ---------- Results ----------
  if (phase === "results") {
    const points = grades.reduce((s, g) => s + (g?.score ?? 0), 0);
    return (
      <main className="mx-auto w-full max-w-xl px-4 pb-16 pt-[max(1rem,env(safe-area-inset-top))]">
        <Link href={`/exam/${examId}`} className="text-sm text-ink-soft">
          Back to exam
        </Link>
        <h1 className="mt-4 font-display text-4xl font-medium">Practice exam</h1>
        <section className="mt-4 border-y border-line py-5">
          <p className="tabular font-display text-6xl font-medium leading-none">
            {Math.round(score ?? 0)}
            <span className="text-3xl">%</span>
          </p>
          <p className="mt-2 text-ink-soft">
            {points} of {problems.length * 5} points across {problems.length} {plural(problems.length, "problem")}
          </p>
        </section>

        <ol className="mt-6 space-y-8">
          {problems.map((p, i) => {
            const g = grades[i];
            return (
              <li key={i}>
                <div className="flex items-baseline justify-between gap-3">
                  <p className="font-bold">
                    {i + 1}. <span className="font-normal text-ink-soft">{p.title}</span>
                  </p>
                  <span className={`tabular shrink-0 font-bold ${(g?.score ?? 0) >= 4 ? "text-green" : (g?.score ?? 0) >= 3 ? "text-ink" : "text-red"}`}>
                    {g?.score ?? 0}/5
                  </span>
                </div>
                <MathText text={p.problem} className="mt-2 leading-relaxed" />
                {g && (
                  <div className="mt-3 rounded-xl border border-line bg-card p-4">
                    <MathText text={g.feedback} />
                    {g.correct_answer && (
                      <div className="mt-3">
                        <p className="text-sm text-ink-soft">Answer</p>
                        <MathText text={g.correct_answer} className="text-lg" />
                      </div>
                    )}
                    {g.solution && (
                      <details className="mt-3" open={(g.score ?? 0) <= 3}>
                        <summary className="cursor-pointer font-bold">Worked solution</summary>
                        <MathText text={g.solution} className="mt-2 leading-relaxed" />
                      </details>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ol>

        <Link href={`/exam/${examId}`} className="btn btn-tang mt-10 w-full">
          Back to exam
        </Link>
      </main>
    );
  }

  // ---------- Running ----------
  const left = Math.max(0, endsAt - now);
  const mm = Math.floor(left / 60_000);
  const ss = Math.floor((left % 60_000) / 1000);
  const answered = answers.filter((a) => a.text.trim() || a.photo).length;

  return (
    <>
      <header
        className="sticky top-0 z-20 border-b border-line bg-paper/95 backdrop-blur"
        style={{ paddingTop: "env(safe-area-inset-top)" }}
      >
        <div className="mx-auto flex max-w-xl items-center justify-between px-4 py-3">
          <span className={`tabular font-display text-3xl ${left < 5 * 60_000 ? "text-red" : ""}`} aria-label="Time left" role="timer">
            {mm}:{ss.toString().padStart(2, "0")}
          </span>
          <span className="text-sm text-ink-soft">
            {answered} of {problems.length} answered
          </span>
          <button
            className="btn btn-tang px-4 py-2 text-sm"
            onClick={() => {
              if (answered < problems.length && !window.confirm(`${problems.length - answered} ${plural(problems.length - answered, "problem")} still blank. Hand in anyway?`)) return;
              handIn();
            }}
          >
            Hand in
          </button>
        </div>
      </header>

      <main className="mx-auto w-full max-w-xl px-4 pb-24">
        <ol className="divide-y divide-line">
          {problems.map((p, i) => (
            <li key={i} className="py-6">
              <p className="font-bold">Problem {i + 1}</p>
              <MathText text={p.problem} className="mt-2 text-lg leading-relaxed" />
              <AnswerBox answer={answers[i]} onChange={(patch) => setAnswer(i, patch)} />
            </li>
          ))}
        </ol>
      </main>
    </>
  );
}

function Choice({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={on}
      className={`rounded-lg border py-2.5 text-center text-sm font-bold ${on ? "border-blue bg-blue text-(--blue-ink)" : "border-line bg-card"}`}
    >
      {children}
    </button>
  );
}

function AnswerBox({ answer, onChange }: { answer: Answer | undefined; onChange: (p: Partial<Answer>) => void }) {
  const camera = useRef<HTMLInputElement>(null);
  const [typing, setTyping] = useState(false);
  if (!answer) return null;

  function picked(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (answer?.preview) URL.revokeObjectURL(answer.preview);
    onChange({ photo: file, preview: URL.createObjectURL(file) });
  }

  return (
    <div className="mt-4">
      <input ref={camera} type="file" accept="image/*" capture="environment" className="sr-only" onChange={picked} />
      {answer.preview ? (
        <div className="flex items-center gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element -- local object URL of the student's photo */}
          <img src={answer.preview} alt="Photo of your answer" className="h-20 w-20 rounded-lg border border-line bg-white object-cover" />
          <div className="text-sm">
            <p className="font-bold text-green">Photo added</p>
            <button className="text-ink-soft underline" onClick={() => camera.current?.click()}>
              Retake
            </button>
          </div>
        </div>
      ) : (
        <button className="btn btn-plain w-full" onClick={() => camera.current?.click()}>
          Take a photo of my answer
        </button>
      )}
      {typing || answer.text ? (
        <textarea
          className="field mt-3 min-h-20"
          placeholder="Your answer and steps"
          value={answer.text}
          onChange={(e) => onChange({ text: e.target.value })}
          aria-label="Typed answer"
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
        />
      ) : (
        <button className="mt-2 text-sm text-ink-soft underline" onClick={() => setTyping(true)}>
          Type instead
        </button>
      )}
    </div>
  );
}
