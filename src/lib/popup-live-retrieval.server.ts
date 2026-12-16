import { compactIndexedLesson, compactPopupContext, compactScreenBlocks } from "./popup-live-prompt.server";
import { z } from "zod";

export const textbookDeclaration = {
  name: "get_textbook_context",
  description: "Retrieve exact session textbook evidence before answering lesson-specific questions. Use question FIRST for any numbered exercise, including comprehension: it includes matching passage evidence when available. Use paragraph for one numbered paragraph, screen for current visible content, all only for whole-lesson requests or insufficient evidence.",
  parameters: {
    type: "OBJECT",
    properties: {
      scope: { type: "STRING", enum: ["all", "paragraph", "question", "screen"] },
      number: { type: "INTEGER", description: "Exact paragraph or question number." },
      exercise: { type: "STRING", description: "Exact exercise letter when known." },
    },
    required: ["scope"],
  },
};
const argsSchema = z.object({ scope: z.enum(["all", "paragraph", "question", "screen"]), number: z.number().int().min(1).max(999).optional(), exercise: z.string().regex(/^[A-Za-z]$/).optional() }).strict();
export function createTextbookLookup(grade: 10 | 11 | 12, lesson: string, section: string) {
  const context = compactPopupContext(lesson.slice(0, grade === 10 ? 8000 : 40000), section.slice(0, grade === 10 ? 8000 : 16000));
  // Keep the original indexed lesson for narrow lookups even if the screen contains its text.
  const source = lesson.slice(0, grade === 10 ? 8000 : 40000).trim() || context.lesson;
  const screen = context.lesson ? compactScreenBlocks(context.lesson, context.section) : context.section;
  const full = [compactIndexedLesson(context.lesson), screen, context.activeSectionHint ? "Active section starts: " + context.activeSectionHint : ""].filter(Boolean).join("\n\n");
  // Grade 12 emits blank-line-separated indexed questions and paragraphs.
  // Grade 11 may emit adjacent markers; split those too, without consuming the next marker.
  const markerPattern = /^\[(?:Paragraph (\d+)(?:\s*\|[^\]\n]+)?|(?:Exercise ([A-Z]) · )?Question (\d+)(?:\s*\|[^\]\n]+)?)\]/gm;
  const markers = [...source.matchAll(markerPattern)];
  const blocks = source.split(/\n\s*\n/);
  const grade12Indexed = grade === 12 && /^Grade 12 English · Unit \d+ · /m.test(source);
  const reading = /Grade (?:10|11|12) English[^\n]*· reading\b/i.test(source);
  const normalize = (s: string) => s.toLowerCase().replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();
  const stop = new Set("what which when where why how who does do did can could would should will have has had the a an is are was were be been being to of in on at with and or for from as it its you your they their them he she his her we our us that this these those make get give explain question".split(" "));
  function passageEvidence(question: string) {
    const q = normalize(question);
    const terms = [...new Set(q.split(" ").filter(w => w.length > 2 && !stop.has(w)))];
    const phrases = terms.slice(0, -1).map((w, i) => w + " " + terms[i + 1]);
    const ranked = blocks.flatMap((block, index) => {
      if (!/^\[Paragraph \d+\b/.test(block)) return [];
      const text = normalize(block.replace(/^\[[^\]]+\]/, ""));
      const words = new Set(text.split(" "));
      const hits = terms.filter(w => words.has(w)).length;
      const phraseHits = phrases.filter(phrase => text.includes(phrase)).length;
      const score = hits + phraseHits * 3;
      if (hits < 2 && phraseHits === 0) return [];
      const heading = index > 0 && /^\d+\.\s/.test(blocks[index - 1]) ? blocks[index - 1] + "\n" : "";
      return [{ index, score, evidence: heading + block }];
    }).sort((a, b) => b.score - a.score);
    if (!ranked.length) return "";
    // Return strong matches only; the model may request broader evidence if insufficient.
    return ranked.filter(row => row.score >= Math.max(2, ranked[0].score * 0.65)).slice(0, 3).sort((a, b) => a.index - b.index).map(row => row.evidence).join("\n\n");
  }
  function lookup(raw: unknown) {
    const parsed = argsSchema.safeParse(raw);
    if (!parsed.success) return { error: "Invalid lookup. Request scope all if unsure." };
    const { scope, number, exercise } = parsed.data;
    const fallback = () => ({ scope: "all", evidence: full, note: "Full available source; identify exact reference and ask if ambiguous." });
    if (scope === "all") return fallback();
    if (scope === "screen") return context.section ? { scope, evidence: context.section } : fallback();
    if (!number) return fallback();
    const matches = markers.filter(m => scope === "paragraph" ? Number(m[1]) === number : Number(m[3]) === number && (!exercise || m[2] === exercise.toUpperCase()));
    if (matches.length !== 1) return fallback();
    const m = matches[0];
    const start = m.index!;
    const next = markers.find(x => x.index! > start)?.index ?? source.length;
    let chunk = source.slice(start, next).trim();
    if (grade12Indexed) chunk = chunk.split(/\n\s*\n/)[0].trim();
    if (!chunk || chunk.length > 10000) return fallback();
    if (scope === "question") {
      const group = m[2];
      const prefix = source.slice(0, start);
      const headingPattern = group ? new RegExp("^" + group + String.raw`\.\s`) : null;
      const headings = headingPattern
        ? [...prefix.matchAll(grade12Indexed ? /(?:^|\n\s*\n)([^\n]+)/g : /(?:^|\n)([^\n]+)/g)]
          .filter(candidate => headingPattern.test(candidate[1].trim()))
        : [];
      if (headings.length !== 1) return fallback();
      const [match, heading] = headings[0];
      // Grade 12 repeats the instruction below each question. Only the opening block is the heading.
      const headingStart = headings[0].index! + match.length - heading.length;
      const firstQuestion = markers.find(x => x.index! > headingStart && x[3]);
      const shared = firstQuestion ? source.slice(headingStart, firstQuestion.index!).trim() : heading;
      const questionText = chunk.split("\n")[0].replace(/^\[[^\]]+\]\s*/, "");
      const passage = reading ? passageEvidence(questionText) : "";
      const evidence = [shared, chunk, passage ? "Candidate supporting textbook passage(s):\n" + passage : ""].filter(Boolean).join("\n\n");
      return { scope, evidence, note: reading ? "Verify that the supplied passage supports the answer. If insufficient, request the relevant paragraph or scope all; never invent evidence." : "If the exercise depends on another exercise or missing reference, request broader evidence." };
    }
    return { scope, evidence: chunk };
  }
  return lookup;
}
