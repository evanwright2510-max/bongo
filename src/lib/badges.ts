export const BADGES: Record<string, { name: string; how: string; color: string; glyph: string }> = {
  first_beat: { name: "First beat", how: "Finish your first explain", color: "var(--tang)", glyph: "♪" },
  perfect_five: { name: "Perfect 5", how: "Score 5 out of 5 on any concept", color: "var(--sun)", glyph: "5" },
  streak_3: { name: "On a roll", how: "Study 3 days in a row", color: "var(--pink)", glyph: "3" },
  streak_7: { name: "Full week", how: "Study 7 days in a row", color: "var(--pink)", glyph: "7" },
  streak_30: { name: "Metronome", how: "Study 30 days in a row", color: "var(--grape)", glyph: "30" },
  mastered_25: { name: "Deep bench", how: "Get 25 concepts to strong", color: "var(--mint)", glyph: "25" },
  comeback: { name: "Comeback", how: "Go from a 2 or lower to a 4+ on the same concept", color: "var(--tang)", glyph: "↑" },
  ace: { name: "Ace", how: "Log a test score of 90 or higher", color: "var(--sun)", glyph: "A" },
  night_owl: { name: "Night owl", how: "Study between midnight and 4am", color: "var(--grape)", glyph: "☾" },
  gold_tier: { name: "Gold", how: "Reach Gold rank", color: "var(--sun)", glyph: "G" },
  diamond_tier: { name: "Diamond", how: "Reach Diamond rank", color: "var(--mint)", glyph: "◆" },
};

export const TIERS = ["Unranked", "Bronze", "Silver", "Gold", "Platinum", "Diamond"] as const;

export const TIER_STYLE: Record<string, { bg: string; fg: string; next?: number }> = {
  Unranked: { bg: "var(--card)", fg: "var(--ink)" },
  Bronze: { bg: "#e8995a", fg: "#2a1206", next: 40 },
  Silver: { bg: "#d4d9e6", fg: "#1d2030", next: 60 },
  Gold: { bg: "var(--sun)", fg: "#2a1d00", next: 75 },
  Platinum: { bg: "#9fe6e0", fg: "#06302d", next: 88 },
  Diamond: { bg: "var(--mint)", fg: "#03261b" },
};
