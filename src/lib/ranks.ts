/**
 * Rocket League-style ranks. The server stores one number (MMR, `profiles.mmr`); this file turns it
 * into a rank and division. Each daily session is a rated match (see `rate_today` in the migration):
 * the first 5 are placement matches, and a missed day with an exam coming up costs 15.
 */

export type RankTier = {
  name: string; // "Gold II"
  family: Family;
  min: number; // MMR where this rank starts
};

type Family = "Bronze" | "Silver" | "Gold" | "Platinum" | "Diamond" | "Champion" | "Grand Champion" | "Supersonic Legend";

const FAMILIES: [Family, number[]][] = [
  ["Bronze", [0, 100, 170]],
  ["Silver", [240, 310, 380]],
  ["Gold", [450, 520, 590]],
  ["Platinum", [660, 735, 810]],
  ["Diamond", [885, 965, 1045]],
  ["Champion", [1125, 1210, 1295]],
  ["Grand Champion", [1380, 1470, 1560]],
];

export const RANKS: RankTier[] = [
  ...FAMILIES.flatMap(([family, mins]) => mins.map((min, i) => ({ name: `${family} ${"I".repeat(i + 1)}`, family, min }))),
  { name: "Supersonic Legend", family: "Supersonic Legend", min: 1650 },
];

export const PLACEMENT_MATCHES = 5;

/** Emblem colors per rank family (metal, then a darker edge). */
export const FAMILY_COLORS: Record<Family, { fill: string; edge: string }> = {
  Bronze: { fill: "#b07a4c", edge: "#6e4627" },
  Silver: { fill: "#a9b0bb", edge: "#5f6672" },
  Gold: { fill: "#d6a93b", edge: "#8a6a1a" },
  Platinum: { fill: "#5fb3ad", edge: "#2d6b67" },
  Diamond: { fill: "#4f86d9", edge: "#24508f" },
  Champion: { fill: "#8a5cc9", edge: "#4f2f80" },
  "Grand Champion": { fill: "#c8463d", edge: "#7a221c" },
  "Supersonic Legend": { fill: "#e9e6f2", edge: "#6a5fa0" },
};

export type RankInfo = {
  placed: boolean;
  rank: RankTier;
  division: number; // 1–4 (Supersonic Legend has none)
  next: RankTier | null;
  toNextDivision: number | null; // points to the next division (or next rank)
};

export function rankFor(mmr: number, matchesPlayed: number): RankInfo {
  const placed = matchesPlayed >= PLACEMENT_MATCHES;
  let i = 0;
  for (let k = 0; k < RANKS.length; k++) if (mmr >= RANKS[k].min) i = k;
  const rank = RANKS[i];
  const next = RANKS[i + 1] ?? null;
  if (!next) return { placed, rank, division: 0, next: null, toNextDivision: null };
  const span = next.min - rank.min;
  const step = span / 4;
  const division = Math.min(4, Math.floor((mmr - rank.min) / step) + 1);
  const nextDivisionAt = division < 4 ? rank.min + Math.ceil(step * division) : next.min;
  return { placed, rank, division, next, toNextDivision: Math.max(1, nextDivisionAt - mmr) };
}

export const ROMAN = ["", "I", "II", "III", "IV"];

/** "Gold II, Division III", or "Supersonic Legend". */
export function rankLabel(info: RankInfo) {
  return info.division ? `${info.rank.name}, Division ${ROMAN[info.division]}` : info.rank.name;
}
