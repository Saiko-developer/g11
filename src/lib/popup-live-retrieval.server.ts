import { compactIndexedLesson, compactPopupContext, compactScreenBlocks } from "./popup-live-prompt.server";
import { z } from "zod";

export const textbookDeclaration = {
  name: "get_textbook_context",
  description: "Retrieve exact session textbook evidence before answering lesson-specific questions. Use all for comprehension, full passage, unclear references or missing evidence; paragraph for a single numbered reading paragraph; question for one explicitly identified exercise question; screen for current visible content.",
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
  const source = context.lesson;
  const screen = source ? compactScreenBlocks(source, context.section) : context.section;
  const full = [compactIndexedLesson(source), screen, context.activeSectionHint ? "Active section starts: " + context.activeSectionHint : ""].filter(Boolean).join("\n\n");
  // Only narrow when indexed markers establish an exact boundary. Unknown formats use full evidence.
  const markers = [...source.matchAll(/^\[(?:Paragraph (\d+)(?:\s*\|[^\]\n]+)?|Exercise ([A-Z]) · Question (\d+)(?:\s*\|[^\]\n]+)?)\]/gm)];
  function lookup(raw: unknown) {
    const parsed = argsSchema.safeParse(raw);
    if (!parsed.success) return { error: "Invalid lookup. Request scope all if unsure." };
    const { scope, number, exercise } = parsed.data;
    const fallback = () => ({ scope: "all", evidence: full, note: "Full available source; identify exact reference and ask if ambiguous." });
    if (scope === "all") return fallback();
    if (scope === "screen") return context.section ? { scope, evidence: context.section } : fallback();
    if (!number || (scope === "question" && !exercise)) return fallback();
    const matches = markers.filter(m => scope === "paragraph" ? Number(m[1]) === number : m[2] === exercise?.toUpperCase() && Number(m[3]) === number);
    if (matches.length !== 1) return fallback();
    const m = matches[0];
    const start = m.index!;
    // Require a following indexed marker or explicit blank-line boundary; avoid dropping attached instructions.
    const next = markers.find(x => x.index! > start)?.index ?? source.length;
    const chunk = source.slice(start, next).trim();
    if (!chunk || chunk.length > 10000) return fallback();
    if (scope === "question") {
      const prefix = source.slice(0, start);
      const headings = prefix.split("\n").filter(line => new RegExp("^" + exercise!.toUpperCase() + "\\.\\s").test(line.trim()));
      // If the indexed question does not carry its own instruction, preserve full source instead of guessing.
      if (headings.length !== 1) return fallback();
      return { scope, evidence: headings[0] + "\n" + chunk, note: "For passage-dependent answers call scope all." };
    }
    return { scope, evidence: chunk };
  }
  return lookup;
}
