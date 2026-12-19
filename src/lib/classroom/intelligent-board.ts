import type { Grade12BoardSupport } from "./grade12-board";
import type { ReadingCue } from "./reading-cues";
import { faithfulSentence, openingBilingualSentence } from "./script-faithful-board";

/** Presentation only: never mutate approved support, audio or cue timings. */
export function intelligentBoard(
  narration: string,
  support: Grade12BoardSupport,
  cue?: ReadingCue,
) {
  const opening = openingBilingualSentence(narration);
  const pair = opening ?? faithfulSentence(support.currentSentence, narration);
  const stages = support.progressiveStages ?? [];
  const positions = stages.map((stage) => narration.indexOf(stage.anchor));
  const validAnchors = positions.every(
    (position, i) =>
      position >= 0 &&
      (i === 0 || position > positions[i - 1]) &&
      narration.indexOf(stages[i].anchor, position + 1) === -1,
  );
  const active =
    cue?.stage === "progressive" && validAnchors
      ? stages.findIndex((stage) => stage.anchor === cue.anchor)
      : -1;
  // Use the source span, not a generated paraphrase or estimated audio time.
  const start = active > 0 ? positions[active] : 0;
  const end = active >= 0 ? (positions[active + 1] ?? narration.length) : narration.length;
  const openingEnd = opening
    ? narration.includes("\n")
      ? narration.indexOf("\n")
      : narration.length
    : -1;
  const contentStart = openingEnd >= 0 ? Math.max(start, openingEnd + 1) : start;
  const excerpt = narration.slice(Math.min(contentStart, end), end).trim();
  const focus = active >= 0 ? stages[active].focus : support.focus;
  const formulas = active >= 0 ? stages[active].formulas : support.formulas;
  // Only highlight exact phrases; formulas not actually spoken are never added.
  const spokenTerms = [...excerpt.matchAll(/[A-Za-z][A-Za-z0-9’'()+→↔/ -]*/gu)]
    .map((match) => match[0].trim())
    .filter((term) => term.length >= 3 && term.length <= 120);
  const references = [
    ...excerpt.matchAll(
      /([A-Za-z][A-Za-z’' ]*?)\s*နေရာမှာ\s*([A-Za-z][A-Za-z’' ]*?)\s*ကို ကိုယ်စားပြု/gu,
    ),
  ].flatMap((match) => [match[1].trim(), match[2].trim()]);
  const phrases = [
    ...new Set([
      ...focus,
      ...formulas,
      ...references,
      ...spokenTerms.filter((term) => !focus.some((phrase) => term.includes(phrase))),
    ]),
  ].filter(Boolean);
  return { pair, excerpt, phrases, active: active >= 0 };
}

/** Preserve every character, including punctuation and whitespace. */
export function boardTextParts(text: string, phrases: string[]) {
  const ordered = [...new Set(phrases.filter(Boolean))].sort((a, b) => b.length - a.length);
  const parts: { text: string; focus: boolean; formula: boolean }[] = [];
  let cursor = 0;
  while (cursor < text.length) {
    const match = ordered
      .map((phrase) => ({ phrase, index: text.indexOf(phrase, cursor) }))
      .filter((item) => item.index >= 0)
      .sort((a, b) => a.index - b.index || b.phrase.length - a.phrase.length)[0];
    if (!match) {
      parts.push({ text: text.slice(cursor), focus: false, formula: false });
      break;
    }
    if (match.index > cursor)
      parts.push({ text: text.slice(cursor, match.index), focus: false, formula: false });
    parts.push({ text: match.phrase, focus: true, formula: /\s(?:\+|→|↔)\s/u.test(match.phrase) });
    cursor = match.index + match.phrase.length;
  }
  return parts;
}

/** A free, conservative draft: boundaries come from the saved script, not estimated time. */
export function prepareIntelligentStages(
  narration: string,
): Grade12BoardSupport["progressiveStages"] {
  const lines = narration
    .split(/\r?\n/u)
    .map((line) => line.trim())
    .filter(Boolean);
  if (lines.length < 2 || lines.length > 6) return undefined;
  const stages = lines.map((line) => {
    const anchor = line.slice(0, 100).trim();
    return { anchor, title: anchor, notes: [line.slice(0, 220).trim()], focus: [], formulas: [] };
  });
  let previous = -1;
  for (const stage of stages) {
    const position = narration.indexOf(stage.anchor);
    if (position <= previous || narration.indexOf(stage.anchor, position + 1) >= 0)
      return undefined;
    previous = position;
  }
  return stages;
}
