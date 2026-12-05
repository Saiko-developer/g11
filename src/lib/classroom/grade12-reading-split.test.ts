import { createHash } from "node:crypto";
import { expect, it } from "vitest";
import sheets from "@/data/classroom/grade12-unit1-reading-board-notes.json";
import scripts from "@/data/classroom/grade12-unit1-reading-split-scripts.json";
import { grade12Unit1Lessons } from "@/data/classroom/grade12-unit1";
import { audioCatalog } from "@/lib/permanent-audio/catalog.server";
import {
  grade12ReadingSplitLesson,
  hasPreparedTeachingAudio,
  isGrade12ReadingSplitClip,
} from "./grade12-reading-split";
import { orderedClips } from "./grade12-review.server";
import { isValidTeachingClip } from "./teaching-script";
import { lessonClipCount, spokenStepAt } from "./types";

it("keeps all 24 draft script pieces in order with distinct audio IDs and exactly preserves each archive narration", async () => {
  const lesson = grade12ReadingSplitLesson;
  expect(lessonClipCount(lesson)).toBe(24);
  for (const sheet of sheets) {
    const narration = scripts
      .filter((clip) => clip.archiveOrder === sheet.archiveOrder)
      .map(({ text }) => text)
      .join("");
    expect(createHash("sha256").update(narration).digest("hex")).toBe(sheet.narrationHash);
  }
  const originalClips = await orderedClips(grade12Unit1Lessons.reading);
  const splitClips = await orderedClips(lesson);
  expect(originalClips).toHaveLength(lessonClipCount(grade12Unit1Lessons.reading));
  expect(splitClips).toHaveLength(24);
  expect(splitClips.every(isGrade12ReadingSplitClip)).toBe(true);
  expect(originalClips.some(isGrade12ReadingSplitClip)).toBe(false);
  expect(new Set((await audioCatalog()).map(({ id }) => id)).size).toBe(
    (await audioCatalog()).length,
  );
  expect(splitClips.map(({ text }) => text)).toEqual(
    scripts.map(({ text }, index) => {
      expect(isValidTeachingClip(text)).toBe(true);
      expect(spokenStepAt(lesson, index).narration).toBe(text);
      return text;
    }),
  );
  const first = splitClips[0];
  expect(
    hasPreparedTeachingAudio(first, {
      prepared_revision: "old",
      revision: "old",
      narration: originalClips,
    }),
  ).toBe(false);
  expect(
    hasPreparedTeachingAudio(first, {
      prepared_revision: "old",
      revision: "next",
      narration: scripts,
    }),
  ).toBe(false);
  expect(
    hasPreparedTeachingAudio(first, {
      prepared_revision: "next",
      revision: "next",
      narration: scripts,
    }),
  ).toBe(true);
});
