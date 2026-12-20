import type { TimedReadingCue } from "./reading-cues";
import { grade12SpokenText } from "./grade12-narration";
export const CLASSROOM_STEPS = ["english", "translation", "explanation", "reasoning"] as const;
export type ClassroomStep = (typeof CLASSROOM_STEPS)[number];
export type ReadingSegment = {
  id: string;
  paragraph: number;
  source: string;
  english: string;
  translation: string;
  explanation: string;
  reasoning: string;
  leadIn?: string;
  closing?: string;
  notes?: string[];
  focus?: string[];
};
export type ReadingLesson = {
  id: string;
  grade: 10 | 11 | 12;
  unit: number;
  section?: "vocabulary" | "grammar" | "listening" | "speaking" | "writing";
  version: string;
  title: string;
  review: "draft";
  teachingRevision?: string;
  teachingMethod?: "rule-first" | "point-first";
  segments: ReadingSegment[];
  splitAudio?: { originalVersion: string; parts: Record<number, string[]> };
  authoredNarration?: string[];
  directorApproved?: number[];
  directorTiming?: Record<number,import("./chalk-engine/director-timing").DirectorTiming>;
  chalkPages?: Record<number, import("./chalk-engine/validated").GeneratedPages>;
  readingBoards?: Record<number, TimedReadingCue[]>;
  /** Exact approved recording metadata; display/clock only until native audio loads. */
  approvedAudioDurations?: Record<number, number>;
  existingAudio?: { segmentIndex: number; lessonId: string; index: number; text: string }[];
  questions: { id: string; question: string; answer: string }[];
};
export type ClassroomProgress = {
  cursor: number;
  offset: number;
  completed: number[];
  revision: number;
};
export const emptyProgress = (): ClassroomProgress => ({
  cursor: 0,
  offset: 0,
  completed: [],
  revision: 0,
});
export function lessonClipCount(lesson: ReadingLesson) {
  if (lesson.authoredNarration) return lesson.authoredNarration.length;
  if (lesson.existingAudio) return lesson.existingAudio.length;
  return (
    lesson.segments.length * CLASSROOM_STEPS.length +
    Object.values(lesson.splitAudio?.parts ?? {}).reduce(
      (extra, parts) => extra + parts.length - 1,
      0,
    )
  );
}

export function stepAt(lesson: ReadingLesson, cursor: number) {
  if (lesson.authoredNarration) {
    const index = Math.max(0, Math.min(lesson.authoredNarration.length - 1, cursor));
    return {
      segment: lesson.segments[index],
      segmentIndex: index,
      step: "explanation" as ClassroomStep,
      stage: 2,
      text: lesson.authoredNarration[index],
      originalCursor: index,
      partIndex: 0,
      parts: undefined,
    };
  }
  if (lesson.existingAudio) {
    const originalCursor = Math.max(0, Math.min(lesson.existingAudio.length - 1, cursor));
    const audio = lesson.existingAudio[originalCursor];
    return {
      segment: lesson.segments[audio.segmentIndex],
      segmentIndex: audio.segmentIndex,
      step: "explanation" as ClassroomStep,
      stage: 2,
      text: audio.text,
      originalCursor,
      partIndex: audio.index,
      parts: undefined,
    };
  }
  let originalCursor = Math.max(0, Math.min(lessonClipCount(lesson) - 1, cursor));
  let partIndex = 0;
  for (const [original, parts] of Object.entries(lesson.splitAudio?.parts ?? {})) {
    const start = Number(original);
    if (originalCursor < start) break;
    if (originalCursor < start + parts.length) {
      partIndex = originalCursor - start;
      originalCursor = start;
      break;
    }
    originalCursor -= parts.length - 1;
  }
  const segmentIndex = Math.floor(originalCursor / CLASSROOM_STEPS.length);
  const segment = lesson.segments[segmentIndex];
  const stage = originalCursor % CLASSROOM_STEPS.length;
  const step = CLASSROOM_STEPS[stage];
  const parts = lesson.splitAudio?.parts[originalCursor];
  return {
    segment,
    segmentIndex,
    step,
    stage,
    text: segment[step],
    originalCursor,
    partIndex,
    parts,
  };
}

export function readingFinished(lesson: ReadingLesson, completed: number[]) {
  const done = new Set(completed);
  return Array.from({ length: lessonClipCount(lesson) }, (_, i) => i).every((i) => done.has(i));
}

export function segmentNarration(segment: ReadingSegment, step: ClassroomStep) {
  return [
    step === "english" ? segment.leadIn : undefined,
    segment[step],
    step === "reasoning" ? segment.closing : undefined,
  ]
    .filter(Boolean)
    .join("\n\n");
}

export function spokenStepAt(lesson: ReadingLesson, cursor: number) {
  const result = stepAt(lesson, cursor);
  const narration =
    result.parts?.[result.partIndex] ?? segmentNarration(result.segment, result.step);
  return {
    ...result,
    narration: lesson.authoredNarration || lesson.existingAudio
      ? result.text
      : lesson.grade === 12
        ? grade12SpokenText(narration)
        : narration,
  };
}
