import { EmailAuth } from "@/components/email-auth";
import { Wordmark } from "@/components/ui";

export default async function Landing(props: PageProps<"/">) {
  const sp = await props.searchParams;
  const signinError = sp.error === "signin";

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-xl flex-col px-5 pb-12 pt-[max(1.25rem,env(safe-area-inset-top))]">
      <Wordmark />

      <section className="mt-12">
        <h1 className="font-display text-[2.6rem] font-medium leading-[1.05]">
          A little studying every day, from now until the exam.
        </h1>
        <p className="mt-5 max-w-[38ch] text-lg leading-relaxed text-ink-soft">
          Add your lecture slides or notes. Bongo turns them into short daily sessions: explain concepts out loud, or
          work practice problems on paper, and see exactly what you missed.
        </p>
      </section>

      <section className="mt-10">
        <EmailAuth />
        {signinError && <p className="mt-2 text-sm text-red">That sign-in didn&apos;t go through. Try again.</p>}
        <p className="mt-3 text-sm text-ink-soft">Free for students.</p>
      </section>

      <section className="mt-14">
        <h2 className="font-display text-2xl font-medium">How it works</h2>
        <ol className="mt-4 divide-y divide-line border-y border-line">
          {[
            ["Add your notes", "Slides, PDFs, pasted notes, photos of your notebook, or a lecture recording."],
            ["Study a little each day", "Explain concepts out loud, or solve practice problems and photograph your work."],
            ["See what you missed", "Every answer is graded against your own notes, with a worked solution for problems."],
            ["Review at the right time", "Weak topics come back tomorrow. Strong ones come back right before the exam."],
          ].map(([t, d], i) => (
            <li key={t} className="flex gap-4 py-4">
              <span className="tabular font-display text-xl text-ink-soft">{i + 1}</span>
              <div>
                <h3 className="font-bold">{t}</h3>
                <p className="text-ink-soft">{d}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>
    </main>
  );
}
