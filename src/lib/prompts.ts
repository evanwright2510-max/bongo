/**
 * Bongo's study loop prompts (Evan's method):
 *   1. REVIEW      material -> concepts or problem types
 *   2. EXPLAIN     student teaches a concept out loud
 *   3. QUIZ        spaced repetition questions aimed at past gaps
 *   4. DIAGNOSE    grade the explanation/answer
 *   5. DIG DEEPER  mini-lesson on exactly what was missed -> explain again
 * Problem-based classes swap EXPLAIN/QUIZ for generated practice problems: a quiet, on-screen
 * loop (no voice) where the grade comes back with a worked solution, all math in LaTeX.
 */

export type ExamKind = "concepts" | "problems";

export type ExtractedConcept = {
  title: string;
  summary: string;
  key_points: string[];
  misconceptions: string[];
  source_excerpt: string;
  importance: 1 | 2 | 3;
};

export type Concept = ExtractedConcept & { id: string };

export type Grade = {
  score: number;
  covered: string[];
  missing: string[];
  incorrect: string[];
  feedback: string;
  follow_up_question: string;
  correct_answer?: string; // problems only, LaTeX
  solution?: string; // problems only: worked solution, LaTeX
};

/** Shared rules for anything shown on screen with math (problems, feedback, solutions). */
const MATH_RULES = `Math formatting (this text is shown on screen, not read aloud):
- Write ALL math in LaTeX: inline as $...$, and longer equations on their own line as $$...$$.
- Examples: $x^{2}$, $\\frac{3}{4}$, $\\sqrt{x+1}$, $\\int_{0}^{1} x\\,dx$, $\\sum_{n=1}^{\\infty} \\frac{1}{n^{2}}$, $\\lim_{x \\to 0}$, $5.0\\ \\text{m/s}^{2}$.
- Never write math as plain text like x^2, sqrt(x), or 1/(n^2+1). Never use Unicode math symbols instead of LaTeX.
- Words go outside the dollar signs. Don't put whole sentences inside math.
- Inside JSON strings every backslash must be doubled: write "\\\\frac" so it parses as \\frac.`;

const MATERIAL_LABEL: Record<string, string> = {
  pdf: "the attached PDF (lecture slides or notes)",
  image: "the attached photos of notes",
  audio: "the attached lecture recording",
  text: "the notes below",
};

export function extractPrompt(kind: ExamKind, material: string, courseName: string, notes?: string, fileCount = 1) {
  const source =
    material === "pdf" && fileCount > 1
      ? `the ${fileCount} attached PDFs (lecture slides or notes). Cover all of them, and merge topics that repeat across files into one item`
      : MATERIAL_LABEL[material] ?? "the material";
  const shape = `{"concepts": [{"title": "", "summary": "", "key_points": [], "misconceptions": [], "source_excerpt": "", "importance": 2}]}`;
  const notesBlock = notes ? `\n\nNOTES:\n"""\n${notes}\n"""` : "";

  if (kind === "problems") {
    return `You are building a practice plan for a college student in ${courseName}, a problem-solving class.

Read ${source} and list the distinct TYPES of problems a student must be able to solve on the exam.

Rules:
- One item = one problem type (e.g. "Related rates with a filling cone", "Limiting reagent from masses").
- Aim for ${fileCount > 1 ? "5–40" : "5–15"} problem types.
- summary: what this type of problem asks and when to use the method.
- key_points: the 2–6 solution steps a correct solution must show, in order.
- misconceptions: 0–3 common mistakes students make on this type.
- source_excerpt: a short excerpt (under 40 words) of a worked example or formula from the material.
- importance: 3 if emphasized or central, 2 if standard, 1 if minor.
- title: plain words only, no math symbols or LaTeX (it is shown in lists).
- summary, key_points, misconceptions, source_excerpt: write math in LaTeX as $...$ (double every backslash inside the JSON).
- Only use what the material covers. If it is not readable or not class material, return {"concepts": []}.

Respond with ONLY valid JSON in this exact shape:
${shape}${notesBlock}`;
  }

  return `You are building a study plan for a college student in ${courseName}.

Read ${source} and break it into the distinct concepts a student must understand for an exam.

Rules:
- One concept = one idea a student could explain in about a minute (e.g. "Glycolysis: net ATP yield", not "Metabolism").
- Aim for ${fileCount > 1 ? "10–100" : "8–25"} concepts depending on how much material there is.
- key_points: 2–6 specific, checkable facts or steps a correct explanation must include. Use the material's own terms.
- misconceptions: 0–3 common mistakes students make about this concept.
- source_excerpt: a short excerpt (under 40 words) from the material where this concept appears.
- importance: 3 if emphasized or central, 2 if standard, 1 if a minor detail.
- Only use information in the material. Do not invent facts. If it is not readable or not class material, return {"concepts": []}.

Respond with ONLY valid JSON in this exact shape:
${shape}${notesBlock}`;
}

