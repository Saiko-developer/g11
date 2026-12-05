import { expect, it } from "vitest";
import core from "@/data/grade12/unit1-core.json";
import { unit1Grammar } from "@/data/grade12/unit1-grammar";
import { grade12Unit1Lessons } from "@/data/classroom/grade12-unit1";
import { audioCatalog } from "@/lib/permanent-audio/catalog.server";
import { isGrade12ReadingSplitClip } from "./grade12-reading-split";
import { forbiddenGrade12Speech } from "./grade12-narration";
import {
  activitiesForGrade,
  getUnitLesson,
  resolveClassroomLesson,
  UNIT_SKILLS,
} from "./unit-course";
import { lessonClipCount, spokenStepAt } from "./types";
import { onDemandReadingPilot } from "./pilot";
import { sanitizeForSpeech } from "@/lib/sanitizeSpeech";
import { chunkScript } from "@/lib/grammarSpeechChunks";

it("covers the complete textbook reading sentence by sentence before the review exercises", () => {
  const exact = core.paragraphs.map((paragraph) => paragraph.replace(/\*\*/g, ""));
  const lesson = grade12Unit1Lessons.reading;
  expect(
    exact.map((_, index) =>
      lesson.segments
        .filter((segment) => segment.paragraph === index + 1 && /^p\d+s\d+$/.test(segment.id))
        .map((segment) => segment.english)
        .join(" "),
    ),
  ).toEqual(exact);
  expect(lesson.segments.filter((segment) => /^review/.test(segment.id))).toHaveLength(3);
  expect(activitiesForGrade(12).reading).toHaveLength(10);
});

it("registers every new clip once, preserves its order and validates all spoken characters", async () => {
  const catalog = await audioCatalog();
  const counts = [136, 44, 3, 16, 16, 16];
  for (const [index, skill] of UNIT_SKILLS.entries()) {
    const lesson = getUnitLesson(12, 1, skill)!;
    expect(resolveClassroomLesson(12, lesson.id)).toBe(lesson);
    expect(getUnitLesson(12, 2, skill)).toBeNull();
    expect(lesson.review).toBe("draft");
    expect(onDemandReadingPilot(lesson)).toBe(false);
    expect(lessonClipCount(lesson)).toBe(counts[index]);
    if (skill === "grammar") {
      expect(catalog.filter((clip) => clip.lesson_id === lesson.id)).toEqual([]);
      expect(lesson.existingAudio?.map((ref) => ref.text)).toEqual(
        unit1Grammar.sections.flatMap((section) =>
          chunkScript(sanitizeForSpeech(section.oral.scriptMy)),
        ),
      );
      for (const ref of lesson.existingAudio ?? [])
        expect(
          catalog.some(
            (clip) =>
              clip.lesson_id === ref.lessonId &&
              clip.segment_order === ref.index + 1 &&
              clip.text === ref.text,
          ),
        ).toBe(true);
      continue;
    }
    const clips = catalog.filter((clip) => clip.lesson_id === lesson.id && !isGrade12ReadingSplitClip(clip));
    expect(clips).toHaveLength(counts[index]);
    expect(new Set(clips.map((clip) => clip.id)).size).toBe(counts[index]);
    for (const [cursor, clip] of clips.entries()) {
      expect(clip.segment_order).toBe(cursor + 1);
      expect(clip.text).toBe(spokenStepAt(lesson, cursor).narration);
      expect(clip.text).not.toMatch(forbiddenGrade12Speech);
      expect(clip.text.length).toBeLessThan(680);
    }
  }
});
