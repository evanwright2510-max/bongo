"use client";

import { useEffect, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { getProfile, type Profile } from "@/lib/data";
import { BADGES, TIER_STYLE } from "@/lib/badges";
import { Screen, Thinking, TierChip } from "@/components/ui";

type Row = { place: number; display_name: string; school: string | null; tier: string; bongo_score: number; streak_days: number; is_me: boolean };
type Test = { id: string; title: string; course_name: string | null; score_percent: number; taken_on: string };

export default function Progress() {
  const [p, setP] = useState<Profile | null>(null);
  const [earned, setEarned] = useState<Set<string>>(new Set());
  const [board, setBoard] = useState<Row[]>([]);
  const [place, setPlace] = useState<number | null>(null);
  const [tests, setTests] = useState<Test[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      const sb = supabaseBrowser();
      const [profile, b, lb, me, t] = await Promise.all([
        getProfile(),
        sb.from("badges").select("code"),
        sb.rpc("get_leaderboard", { p_limit: 50 }),
        sb.rpc("my_place"),
        sb.from("test_results").select("id,title,course_name,score_percent,taken_on").order("taken_on", { ascending: false }).limit(20),
      ]);
      setP(profile);
      setEarned(new Set((b.data ?? []).map((x: { code: string }) => x.code)));
      setBoard((lb.data ?? []) as Row[]);
      setPlace((me.data as number | null) ?? null);
      setTests((t.data ?? []) as Test[]);
      setLoading(false);
    })();
  }, []);

  if (loading || !p) {
    return (
      <Screen title="Progress">
        <Thinking label="Loading your stats" />
      </Screen>
    );
  }

  const style = TIER_STYLE[p.tier] ?? TIER_STYLE.Unranked;
  const toNext = style.next ? Math.max(0, style.next - p.bongo_score) : null;
  const ranked = p.tier !== "Unranked";

  return (
    <Screen title="Progress">
      {/* Rank */}
      <section
        className="rounded-[24px] border-[2.5px] border-line p-5 shadow-[4px_4px_0_var(--line)]"
        style={{ background: style.bg, color: style.fg }}
      >
        <div className="flex items-start justify-between">
          <div>
            <p className="font-bold">Bongo score</p>
            <p className="font-display text-6xl font-extrabold leading-none">{Math.round(p.bongo_score)}</p>
          </div>
          <div className="text-right">
            <p className="font-display text-2xl font-extrabold">{p.tier}</p>
            {place && <p className="font-bold">#{place} worldwide</p>}
          </div>
        </div>
        <p className="mt-3">
          {!ranked
            ? `Finish ${Math.max(0, 5 - p.total_attempts)} more explain${5 - p.total_attempts === 1 ? "" : "s"} to get ranked.`
            : toNext !== null
              ? `${Math.ceil(toNext)} points to the next tier.`
              : "Top tier. Keep the streak alive to stay here."}
        </p>
      </section>

      {/* What the score is made of */}
      <section className="mt-5 grid grid-cols-3 gap-2">
        {[
          ["Consistency", p.consistency, "Days you studied in the last 30"],
          ["Mastery", p.mastery, "How well you explain concepts"],
          ["Tests", p.tests, "Your logged test scores"],
        ].map(([label, val, hint]) => (
          <div key={label as string} className="rounded-2xl border-[2.5px] border-line bg-card p-3">
            <p className="text-xs font-bold text-ink-soft">{label}</p>
            <p className="font-display text-3xl font-extrabold">{val === null ? "–" : Math.round(val as number)}</p>
            <p className="text-[11px] leading-tight text-ink-soft">{hint}</p>
          </div>
        ))}
      </section>
      <p className="mt-2 text-xs text-ink-soft">
        Streak: {p.streak_days} days (best {p.best_streak}). Score blends consistency, mastery, and tests.
      </p>

      {/* Badges */}
      <section className="mt-8">
        <h2 className="mb-3 font-display text-xl font-extrabold">
          Badges <span className="text-ink-soft">{earned.size}/{Object.keys(BADGES).length}</span>
        </h2>
        <ul className="grid grid-cols-3 gap-3 sm:grid-cols-4">
          {Object.entries(BADGES).map(([code, b]) => {
            const has = earned.has(code);
            return (
              <li key={code} className="flex flex-col items-center text-center">
                <span
                  className="grid h-16 w-16 place-items-center rounded-full border-[2.5px] border-line font-display text-xl font-extrabold"
                  style={{
                    background: has ? b.color : "transparent",
                    borderStyle: has ? "solid" : "dashed",
                    opacity: has ? 1 : 0.55,
                    boxShadow: has ? "3px 3px 0 var(--line)" : undefined,
                  }}
                  aria-hidden="true"
                >
                  {b.glyph}
                </span>
                <span className="mt-1.5 text-sm font-bold leading-tight">{b.name}</span>
                <span className="text-[11px] leading-tight text-ink-soft">{has ? "Earned" : b.how}</span>
              </li>
            );
          })}
        </ul>
      </section>

      {/* Test scores */}
      <section className="mt-8">
        <h2 className="mb-3 font-display text-xl font-extrabold">Test scores</h2>
        {tests.length === 0 ? (
          <p className="text-ink-soft">
            When you get a grade back, open the exam and log it. Real scores count toward your rank.
          </p>
        ) : (
          <ul className="space-y-2">
            {tests.map((t) => (
              <li key={t.id} className="rounded-2xl border-[2.5px] border-line bg-card p-3">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="font-bold leading-snug">
                    {t.title}
                    {t.course_name && <span className="block text-sm font-normal text-ink-soft">{t.course_name}</span>}
                  </span>
                  <span className="font-display text-2xl font-extrabold">{t.score_percent}%</span>
                </div>
                <div className="mt-2 h-2.5 overflow-hidden rounded-full border-2 border-line bg-paper">
                  <div
                    className="h-full"
                    style={{
                      width: `${t.score_percent}%`,
                      background: t.score_percent >= 90 ? "var(--mint)" : t.score_percent >= 75 ? "var(--sun)" : "var(--pink)",
                    }}
                  />
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Leaderboard */}
      <section className="mt-8">
        <h2 className="mb-3 font-display text-xl font-extrabold">Global leaderboard</h2>
        {board.length === 0 ? (
          <p className="text-ink-soft">No one is ranked yet. Five explains and you&apos;re on the board.</p>
        ) : (
          <ol className="overflow-hidden rounded-[20px] border-[2.5px] border-line bg-card">
            {board.map((r) => (
              <li
                key={`${r.place}-${r.display_name}-${r.bongo_score}`}
                className={`flex items-center gap-3 border-b-2 border-line/15 px-3 py-2.5 last:border-b-0 ${
                  r.is_me ? "bg-tang/25" : ""
                }`}
              >
                <span className="w-8 font-display text-lg font-extrabold">{r.place}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-bold">
                    {r.display_name}
                    {r.is_me && " (you)"}
                  </span>
                  {r.school && <span className="block truncate text-xs text-ink-soft">{r.school}</span>}
                </span>
                <TierChip tier={r.tier} small />
                <span className="w-10 text-right font-display font-extrabold">{Math.round(r.bongo_score)}</span>
              </li>
            ))}
          </ol>
        )}
      </section>
    </Screen>
  );
}
