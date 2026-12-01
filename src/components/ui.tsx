"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useId, useState } from "react";
import { FAMILY_COLORS, PLACEMENT_MATCHES, ROMAN, rankFor, type RankInfo } from "@/lib/ranks";

/** Bongo mark: two drum heads seen from above, drawn in pen. */
export function BongoMark({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size * 0.7} viewBox="0 0 60 42" aria-hidden="true">
      <circle cx="19" cy="21" r="16" fill="var(--blue)" />
      <circle cx="44" cy="23" r="12" fill="none" stroke="var(--ink)" strokeWidth="2.5" />
    </svg>
  );
}

export function Wordmark({ className = "" }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2 ${className}`}>
      <BongoMark />
      <span className="font-display text-2xl font-medium">Bongo</span>
    </span>
  );
}

const NAV = [
  { href: "/home", label: "Home", icon: HomeIcon },
  { href: "/add", label: "Add notes", icon: PlusIcon },
  { href: "/study", label: "Study", icon: null },
  { href: "/progress", label: "Rank", icon: RankIcon },
  { href: "/settings", label: "You", icon: UserIcon },
];

export function BottomNav() {
  const path = usePathname();
  return (
    <nav
      aria-label="Main"
      className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-paper/95 backdrop-blur"
      style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
    >
      <ul className="mx-auto grid max-w-xl grid-cols-5 items-center px-2">
        {NAV.map(({ href, label, icon: Icon }) => {
          const active = path === href || path.startsWith(href + "/");
          if (!Icon) {
            return (
              <li key={href} className="flex justify-center">
                <Link href={href} className="drum my-1.5 grid h-12 w-12 place-items-center" aria-label="Study">
                  <StudyIcon />
                </Link>
              </li>
            );
          }
          return (
            <li key={href}>
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={`flex flex-col items-center gap-0.5 py-2.5 text-[11px] ${
                  active ? "font-bold text-ink" : "text-ink-soft"
                }`}
              >
                <Icon active={active} />
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

export function Screen({ children, title, action }: { children: React.ReactNode; title?: string; action?: React.ReactNode }) {
  return (
    <>
      <main className="pb-nav mx-auto w-full max-w-xl px-4 pt-[max(1rem,env(safe-area-inset-top))]">
        {title && (
          <header className="mb-6 flex items-end justify-between pt-3">
            <div>
              <h1 className="font-display text-4xl font-medium">{title}</h1>
              <Squiggle width={Math.min(200, 26 * title.length)} />
            </div>
            {action}
          </header>
        )}
        {children}
      </main>
      <BottomNav />
    </>
  );
}

/**
 * Rocket League-style rank emblem: a shield in the rank's metal, with the rank's numeral.
 * Unplaced players get an outline with their placement progress.
 */
export function RankEmblem({ info, size = 44, shine = false }: { info: RankInfo; size?: number; shine?: boolean }) {
  const id = useId().replace(/:/g, "");
  const c = FAMILY_COLORS[info.rank.family];
  const numeral = info.rank.name.match(/ (I{1,3})$/)?.[1] ?? "";
  const legend = info.rank.family === "Supersonic Legend";
  const shield = "M20 2 37 8v14c0 11-7.5 18-17 21C10.5 40 3 33 3 22V8z";
  if (!info.placed) {
    return (
      <svg width={size} height={size * 1.12} viewBox="0 0 40 45" aria-hidden="true">
        <path d={shield} fill="none" stroke="var(--ink-soft)" strokeWidth="1.6" strokeDasharray="3 3" />
        <text x="20" y="27" textAnchor="middle" fontFamily="Caveat Variable, cursive" fontSize="14" fontWeight="600" fill="var(--ink-soft)">
          ?
        </text>
      </svg>
    );
  }
  return (
    <svg width={size} height={size * 1.12} viewBox="0 0 40 45" aria-hidden="true">
      <defs>
        <linearGradient id={`m${id}`} x1="0" y1="0" x2="0.4" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity=".55" />
          <stop offset=".35" stopColor={c.fill} />
          <stop offset="1" stopColor={c.edge} />
        </linearGradient>
        <clipPath id={`c${id}`}>
          <path d={shield} />
        </clipPath>
      </defs>
      <path d={shield} fill={`url(#m${id})`} stroke={c.edge} strokeWidth="2" />
      {shine && (
        <g clipPath={`url(#c${id})`}>
          <rect className="emblem-shine" x="8" y="-5" width="7" height="60" fill="#fff" opacity=".35" />
        </g>
      )}
      <path d="M20 7 32 11.5v10.5c0 8-5.3 13.2-12 15.6C13.3 35.2 8 30 8 22V11.5z" fill="none" stroke="#fff" strokeOpacity=".35" strokeWidth="1.2" />
      {legend ? (
        <path d="m20 12 2.6 5.6 6 .7-4.5 4.1 1.2 6-5.3-3-5.3 3 1.2-6-4.5-4.1 6-.7z" fill="#fff" stroke={c.edge} strokeWidth="1" />
      ) : (
        <text x="20" y="27.5" textAnchor="middle" fontFamily="Newsreader Variable, Georgia, serif" fontSize="13" fontWeight="700" fill="#fff" stroke={c.edge} strokeWidth="0.6" paintOrder="stroke">
          {numeral}
        </text>
      )}
    </svg>
  );
}