const FRAMINGS = [
  (t: string) => `Explain ${t} like you're teaching a classmate who missed the lecture.`,
  (t: string) => `Teach ${t} to a high schooler. Keep it simple, but don't skip steps.`,
  (t: string) => `Walk me through ${t}, and tell me why it matters.`,
];

export function explainQuestion(title: string, attemptNumber: number) {
  return FRAMINGS[attemptNumber % FRAMINGS.length](title);
}

export function quizPrompt(c: Concept, pastGaps: string[]) {
  return `Write ONE exam-style question to test a student on this concept.

CONCEPT: ${c.title}
SUMMARY: ${c.summary}
KEY POINTS: ${JSON.stringify(c.key_points)}
COMMON MISCONCEPTIONS: ${JSON.stringify(c.misconceptions)}
THE STUDENT PREVIOUSLY MISSED OR GOT WRONG: ${JSON.stringify(pastGaps)}

Rules:
- If the student has past gaps, target one of them directly.
- Prefer "why" and "what would happen if" questions over definitions.
- Answerable out loud in 2–4 sentences. No multiple choice.
- It will be read aloud, so write it the way a person would say it. No symbols or formatting.
- Do not reveal the answer.

Respond with ONLY valid JSON: {"question": ""}`;
}

export function problemPrompt(c: Concept, pastGaps: string[]) {
  return `Write ONE fresh practice problem of this type for a college student.

PROBLEM TYPE: ${c.title}
WHAT IT ASKS: ${c.summary}
SOLUTION STEPS: ${JSON.stringify(c.key_points)}
COMMON MISTAKES: ${JSON.stringify(c.misconceptions)}
EXAMPLE FROM CLASS: "${c.source_excerpt}"
THE STUDENT PREVIOUSLY STRUGGLED WITH: ${JSON.stringify(pastGaps)}

Rules:
- New numbers and a new scenario, at exam difficulty.
- If the student has past struggles, make the problem exercise that step.
- State exactly what to find. Under 90 words. No hints and no answer.
- Make sure the problem has a clean, checkable answer.

${MATH_RULES}

Respond with ONLY valid JSON: {"problem": ""}`;
}

export function practiceTestPrompt(courseName: string, slots: Concept[]) {
  const list = slots
    .map(
      (c, i) => `${i + 1}. ${c.title}
   What it asks: ${c.summary}
   Solution steps: ${JSON.stringify(c.key_points)}
   Example from class: "${c.source_excerpt}"`
    )
    .join("\n");
  return `Write a timed practice exam for a college student in ${courseName}. Write exactly ${slots.length} problems, one for each numbered problem type below, in the same order.

${list}

Rules:
- Exam difficulty, like a real midterm or final. New numbers and scenarios, not the class examples.
- Each problem stands alone, states exactly what to find, and has a clean, checkable answer. Under 90 words each.
- No hints, no answers, no point values.

${MATH_RULES}

Respond with ONLY valid JSON: {"problems": [${slots.map(() => '""').join(", ")}]}`;
}

