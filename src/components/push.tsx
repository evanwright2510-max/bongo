"use client";

import { useEffect, useState } from "react";

function b64ToUint8(base64: string) {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + padding).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

type State = "loading" | "unsupported" | "needs-install" | "off" | "on" | "blocked" | "not-configured";

export function usePush() {
  const [state, setState] = useState<State>("loading");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    (async () => {
      const vapid = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
      const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);
      const standalone =
        window.matchMedia("(display-mode: standalone)").matches ||
        (navigator as unknown as { standalone?: boolean }).standalone === true;
      if (!("serviceWorker" in navigator) || !("PushManager" in window)) {
        setState(isIOS && !standalone ? "needs-install" : "unsupported");
        return;
      }
      if (!vapid) return setState("not-configured");
      const reg = await navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" });
      if (Notification.permission === "denied") return setState("blocked");
      const sub = await reg.pushManager.getSubscription();
      setState(sub ? "on" : "off");
    })().catch(() => setState("unsupported"));
  }, []);

  async function enable() {
    setBusy(true);
    try {
      const reg = await navigator.serviceWorker.ready;
      const perm = await Notification.requestPermission();
      if (perm !== "granted") return setState("blocked");
      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: b64ToUint8(process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY!),
      });
      const res = await fetch("/api/push", { method: "POST", body: JSON.stringify(sub.toJSON()) });
      if (!res.ok) throw new Error();
      setState("on");
    } catch {
      setState("off");
    } finally {
      setBusy(false);
    }
  }

  async function disable() {
    setBusy(true);
    try {
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      if (sub) {
        await fetch("/api/push", { method: "DELETE", body: JSON.stringify({ endpoint: sub.endpoint }) });
        await sub.unsubscribe();
      }
      setState("off");
    } finally {
      setBusy(false);
    }
  }

  return { state, busy, enable, disable };
}

/** Prompt card on Home: shows only when reminders could be turned on. */
export function PushPrompt() {
  const { state, busy, enable } = usePush();
  const [dismissed, setDismissed] = useState(false);
  useEffect(() => {
    try {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- reads browser-only state on mount
      setDismissed(localStorage.getItem("bongo-push-dismissed") === "1");
    } catch {}
  }, []);
  if (dismissed || !["off", "needs-install"].includes(state)) return null;

  const close = () => {
    setDismissed(true);
    try {
      localStorage.setItem("bongo-push-dismissed", "1");
    } catch {}
  };

  return (
    <section className="sticker relative mb-5 bg-sun p-4" style={{ background: "var(--sun)", color: "#2a1d00" }}>
      <button onClick={close} aria-label="Dismiss" className="absolute right-3 top-2 text-xl font-bold">
        ×
      </button>
      {state === "needs-install" ? (
        <>
          <h2 className="font-display text-lg font-extrabold">Get reminders on your iPhone</h2>
          <p className="mt-1 text-sm">
            Tap the Share button in Safari, then <b>Add to Home Screen</b>. Open Bongo from your home screen to turn on
            reminders.
          </p>
        </>
      ) : (
        <>
          <h2 className="font-display text-lg font-extrabold">Spaced repetition only works if you show up</h2>
          <p className="mb-3 mt-1 text-sm">Bongo pings you when concepts are due and before your streak breaks.</p>
          <button className="btn btn-plain" onClick={enable} disabled={busy}>
            Turn on reminders
          </button>
        </>
      )}
    </section>
  );
}
