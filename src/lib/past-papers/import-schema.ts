import { z } from "zod";

// Import is draft-only. Approval, ownership and publication are server-controlled.
const required = z.string().trim().min(1).max(500);
const original = z.string().min(1).max(50000).refine(s => s.trim().length > 0, "Blank original text");
const marks = z.number().finite().positive().max(100);
const question = z.strictObject({
  number: required,
  text: original,
  marks: marks.nullable(),
  passageKey: required.optional(),
  topics: z.array(required).max(30).default([]),
  acceptedAnswers: z.array(original).max(30).default([]),
  markingCriteria: original.optional(),
  explanation: original.optional(),
  aiAnswerPending: z.boolean().optional(),
});
const section = z.strictObject({
  key: required,
  instructions: original,
  marks: marks.nullable(),
  expressions: z.array(original).max(50).optional(),
  passages: z.array(z.strictObject({ key: required, text: original })).max(100).default([]),
  questions: z.array(question).min(1).max(300),
});
export const pastPaperImportSchema = z.strictObject({
  schemaVersion: z.literal(1),
  grade: z.literal(12),
  subject: z.literal("English"),
  year: z.number().int().min(2024).max(2100),
  region: required,
  paperCode: required,
  sourceReference: required,
  paperType: z.enum(["matriculation", "official_sample", "school_mock"]),
  totalMarks: marks.nullable(),
  durationMinutes: z.number().int().positive().max(600).nullable(),
  sections: z.array(section).min(1).max(30),
}).superRefine((paper, ctx) => {
  const sectionKeys = new Set<string>();
  paper.sections.forEach((s, i) => {
    const check = (key: string, seen: Set<string>, path: (string | number)[]) => {
      if (seen.has(key)) ctx.addIssue({ code: "custom", message: "Duplicate identifier", path });
      seen.add(key);
    };
    check(s.key, sectionKeys, ["sections", i, "key"]);
    const passages = new Set<string>();
    s.passages.forEach((p, j) => check(p.key, passages, ["sections", i, "passages", j, "key"]));
    const questions = new Set<string>();
    s.questions.forEach((q, j) => {
      check(q.number, questions, ["sections", i, "questions", j, "number"]);
      if (q.passageKey && !passages.has(q.passageKey))
        ctx.addIssue({ code: "custom", message: "Unknown passage reference", path: ["sections", i, "questions", j, "passageKey"] });
    });
  });
});
export type PastPaperImport = z.infer<typeof pastPaperImportSchema>;
export function parsePastPaperImport(raw: string): PastPaperImport {
  if (new TextEncoder().encode(raw).length > 2_000_000) throw new Error("Import exceeds 2 MB");
  return pastPaperImportSchema.parse(JSON.parse(raw));
}
