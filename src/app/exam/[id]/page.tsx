"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { api, localToday, whenLabel, type ConceptRow, type Exam } from "@/lib/data";
import { BeatTrack, ErrorNote, Screen, StrengthBar, Thinking } from "@/components/ui";

type Session = { scheduled_for: string; completed_at: string | null; target_minutes: number };
type Result = { id: string; score_percent: number; taken_on: string };

export default function ExamPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [exam, setExam] = useState<Exam | null | undefined>(undefined);
  const [concepts, setConcepts] = useState<ConceptRow[]>([]);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [results, setResults] = useState<Result[]>([]);
  const [score, setScore] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState("");

  async function load() {
    const sb = supabaseBrowser();
    const [e, c, s, r] = await Promise.all([
      sb.from("exams").select("id,title,exam_date,kind,course_id,courses(name)").eq("id", id).maybeSingle(),
      sb.from("concepts").select("id,title,summary,strength,review_count,due_at,importance,exam_id").eq("exam_id", id).order("strength"),
      sb.from("sessions").select("scheduled_for,completed_at,target_minutes").eq("exam_id", id).order("scheduled_for"),
      sb.from("test_results").select("id,score_percent,taken_on").eq("exam_id", id).order("taken_on", { ascending: false }),
    ]);
    setExam((e.data as unknown as Exam) ?? null);
    setConcepts((c.data ?? []) as ConceptRow[]);
    setSessions((s.data ?? []) as Session[]);
    setResults((r.data ?? []) as Result[]);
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
      const r = await api<{ newBadges: string[] }>("/api/tests", {
        examId: id,
        title: exam?.title,
        courseName: exam?.courses?.name,
        scorePercent: Number(score),
      });
      setScore("");
      setSaved(r.newBadges.includes("ace") ? "Logged. That's an Ace badge." : "Logged. Your rank just updated.");
      load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't save that.");
    } finally {
      setSaving(false);
    }
  }

  async function remove() {
    if (!window.confirm("Delete this exam and all its concepts? This can't be undone.")) return;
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
        <p className="text-ink-soft">This exam doesn&apos;t exist anymore.</p>
        <Link href="/home" className="btn btn-plain mt-4">
          Back home
        </Link>
      </Screen>
    );
  }

  const today = localToday();
  const plan = sessions.map((s) => ({ date: s.scheduled_for, done: !!s.completed_at, today: s.scheduled_for === today }));
  const strong = concepts.filter((c) => c.strength >= 4).length;
  const unseen = concepts.filter((c) => c.review_count === 0).length;
  const past = exam.exam_date < today;
  const dueNow = concepts.filter((c) => new Date(c.due_at) <= new Date()).length;

  return (
    <Screen>
      <header className="pb-4 pt-3">
        <Link href="/home" className="text-sm font-bold text-ink-soft">
          Home
        </Link>
        <p className="mt-2 font-bold text-ink-soft">{exam.courses?.name}</p>
        <h1 className="font-display text-3xl font-extrabold leading-tight">{exam.title}</h1>
        <p className="mt-1 font-bold">
          {whenLabel(exam.exam_date)} ({exam.exam_date})
        </p>
      </header>

      {!past && (
        <section className="sticker p-4">
          <h2 className="font-display text-lg font-extrabold">Your plan</h2>
          <p className="mb-3 text-sm text-ink-soft">
            One short session a day. {plan.filter((p) => p.done).length} of {plan.length} done.
          </p>
          {plan.length > 0 && <BeatTrack days={plan} />}
          {dueNow > 0 && (
            <Link href={`/study?exam=${exam.id}`} className="btn btn-tang mt-4 w-full">
              Study {dueNow} due now
            </Link>
          )}
        </section>
      )}

      <section className="mt-6">
        <div className="mb-3 flex items-baseline justify-between">
          <h2 className="font-display text-xl font-extrabold">
            {exam.kind === "problems" ? "Problem types" : "Concepts"}
          </h2>
          <p className="text-sm font-bold text-ink-soft">
            {strong} strong, {unseen} not started
          </p>
        </div>
        <ul className="space-y-2">
          {concepts.map((c) => (
            <li key={c.id} className="rounded-2xl border-[2.5px] border-line bg-card p-3">
              <p className="font-bold leading-snug">{c.title}</p>
              <div className="mt-2">
                <StrengthBar value={c.review_count ? c.strength : 0} />
              </div>
            </li>
          ))}
        </ul>
        <Link href="/add" className="btn btn-plain mt-3 w-full">
          Add more notes to this exam
        </Link>
      </section>

      <section className="sticker mt-6 p-4">
        <h2 className="font-display text-lg font-extrabold">Got your grade back?</h2>
        <p className="text-sm text-ink-soft">Your real test scores count toward your Bongo rank.</p>
        {results.length > 0 && (
          <ul className="mt-2 text-sm">
            {results.map((r) => (
              <li key={r.id} className="font-bold">
                {r.score_percent}% on {r.taken_on}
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
            <span className="absolute right-3 top-1/2 -translate-y-1/2 font-bold text-ink-soft">%</span>
          </label>
          <button className="btn btn-grape" disabled={!score || saving} onClick={logScore}>
            Log score
          </button>
        </div>
        <div className="mt-2">
          <ErrorNote>{error}</ErrorNote>
          {saved && <p className="font-bold text-mint">{saved}</p>}
        </div>
      </section>

      <button onClick={remove} className="mt-8 w-full text-center text-sm font-bold text-ink-soft underline">
        Delete this exam
      </button>
    </Screen>
  );
}
