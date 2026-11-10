/** Spaced repetition that respects the exam date (SM-2 style). */

export type SrsState = {
  ease: number;
  interval_days: number;
  review_count: number;
  strength: number;
};

const DAY = 86_400_000;

export function nextReview(state: SrsState, score: number, now: Date, examDate: Date | null) {
  let { ease, interval_days } = state;
  const { review_count } = state;

  if (score < 3) interval_days = 1;
  else if (review_count === 0) interval_days = score >= 5 ? 2 : 1;
  else if (review_count === 1) interval_days = 3;
  else interval_days = Math.max(1, Math.round(interval_days * ease));

  ease = Math.max(1.3, ease + (0.1 - (5 - score) * (0.08 + (5 - score) * 0.02)));

  let due = new Date(now.getTime() + interval_days * DAY);
  if (examDate) {
    // Never schedule past the day before the exam: everything gets a final review.
    const lastReview = new Date(examDate.getTime() - DAY);
    if (due > lastReview) due = lastReview < now ? new Date(now.getTime() + DAY / 2) : lastReview;
  }

  const strength = review_count === 0 ? score : state.strength * 0.6 + score * 0.4;
  return {
    ease,
    interval_days,
    review_count: review_count + 1,
    strength: Math.round(strength * 100) / 100,
    due_at: due.toISOString(),
    last_reviewed_at: now.toISOString(),
  };
}

/** After a re-explain: nudges strength but keeps the concept coming back tomorrow. */
export function afterReexplain(state: SrsState, score: number) {
  return { strength: Math.round((state.strength * 0.7 + score * 0.3) * 100) / 100 };
}

/** Short daily sessions from today until the exam, instead of one cram night. */
export function buildPlan(today: Date, examDate: Date, itemCount: number) {
  const days = Math.max(1, Math.ceil((examDate.getTime() - today.getTime()) / DAY));
  const perDay = Math.ceil(itemCount / days);
  return Array.from({ length: Math.min(days, 60) }, (_, i) => {
    const d = new Date(today.getTime() + i * DAY);
    const last = i === days - 1;
    return {
      scheduled_for: d.toISOString().slice(0, 10),
      target_minutes: last ? 30 : Math.min(25, 10 + perDay * 3),
    };
  });
}
