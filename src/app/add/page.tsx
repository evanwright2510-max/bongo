"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { api, localToday } from "@/lib/data";
import { extFor, formatClock, pickRecorderMime, shrinkImage } from "@/lib/media";
import { ErrorNote, Screen, Thinking } from "@/components/ui";

type Course = { id: string; name: string };
type ExamOpt = { id: string; title: string; exam_date: string; course_id: string; kind: string };
type Input = "pdf" | "text" | "image" | "audio";

const INPUTS: { id: Input; label: string; hint: string }[] = [
  { id: "pdf", label: "Slides or PDF", hint: "Up to 20 PDFs at once. Export PowerPoint or Google Slides as PDF first." },
  { id: "text", label: "Paste notes", hint: "From Notion, Google Docs, anywhere." },
  { id: "image", label: "Photos", hint: "Up to 10 pages of your notebook or a whiteboard." },
  { id: "audio", label: "Lecture", hint: "Record in class or upload an audio file, up to about 90 minutes." },
];

const MAX_PDF = 50 * 1024 * 1024;
const MAX_PDFS = 20;
const MAX_PDF_TOTAL = 400 * 1024 * 1024;
const MAX_AUDIO = 100 * 1024 * 1024;

export default function AddNotes() {
  const [courses, setCourses] = useState<Course[]>([]);
  const [exams, setExams] = useState<ExamOpt[]>([]);
  const [courseId, setCourseId] = useState<string>("new");
  const [courseName, setCourseName] = useState("");
  const [examId, setExamId] = useState<string>("new");
  const [examTitle, setExamTitle] = useState("");
  const [examDate, setExamDate] = useState("");
  const [examKind, setExamKind] = useState<"concepts" | "problems">("concepts");
  const [input, setInput] = useState<Input>("pdf");
  const [text, setText] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [recording, setRecording] = useState<Blob | null>(null);
  const [status, setStatus] = useState<"idle" | "uploading" | "reading" | "done">("idle");
  const [error, setError] = useState("");
  const [result, setResult] = useState<{ examId: string; added: number; kind: string } | null>(null);

  useEffect(() => {
    (async () => {
      const sb = supabaseBrowser();
      const [c, e] = await Promise.all([
        sb.from("courses").select("id,name").order("created_at", { ascending: false }),
        sb.from("exams").select("id,title,exam_date,course_id,kind").gte("exam_date", localToday()).order("exam_date"),
      ]);
      setCourses(c.data ?? []);
      setExams(e.data ?? []);
      if (c.data?.length) setCourseId(c.data[0].id);
    })();
  }, []);

  const courseExams = exams.filter((e) => e.course_id === courseId);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reads browser-only state on mount
    setExamId(courseExams[0]?.id ?? "new");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [courseId, exams.length]);

  const hasMaterial =
    input === "text" ? text.trim().length > 40 : input === "audio" ? !!recording || files.length > 0 : files.length > 0;
  const hasClass = courseId !== "new" || courseName.trim().length > 0;
  const hasExam = examId !== "new" || (examTitle.trim().length > 0 && !!examDate);
  const canSubmit = hasMaterial && hasClass && hasExam && status === "idle";

  async function submit() {
    setError("");
    try {
      const sb = supabaseBrowser();
      const { data: auth } = await sb.auth.getUser();
      if (!auth.user) throw new Error("Sign in again to keep going.");

      let blobs: Blob[] = [];
      if (input === "pdf") blobs = files.slice(0, MAX_PDFS);
      if (input === "image") blobs = await Promise.all(files.slice(0, 10).map((f) => shrinkImage(f)));
      if (input === "audio") blobs = recording ? [recording] : files.slice(0, 1);

      if (input === "pdf" && blobs.reduce((n, b) => n + b.size, 0) > MAX_PDF_TOTAL) {
        throw new Error("Those PDFs add up to over 400 MB. Add fewer at a time.");
      }
      for (const b of blobs) {
        if (input === "pdf" && b.size > MAX_PDF) throw new Error("One of those PDFs is over 50 MB. Split it into parts.");
        if (input === "audio" && b.size > MAX_AUDIO) throw new Error("That recording is over 100 MB. Trim it or split it.");
      }

      const storagePaths: string[] = [];
      const mimeTypes: string[] = [];
      if (blobs.length) {
        setStatus("uploading");
        for (const b of blobs) {
          const mime = b.type || (input === "pdf" ? "application/pdf" : "application/octet-stream");
          const path = `${auth.user.id}/${crypto.randomUUID()}.${extFor(mime)}`;
          const { error } = await sb.storage.from("uploads").upload(path, b, { contentType: mime });
          if (error) throw new Error("Upload failed. Check your connection and try again.");
          storagePaths.push(path);
          mimeTypes.push(mime);
        }
      }

      setStatus("reading");
      const res = await api<{ examId: string; added: number; kind: string }>("/api/materials", {
        courseId: courseId === "new" ? undefined : courseId,
        courseName: courseId === "new" ? courseName : undefined,
        examId: examId === "new" ? undefined : examId,
        examTitle: examId === "new" ? examTitle : undefined,
        examDate: examId === "new" ? examDate : undefined,
        examKind: examId === "new" ? examKind : undefined,
        inputKind: input,
        text: input === "text" ? text : undefined,
        storagePaths,
        mimeTypes,
      });
      setResult(res);
      setStatus("done");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong. Try again.");
      setStatus("idle");
    }
  }

  if (status === "done" && result) {
    return (
      <Screen title="Added">
        <section className="sticker p-6">
          <h2 className="font-display text-3xl font-extrabold leading-tight">
            Bongo found {result.added} {result.kind === "problems" ? "problem types" : "concepts"}.
          </h2>
          <p className="mt-2 text-ink-soft">
            Your plan is set: a short session every day until the exam. The first one is ready now.
          </p>
          <div className="mt-5 flex flex-wrap gap-3">
            <Link href={`/study?exam=${result.examId}`} className="btn btn-tang">
              Start first session
            </Link>
            <Link href={`/exam/${result.examId}`} className="btn btn-plain">
              See the plan
            </Link>
          </div>
        </section>
      </Screen>
    );
  }

  return (
    <Screen title="Add notes">
      <div className="space-y-6">
        {/* Class */}
        <fieldset className="space-y-2">
          <legend className="mb-2 font-display text-lg font-extrabold">Class</legend>
          {courses.length > 0 && (
            <select className="field" value={courseId} onChange={(e) => setCourseId(e.target.value)}>
              {courses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
              <option value="new">New class…</option>
            </select>
          )}
          {courseId === "new" && (
            <input
              className="field"
              placeholder="e.g. BIOL 101"
              value={courseName}
              onChange={(e) => setCourseName(e.target.value)}
              aria-label="Class name"
            />
          )}
        </fieldset>

        {/* Exam */}
        <fieldset className="space-y-2">
          <legend className="mb-2 font-display text-lg font-extrabold">Exam</legend>
          {courseExams.length > 0 && (
            <select className="field" value={examId} onChange={(e) => setExamId(e.target.value)}>
              {courseExams.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.title} ({x.exam_date})
                </option>
              ))}
              <option value="new">New exam…</option>
            </select>
          )}
          {examId === "new" && (
            <>
              <input
                className="field"
                placeholder="e.g. Exam 2: Metabolism"
                value={examTitle}
                onChange={(e) => setExamTitle(e.target.value)}
                aria-label="Exam name"
              />
              <label className="block">
                <span className="mb-1 block text-sm font-bold">Exam date</span>
                <input
                  type="date"
                  className="field"
                  min={localToday()}
                  value={examDate}
                  onChange={(e) => setExamDate(e.target.value)}
                />
              </label>
              <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Kind of class">
                {[
                  ["concepts", "Concepts", "Explain ideas out loud"],
                  ["problems", "Problems", "Just practice problems. No talking."],
                ].map(([id, label, hint]) => (
                  <button
                    key={id}
                    type="button"
                    role="radio"
                    aria-checked={examKind === id}
                    onClick={() => setExamKind(id as "concepts" | "problems")}
                    className={`rounded-2xl border-[2.5px] border-line p-3 text-left ${
                      examKind === id ? "bg-grape text-white shadow-[3px_3px_0_var(--line)]" : "bg-card"
                    }`}
                  >
                    <span className="block font-display font-extrabold">{label}</span>
                    <span className="text-sm opacity-85">{hint}</span>
                  </button>
                ))}
              </div>
            </>
          )}
        </fieldset>

        {/* Material */}
        <fieldset>
          <legend className="mb-2 font-display text-lg font-extrabold">Material</legend>
          <div className="flex flex-wrap gap-2" role="tablist">
            {INPUTS.map((i) => (
              <button
                key={i.id}
                role="tab"
                aria-selected={input === i.id}
                onClick={() => {
                  setInput(i.id);
                  setFiles([]);
                  setRecording(null);
                }}
                className={`rounded-full border-[2.5px] border-line px-4 py-2 font-display font-extrabold ${
                  input === i.id ? "bg-ink text-paper" : "bg-card"
                }`}
              >
                {i.label}
              </button>
            ))}
          </div>
          <p className="mt-2 text-sm text-ink-soft">{INPUTS.find((i) => i.id === input)?.hint}</p>

          <div className="mt-3">
            {input === "text" && (
              <textarea
                className="field min-h-56"
                placeholder="Paste your notes here"
                value={text}
                onChange={(e) => setText(e.target.value)}
                aria-label="Notes"
              />
            )}
            {input === "pdf" && (
              <FilePick
                accept="application/pdf"
                multiple
                max={MAX_PDFS}
                files={files}
                onChange={setFiles}
                label="Choose PDFs"
              />
            )}
            {input === "image" && (
              <FilePick accept="image/*" multiple max={10} files={files} onChange={setFiles} label="Take or choose photos" />
            )}
            {input === "audio" && (
              <div className="space-y-3">
                <LectureRecorder onDone={setRecording} done={recording} />
                {!recording && (
                  <FilePick accept="audio/*" files={files} onChange={setFiles} label="Or upload an audio file" />
                )}
              </div>
            )}
          </div>
        </fieldset>

        <ErrorNote>{error}</ErrorNote>

        {status === "idle" ? (
          <button className="btn btn-tang w-full text-lg" disabled={!canSubmit} onClick={submit}>
            Build my plan
          </button>
        ) : (
          <div className="sticker p-5">
            <Thinking label={status === "uploading" ? "Uploading" : "Bongo is reading your material"} />
            {status === "reading" && (
              <p className="mt-2 text-sm text-ink-soft">
                {input === "audio" ? "Lectures take a minute or two." : "Usually under 30 seconds."} Keep this screen open.
              </p>
            )}
          </div>
        )}
      </div>
    </Screen>
  );
}

