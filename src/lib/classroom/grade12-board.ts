import { z } from "zod";
import { grade12Skills, type Grade12Skill } from "@/data/grade12/syllabus";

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

export const WHITEBOARD_BATCH_SIZE = 10;
