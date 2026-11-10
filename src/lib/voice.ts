"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { pickRecorderMime } from "@/lib/media";

/* eslint-disable @typescript-eslint/no-explicit-any */
type SR = any;

function getSR(): (new () => SR) | null {
  if (typeof window === "undefined") return null;
  return (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition || null;
}

function pickVoice(): SpeechSynthesisVoice | null {
  const voices = window.speechSynthesis?.getVoices() ?? [];
  const en = voices.filter((v) => v.lang?.toLowerCase().startsWith("en"));
  const prefs = ["Samantha", "Google US English", "Microsoft Aria", "Natural", "Ava", "Allison", "Karen", "Daniel"];
  for (const p of prefs) {
    const v = en.find((x) => x.name.includes(p));
    if (v) return v;
  }
  return en.find((v) => v.lang === "en-US") ?? en[0] ?? null;
}

/** Splits long text so Chrome's speech engine doesn't cut off mid-sentence. */
function chunks(text: string) {
  const parts = text.replace(/\s+/g, " ").match(/[^.!?]+[.!?]+["']?|[^.!?]+$/g) ?? [text];
  const out: string[] = [];
  let cur = "";
  for (const p of parts) {
    if ((cur + p).length > 180 && cur) {
      out.push(cur.trim());
      cur = p;
    } else cur += p;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

export type VoiceMode = "speech" | "recorder" | "none";

/**
 * Bongo's voice: the phone's own text-to-speech talks, and its built-in speech recognition listens.
 * Both are free. If recognition isn't available, it records audio and sends it for transcription.
 */
export function useVoice() {
  const [muted, setMuted] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState("");
  const [mode, setMode] = useState<VoiceMode>("none");
  const mutedRef = useRef(false);
  const speakToken = useRef(0);

  const sr = useRef<SR | null>(null);
  const finals = useRef<string>("");
  const wantListening = useRef(false);
  const endResolver = useRef<(() => void) | null>(null);

  const recorder = useRef<MediaRecorder | null>(null);
  const recChunks = useRef<Blob[]>([]);
  const recStream = useRef<MediaStream | null>(null);

  // Keep the latest interim text for stopListening (avoids a stale closure)
  const interimRef = useRef("");
  useEffect(() => {
    interimRef.current = interim;
  }, [interim]);


  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reads browser-only state on mount
    setMode(getSR() ? "speech" : typeof MediaRecorder !== "undefined" ? "recorder" : "none");
    window.speechSynthesis?.getVoices(); // warm up the voice list
    try {
      const m = localStorage.getItem("bongo-muted") === "1";
      setMuted(m);
      mutedRef.current = m;
    } catch {}
    return () => {
      window.speechSynthesis?.cancel();
      wantListening.current = false;
      try {
        sr.current?.abort();
      } catch {}
      recStream.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  const toggleMute = useCallback(() => {
    setMuted((m) => {
      const next = !m;
      mutedRef.current = next;
      if (next) window.speechSynthesis?.cancel();
      try {
        localStorage.setItem("bongo-muted", next ? "1" : "0");
      } catch {}
      return next;
    });
  }, []);

  const stopSpeaking = useCallback(() => {
    speakToken.current++;
    window.speechSynthesis?.cancel();
    setSpeaking(false);
  }, []);

  const speak = useCallback(async (text: string) => {
    const synth = window.speechSynthesis;
    if (!synth || mutedRef.current || !text) return;
    const token = ++speakToken.current;
    synth.cancel();
    setSpeaking(true);
    const voice = pickVoice();
    for (const part of chunks(text)) {
      if (token !== speakToken.current) break;
      await new Promise<void>((resolve) => {
        const u = new SpeechSynthesisUtterance(part);
        if (voice) u.voice = voice;
        u.lang = voice?.lang || "en-US";
        u.rate = 1.04;
        u.pitch = 1.05;
        u.onend = () => resolve();
        u.onerror = () => resolve();
        synth.speak(u);
        // Safety net: some browsers never fire onend
        setTimeout(resolve, 2500 + part.length * 90);
      });
    }
    if (token === speakToken.current) setSpeaking(false);
  }, []);

  const startListening = useCallback(async () => {
    stopSpeaking();
    finals.current = "";
    setInterim("");
    const SRClass = getSR();

    if (SRClass) {
      const rec: SR = new SRClass();
      rec.lang = "en-US";
      rec.continuous = true;
      rec.interimResults = true;
      rec.onresult = (e: any) => {
        let live = "";
        for (let i = e.resultIndex; i < e.results.length; i++) {
          const r = e.results[i];
          if (r.isFinal) finals.current += r[0].transcript + " ";
          else live += r[0].transcript;
        }
        setInterim((finals.current + live).trim());
      };
      rec.onerror = (e: any) => {
        if (e.error === "not-allowed" || e.error === "service-not-allowed") {
          wantListening.current = false;
          setMode("recorder");
        }
      };
      rec.onend = () => {
        // Phones end recognition after a pause; keep going until the student taps stop
        if (wantListening.current) {
          try {
            rec.start();
            return;
          } catch {}
        }
        setListening(false);
        endResolver.current?.();
        endResolver.current = null;
      };
      sr.current = rec;
      wantListening.current = true;
      rec.start();
      setListening(true);
      return;
    }

    // Fallback: record, then transcribe on the server
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    recStream.current = stream;
    const mime = pickRecorderMime();
    const r = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
    recChunks.current = [];
    r.ondataavailable = (e) => e.data.size && recChunks.current.push(e.data);
    recorder.current = r;
    r.start();
    setListening(true);
  }, [stopSpeaking]);

  /** Stops listening and returns what the student said. */
  const stopListening = useCallback(async (): Promise<string> => {
    if (sr.current && wantListening.current) {
      wantListening.current = false;
      const done = new Promise<void>((res) => (endResolver.current = res));
      try {
        sr.current.stop();
      } catch {}
      await Promise.race([done, new Promise((r) => setTimeout(r, 1500))]);
      setListening(false);
      const text = finals.current.trim() || interimRef.current;
      sr.current = null;
      return text.trim();
    }

    const r = recorder.current;
    if (!r) return "";
    const blob = await new Promise<Blob>((resolve) => {
      r.onstop = () => resolve(new Blob(recChunks.current, { type: r.mimeType || "audio/webm" }));
      r.stop();
    });
    recStream.current?.getTracks().forEach((t) => t.stop());
    recorder.current = null;
    setListening(false);
    const form = new FormData();
    form.append("audio", blob, "answer");
    const res = await fetch("/api/transcribe", { method: "POST", body: form });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(json.error || "Couldn't hear that. Try again or type it.");
    return (json.text ?? "").trim();
  }, []);

  return { mode, muted, toggleMute, speaking, listening, interim, speak, stopSpeaking, startListening, stopListening };
}