/** Emblem plus rank name, for headers and lists. */
export function RankBadge({ mmr, matches, small = false }: { mmr: number; matches: number; small?: boolean }) {
  const info = rankFor(mmr, matches);
  return (
    <span className="inline-flex items-center gap-1.5">
      <RankEmblem info={info} size={small ? 18 : 22} />
      <span className={small ? "text-xs" : "text-sm font-bold"}>
        {info.placed ? info.rank.name : `Placement ${Math.min(matches, PLACEMENT_MATCHES)}/${PLACEMENT_MATCHES}`}
      </span>
    </span>
  );
}

export { ROMAN };

/**
 * One tick per planned day until the exam. Filled = done, hollow = upcoming, underlined = today.
 */
export function BeatTrack({ days }: { days: { date: string; done: boolean; today: boolean }[] }) {
  const shown = days.slice(-21);
  return (
    <div
      className="flex items-end gap-[3px]"
      role="img"
      aria-label={`${days.filter((d) => d.done).length} of ${days.length} study days done`}
    >
      {shown.map((d) => (
        <span key={d.date} className="flex flex-col items-center gap-[3px]">
          <span
            className="block h-3 w-2 rounded-[2px] border"
            style={{
              background: d.done ? "var(--blue)" : "transparent",
              borderColor: d.done ? "var(--blue)" : "var(--line)",
            }}
          />
          <span className="block h-[2px] w-2 rounded-full" style={{ background: d.today ? "var(--red)" : "transparent" }} />
        </span>
      ))}
    </div>
  );
}

export function StrengthBar({ value }: { value: number }) {
  const pct = Math.max(3, Math.min(100, (value / 5) * 100));
  const color = value >= 4 ? "var(--green)" : value >= 2.5 ? "var(--blue)" : "var(--red)";
  return (
    <div className="h-1 w-full overflow-hidden rounded-full bg-rule">
      <div className="h-full rounded-full" style={{ width: `${pct}%`, background: color }} />
    </div>
  );
}

export function ErrorNote({ children }: { children: React.ReactNode }) {
  if (!children) return null;
  return (
    <p role="alert" className="border-l-2 border-red py-1 pl-3 text-sm text-red">
      {children}
    </p>
  );
}

export function Thinking({ label }: { label: string }) {
  return (
    <span className="inline-flex items-center gap-2 text-ink-soft" role="status">
      <span className="thinking-dots" aria-hidden="true">
        <span />
        <span />
        <span />
      </span>
      {label}
    </span>
  );
}

