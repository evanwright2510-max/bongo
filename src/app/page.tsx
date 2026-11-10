import { GoogleButton } from "@/components/google-button";
import { Wordmark } from "@/components/ui";

const WEEK = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export default async function Landing(props: PageProps<"/">) {
  const sp = await props.searchParams;
  const signinError = sp.error === "signin";

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-xl flex-col px-5 pb-10 pt-[max(1.25rem,env(safe-area-inset-top))]">
      <Wordmark />

      <section className="mt-10">
        <h1 className="font-display text-[3.1rem] font-extrabold leading-[0.95] tracking-tight sm:text-6xl">
          Study in beats, not all-nighters.
        </h1>
        <p className="mt-5 max-w-[34ch] text-lg leading-relaxed text-ink-soft">
          Drop in your notes. Bongo turns them into 15-minute sessions where you explain it out loud and it tells you
          exactly what you missed.
        </p>
      </section>

      {/* The beat: six short sessions vs one cram night */}
      <section className="sticker mt-8 p-4" aria-label="Six short sessions instead of one cram night">
        <div className="flex items-end justify-between gap-1.5">
          {WEEK.map((d, i) => (
            <div key={d} className="flex flex-1 flex-col items-center gap-1.5">
              <span
                className="block aspect-square w-full max-w-11 rounded-full border-[2.5px] border-line"
                style={{
                  background: i % 2 ? "var(--pink)" : "var(--tang)",
                  transform: `translateY(${i % 2 ? 0 : -6}px)`,
                }}
              />
              <span className="text-xs font-bold text-ink-soft">{d}</span>
            </div>
          ))}
          <div className="flex flex-col items-center gap-1.5">
            <span className="grid h-11 place-items-center rounded-full border-[2.5px] border-line bg-ink px-2.5 font-display text-sm font-extrabold text-paper">
              Exam
            </span>
            <span className="text-xs font-bold text-ink-soft">Sun</span>
          </div>
        </div>
        <p className="mt-3 text-sm text-ink-soft">
          Six 15-minute sessions beat one six-hour cram, and Bongo schedules them for you.
        </p>
      </section>

      <section className="mt-8">
        <GoogleButton />
        {signinError && (
          <p className="mt-2 text-sm font-bold">That sign-in didn&apos;t go through. Try again.</p>
        )}
        <p className="mt-3 text-sm text-ink-soft">Free for students.</p>
      </section>

      <section className="mt-12">
        <h2 className="font-display text-2xl font-extrabold">How a session goes</h2>
        <ol className="mt-4 space-y-3">
          {[
            ["Add your notes", "Slides, a PDF, pasted notes, photos of your notebook, or a lecture recording."],
            ["Explain it out loud", "Bongo asks you to teach a concept. You talk, it listens."],
            ["Bongo fills the gaps", "It tells you what you nailed and what you missed, teaches only the missing part, then has you explain it again."],
            ["It comes back at the right time", "Shaky concepts return tomorrow. Strong ones come back right before the exam."],
          ].map(([t, d], i) => (
            <li key={t} className="flex gap-3">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full border-[2.5px] border-line bg-card font-display font-extrabold">
                {i + 1}
              </span>
              <div>
                <h3 className="font-display text-lg font-extrabold leading-tight">{t}</h3>
                <p className="text-ink-soft">{d}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      <section className="mt-10 rounded-[20px] border-[2.5px] border-line bg-grape p-5 text-white">
        <h2 className="font-display text-xl font-extrabold">Math and problem classes too</h2>
        <p className="mt-1 opacity-90">
          For calc, physics, or chem calculations, Bongo writes fresh practice problems. Type your answer or snap a
          photo of your work and it finds the step that went wrong.
        </p>
      </section>
    </main>
  );
}
