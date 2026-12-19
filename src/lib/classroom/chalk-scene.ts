import type { Grade12BoardSupport } from "./grade12-board";
import { grammarBoardCue, grammarFormulaParts, type GrammarBoardPart } from "./grammar-board";
import { faithfulSentence, openingBilingualSentence } from "./script-faithful-board";
import type { ReadingCue } from "./reading-cues";
import { spokenStepAt, type ReadingLesson } from "./types";

type ItemBase = { id: string; anchors: string[] };
export type VisualItem = ItemBase &
  (
    | { kind: "sentence"; english: string; burmese: string; focus: string[] }
    | { kind: "formula"; parts: string[] }
    | { kind: "parts"; parts: GrammarBoardPart[] }
    | { kind: "comparison"; entries: { title: string; pattern: string; reason: string }[] }
    | { kind: "focus"; phrases: string[] }
    | { kind: "note"; text: string }
    | { kind: "question"; text: string }
  );
export type VisualScene = { title: string; items: VisualItem[]; alreadyTimed: boolean };

export const isChalkPilot = (lesson: ReadingLesson) =>
  lesson.grade === 10 &&
  lesson.unit === 1 &&
  lesson.section === "grammar" &&
  lesson.teachingMethod === "rule-first";

const normalize = (text: string) => text.normalize("NFC").replace(/\s+/gu, " ").trim();
const unique = (values: string[]) => [...new Set(values.map((s) => s.trim()).filter(Boolean))];
const compact = (text: string) => text.length <= 140 && !text.includes("\n");

/**
 * Presentation-only adapter. No new pedagogical claims, generated SVG, new
 * narration, or modification to approved data. If content cannot be rendered
 * conservatively, return null and let the existing board handle the clip.
 */
export function chalkScene({
  lesson,
  cursor,
  narration,
  support,
  cue,
}: {
  lesson: ReadingLesson;
  cursor: number;
  narration: string;
  support?: Grade12BoardSupport;
  cue?: ReadingCue;
}): VisualScene | null {
  if (!narration.trim()) return null;
  const items: VisualItem[] = [];
  let sequence = 0;
  const base = (anchors: string[]): ItemBase => ({
    id: `point-${sequence++}`,
    anchors: unique(anchors),
  });
  const addFormula = (text: string) => {
    if (!compact(text)) return;
    const parts = /^.{1,50} = .{1,50}$/u.test(text)
      ? text.split(/( = )/u).map((part) => part.trim())
      : grammarFormulaParts(text);
    items.push({ ...base([text]), kind: "formula", parts });
  };
  const addNotes = (notes: string[]) => {
    for (const text of unique(notes).filter(compact)) {
      if (/^.{1,50} (?:=|→|↔) .{1,50}$/u.test(text)) addFormula(text);
      else items.push({ ...base([text]), kind: "note", text });
    }
  };
  if (support) {
    // Grade 12 and exact-script boards must only present quoted, faithful
    // content. Preserve writing's guided approach; never insert model answers.
    const strict = lesson.grade === 12 || support.scriptFaithful;
    const quoted = (text: string) => normalize(narration).includes(normalize(text));
    const allowed = (text: string) => !!text.trim() && (!strict || quoted(text));
    const progressive = cue?.stage === "progressive";
    // Existing reviewed cue timings take precedence; non-progressive cues use
    // the original reading renderer, which owns sentence/translation staging.
    if (cue && !progressive) return null;
    if (!cue && support.progressiveStages?.length && lesson.readingBoards?.[cursor]?.length)
      return null;
    const focus = unique((progressive ? cue.focus : support.focus).filter(allowed));
    const guidance = lesson.section === "writing" || support.guidanceOnly;
    const pair = guidance
      ? undefined
      : strict
        ? (openingBilingualSentence(narration) ??
          faithfulSentence(support.currentSentence, narration))
        : support.currentSentence;
    if (pair)
      items.push({ ...base([pair.english, pair.burmese]), kind: "sentence", ...pair, focus });
    const formulas = unique((progressive ? cue.formulas : support.formulas).filter(allowed));
    for (const formula of formulas) addFormula(formula);
    if (
      !guidance &&
      !progressive &&
      support.parts?.length &&
      support.parts.every((part) => allowed(part.text))
    ) {
      const parts = support.parts.map((part) => ({
        ...part,
        label: part.label && allowed(part.label) ? part.label : undefined,
      }));
      items.push({ ...base(parts.map((part) => part.text)), kind: "parts", parts });
    } else if (
      !guidance &&
      !strict &&
      !progressive &&
      support.example &&
      !pair &&
      compact(support.example)
    ) {
      items.push({
        ...base([support.example]),
        kind: "sentence",
        english: support.example,
        burmese: "",
        focus,
      });
    }
    const remainingFocus = focus.filter(
      (phrase) =>
        !pair?.english.includes(phrase) &&
        !pair?.burmese.includes(phrase) &&
        !formulas.some((formula) => formula.includes(phrase)),
    );
    if (remainingFocus.length)
      items.push({ ...base(remainingFocus), kind: "focus", phrases: remainingFocus });
    const notes = (progressive ? cue.notes : support.notes)
      .filter(allowed)
      .filter(
        (note) =>
          !formulas.includes(note) &&
          !focus.includes(note) &&
          note !== pair?.english &&
          note !== pair?.burmese,
      );
    addNotes(notes);
    if (!strict && !progressive && support.check && compact(support.check))
      items.push({ ...base([support.check]), kind: "question", text: support.check });
    return items.length
      ? { title: strict ? "" : support.title, items, alreadyTimed: progressive }
      : null;
  }
  // The pilot can also use reviewed, bundled apposition diagrams. Never apply
  // these to a replacement narration which may teach something different.
  if (!isChalkPilot(lesson) || narration !== spokenStepAt(lesson, cursor).narration) return null;
  const grammar = grammarBoardCue(lesson, cursor);
  for (const formula of grammar.formulas ?? []) addFormula(formula);
  if (grammar.parts?.length)
    items.push({
      ...base(grammar.parts.map((part) => part.text)),
      kind: "parts",
      parts: grammar.parts,
    });
  if (grammar.comparison?.length)
    items.push({
      ...base(grammar.comparison.map((entry) => entry.pattern)),
      kind: "comparison",
      entries: grammar.comparison,
    });
  addNotes(grammar.notes.map((note) => note.text));
  if (grammar.check)
    items.push({ ...base([grammar.check]), kind: "question", text: grammar.check });
  return items.length ? { title: grammar.title, items, alreadyTimed: false } : null;
}
