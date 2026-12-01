"use client";

import { supabaseBrowser } from "@/lib/supabase/client";

export type Profile = {
  id: string;
  display_name: string;
  school: string | null;
  timezone: string;
  streak_days: number;
  best_streak: number;
  last_study_date: string | null;
  total_attempts: number;
  consistency: number;
  mastery: number;
  tests: number | null;
  mmr: number;
  peak_mmr: number;
  matches_played: number;
  last_match_on: string | null;
};

export type Exam = {
  id: string;
  title: string;
  exam_date: string;
  kind: "concepts" | "problems";
  course_id: string;
  courses: { name: string } | null;
};

export type ConceptRow = {
  id: string;
  title: string;
  summary: string;
  strength: number;
  review_count: number;
  due_at: string;
  importance: number;
  exam_id: string | null;
  exams?: { exam_date: string; kind: "concepts" | "problems" } | null;
};

export function localToday(tz?: string) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: tz || Intl.DateTimeFormat().resolvedOptions().timeZone }).format(
    new Date()
  );
}

export function daysUntil(date: string) {
  const today = new Date(localToday() + "T00:00:00");
  const d = new Date(date + "T00:00:00");
  return Math.round((d.getTime() - today.getTime()) / 86_400_000);
}

export function whenLabel(date: string) {
  const n = daysUntil(date);
  if (n < 0) return "Done";
  if (n === 0) return "Today";
  if (n === 1) return "Tomorrow";
  return `In ${n} days`;
}

export async function getProfile(): Promise<Profile | null> {
  const sb = supabaseBrowser();
  const { data: auth } = await sb.auth.getUser();
  if (!auth.user) return null;
  const { data } = await sb.from("profiles").select("*").eq("id", auth.user.id).maybeSingle();
  // Keep the timezone in sync so streaks and reminders follow the phone
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  if (data && tz && data.timezone !== tz) {
    await sb.from("profiles").update({ timezone: tz }).eq("id", auth.user.id);
    data.timezone = tz;
  }
  return data as Profile | null;
}

/** Concepts due now, weakest and most important first, skipping exams already taken. */
export async function getDueQueue(examId?: string | null, limit = 8): Promise<ConceptRow[]> {
  const sb = supabaseBrowser();
  let q = sb
    .from("concepts")
    .select("id,title,summary,strength,review_count,due_at,importance,exam_id,exams!inner(exam_date,kind)")
    .lte("due_at", new Date().toISOString())
    .gte("exams.exam_date", localToday())
    .order("strength", { ascending: true })
    .order("importance", { ascending: false })
    .limit(limit);
  if (examId) q = q.eq("exam_id", examId);
  const { data } = await q;
  return (data ?? []) as unknown as ConceptRow[];
}

export async function api<T>(path: string, body?: unknown): Promise<T> {
  const res = await fetch(path, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error || "Something went wrong. Try again.");
  return json as T;
}
