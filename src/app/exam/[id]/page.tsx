"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { api, localToday, whenLabel, type ConceptRow, type Exam } from "@/lib/data";
import { readiness } from "@/lib/readiness";
import { plural, shortDate } from "@/lib/words";
import { BeatTrack, ErrorNote, Hl, ReadinessRing, Screen, StickyTab, StrengthBar, Squiggle, Thinking } from "@/components/ui";

type Session = { scheduled_for: string; completed_at: string | null; target_minutes: number };
type Result = { id: string; score_percent: number; taken_on: string };
type Practice = { id: string; score_percent: number | null; started_at: string; finished_at: string | null; problems: unknown[] };

export default function ExamPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [exam, setExam] = useState<Exam | null | undefined>(undefined);
  const [concepts, setConcepts] = useState<ConceptRow[]>([]);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [results, setResults] = useState<Result[]>([]);
  const [practice, setPractice] = useState<Practice[]>([]);
  const [score, setScore] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState("");

  async function load() {
    const sb = supabaseBrowser();
    const [e, c, s, r, p] = await Promise.all([
      sb.from("exams").select("id,title,exam_date,kind,course_id,courses(name)").eq("id", id).maybeSingle(),
      sb.from("concepts").select("id,title,summary,strength,review_count,due_at,importance,exam_id").eq("exam_id", id).order("strength"),
      sb.from("sessions").select("scheduled_for,completed_at,target_minutes").eq("exam_id", id).order("scheduled_for"),
      sb.from("test_results").select("id,score_percent,taken_on").eq("exam_id", id).order("taken_on", { ascending: false }),
      sb
        .from("practice_tests")
        .select("id,score_percent,started_at,finished_at,problems")
        .eq("exam_id", id)
        .not("finished_at", "is", null)
        .order("started_at", { ascending: false })
        .limit(5),
    ]);
    setExam((e.data as unknown as Exam) ?? null);
    setConcepts((c.data ?? []) as ConceptRow[]);
    setSessions((s.data ?? []) as Session[]);
    setResults((r.data ?? []) as Result[]);
    setPractice((p.data ?? []) as Practice[]);
  }

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reads browser-only state on mount
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  async function logScore() {
    setError("");
    setSaved("");
    setSaving(true);
    try {
      await api("/api/tests", {
        examId: id,
        title: exam?.title,
        courseName: exam?.courses?.name,
        scorePercent: Number(score),
      });
      setScore("");
      setSaved("Score saved.");
      load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't save that score.");
    } finally {
      setSaving(false);
    }
  }

  async function remove() {
    if (!window.confirm("Delete this exam and everything in it? This can't be undone.")) return;
    await supabaseBrowser().from("exams").delete().eq("id", id);
    router.push("/home");
  }

  if (exam === undefined) {
    return (
      <Screen>
        <div className="py-16">
          <Thinking label="Loading" />
        </div>
      </Screen>
    );
  }
  if (exam === null) {
    return (
      <Screen title="Not found">
        <p className="text-ink-soft">This exam was deleted.</p>
        <Link href="/home" className="btn btn-plain mt-4">
          Back to Home
        </Link>
      </Screen>
    );
  }

  const today = localToday();
  const plan = sessions.map((s) => ({ date: s.scheduled_for, done: !!s.completed_at, today: s.scheduled_for === today }));
  const past = exam.exam_date < today;
  const dueNow = concepts.filter((c) => new Date(c.due_at) <= new Date()).length;
  const r = readiness(concepts);
  const isProblems = exam.kind === "problems";
  const noun = isProblems ? "problem type" : "concept";

  return (
    <Screen>
      <header className="pb-6 pt-3">
        <Link href="/home" className="text-sm text-ink-soft">
          Home
        </Link>
        <div className="mt-4 flex items-center gap-3">
          <StickyTab name={exam.courses?.name ?? exam.title} id={exam.course_id} />
          <p className="text-ink-soft">{exam.courses?.name}</p>
        </div>
        <h1 className="mt-3 font-display text-4xl font-medium leading-tight">{exam.title}</h1>
        <Squiggle width={160} />
        <p className="mt-1">
          {shortDate(exam.exam_date)}, {whenLabel(exam.exam_date).toLowerCase()}
        </p>
      </header>

      {/* Readiness */}
      <section className="border-y border-line py-5">
        <div className="flex items-center gap-5">
          <ReadinessRing percent={r.percent} size={88} />
          <div>
            <p className="font-display text-3xl font-medium">
              <Hl draw>{r.percent}% ready</Hl>
            </p>
            <p className="mt-1 text-sm text-ink-soft">
              {r.studied} of {r.total} {plural(r.total, noun)} studied
            </p>
          </div>
        </div>
        {r.weakest.length > 0 && r.percent < 100 && (
          <div className="mt-4">
            <p className="text-sm font-bold">Weakest right now</p>
            <ul className="mt-1 space-y-0.5 text-[15px]">
              {r.weakest.map((c) => (
                <li key={c.id} className="flex justify-between gap-3">
                  <span className="truncate">{c.title}</span>
                  <span className="shrink-0 text-ink-soft">{c.review_count ? `${c.strength.toFixed(1)} of 5` : "not started"}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
        <p className="mt-3 text-xs text-ink-soft">
          Readiness is how well you know each {noun} right now, with core topics counting more.
        </p>
      </section>

      {!past && (
        <section className="mt-6">
          {dueNow > 0 && (
            <Link href={`/study?exam=${exam.id}`} className="btn btn-tang w-full text-lg">
              Study {dueNow} due now
            </Link>
          )}
          {isProblems && (
            <Link href={`/exam/${exam.id}/practice`} className="btn btn-plain mt-3 w-full">
              Take a timed practice exam
            </Link>
          )}
          {plan.length > 0 && (
            <div className="mt-6">
              <p className="mb-2 text-sm text-ink-soft">
                Daily plan: {plan.filter((p) => p.done).length} of {plan.length} days done
              </p>
              <BeatTrack days={plan} />
            </div>
          )}
        </section>
      )}

      {practice.length > 0 && (
        <section className="mt-10">
          <h2 className="mb-2 font-display text-2xl font-medium">Practice exams</h2>
          <ul className="divide-y divide-line border-y border-line">
            {practice.map((t) => (
              <li key={t.id}>
                <Link href={`/exam/${exam.id}/practice?test=${t.id}`} className="flex items-baseline justify-between py-3">
                  <span>
                    {shortDate(t.started_at.slice(0, 10))}
                    <span className="text-sm text-ink-soft">
                      , {t.problems.length} {plural(t.problems.length, "problem")}
                    </span>
                  </span>
                  <span className="tabular font-display text-xl">{Math.round(t.score_percent ?? 0)}%</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="mt-10">
        <h2 className="mb-2 font-display text-2xl font-medium">{isProblems ? "Problem types" : "Concepts"}</h2>
        <ul className="divide-y divide-line border-y border-line">
          {concepts.map((c) => (
            <li key={c.id} className="py-3">
              <div className="flex items-baseline justify-between gap-3">
                <p className="leading-snug">{c.title}</p>
                <span className="shrink-0 text-xs text-ink-soft">
                  {c.review_count ? `${c.strength.toFixed(1)} of 5` : "not started"}
                </span>
              </div>
              <div className="mt-2">
                <StrengthBar value={c.review_count ? c.strength : 0} />
              </div>
            </li>
          ))}
        </ul>
        <Link href="/add" className="btn btn-plain mt-4 w-full">
          Add more notes to this exam
        </Link>
      </section>

      <section className="mt-10">
        <h2 className="font-display text-2xl font-medium">Your real score</h2>
        <p className="mt-1 text-sm text-ink-soft">When you get the grade back, log it to keep track.</p>
        {results.length > 0 && (
          <ul className="mt-2 text-sm">
            {results.map((x) => (
              <li key={x.id}>
                <b>{x.score_percent}%</b> <span className="text-ink-soft">on {shortDate(x.taken_on)}</span>
              </li>
            ))}
          </ul>
        )}
        <div className="mt-3 flex gap-2">
          <label className="relative flex-1">
            <span className="sr-only">Score in percent</span>
            <input
              className="field pr-8"
              inputMode="decimal"
              placeholder="Score"
              value={score}
              onChange={(e) => setScore(e.target.value.replace(/[^\d.]/g, ""))}
            />
            <span className="absolute right-3 top-1/2 -translate-y-1/2 text-ink-soft">%</span>
          </label>
          <button className="btn btn-plain" disabled={!score || saving} onClick={logScore}>
            Save score
          </button>
        </div>
        <div className="mt-2">
          <ErrorNote>{error}</ErrorNote>
          {saved && <p className="text-sm text-green">{saved}</p>}
        </div>
      </section>

      <button onClick={remove} className="mt-12 w-full text-center text-sm text-ink-soft underline">
        Delete this exam
      </button>
    </Screen>
  );
}
