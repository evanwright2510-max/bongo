/**
 * Exam readiness: how much of an exam's material you know right now, weighted by importance.
 * Each concept or problem type counts its strength (0–5, from graded answers) out of 5;
 * anything never studied counts as 0. Core topics (importance 3) count three times a minor one.
 */
export type ReadinessItem = { id: string; title: string; strength: number; review_count: number; importance: number };

export function readiness(items: ReadinessItem[]) {
  if (!items.length) return { percent: 0, studied: 0, total: 0, weakest: [] as ReadinessItem[] };
  let got = 0;
  let max = 0;
  for (const c of items) {
    const w = c.importance || 2;
    got += w * Math.min(5, c.review_count ? c.strength : 0);
    max += w * 5;
  }
  const weakest = [...items]
    .sort((a, b) => (a.review_count ? a.strength : -1) - (b.review_count ? b.strength : -1) || b.importance - a.importance)
    .slice(0, 3);
  return {
    percent: Math.round((got / max) * 100),
    studied: items.filter((c) => c.review_count > 0).length,
    total: items.length,
    weakest,
  };
}
