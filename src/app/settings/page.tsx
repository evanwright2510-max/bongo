"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { getProfile, localToday, type Profile } from "@/lib/data";
import { usePush } from "@/components/push";
import { ErrorNote, Screen, Thinking } from "@/components/ui";

export default function Settings() {
  const router = useRouter();
  const push = usePush();
  const [p, setP] = useState<Profile | null>(null);
  const [name, setName] = useState("");
  const [school, setSchool] = useState("");
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");
  const [usage, setUsage] = useState<{ uploads: number; ai_calls: number } | null>(null);

  useEffect(() => {
    (async () => {
      const profile = await getProfile();
      setP(profile);
      setName(profile?.display_name ?? "");
      setSchool(profile?.school ?? "");
      const { data } = await supabaseBrowser()
        .from("usage_daily")
        .select("uploads,ai_calls")
        .eq("day", localToday(profile?.timezone))
        .maybeSingle();
      setUsage(data);
    })();
  }, []);

  async function save() {
    setError("");
    setSaved(false);
    const clean = name.trim().slice(0, 40);
    if (clean.length < 2) return setError("Your leaderboard name needs at least 2 characters.");
    const { error } = await supabaseBrowser()
      .from("profiles")
      .update({ display_name: clean, school: school.trim().slice(0, 60) || null })
      .eq("id", p!.id);
    if (error) setError("Couldn't save. Try again.");
    else setSaved(true);
  }

  async function signOut() {
    await supabaseBrowser().auth.signOut();
    router.push("/");
  }

  if (!p) {
    return (
      <Screen title="You">
        <Thinking label="Loading" />
      </Screen>
    );
  }

  const pushText: Record<string, string> = {
    on: "On. You'll get a morning reminder when reviews are due, and an evening one if your streak is at risk.",
    off: "Off.",
    blocked: "Blocked in your browser settings. Allow notifications for this site to turn them on.",
    "needs-install": "On iPhone, add Bongo to your Home Screen first (Share, then Add to Home Screen).",
    unsupported: "This browser doesn't support notifications.",
    "not-configured": "Reminders aren't set up on this server yet.",
    loading: "Checking…",
  };

  return (
    <Screen title="You">
      <section className="sticker space-y-3 p-4">
        <h2 className="font-display text-xl font-medium">On the leaderboard</h2>
        <label className="block">
          <span className="mb-1 block text-sm font-bold">Name</span>
          <input className="field" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} />
        </label>
        <label className="block">
          <span className="mb-1 block text-sm font-bold">School (optional)</span>
          <input
            className="field"
            value={school}
            onChange={(e) => setSchool(e.target.value)}
            placeholder="e.g. University of South Carolina"
            maxLength={60}
          />
        </label>
        <ErrorNote>{error}</ErrorNote>
        <div className="flex items-center gap-3">
          <button className="btn btn-grape" onClick={save}>
            Save
          </button>
          {saved && <span className="font-bold">Saved</span>}
        </div>
      </section>

      <section className="sticker mt-5 p-4">
        <h2 className="font-display text-xl font-medium">Reminders</h2>
        <p className="mt-1 text-sm text-ink-soft">{pushText[push.state]}</p>
        {push.state === "off" && (
          <button className="btn btn-tang mt-3" onClick={push.enable} disabled={push.busy}>
            Turn on reminders
          </button>
        )}
        {push.state === "on" && (
          <button className="btn btn-plain mt-3" onClick={push.disable} disabled={push.busy}>
            Turn off reminders
          </button>
        )}
      </section>

      <section className="sticker mt-5 p-4">
        <h2 className="font-display text-xl font-medium">Today&apos;s limits</h2>
        <p className="mt-1 text-sm text-ink-soft">Bongo is free, so there&apos;s a daily limit. It resets at midnight.</p>
        <ul className="mt-2 space-y-1 font-bold">
          <li>Notes added: {usage?.uploads ?? 0} of 5</li>
          <li>Study turns: {usage?.ai_calls ?? 0} of 150</li>
        </ul>
      </section>

      <button className="btn btn-plain mt-6 w-full" onClick={signOut}>
        Sign out
      </button>
    </Screen>
  );
}
