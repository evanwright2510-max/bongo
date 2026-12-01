# Bongo

Phone-first study app. Students add notes (PDF/slides, pasted text, photos, lecture audio), Bongo pulls out the concepts, then runs short voice sessions: explain it out loud → graded → mini-lesson on what you missed → explain again. Spaced repetition schedules every concept so it gets a final review before the exam. Problem-based classes get generated practice problems (type or photo your work).

Progress: test-score tracker, 11 badges, and a global leaderboard ranked by a Bongo score (35% consistency, 35% mastery, 30% logged test scores).

## Stack
- Next.js 16 (App Router) on Vercel
- Supabase: Google auth, Postgres with RLS, private `uploads` bucket (files are deleted after reading)
- Google Gemini: `gemini-3.5-flash-lite` for grading/quizzes/lessons, `gemini-3.8-flash` for reading material and math (override with `GEMINI_MODEL_FAST` / `GEMINI_MODEL_SMART`)
- Voice uses the phone's built-in speech recognition and text-to-speech (free). Fallback: record + Gemini transcription.
- Web push (PWA) for morning "concepts due" and evening streak-saver, via two daily Vercel crons.

## Security model
Students can read only their own rows. Everything that affects the leaderboard (attempts, spaced-repetition state, scores, badges, usage caps) is written server-side with the service role, so scores can't be faked from the browser. Daily caps: 20 uploads (up to 20 PDFs each), 150 AI turns per student.

## Environment variables
See `.env.example`.

| Variable | Where it comes from |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Supabase → Project settings → API (already filled in) |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase → Project settings → API keys → service_role / secret key |
| `GEMINI_API_KEY` | https://aistudio.google.com/apikey |
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` | run `npx web-push generate-vapid-keys` |
| `CRON_SECRET` | any long random string (Vercel sends it to the cron routes) |

## Google sign-in setup
1. Google Cloud Console → APIs & Services → Credentials → Create OAuth client ID (Web).
   Authorized redirect URI: `https://noalmyptsdulxfgmtqnz.supabase.co/auth/v1/callback`
2. Supabase → Authentication → Sign In / Providers → Google: paste the client ID + secret, enable.
3. Supabase → Authentication → URL Configuration: Site URL = your Vercel URL; add `https://<your-vercel-url>/auth/callback` to Redirect URLs.

## Local dev
```
npm install
npm run dev
```
Database schema lives in Supabase project `bongo` (migrations `init_study_loop`, `bongo_v1_features`).
