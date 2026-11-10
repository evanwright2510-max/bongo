"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { getDueQueue, getProfile, localToday, whenLabel, type ConceptRow, type Exam, type Profile } from "@/lib/data";
import { BeatTrack, Screen, Thinking, TierChip, Wordmark } from "@/components/ui";
import { PushPrompt } from "@/components/push";

type Session = { exam_id: string; scheduled_for: string; completed_at: string | null };

export default function Home() {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [exams, setExams] = useState<Exam[] | null>(null);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [due, setDue] = useState<ConceptRow[]>([]);

  useEffect(() => {
    (async () => {
      const sb = supabaseBrowser();
      const [p, e, s, d] = await Promise.all([
        getProfile(),
        sb.from("exams").select("id,title,exam_date,kind,course_id,courses(name)").gte("exam_date", localToday()).order("exam_date"),
        sb.from("sessions").select("exam_id,scheduled_for,completed_at").order("scheduled_for"),
        getDueQueue(null, 50),
      ]);
      setProfile(p);
      setExams((e.data ?? []) as unknown as Exam[]);
      setSessions((s.data ?? []) as Session[]);
      setDue(d);
    })();
  }, []);

  const today = localToday();
  const minutes = Math.max(5, Math.min(30, due.length * 2));
  const first = profile?.display_name?.split(" ")[0];
  const studiedToday = profile?.last_study_date === today;

  return (
    <Screen>
      <header className="flex items-center justify-between pb-5 pt-2">
        <Wordmark />
        {profile && (
          <Link href="/progress" className="flex items-center gap-2" aria-label="Your rank and streak">
            <span className="rounded-full border-2 border-line bg-card px-3 py-1 font-display text-sm font-extrabold">
              {profile.streak_days} day streak
            </span>
            <TierChip tier={profile.tier} />
          </Link>
        )}
      </header>

      <PushPrompt />

      {exams === null ? (
        <div className="py-10">
          <Thinking label="Loading your week" />
        </div>
      ) : exams.length === 0 ? (
        <section className="sticker p-6">
          <h1 className="font-display text-3xl font-extrabold leading-tight">
            {first ? `Hey ${first}.` : "Hey."} What&apos;s your next exam?
          </h1>
          <p className="mt-2 text-ink-soft">
            Add notes for it and Bongo builds a plan of short sessions from now until test day.
          </p>
          <Link href="/add" className="btn btn-tang mt-5">
            Add notes
          </Link>
        </section>
      ) : (
        <>
          <section className="rounded-[24px] border-[2.5px] border-line bg-tang p-5 text-[#1a0b38] shadow-[4px_4px_0_var(--line)]">
            {due.length > 0 ? (
              <>
                <p className="font-bold">Today&apos;s session</p>
                <h1 className="font-display text-4xl font-extrabold leading-none">
                  {due.length} concept{due.length === 1 ? "" : "s"}, about {minutes} min
                </h1>
                <p className="mt-2 max-w-[32ch]">
                  {studiedToday ? "Back for more. These are still shaky." : "Explain each one out loud. Bongo grades you as you go."}
                </p>
                <Link href="/study" className="btn btn-plain mt-4 text-lg">
                  Start session
                </Link>
              </>
            ) : (
              <>
                <p className="font-bold">Today&apos;s session</p>
                <h1 className="font-display text-3xl font-extrabold leading-tight">You&apos;re caught up.</h1>
                <p className="mt-1">Nothing is due. Bongo will bring concepts back right when you start to forget them.</p>
              </>
            )}
          </section>

          <h2 className="mb-3 mt-8 font-display text-xl font-extrabold">Coming up</h2>
          <ul className="space-y-3">
            {exams.map((ex) => {
              const plan = sessions
                .filter((s) => s.exam_id === ex.id)
                .map((s) => ({ date: s.scheduled_for, done: !!s.completed_at, today: s.scheduled_for === today }));
              const dueHere = due.filter((c) => c.exam_id === ex.id).length;
              return (
                <li key={ex.id}>
                  <Link href={`/exam/${ex.id}`} className="sticker block p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="text-sm font-bold text-ink-soft">{ex.courses?.name}</p>
                        <h3 className="font-display text-xl font-extrabold leading-tight">{ex.title}</h3>
                      </div>
                      <span className="shrink-0 rounded-full border-2 border-line bg-paper px-2.5 py-0.5 text-sm font-bold">
                        {whenLabel(ex.exam_date)}
                      </span>
                    </div>
                    {plan.length > 0 && (
                      <div className="mt-3">
                        <BeatTrack days={plan} />
                      </div>
                    )}
                    <p className="mt-2 text-sm text-ink-soft">
                      {ex.kind === "problems" ? "Practice problems" : "Explain out loud"}
                      {dueHere ? `, ${dueHere} due now` : ""}
                    </p>
                  </Link>
                </li>
              );
            })}
          </ul>
          <Link href="/add" className="btn btn-plain mt-4 w-full">
            Add notes for another exam
          </Link>
        </>
      )}
    </Screen>
  );
}
