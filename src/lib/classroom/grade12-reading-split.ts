import scripts from "@/data/classroom/grade12-unit1-reading-split-scripts.json";
import type { ReadingLesson } from "./types";

const version = "g12-u1-reading-split-v1";

export const grade12ReadingSplitLesson: ReadingLesson = {
  id: "g12-u1-reading",
  grade: 12,
  unit: 1,
  version,
  teachingRevision: version,
  review: "draft",
  title: "Good Manners",
  authoredNarration: scripts.map(({ text }) => text),
  segments: scripts.map(({ title, archiveOrder }, index) => ({
    id: `split-${index + 1}`,
    paragraph: archiveOrder,
    source: "1A · Good Manners",
    english: title,
    translation: "",
    explanation: "",
    reasoning: "",
  })),
  questions: [],
};

export const grade12ReadingSplitScriptVersion = `${version}:${version}`;

export function isGrade12ReadingSplitClip(clip: { lesson_id: string; script_version: string }) {
  return (
    clip.lesson_id === grade12ReadingSplitLesson.id &&
    clip.script_version === grade12ReadingSplitScriptVersion
  );
}

export function hasPreparedTeachingAudio(
  clip: { lesson_id: string; script_version: string },
  draft:
    | { prepared_revision?: string | null; revision?: string; narration?: unknown }
    | null
    | undefined,
) {
  return Boolean(
    draft?.prepared_revision &&
    (!isGrade12ReadingSplitClip(clip) ||
      (draft.prepared_revision === draft.revision &&
        Array.isArray(draft.narration) &&
        draft.narration.length === scripts.length)),
  );
}
