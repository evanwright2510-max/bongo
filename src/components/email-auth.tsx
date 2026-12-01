"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";

type Mode = "signin" | "signup";

/** Email + password sign-in and sign-up. */
export function EmailAuth() {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>("signup");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  function switchTo(next: Mode) {
    setMode(next);
    setError("");
    setNotice("");
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setNotice("");

    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail.includes("@")) return setError("That email doesn't look right.");
    if (password.length < 8) return setError("Your password needs at least 8 characters.");
    if (mode === "signup" && name.trim().length < 2) return setError("Enter your name.");

    setBusy(true);
    const sb = supabaseBrowser();

    if (mode === "signin") {
      const { error } = await sb.auth.signInWithPassword({ email: cleanEmail, password });
      if (error) {
        setBusy(false);
        if (/confirm/i.test(error.message)) return setError("Confirm your email first. Check your inbox for the link.");
        return setError("Wrong email or password. Try again.");
      }
      router.replace("/home");
      router.refresh();
      return;
    }

    const { data, error } = await sb.auth.signUp({
      email: cleanEmail,
      password,
      options: {
        data: { full_name: name.trim().slice(0, 60) },
        emailRedirectTo: `${window.location.origin}/auth/callback`,
      },
    });
    setBusy(false);
    if (error) {
      if (/registered|exists/i.test(error.message)) {
        switchTo("signin");
        return setError("You already have an account. Sign in instead.");
      }
      if (/rate|too many/i.test(error.message)) return setError("Too many tries. Wait a few minutes and try again.");
      return setError("Couldn't create your account. Try again.");
    }
    if (data.session) {
      router.replace("/home");
      router.refresh();
      return;
    }
    // Email confirmation is on: show the notice and flip to sign-in for when they come back.
    setMode("signin");
    setPassword("");
    setNotice(`Check ${cleanEmail} for a link to confirm your account, then sign in here.`);
  }

  return (
    <form onSubmit={submit} className="space-y-3" noValidate>
      <div className="mb-4 grid grid-cols-2 gap-4" role="tablist" aria-label="Account">
        {(["signup", "signin"] as const).map((m) => (
          <button
            key={m}
            type="button"
            role="tab"
            aria-selected={mode === m}
            onClick={() => switchTo(m)}
            className={`w-full border-b-2 pb-2 text-left font-bold ${mode === m ? "border-blue text-ink" : "border-transparent text-ink-soft"}`}
          >
            {m === "signup" ? "Create account" : "Sign in"}
          </button>
        ))}
      </div>

      {mode === "signup" && (
        <label className="block">
          <span className="mb-1 block text-sm font-bold">Your name</span>
          <input
            className="field"
            value={name}
            onChange={(e) => setName(e.target.value)}
            autoComplete="name"
            maxLength={60}
          />
        </label>
      )}

      <label className="block">
        <span className="mb-1 block text-sm font-bold">Email</span>
        <input
          className="field"
          type="email"
          inputMode="email"
          autoComplete="email"
          autoCapitalize="none"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
      </label>

      <label className="block">
        <span className="mb-1 block text-sm font-bold">Password</span>
        <input
          className="field"
          type="password"
          autoComplete={mode === "signup" ? "new-password" : "current-password"}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder={mode === "signup" ? "At least 8 characters" : ""}
        />
      </label>

      <button type="submit" className="btn btn-tang w-full text-lg" disabled={busy}>
        {busy ? "Working…" : mode === "signup" ? "Create account" : "Sign in"}
      </button>

      {error && (
        <p className="text-sm text-red" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p className="text-sm" role="status">
          {notice}
        </p>
      )}
    </form>
  );
}
