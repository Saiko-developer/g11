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
