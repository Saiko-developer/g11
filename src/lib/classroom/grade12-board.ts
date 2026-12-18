import { z } from "zod";
import { grade12Skills, type Grade12Skill } from "@/data/grade12/syllabus";

export const progressiveStageSchema = z.object({
  anchor: z.string().trim().min(1).max(300),
  title: z.string().trim().min(1).max(120),
  notes: z.array(z.string().trim().min(1).max(220)).min(1).max(3),
  focus: z.array(z.string().trim().min(1).max(120)).max(3).default([]),
  formulas: z.array(z.string().trim().min(1).max(160)).max(2).default([]),
  example: z.string().trim().max(260).optional(),
});
export const boardSupportSchema = z.object({
  title: z.string().trim().min(1).max(180),
  notes: z.array(z.string().trim().min(1).max(220)).min(1).max(6),
  focus: z.array(z.string().trim().min(1).max(120)).max(8).default([]),
  formulas: z.array(z.string().trim().min(1).max(160)).max(6).default([]),
  currentSentence: z.object({
    english: z.string().trim().min(1).max(1000),
    burmese: z.string().trim().min(1).max(1000),
  }).optional(),
  example: z.string().trim().max(260).optional(),
  incorrect: z.string().trim().max(260).optional(),
  check: z.string().trim().max(220).optional(),
  progressiveStages: z.array(progressiveStageSchema).min(2).max(6).optional(),
  scriptFaithful: z.boolean().optional(),
  guidanceOnly: z.boolean().optional(),
  writingPhase: z.number().int().min(0).max(3).optional(),
  parts: z
    .array(
      z.object({
        text: z.string().max(160),
        label: z.string().max(100).optional(),
        role: z.enum(["subject", "verb", "noun", "modifier", "punctuation", "neutral"]).optional(),
      }),
    )
    .max(20)
    .optional(),
});
export type Grade12BoardSupport = z.infer<typeof boardSupportSchema>;
export const grade12BoardId = (unit: number, skill: Grade12Skill) => `g12-u${unit}-${skill}-board`;

export function parseGrade12BoardId(value: string | undefined) {
  const match = /^g12-u([1-9]|1[0-2])-(\w+)-board$/.exec(value ?? "");
  const skill = match?.[2] as Grade12Skill | undefined;
  return match && skill && grade12Skills.includes(skill) ? { unit: Number(match[1]), skill } : null;
}

export const grade12BoardSupportKey = (clip: string, narrationHash: string) =>
  `${clip}:${narrationHash}`;

export function classroomBoardVersion(lesson: { id: string; version: string }) {
  return parseGrade12BoardId(lesson.id) ? { boardVersion: lesson.version } : {};
}

export const WHITEBOARD_BATCH_SIZE = 30;
// Conservative application estimates, not provider tokenizer counts or quota guarantees.
export const WHITEBOARD_BATCH_OUTPUT_LIMIT = 52000;
export const WHITEBOARD_BATCH_INPUT_CHARS = 60000;
export function whiteboardClipOutputBudget(text: string | undefined) {
  // Unknown narration keeps the previous per-clip allowance.
  return text === undefined ? 2600 : Math.min(2600, Math.max(1400, 1000 + Math.ceil(text.length * 1.2)));
}
export function whiteboardBatchPlan(entries: readonly { id: string; text?: string }[], maximum = WHITEBOARD_BATCH_SIZE) {
  const selected: string[] = [];
  let outputTokens = 0;
  let inputChars = 0;
  const seen = new Set<string>();
  for (const entry of entries) {
    if (seen.has(entry.id)) continue;
    const tokens = whiteboardClipOutputBudget(entry.text);
    const chars = entry.text?.length ?? 6000;
    if (selected.length && (selected.length >= Math.min(WHITEBOARD_BATCH_SIZE, Math.max(1, maximum)) ||
      outputTokens + tokens > WHITEBOARD_BATCH_OUTPUT_LIMIT ||
      inputChars + chars > WHITEBOARD_BATCH_INPUT_CHARS)) break;
    selected.push(entry.id);
    seen.add(entry.id);
    outputTokens += tokens;
    inputChars += chars;
  }
  return { ids: selected, outputTokens: Math.min(WHITEBOARD_BATCH_OUTPUT_LIMIT, outputTokens), inputChars };
}