function stroke(active: boolean) {
  return { fill: "none", stroke: "currentColor", strokeWidth: active ? 2 : 1.6, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
}
function HomeIcon({ active }: { active: boolean }) {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true" {...stroke(active)}>
      <path d="M4 11 12 4l8 7v8a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z" />
    </svg>
  );
}
function PlusIcon({ active }: { active: boolean }) {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true" {...stroke(active)}>
      <rect x="4" y="3" width="16" height="18" rx="2" />
      <path d="M12 8v8M8 12h8" />
    </svg>
  );
}
function RankIcon({ active }: { active: boolean }) {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true" {...stroke(active)}>
      <path d="M12 3 19 6v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6z" />
    </svg>
  );
}
function UserIcon({ active }: { active: boolean }) {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true" {...stroke(active)}>
      <circle cx="12" cy="8" r="4" />
      <path d="M4 20c1.5-4 4.5-5.5 8-5.5s6.5 1.5 8 5.5" />
    </svg>
  );
}
function StudyIcon() {
  // An open book
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 6.5C10 5 7 4.5 4 5v13c3-.5 6 0 8 1.5 2-1.5 5-2 8-1.5V5c-3-.5-6 0-8 1.5z" />
      <path d="M12 6.5v13" />
    </svg>
  );
}

/* ---------- The marked-up notebook ---------- */

/** Yellow highlighter swipe. `draw` animates it on, once. */
export function Hl({ children, draw = false }: { children: React.ReactNode; draw?: boolean }) {
  return <mark className={`hl whitespace-nowrap bg-transparent text-inherit ${draw ? "hl-draw" : ""}`}>{children}</mark>;
}

/** A score circled in pen, like a graded test. Green for 4 and up, red otherwise. */
export function PenMark({
  children,
  good,
  size = "md",
  draw = true,
}: {
  children: React.ReactNode;
  good: boolean;
  size?: "sm" | "md" | "lg";
  draw?: boolean;
}) {
  const color = good ? "var(--pen-green)" : "var(--pen)";
  const box = { sm: "px-2.5 py-0.5 text-xl", md: "px-3.5 py-1 text-3xl", lg: "px-6 py-2 text-6xl" }[size];
  return (
    <span className={`font-hand relative inline-block leading-none ${box}`} style={{ color }}>
      <span className="relative z-10">{children}</span>
      <svg
        className={`pointer-events-none absolute inset-0 h-full w-full overflow-visible ${draw ? "pen-draw" : ""}`}
        viewBox="0 0 100 50"
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <path
          d="M62 4C30 1 4 9 4 26c0 15 24 22 50 21 26-1 43-10 42-23C95 10 78 3 50 3 40 3 32 5 27 8"
          fill="none"
          stroke={color}
          strokeWidth="2.6"
          strokeLinecap="round"
          pathLength={1}
          vectorEffect="non-scaling-stroke"
        />
      </svg>
    </span>
  );
}

/** Streak as tally marks in red pen (groups of five). Past 30 days it's a number. */
export function Tally({ n, className = "" }: { n: number; className?: string }) {
  if (n <= 0) return null;
  if (n > 30) return <span className={`font-hand text-4xl text-pen ${className}`}>{n}</span>;
  const groups = Math.ceil(n / 5);
  const last = n - (groups - 1) * 5;
  const width = (groups - 1) * 34 + (last === 5 ? 30 : last * 6 + 2);
  return (
    <svg
      className={className}
      width={width}
      height={30}
      viewBox={`0 0 ${width} 30`}
      role="img"
      aria-label={`${n} days`}
    >
      {Array.from({ length: groups }, (_, g) => {
        const count = Math.min(5, n - g * 5);
        const x0 = g * 34 + 3;
        return (
          <g key={g} stroke="var(--pen)" strokeWidth="2.4" strokeLinecap="round" fill="none">
            {Array.from({ length: Math.min(4, count) }, (_, i) => (
              <path key={i} d={`M${x0 + i * 6} ${5 + (i % 2)} L${x0 + i * 6 + (i % 2 ? 1 : -1)} 26`} />
            ))}
            {count === 5 && <path d={`M${x0 - 3} 22 L${x0 + 23} 8`} />}
          </g>
        );
      })}
    </svg>
  );
}

