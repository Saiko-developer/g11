import type { Grade12BoardSupport } from "./grade12-board";

// The pilot only changes drafts explicitly generated for this section.
export const scriptFaithfulPilot = (unit: number | undefined, skill: string) =>
  unit === 2 && skill === "reading";

const normalize = (text: string) => text.normalize("NFC").replace(/\s+/g, " ").trim();
const myanmar = /[\u1000-\u109f\uaa60-\uaa7f\ua9e0-\ua9ff]/u;

// In phrase-by-phrase narration, English and Myanmar are interleaved without
// spaces. Reassemble each language in order, without introducing new words.
function project(text: string, burmese: boolean) {
  return normalize(text.split(/([\u1000-\u109f\uaa60-\uaa7f\ua9e0-\ua9ff]+)/u)
    .filter(part => burmese ? myanmar.test(part) || !/[A-Za-z]/.test(part) && !myanmar.test(part)
      && /^[\s၊။]+$/.test(part) : !myanmar.test(part) && /[A-Za-z]/.test(part))
    .join(" "));
}

export function openingBilingualSentence(narration: string): Grade12BoardSupport["currentSentence"] {
  const first = narration.split(/\r?\n/)[0].trim();
  if (!/^[A-Za-z]/.test(first) || !myanmar.test(first)) return undefined;
  const english = project(first, false);
  const burmese = project(first, true).replace(/\s+([၊။])/g, "$1");
  // Only auto-reconstruct clear, complete bilingual openings. Longer explanations
  // or sentence fragments are kept in their original script form instead.
  if (!/[.!?]$/.test(english) || !/။$/.test(burmese) || english.length > 1000 || burmese.length > 1000) return undefined;
  if ((english.match(/[.!?](?:\s|$)/g) ?? []).length !== 1 || (burmese.match(/။/g) ?? []).length !== 1) return undefined;
  return { english, burmese };
}

export function faithfulSentence(pair: Grade12BoardSupport["currentSentence"], narration: string) {
  if (!pair) return undefined;
  const english = normalize(pair.english), burmese = normalize(pair.burmese);
  const opening = openingBilingualSentence(narration);
  if (opening) return normalize(opening.english) === english && normalize(opening.burmese) === burmese ? pair : undefined;
  if (!/[.!?]["”’)]?$/.test(english)) return undefined;
  // A full contiguous sentence/translation is also valid when read separately.
  if (normalize(narration).includes(english) && normalize(narration).includes(burmese)) return pair;
  const first = narration.split(/\r?\n/)[0];
  // Compare the complete bilingual opening, not arbitrary subsequences.
  if (project(first, false) === english && project(first, true).replace(/\s+([၊။])/g, "$1") === burmese) return pair;
  return undefined;
}

export function prepareFaithfulBoard(support: Grade12BoardSupport, narration: string): Grade12BoardSupport {
  return { ...support, scriptFaithful: true, currentSentence: openingBilingualSentence(narration) ?? support.currentSentence };
}

export function validateFaithfulBoard(support: Grade12BoardSupport, narration: string): boolean {
  if (!support.scriptFaithful) return true;
  if ((support.currentSentence || openingBilingualSentence(narration)) && !faithfulSentence(support.currentSentence, narration)) return false;
  const source = normalize(narration);
  const quoted = (value: string) => source.includes(normalize(value));
  if (![...support.notes, ...support.focus, ...support.formulas].every(quoted)) return false;
  if (support.example || support.incorrect || support.check) return false;
  let previous = -1;
  for (const stage of support.progressiveStages ?? []) {
    const position = narration.indexOf(stage.anchor);
    if (position <= previous || narration.indexOf(stage.anchor, position + 1) !== -1) return false;
    previous = position;
  }
  const stages = support.progressiveStages ?? [];
  return stages.every((stage, i) => {
    const start = narration.indexOf(stage.anchor);
    const end = i + 1 < stages.length ? narration.indexOf(stages[i + 1].anchor) : narration.length;
    const excerpt = normalize(narration.slice(start, end));
    return !stage.example && [...stage.notes, ...stage.formulas].every(value => excerpt.includes(normalize(value)))
      && stage.focus.every(quoted);
  });
}

export const faithfulBoardRules = [
  "This is an exact-script reading whiteboard. Extract the full English sentence and full Burmese translation into currentSentence when they are explicitly spoken, including when alternating phrase by phrase. Keep every word in its original order, no missing words or added punctuation.",
  "Use only verbatim excerpts of this clip for notes and formulas, not summaries or rewritten Burmese. Omit example, incorrect and check. Do not add headings or labels to displayed notes.",
  "For progressiveStages, use unique exact anchors in spoken order, starting at the first spoken teaching point. Every stage note and formula must be a contiguous quote from the part beginning at its anchor and ending before the next anchor. Focus must be an exact phrase spoken in the clip and should highlight the original English sentence. Do not repeat earlier explanations. Use as many distinct stages as needed (2–6); omit stages for a single teaching point.",
].join(" ");
