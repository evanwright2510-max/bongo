"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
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
            <h1 className="font-display text-4xl font-medium">{title}</h1>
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
export function RankEmblem({ info, size = 44 }: { info: RankInfo; size?: number }) {
  const c = FAMILY_COLORS[info.rank.family];
  const numeral = info.rank.name.match(/ (I{1,3})$/)?.[1] ?? "";
  const legend = info.rank.family === "Supersonic Legend";
  if (!info.placed) {
    return (
      <svg width={size} height={size * 1.12} viewBox="0 0 40 45" aria-hidden="true">
        <path d="M20 2 37 8v14c0 11-7.5 18-17 21C10.5 40 3 33 3 22V8z" fill="none" stroke="var(--line)" strokeWidth="2" strokeDasharray="3 3" />
      </svg>
    );
  }
  return (
    <svg width={size} height={size * 1.12} viewBox="0 0 40 45" aria-hidden="true">
      <path d="M20 2 37 8v14c0 11-7.5 18-17 21C10.5 40 3 33 3 22V8z" fill={c.fill} stroke={c.edge} strokeWidth="2" />
      <path d="M20 7 32 11.5v10.5c0 8-5.3 13.2-12 15.6C13.3 35.2 8 30 8 22V11.5z" fill="none" stroke={c.edge} strokeOpacity=".45" strokeWidth="1.2" />
      {legend ? (
        <path d="m20 12 2.6 5.6 6 .7-4.5 4.1 1.2 6-5.3-3-5.3 3 1.2-6-4.5-4.1 6-.7z" fill={c.edge} />
      ) : (
        <text x="20" y="27.5" textAnchor="middle" fontFamily="Newsreader Variable, Georgia, serif" fontSize="13" fontWeight="600" fill={c.edge}>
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