export function gradePrompt(c: Concept, question: string, response: string, mode: string) {
  const what =
    mode === "quiz"
      ? "spoken answer to a quiz question (transcribed by speech recognition, so ignore filler words, odd punctuation and misheard homophones)"
      : "spoken explanation (transcribed by speech recognition, so ignore filler words, odd punctuation and misheard homophones)";
  return `You are Bongo, a strict but encouraging study coach grading a college student's ${what}.

CONCEPT: ${c.title}
KEY POINTS A CORRECT RESPONSE NEEDS: ${JSON.stringify(c.key_points)}
COMMON MISCONCEPTIONS: ${JSON.stringify(c.misconceptions)}
QUESTION ASKED: ${question}

STUDENT RESPONSE:
"""
${response}
"""

Score 0–5:
5 = all key points, accurate, could teach it
4 = nearly complete, one small gap
3 = core idea right, notable gaps
2 = partial understanding, important pieces missing or confused
1 = mostly wrong or very vague
0 = no real attempt

Rules:
- Grade only against the key points and accuracy, not style.
- If it was a quiz question, judge whether they answered THAT question correctly.
- Put anything factually wrong in "incorrect", even if they also said correct things.
- feedback: 1–3 short sentences, spoken aloud to the student. Talk to them directly ("You nailed..."), name the single most important fix. No symbols or lists.
- follow_up_question: one question that probes their biggest gap.

Respond with ONLY valid JSON:
{"score": 0, "covered": [], "missing": [], "incorrect": [], "feedback": "", "follow_up_question": ""}`;
}

export function gradeProblemPrompt(c: Concept, problem: string, answer: string, hasImage: boolean) {
  return `You are Bongo, a strict but encouraging tutor grading a college student's solution to a practice problem.

PROBLEM TYPE: ${c.title}
EXPECTED SOLUTION STEPS: ${JSON.stringify(c.key_points)}
COMMON MISTAKES: ${JSON.stringify(c.misconceptions)}

PROBLEM:
"""
${problem}
"""

STUDENT'S TYPED ANSWER / REASONING:
"""
${answer || "(none typed)"}
"""
${hasImage ? "The attached photo shows the student's handwritten work. Read it carefully, including crossed-out steps." : ""}
The student may type math as plain text (x^2, sqrt(x), int 0 to 1) or LaTeX. Treat both the same.

First solve the problem yourself, carefully, and check your answer. Then grade the student's work.

Score 0–5:
5 = correct answer with correct method
4 = correct method, small arithmetic or unit slip
3 = right approach, a real error in one step
2 = started correctly, then went wrong or stopped
1 = wrong approach
0 = no real attempt

Fields:
- covered: steps they did correctly. missing: steps they skipped. incorrect: the exact errors, quoting their math.
- feedback: 1–3 short sentences to the student ("You set up the integral right, but..."). Name the one thing to fix. Don't restate the whole solution.
- correct_answer: just the final answer, in LaTeX (e.g. "$\\frac{\\pi}{4}$").
- solution: a complete worked solution as numbered steps, one step per line ("1. ...\\n2. ..."). Each step: a few words saying what you do, then the math on its own line as $$...$$. Point out the step where the student went wrong if they did.
- follow_up_question: a quick check question about the step they got wrong.

${MATH_RULES}

Respond with ONLY valid JSON:
{"score": 0, "covered": [], "missing": [], "incorrect": [], "feedback": "", "correct_answer": "", "solution": "", "follow_up_question": ""}`;
}

export function deepDivePrompt(c: Concept, g: Grade, kind: ExamKind) {
  return `A student just struggled. Teach them ONLY what they missed or got wrong. Your words will be read aloud by a voice, so write how a friendly tutor talks: no lists, no symbols, no markdown.

${kind === "problems" ? "PROBLEM TYPE" : "CONCEPT"}: ${c.title}
FROM THEIR CLASS MATERIAL: "${c.source_excerpt}"
${kind === "problems" ? "SOLUTION STEPS" : "KEY POINTS"}: ${JSON.stringify(c.key_points)}
THEY MISSED: ${JSON.stringify(g.missing)}
THEY GOT WRONG: ${JSON.stringify(g.incorrect)}

Write a mini-lesson under 130 words:
- Correct each wrong idea plainly.
- Explain each missing piece with one concrete analogy or example.
- Show how the pieces connect.
- End with exactly: "${kind === "problems" ? "Now try the next one." : "Now explain it back to me in your own words."}"

Respond with ONLY valid JSON: {"lesson": ""}`;
}

export function transcribePrompt() {
  return `Transcribe the attached audio of a student explaining a school concept. Return only what they said, verbatim, without filler words. Respond with ONLY valid JSON: {"text": ""}`;
}
