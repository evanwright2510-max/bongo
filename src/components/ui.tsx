"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { TIER_STYLE } from "@/lib/badges";

/** Bongo mark: two bongo drums, top view. */
export function BongoMark({ size = 36 }: { size?: number }) {
  return (
    <svg width={size} height={size * 0.7} viewBox="0 0 60 42" aria-hidden="true">
      <circle cx="19" cy="21" r="17" fill="var(--tang)" stroke="var(--line)" strokeWidth="3" />
      <circle cx="19" cy="21" r="10" fill="none" stroke="var(--line)" strokeOpacity=".25" strokeWidth="2" />
      <circle cx="44" cy="23" r="13" fill="var(--pink)" stroke="var(--line)" strokeWidth="3" />
      <circle cx="44" cy="23" r="7" fill="none" stroke="var(--line)" strokeOpacity=".25" strokeWidth="2" />
    </svg>
  );
}

export function Wordmark({ className = "" }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2 font-display font-extrabold tracking-tight ${className}`}>
      <BongoMark size={34} />
      <span className="text-2xl">bongo</span>
    </span>
  );
}

const NAV = [
  { href: "/home", label: "Home", icon: HomeIcon },
  { href: "/add", label: "Add notes", icon: PlusIcon },
  { href: "/study", label: "Study", icon: null },
  { href: "/progress", label: "Progress", icon: TrophyIcon },
  { href: "/settings", label: "You", icon: UserIcon },
];

export function BottomNav() {
  const path = usePathname();
  return (
    <nav
      aria-label="Main"
      className="fixed inset-x-0 bottom-0 z-30 border-t-[2.5px] border-line bg-card"
      style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
    >
      <ul className="mx-auto grid max-w-xl grid-cols-5 items-end px-2">
        {NAV.map(({ href, label, icon: Icon }) => {
          const active = path === href || path.startsWith(href + "/");
          if (!Icon) {
            return (
              <li key={href} className="flex justify-center">
                <Link
                  href={href}
                  aria-label="Start studying"
                  className="drum -mt-7 mb-2 grid h-[68px] w-[68px] place-items-center"
                >
                  <span className="font-display text-sm font-extrabold text-[#1a0b38]">Study</span>
                </Link>
              </li>
            );
          }
          return (
            <li key={href}>
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={`flex flex-col items-center gap-0.5 py-2.5 text-[11px] font-bold ${
                  active ? "text-ink" : "text-ink-soft"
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
          <header className="mb-5 flex items-center justify-between pt-2">
            <h1 className="font-display text-3xl font-extrabold tracking-tight">{title}</h1>
            {action}
          </header>
        )}
        {children}
      </main>
      <BottomNav />
    </>
  );
}

export function TierChip({ tier, small = false }: { tier: string; small?: boolean }) {
  const s = TIER_STYLE[tier] ?? TIER_STYLE.Unranked;
  return (
    <span
      className={`inline-flex items-center rounded-full border-2 border-line font-display font-extrabold ${
        small ? "px-2 py-0.5 text-xs" : "px-3 py-1 text-sm"
      }`}
      style={{ background: s.bg, color: s.fg }}
    >
      {tier}
    </span>
  );
}

/**
 * The beat track: one dot per planned day until the exam.
 * Filled = done, outlined = upcoming, ringed = today.
 */
export function BeatTrack({
  days,
  examLabel = "Exam",
}: {
  days: { date: string; done: boolean; today: boolean }[];
  examLabel?: string;
}) {
  const shown = days.slice(-14);
  return (
    <div className="flex items-center gap-1.5" role="img" aria-label={`${days.filter((d) => d.done).length} of ${days.length} sessions done`}>
      {shown.map((d) => (
        <span
          key={d.date}
          className="h-3.5 w-3.5 shrink-0 rounded-full border-2 border-line"
          style={{
            background: d.done ? "var(--tang)" : "transparent",
            boxShadow: d.today ? "0 0 0 3px var(--pink)" : undefined,
          }}
        />
      ))}
      <span className="ml-1 rounded-full border-2 border-line bg-ink px-2 py-0.5 font-display text-[11px] font-extrabold text-paper">
        {examLabel}
      </span>
    </div>
  );
}

export function StrengthBar({ value }: { value: number }) {
  const pct = Math.max(4, Math.min(100, (value / 5) * 100));
  const color = value >= 4 ? "var(--mint)" : value >= 2.5 ? "var(--sun)" : "var(--pink)";
  return (
    <div className="h-2.5 w-full overflow-hidden rounded-full border-2 border-line bg-paper">
      <div className="h-full" style={{ width: `${pct}%`, background: color }} />
    </div>
  );
}

export function ErrorNote({ children }: { children: React.ReactNode }) {
  if (!children) return null;
  return (
    <p role="alert" className="rounded-xl border-2 border-line bg-pink/20 px-3 py-2 text-sm font-bold">
      {children}
    </p>
  );
}

export function Thinking({ label }: { label: string }) {
  return (
    <span className="inline-flex items-center gap-2 font-bold" role="status">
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
  return { fill: "none", stroke: "currentColor", strokeWidth: active ? 2.6 : 2.1, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
}
function HomeIcon({ active }: { active: boolean }) {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true" {...stroke(active)}>
      <path d="M4 11 12 4l8 7v8a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z" />
    </svg>
  );
}
function PlusIcon({ active }: { active: boolean }) {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true" {...stroke(active)}>
      <rect x="4" y="3" width="16" height="18" rx="3" />
      <path d="M12 8v8M8 12h8" />
    </svg>
  );
}
function TrophyIcon({ active }: { active: boolean }) {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true" {...stroke(active)}>
      <path d="M8 4h8v5a4 4 0 0 1-8 0zM8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4M12 13v4M8 20h8" />
    </svg>
  );
}
function UserIcon({ active }: { active: boolean }) {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true" {...stroke(active)}>
      <circle cx="12" cy="8" r="4" />
      <path d="M4 20c1.5-4 4.5-5.5 8-5.5s6.5 1.5 8 5.5" />
    </svg>
  );
}
