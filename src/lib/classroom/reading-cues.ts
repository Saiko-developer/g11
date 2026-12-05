import { grade12Unit1Lessons } from "@/data/classroom/grade12-unit1";
import type { ReadingSegment } from "./types";

export type ReadingCue = {
  id: string;
  stage: string;
  sentenceIds: string[];
  anchor: string;
  title: string;
  notes: string[];
  focus: string[];
  formulas: string[];
  example: string;
  incorrect: string;
  reviewFlag: string;
};
export type TimedReadingCue = ReadingCue & { startSeconds: number | null };
export type ReadingTiming = {
  versionId: string;
  cueVersion: string;
  duration: number;
  cues: ReadingCue[];
  draft: (number | null)[] | null;
  approved: (number | null)[] | null;
};

export function readingCueSentences(cue: ReadingCue): ReadingSegment[] {
  const segments = grade12Unit1Lessons.reading.segments;
  return cue.sentenceIds.flatMap((id) => segments.find((segment) => segment.id === id) ?? []);
}

export function activeReadingCue(cues: TimedReadingCue[] | undefined, seconds: number) {
  if (!cues) return;
  for (let index = cues.length - 1; index >= 0; index--) {
    const cue = cues[index];
    if (cue.startSeconds !== null && cue.startSeconds <= seconds) return cue;
  }
}

export function validReadingTimes(
  times: (number | null)[],
  count: number,
  duration: number,
  complete: boolean,
) {
  if (
    !count ||
    times.length !== count ||
    times[0] !== 0 ||
    !Number.isFinite(duration) ||
    duration <= 0
  )
    return false;
  let previous = -1;
  for (const time of times) {
    if (time === null && !complete) continue;
    if (time === null || !Number.isFinite(time) || time <= previous || time >= duration)
      return false;
    previous = time;
  }
  return true;
}