const STICKIES = ["--sticky-1", "--sticky-2", "--sticky-3", "--sticky-4", "--sticky-5", "--sticky-6"];

/** Stable sticky-note color for a class. */
export function stickyColor(key: string) {
  let h = 0;
  for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) >>> 0;
  return `var(${STICKIES[h % STICKIES.length]})`;
}

/** Short label for a class tab: "Calculus II" -> "CALC II"-ish, but in sentence case: "Calc II". */
export function classTab(name: string) {
  const code = name.match(/^([A-Za-z]{2,5})\s*(\d{2,4}[A-Za-z]?)/);
  if (code) return `${code[1].toUpperCase()} ${code[2]}`;
  const words = name.trim().split(/\s+/);
  const first = words[0]?.slice(0, 4) ?? "";
  const rest = words.slice(1).find((w) => /^(\d+|[IVX]+)$/.test(w));
  return rest ? `${first} ${rest}` : first;
}

export function StickyTab({ name, id }: { name: string; id: string }) {
  return (
    <span
      className="sticky font-hand grid h-12 w-12 shrink-0 place-items-center px-1 text-center text-[15px] leading-[0.95]"
      style={{ background: stickyColor(id) }}
      aria-hidden="true"
    >
      {classTab(name)}
    </span>
  );
}

/** Readiness as a pen-drawn ring. */
export function ReadinessRing({ percent, size = 52 }: { percent: number; size?: number }) {
  const r = 20;
  const c = 2 * Math.PI * r;
  const p = Math.max(0, Math.min(100, percent));
  const color = p >= 75 ? "var(--green)" : p >= 40 ? "var(--blue)" : "var(--red)";
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" role="img" aria-label={`${p}% ready`}>
      <circle cx="24" cy="24" r={r} fill="none" stroke="var(--rule)" strokeWidth="4" />
      <circle
        cx="24"
        cy="24"
        r={r}
        fill="none"
        stroke={color}
        strokeWidth="4"
        strokeLinecap="round"
        strokeDasharray={`${(p / 100) * c} ${c}`}
        transform="rotate(-90 24 24)"
      />
      <text x="24" y="28.5" textAnchor="middle" fontSize="13" fontWeight="700" fill="var(--ink)" fontFamily="Source Sans 3 Variable, sans-serif">
        {p}
      </text>
    </svg>
  );
}

/** A loose pen squiggle under a heading. */
export function Squiggle({ color = "var(--pen)", width = 120 }: { color?: string; width?: number }) {
  return (
    <svg width={width} height="10" viewBox="0 0 120 10" preserveAspectRatio="none" aria-hidden="true" className="pen-draw block">
      <path d="M2 6c12-5 18 4 30 0s18-5 30-1 18 4 30 0 16-4 26-1" fill="none" stroke={color} strokeWidth="2.2" strokeLinecap="round" pathLength={1} />
    </svg>
  );
}

/** Counts up from 0 to the value once, for points and scores. */
export function CountUp({ value, decimals = 0, ms = 900 }: { value: number; decimals?: number; ms?: number }) {
  const [shown, setShown] = useState(0);
  useEffect(() => {
    const reduce = typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let raf = 0;
    const start = performance.now();
    const tick = (t: number) => {
      const k = reduce ? 1 : Math.min(1, (t - start) / ms);
      setShown(value * (1 - Math.pow(1 - k, 3)));
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, ms]);
  return <span className="tabular">{shown.toFixed(decimals)}</span>;
}