function FilePick({
  accept,
  multiple,
  max = 1,
  files,
  onChange,
  label,
}: {
  accept: string;
  multiple?: boolean;
  max?: number;
  files: File[];
  onChange: (f: File[]) => void;
  label: string;
}) {
  const ref = useRef<HTMLInputElement>(null);
  const full = files.length >= max;

  function add(picked: File[]) {
    if (!multiple) return onChange(picked.slice(0, 1));
    // Keep earlier picks so files can be added a few at a time; skip duplicates.
    const seen = new Set(files.map((f) => f.name + f.size));
    const merged = [...files, ...picked.filter((f) => !seen.has(f.name + f.size))];
    onChange(merged.slice(0, max));
  }

  return (
    <div>
      <input
        ref={ref}
        type="file"
        className="sr-only"
        accept={accept}
        multiple={multiple}
        onChange={(e) => {
          add(Array.from(e.target.files ?? []));
          e.target.value = ""; // lets the same file be picked again after removing it
        }}
      />
      {files.length > 0 && (
        <ul className="mb-2 space-y-2">
          {files.map((f, i) => (
            <li key={f.name + f.size} className="sticker flex items-center gap-3 px-3 py-2 text-sm">
              <span className="min-w-0 flex-1 truncate font-bold">{f.name}</span>
              <span className="shrink-0 text-ink-soft">{(f.size / 1024 / 1024).toFixed(1)} MB</span>
              <button
                type="button"
                className="shrink-0 px-1 font-bold underline"
                onClick={() => onChange(files.filter((_, j) => j !== i))}
                aria-label={`Remove ${f.name}`}
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}
      {!full ? (
        <button type="button" className="btn btn-plain w-full" onClick={() => ref.current?.click()}>
          {files.length && multiple ? "Add more" : files.length ? "Change file" : label}
        </button>
      ) : (
        multiple && <p className="text-sm text-ink-soft">That&apos;s the max of {max} for one upload.</p>
      )}
    </div>
  );
}

function LectureRecorder({ onDone, done }: { onDone: (b: Blob | null) => void; done: Blob | null }) {
  const [state, setState] = useState<"idle" | "rec" | "denied">("idle");
  const [secs, setSecs] = useState(0);
  const rec = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const wake = useRef<{ release: () => Promise<void> } | null>(null);

  async function start() {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mime = pickRecorderMime();
      // Low bitrate keeps a 90-minute lecture under the upload limit
      const r = new MediaRecorder(stream, { ...(mime ? { mimeType: mime } : {}), audioBitsPerSecond: 32000 });
      chunks.current = [];
      r.ondataavailable = (e) => e.data.size && chunks.current.push(e.data);
      r.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        onDone(new Blob(chunks.current, { type: r.mimeType || mime || "audio/webm" }));
      };
      r.start(10_000);
      rec.current = r;
      setSecs(0);
      setState("rec");
      timer.current = setInterval(() => setSecs((s) => s + 1), 1000);
      // Keep the screen awake so the phone doesn't stop recording
      try {
        wake.current = await (navigator as unknown as { wakeLock: { request: (t: string) => Promise<{ release: () => Promise<void> }> } }).wakeLock.request("screen");
      } catch {}
    } catch {
      setState("denied");
    }
  }

  function stop() {
    rec.current?.stop();
    if (timer.current) clearInterval(timer.current);
    wake.current?.release().catch(() => {});
    setState("idle");
  }

  useEffect(() => () => {
    if (timer.current) clearInterval(timer.current);
  }, []);

  if (done) {
    return (
      <div className="sticker flex items-center justify-between p-4">
        <span className="font-bold">Recording ready ({formatClock(secs)})</span>
        <button className="font-bold underline" onClick={() => onDone(null)}>
          Discard
        </button>
      </div>
    );
  }

  return (
    <div className="sticker flex items-center gap-4 p-4">
      <button
        type="button"
        onClick={state === "rec" ? stop : start}
        className="drum grid h-16 w-16 shrink-0 place-items-center"
        data-state={state === "rec" ? "listening" : "idle"}
        aria-label={state === "rec" ? "Stop recording" : "Start recording the lecture"}
      >
        <span className="drum-ring" />
        <span className="drum-ring two" />
        <span className="font-display text-xs font-extrabold text-[#1a0b38]">{state === "rec" ? "Stop" : "Rec"}</span>
      </button>
      <div>
        <p className="font-display text-lg font-extrabold">
          {state === "rec" ? `Recording ${formatClock(secs)}` : "Record the lecture"}
        </p>
        <p className="text-sm text-ink-soft">
          {state === "denied"
            ? "Bongo needs microphone access. Allow it in your browser settings."
            : state === "rec"
              ? "Keep this screen open until class ends."
              : "Put your phone near the front of the room."}
        </p>
      </div>
    </div>
  );
}
