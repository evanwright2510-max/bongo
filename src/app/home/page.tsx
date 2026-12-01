"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { getDueQueue, getProfile, localToday, whenLabel, type ConceptRow, type Exam, type Profile } from "@/lib/data";
import { readiness, type ReadinessItem } from "@/lib/readiness";
import { capitalize, greeting, plural, shortDate, spell } from "@/lib/words";
import { BeatTrack, Hl, RankBadge, ReadinessRing, Screen, StickyTab, Tally, Thinking, Wordmark } from "@/components/ui";
import { PushPrompt } from "@/components/push";

type Session = { exam_id: string; scheduled_for: string; completed_at: string | null };
type Item = ReadinessItem & { exam_id: string };

export default function Home() {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [exams, setExams] = useState<Exam[] | null>(null);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [due, setDue] = useState<ConceptRow[]>([]);
  const [items, setItems] = useState<Item[]>([]);

  useEffect(() => {
    (async () => {
      const sb = supabaseBrowser();
      const [p, e, s, d, c] = await Promise.all([
        getProfile(),
        sb.from("exams").select("id,title,exam_date,kind,course_id,courses(name)").gte("exam_date", localToday()).order("exam_date"),
        sb.from("sessions").select("exam_id,scheduled_for,completed_at").order("scheduled_for"),
        getDueQueue(null, 50),
        sb.from("concepts").select("id,title,strength,review_count,importance,exam_id"),
      ]);
      setProfile(p);
      setExams((e.data ?? []) as unknown as Exam[]);
      setSessions((s.data ?? []) as Session[]);
      setDue(d);
      setItems((c.data ?? []) as Item[]);
    })();
  }, []);

  const today = localToday();
  const minutes = Math.max(5, Math.min(30, Math.round((due.length * 2) / 5) * 5 || 5));
  const first = profile?.display_name?.split(" ")[0];
  const studiedToday = profile?.last_study_date === today;
  const streak = profile?.streak_days ?? 0;
  const allProblems = due.length > 0 && due.every((d) => d.exams?.kind === "problems");
  const noun = allProblems ? "problem" : due.every((d) => d.exams?.kind !== "problems") ? "concept" : "item";

  return (
    <Screen>
      <header className="flex items-center justify-between pb-6 pt-2">
        <Wordmark />
        {profile && (
          <Link href="/progress" className="flex items-center gap-3 text-sm" aria-label="Your rank and streak">
            {streak > 0 && (
              <span className="tabular">
                <b className={studiedToday ? "text-ink" : "text-red"}>{streak}</b>
                <span className="text-ink-soft"> {plural(streak, "day")}</span>
              </span>
            )}
            <RankBadge mmr={profile.mmr} matches={profile.matches_played} small />
          </Link>
        )}
      </header>

      <PushPrompt />

      {exams === null ? (
        <div className="py-10">
          <Thinking label="Loading" />
        </div>
      ) : exams.length === 0 ? (
        <section>
          <p className="ruled font-display text-[1.9rem] text-ink">
            {first ? `${greeting()}, ${first}.` : `${greeting()}.`} Add notes for your next exam, and Bongo will plan a
            short session for every day until the test.
          </p>
          <Link href="/add" className="btn btn-tang mt-6">
            Add notes
          </Link>
        </section>
      ) : (
        <>
          <section aria-label="Today">
            <p className="ruled font-display text-[1.9rem] text-ink">
              {first ? `${greeting()}, ${first}.` : `${greeting()}.`}{" "}
              {due.length > 0 ? (
                <>
                  <Hl draw>
                    {capitalize(spell(due.length))} {plural(due.length, noun)}
                  </Hl>{" "}
                  today, about {spell(minutes)} minutes.
                </>
              ) : (
                <>
                  You&apos;re <Hl draw>caught up</Hl> for today. Reviews come back right before you&apos;d forget them.
                </>
              )}
            </p>
            {due.length > 0 && (
              <Link href="/study" className="btn btn-tang mt-6 w-full text-lg">
                {studiedToday ? "Keep going" : "Start today's session"}
              </Link>
            )}
            <div className="mt-4 flex items-center gap-3">
              {streak > 0 && <Tally n={streak} />}
              <p className="text-sm text-ink-soft">
                {streak === 0
                  ? "Study today to start a streak."
                  : studiedToday
                    ? `${streak}-day streak. Today counts.`
                    : `Study today to keep your ${streak}-day streak.`}
              </p>
            </div>
          </section>

          <section className="mt-10">
            <h2 className="mb-1 font-display text-2xl font-medium">Exams</h2>
            <ul className="divide-y divide-line border-y border-line">
              {exams.map((ex) => {
                const plan = sessions
                  .filter((s) => s.exam_id === ex.id)
                  .map((s) => ({ date: s.scheduled_for, done: !!s.completed_at, today: s.scheduled_for === today }));
                const r = readiness(items.filter((c) => c.exam_id === ex.id));
                return (
                  <li key={ex.id}>
                    <Link href={`/exam/${ex.id}`} className="flex items-center gap-4 py-4">
                      <StickyTab name={ex.courses?.name ?? ex.title} id={ex.course_id} />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm text-ink-soft">{ex.courses?.name}</p>
                        <h3 className="truncate font-display text-xl font-medium">{ex.title}</h3>
                        <p className="text-sm">
                          <b>{shortDate(ex.exam_date)}</b>
                          <span className="text-ink-soft">, {whenLabel(ex.exam_date).toLowerCase()}</span>
                        </p>
                        {plan.length > 0 && (
                          <div className="mt-2">
                            <BeatTrack days={plan} />
                          </div>
                        )}
                      </div>
                      <div className="shrink-0 text-center">
                        <ReadinessRing percent={r.percent} />
                        <p className="text-[11px] text-ink-soft">ready</p>
                      </div>
                    </Link>
                  </li>
                );
              })}
            </ul>
            <Link href="/add" className="btn btn-plain mt-5 w-full">
              Add notes for another exam
            </Link>
          </section>
        </>
      )}
    </Screen>
  );
}
