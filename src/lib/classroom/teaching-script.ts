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

export const TEACHING_MODEL_CHOICES = ["qwen","openrouter","kilo","hydrogen","flash38","flash35"] as const;
export type TeachingModelChoice = typeof TEACHING_MODEL_CHOICES[number];
export const SMART_CLIP_GUIDANCE = "Keep each new narration clip focused on one teaching point, approximately 15 to 30 seconds of natural speech. Use short complete sentences and split at natural teaching transitions. Never truncate content or mix translation and grammar stages. Preserve exact English and Burmese phrase pairs.";
/** Conservative duration proxy: Burmese syllables are not whitespace-separated. */
export function estimatedTeachingSeconds(text:string) {
 const my = [...text.matchAll(/\p{Script=Myanmar}/gu)].length;
 const english = (text.match(/[A-Za-z0-9]+(?:['’][A-Za-z]+)?/g)??[]).length;
 return my/12 + english/2.3;
}
/** Split only at complete sentences. Keep unbreakable passages intact for review. */
export function smartTeachingParts(text:string,target=30):string[] {
 const source=text.trim();if(!source)return [];
 const sentences=Array.from(new Intl.Segmenter("my",{granularity:"sentence"}).segment(source),s=>s.segment.trim()).filter(Boolean);
 const result:string[]=[];let current="";
 for(const sentence of sentences){
  const next=current?current+" "+sentence:sentence;
  if(current&&estimatedTeachingSeconds(next)>target){result.push(current);current=sentence;}else current=next;
 }
 if(current)result.push(current);
 return result;
}
