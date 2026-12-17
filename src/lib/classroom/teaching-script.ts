import { forbiddenGrade12Speech } from "./grade12-narration";
import { MAX_TEACHING_SCRIPT_CHARS } from "@/lib/permanent-audio/types";

export const GENERATED_TEACHING_SKILLS = [
  "reading",
  "vocabulary",
  "listening",
  "speaking",
  "writing",
] as const;
export type GeneratedTeachingSkill = (typeof GENERATED_TEACHING_SKILLS)[number];
export const GEMINI_TEACHING_CLIP_MAX = 2000;

export function canDraftSupplementalTeachingClips(grade: number, unit: number, skill: string) {
  return (
    grade === 12 &&
    Number.isInteger(unit) &&
    unit >= 2 &&
    unit <= 12 &&
    GENERATED_TEACHING_SKILLS.some((item) => item === skill)
  );
}

export const TEACHING_SCRIPT_BATCH_SIZE = 20;
export const TEACHING_CLIP_MAX = MAX_TEACHING_SCRIPT_CHARS;

export function canGenerateTeachingScript(
  grade: number,
  unit: number,
  skill: string,
): skill is GeneratedTeachingSkill {
  return grade === 12 && unit === 1 && GENERATED_TEACHING_SKILLS.some((item) => item === skill);
}

export function isValidTeachingClip(text: string) {
  return (
    Boolean(text.trim()) && text.length <= TEACHING_CLIP_MAX && !forbiddenGrade12Speech.test(text)
  );
}

export type TeachingScriptState = {
  revision: string | null;
  awaitingSplitSave?: boolean;
  narration: string[];
  reviewed: boolean;
  prepared: boolean;
  published: boolean;
};


export type PastedTeachingKind = "passage" | "exercise" | "explanation";
export function planPastedTeachingText(raw: string, kind: PastedTeachingKind) {
  const clean = raw.replace(/\r\n?/g, "\n")
    .replace(/^\s*\*{0,2}Check Answer\s*Reveal answer\*{0,2}\s*$/gim, "")
    .replace(/^\s*\*{0,2}(?:Check Answer|Reveal answer)\*{0,2}\s*$/gim, "")
    .replace(/^\s*#{1,6}\s+/gm, "")
    .replace(/\\_/g, "_").trim();
  if (!clean) return [];
  if (kind === "exercise") {
    const matches = [...clean.matchAll(/^\s*(\d+)[.)]\s+/gm)];
    if (!matches.length) return [{ text: clean, clips: 1, intro: false }];
    const heading = clean.slice(0, matches[0].index).trim();
    return [
      ...(heading ? [{ text: heading, clips: 1, intro: true }] : []),
      ...matches.map((match, i) => ({
        text: clean.slice(match.index, matches[i + 1]?.index ?? clean.length).trim(),
        clips: 1, intro: false,
      })),
    ];
  }
  if (kind === "passage") {
    return Array.from(new Intl.Segmenter("en", { granularity: "sentence" }).segment(clean),
      ({ segment }) => ({ text: segment.trim(), clips: 2, intro: false })).filter(item => item.text);
  }
  return [{ text: clean, clips: 1, intro: false }];
}

/** Approximate spoken length only; actual MP3 duration remains authoritative.
 * Use complete sentences, never cut a word or reorder translation/grammar stages.
 */
export function splitWhiteboardFriendlyClip(text: string): string[] {
  const clean = text.trim();
  if (!clean) return [];
  // Segmenter-based word counts work for Burmese as well as English.
  const words = new Intl.Segmenter("my", { granularity: "word" });
  const weight = (value: string) => Array.from(words.segment(value)).filter(part => part.isWordLike).length;
  const result: string[] = [];
  // Use original slices to preserve punctuation, whitespace and exact source order.
  let start = 0, pendingEnd = 0, count = 0, points = 0;
  const boundaries = [...clean.matchAll(/။|[!?](?=\s|$)|\.(?=\s|$)/gu)].map(m => m.index + m[0].length);
  if (boundaries.at(-1) !== clean.length) boundaries.push(clean.length);
  for (const end of boundaries) {
    const part = clean.slice(pendingEnd, end);
    const n = weight(part);
    if (pendingEnd > start && (count + n > 65 || points >= 3 || end - start > 360)) {
      result.push(clean.slice(start, pendingEnd).trim());
      start = pendingEnd; count = 0; points = 0;
    }
    count += n; points++; pendingEnd = end;
  }
  if (start < clean.length) result.push(clean.slice(start).trim());
  return result.filter(Boolean);
}
