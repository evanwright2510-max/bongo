@AGENTS.md

# Bongo

Phone-first AI study app. Students explain concepts out loud, Bongo finds the gaps, teaches exactly what they missed, and holds them to a spaced-repetition schedule until exam day. The full product spec is the "Bongo v1 Product Spec" doc; this file is the working summary for coding agents.

## Who it's for
Pre-med students in gen chem, orgo, and bio. Inputs are lecture slide PDFs and photos of handwritten notes (pasted text and lecture audio also work). Built and dogfooded by one student founder, so keep things simple and cheap to run.

## How it works today
- `src/app/add` uploads material → `api/materials` extracts concepts or problem types with Gemini (`lib/prompts.ts`).
- `src/app/study` runs the loop: explain (voice or typing) → `api/turn` grades → mini-lesson on gaps → explain again.
- Problem classes are a quiet practice set (no voice, no drum): a generated problem → typed answer or photo of work → score, fix, final answer, and worked solution from one grading call → next problem.
- Math is LaTeX everywhere it's shown: prompts ask for `$...$` / `$$...$$` (see `MATH_RULES` in `lib/prompts.ts`), `parseModelJSON` in `lib/gemini.ts` repairs badly escaped backslashes, and `components/math-text.tsx` renders it with KaTeX. Anything read aloud must stay plain words, no LaTeX.
- `lib/srs.ts` schedules reviews (SM-2 style) and never schedules past the day before the exam. `buildPlan` makes daily sessions that grow as the exam gets closer.
- Exams whose date has passed drop out of the due queue (that's the "archive after exam" behavior).
- Ranks (Rocket League style, `lib/ranks.ts`): one number, `profiles.mmr`. Each local study day with 3+ graded answers is a match rated by `rate_today` (called from `/api/match` when a session or practice exam ends); the first 5 are placement. `apply_rank_decay` takes 15 per missed day while an exam is coming up (daily cron). Global board by MMR. No seasons, no badges.
- Streak is strict daily (`refresh_profile`): miss a day and it resets.
- Exam readiness (`lib/readiness.ts`): strength out of 5 per concept, weighted by importance, shown on Home and the exam page.
- Timed practice exams (`/exam/[id]/practice`, `api/practice/*`, `practice_tests` table): generated problems, timer, photo or typed answers, graded 3 at a time.
- Design: a marked-up blue book. Newsreader serif for headlines and big numbers, Source Sans 3 for body, hairline borders, no shadows. The fun lives in the marks, not the copy: yellow highlighter on key phrases (`Hl`), red/green pen circles on grades (`PenMark`, Caveat hand font), tally-mark streaks (`Tally`), a sticky-note color per class (`StickyTab`), readiness rings, pen squiggles under titles, shining rank emblems. Tokens in `globals.css`, components in `components/ui.tsx`. Copy is plain and direct: no jokes, no exclamation marks.
- Reminders: web push from two daily Vercel crons (`vercel.json`, `api/cron/reminders`).

## Non-negotiable rules
- **Row Level Security on every table.** Students read only their own rows. Anything that affects scores, streaks, the leaderboard, spaced-repetition state, or usage caps is written server-side with the service role (`lib/supabase/server.ts`), never from the browser.
- **Never expose secrets to the browser.** Only `NEXT_PUBLIC_*` values are public. Secrets live in Vercel env vars and a local `.env.local` that is never committed.
- **Every AI call goes through `spend()`** so daily caps hold (20 uploads, 150 AI turns per student). Launch is free, so caps are what keep API costs bounded.
- **Ground AI output in the student's material.** Grading, lessons, and problems use only the extracted concepts and `source_excerpt`; when the material doesn't cover something, say so instead of guessing.
- **Uploads are private** and deleted after reading. Don't add features that share one student's material with another.
- **Schema changes go in a migration** in `supabase/migrations/` and are applied to the Supabase project `bongo`; describe the RLS policy for every new table.
- Next.js 16 has breaking changes: read the docs in `node_modules/next/dist/docs/` before writing Next code (see AGENTS.md).

## How to work in this repo
- One feature per session. Outline the plan and the files you'll touch before coding.
- Run `npm run lint` and `npm run build` before committing; both must pass.
- Commit after each working feature with a clear message. Don't push straight to `main` for big changes; use a branch and PR.
- Voice text is read aloud: prompts that produce spoken feedback must avoid symbols, lists, and markdown.
- Keep the brand playful and bold: casual, a little funny, never preachy.

## What's left for v1 (in priority order)
1. **"Bongo got this wrong" button** on every gap report and graded problem. A flagged attempt stops affecting spaced repetition and scores, and is logged for prompt fixes.
2. **Show the source**: display the concept's `source_excerpt` with each gap report so students can check Bongo against their slides.
3. **Pressure levels**: Chill, Coach, Locked in. Chosen at signup, changeable in settings. Sets reminder frequency and the tone of feedback (friendly → direct → blunt). Store on `profiles`, pass to grading/lesson prompts and the reminder cron.
4. **Exam score prediction**: "You're on track for a B to B+" on the exam screen, from mastery across that exam's concepts. Show a range, and say it gets sharper with more study.
5. **Delete account**: one button in settings that removes all of a user's data (server-side, service role).
6. **Analytics events**: an `events` table (RLS: insert own only, server reads) logging signup, onboarding done, upload, explanation, problem attempt, review done, flag, and app opens, so day-1/7/30 retention can be measured.
7. **Onboarding order**: course → next exam date → pressure level → upload → first explanation, under 2 minutes.

## Success metrics
Double down if 10%+ of users are active at day 30 and they invite others. Change the niche or format if day-30 retention stays under 5% after two rounds of changes. Turn on a $4.99/month Pro tier only after retention is proven.
