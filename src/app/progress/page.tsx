"use client";

import { useEffect, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { getProfile, type Profile } from "@/lib/data";
import { PLACEMENT_MATCHES, ROMAN, rankFor } from "@/lib/ranks";
import { plural, shortDate } from "@/lib/words";
import { Hl, RankEmblem, Screen, Tally, Thinking } from "@/components/ui";

type Row = { place: number; display_name: string; school: string | null; mmr: number; streak_days: number; is_me: boolean };
type Match = { played_on: string; kind: "session" | "missed"; items: number; avg_score: number | null; delta: number; placement: boolean };
type Test = { id: string; title: string; course_name: string | null; score_percent: number; taken_on: string };

export default function RankPage() {
  const [p, setP] = useState<Profile | null>(null);
  const [board, setBoard] = useState<Row[]>([]);
  const [place, setPlace] = useState<number | null>(null);
  const [matches, setMatches] = useState<Match[]>([]);
  const [tests, setTests] = useState<Test[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      const sb = supabaseBrowser();
      const [profile, lb, me, m, t] = await Promise.all([
        getProfile(),
        sb.rpc("get_leaderboard", { p_limit: 50 }),
        sb.rpc("my_place"),
        sb.from("rank_matches").select("played_on,kind,items,avg_score,delta,placement").order("played_on", { ascending: false }).limit(10),
        sb.from("test_results").select("id,title,course_name,score_percent,taken_on").order("taken_on", { ascending: false }).limit(10),
      ]);
      setP(profile);
      setBoard((lb.data ?? []) as Row[]);
      setPlace((me.data as number | null) ?? null);
      setMatches((m.data ?? []) as Match[]);
      setTests((t.data ?? []) as Test[]);
      setLoading(false);
    })();
  }, []);

  if (loading || !p) {
    return (
      <Screen title="Rank">
        <Thinking label="Loading" />
      </Screen>
    );
  }

  const info = rankFor(p.mmr, p.matches_played);
  const left = Math.max(0, PLACEMENT_MATCHES - p.matches_played);

  return (
    <Screen title="Rank">
      {/* Current rank */}
      <section className="flex items-center gap-5">
        <span className="pop-in">
          <RankEmblem info={info} size={96} shine />
        </span>
        <div>
          {info.placed ? (
            <>
              <p className="font-display text-4xl font-medium leading-none">{info.rank.name}</p>
              {info.division > 0 && <p className="mt-1.5 text-ink-soft">Division {ROMAN[info.division]}</p>}
              <p className="tabular mt-1 text-sm">
                <b>{p.mmr}</b> points
                {place ? <span className="text-ink-soft">, #{place} overall</span> : null}
              </p>
            </>
          ) : (
            <>
              <p className="font-display text-3xl font-medium leading-tight">Placement</p>
              <p className="mt-1 text-ink-soft">
                {p.matches_played} of {PLACEMENT_MATCHES} matches played
              </p>
            </>
          )}
        </div>
      </section>

      {info.placed && info.next && (
        <DivisionMeter mmr={p.mmr} info={info} />
      )}

      <p className="mt-5 max-w-[60ch] text-[15px] leading-relaxed text-ink-soft">
        {info.placed
          ? info.toNextDivision
            ? `${info.toNextDivision} ${plural(info.toNextDivision, "point")} to ${
                info.division < 4 ? `Division ${ROMAN[info.division + 1]}` : info.next?.name
              }. `
            : "Top rank. "
          : `Finish a session on ${left} more ${plural(left, "day")} to get your rank. `}
        Each day you finish a session (three or more answers) is one match. Score above what&apos;s expected at your
        rank to climb; the higher you go, the better you need to do. A missed day costs 15 points while you have an
        exam coming up.
      </p>

      {/* Streak */}
      <section className="mt-8 border-y border-line py-4">
        <div className="flex items-center gap-4">
          {p.streak_days > 0 ? <Tally n={p.streak_days} /> : <span className="font-hand text-4xl text-ink-soft">0</span>}
          <span>
            <b>
              {p.streak_days} {plural(p.streak_days, "day")} in a row
            </b>
            <span className="block text-sm text-ink-soft">Best {p.best_streak}. Miss a day and it goes back to zero.</span>
          </span>
        </div>
      </section>

      {/* Match history */}
      <section className="mt-8">
        <h2 className="mb-2 font-display text-2xl font-medium">Recent matches</h2>
        {matches.length === 0 ? (
          <p className="text-ink-soft">Finish today&apos;s session to play your first match.</p>
        ) : (
          <ul className="divide-y divide-line border-y border-line">
            {matches.map((m) => (
              <li key={m.played_on} className="flex items-center justify-between gap-3 py-3">
                <span>
                  <span className="block font-bold">
                    {m.kind === "missed" ? "Missed day" : m.placement ? "Placement match" : "Session"}
                  </span>
                  <span className="text-sm text-ink-soft">
                    {shortDate(m.played_on)}
                    {m.kind === "session" && m.avg_score !== null
                      ? `, ${m.items} answered, average ${m.avg_score.toFixed(1)} of 5`
                      : ""}
                  </span>
                </span>
                <span className={`font-hand text-3xl leading-none ${m.delta >= 0 ? "text-pen-green" : "text-pen"}`}>
                  {m.delta >= 0 ? "+" : "−"}
                  {Math.abs(m.delta)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Leaderboard */}
      <section className="mt-10">
        <h2 className="mb-2 font-display text-2xl font-medium">Leaderboard</h2>
        {board.length === 0 ? (
          <p className="text-ink-soft">No one has finished placement yet.</p>
        ) : (
          <ol className="divide-y divide-line border-y border-line">
            {board.map((r) => {
              const ri = rankFor(r.mmr, PLACEMENT_MATCHES);
              return (
                <li
                  key={`${r.place}-${r.display_name}-${r.mmr}`}
                  className={`flex items-center gap-3 py-2.5 ${r.is_me ? "-mx-2 rounded-lg bg-card px-2" : ""}`}
                >
                  <span className="tabular w-7 text-right text-ink-soft">{r.place}</span>
                  <RankEmblem info={ri} size={24} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-bold">
                      {r.place <= 3 ? <Hl>{r.display_name}</Hl> : r.display_name}
                      {r.is_me && <span className="font-normal text-ink-soft"> (you)</span>}
                    </span>
                    <span className="block truncate text-xs text-ink-soft">
                      {ri.rank.name}
                      {r.school ? `, ${r.school}` : ""}
                    </span>
                  </span>
                  <span className="tabular w-12 text-right font-bold">{r.mmr}</span>
                </li>
              );
            })}
          </ol>
        )}
      </section>

      {/* Test scores */}
      <section className="mt-10">
        <h2 className="mb-2 font-display text-2xl font-medium">Test scores</h2>
        {tests.length === 0 ? (
          <p className="text-ink-soft">When you get a grade back, open the exam and log it here.</p>
        ) : (
          <ul className="divide-y divide-line border-y border-line">
            {tests.map((t) => (
              <li key={t.id} className="flex items-baseline justify-between gap-3 py-3">
                <span className="min-w-0">
                  <span className="block truncate font-bold">{t.title}</span>
                  <span className="text-sm text-ink-soft">
                    {t.course_name ? `${t.course_name}, ` : ""}
                    {shortDate(t.taken_on)}
                  </span>
                </span>
                <span className="tabular font-display text-2xl font-medium">{t.score_percent}%</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </Screen>
  );
}

/** Progress through the current rank's four divisions, with the next rank's emblem at the end. */
function DivisionMeter({ mmr, info }: { mmr: number; info: ReturnType<typeof rankFor> }) {
  const next = info.next!;
  const span = next.min - info.rank.min;
  const pct = Math.max(0, Math.min(100, ((mmr - info.rank.min) / span) * 100));
  const nextInfo = rankFor(next.min, PLACEMENT_MATCHES);
  return (
    <div className="mt-6 flex items-center gap-3" aria-label={`${Math.round(pct)}% of the way to ${next.name}`}>
      <div className="relative h-2.5 flex-1 rounded-full bg-rule">
        <div className="h-full rounded-full bg-blue transition-[width] duration-700" style={{ width: `${pct}%` }} />
        {[25, 50, 75].map((x) => (
          <span key={x} className="absolute top-1/2 h-4 w-px -translate-y-1/2 bg-paper" style={{ left: `${x}%` }} />
        ))}
      </div>
      <span className="flex items-center gap-1 text-xs text-ink-soft">
        <RankEmblem info={nextInfo} size={22} />
        {next.name}
      </span>
    </div>
  );
}


