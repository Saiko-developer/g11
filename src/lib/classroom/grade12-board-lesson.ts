import { grade12BoardId, type Grade12BoardSupport } from "./grade12-board";
import type { Grade12Skill } from "@/data/grade12/syllabus";
import type { ReadingLesson } from "./types";

export function buildGrade12BoardLesson(
  unit: number,
  skill: Grade12Skill,
  title: string,
  version: string,
  entries: { id: string; text: string; support: Grade12BoardSupport }[],
): ReadingLesson {
  const id = grade12BoardId(unit, skill);
  return {
    id,
    grade: 12,
    unit,
    ...(skill !== "reading" && { section: skill }),
    title,
    version,
    review: "draft",
    ...(skill === "grammar" && { teachingMethod: "rule-first" }),
    ...(skill === "writing" && { teachingMethod: "point-first" }),
    segments: entries.map(({ id: clip, support, text }, index) => ({
      id: clip,
      paragraph: index + 1,
      source: support.title,
      english: support.title,
      translation: "",
      explanation: text,
      reasoning: "",
    })),
    existingAudio: entries.map(({ text }, index) => ({
      segmentIndex: index,
      lessonId: id,
      index,
      text,
    })),
    questions: [],
  };
}
