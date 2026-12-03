import { expect, it } from "vitest";
import { existsSync } from "node:fs";
import { textbookUnits, textbookUnitNumbers } from "@/data/grade12/textbookUnits";
import { audioCatalog } from "@/lib/permanent-audio/catalog.server";
import { grade12ClassroomSource } from "@/data/classroom/grade12-units";
import {
  activitiesForGrade,
  getUnitLesson,
  homeworkForGrade,
  resolveClassroomLesson,
  UNIT_SKILLS,
} from "./unit-course";
import { lessonClipCount, spokenStepAt } from "./types";
import { canGenerateTeachingScript, isValidTeachingClip } from "./teaching-script";

it("binds every Grade 12 unit to its textbook, activities, audio catalog, and distinct classroom IDs", async () => {
  const catalog = await audioCatalog();
  for (const unit of textbookUnitNumbers) {
    expect(existsSync(`public/audio/grade12/unit${unit}.mp3`)).toBe(true);
    expect(homeworkForGrade(12, unit)).toHaveLength(6);
    for (const skill of UNIT_SKILLS) {
      const lesson = getUnitLesson(12, unit, skill)!;
      expect(resolveClassroomLesson("12", `g12-u${unit}-${skill}`)).toBe(lesson);
      expect(activitiesForGrade(12, unit)[skill].length).toBeGreaterThan(0);
      expect(lessonClipCount(lesson)).toBeGreaterThan(0);
      expect(lessonClipCount(lesson)).toBeLessThanOrEqual(1000);
      expect(canGenerateTeachingScript(12, unit, skill)).toBe(skill !== "grammar");
      if (skill === "grammar") {
        expect(
          lesson.existingAudio?.every((ref) =>
            catalog.some(
              (clip) =>
                clip.source === "grade12-grammar" &&
                clip.lesson_id === ref.lessonId &&
                clip.segment_order === ref.index + 1 &&
                clip.text === ref.text,
            ),
          ),
        ).toBe(true);
        continue;
      }
      expect(catalog.filter((clip) => clip.lesson_id === lesson.id)).toHaveLength(
        lessonClipCount(lesson),
      );
      for (let i = 0; i < lessonClipCount(lesson); i++) {
        const { narration } = spokenStepAt(lesson, i);
        expect(isValidTeachingClip(narration), lesson.id + " clip " + i).toBe(true);
        expect(narration.length, lesson.id + " clip " + i).toBeLessThanOrEqual(3500);
      }
    }
    expect(grade12ClassroomSource(unit, "reading").reading.map(({ en }) => en)).toEqual(
      textbookUnits[unit].reading,
    );
  }
  expect(getUnitLesson(12, 13, "reading")).toBeNull();
  expect(getUnitLesson(10, 2, "reading")).toBeNull();
});
