import { describe, expect, it } from "vitest";
import notes from "@/data/classroom/grade12-board-notes.json";
import { grade12Skills, grade12Units } from "@/data/grade12/syllabus";
import {
  boardSupportSchema,
  grade12BoardId,
  parseGrade12BoardId,
  classroomBoardVersion,
} from "./grade12-board";
import { buildGrade12BoardLesson } from "./grade12-board-lesson";
import { lessonClipCount, spokenStepAt } from "./types";

describe("Grade 12 whiteboard support", () => {
  const scopes = grade12Units.flatMap(({ number: unit }) =>
    grade12Skills.map((skill) => [unit, skill] as const),
  );
  it("maps all 72 sections through the same classroom address", () => {
    expect(scopes).toHaveLength(72);
    expect(new Set(scopes.map(([unit, skill]) => grade12BoardId(unit, skill))).size).toBe(72);
    for (const [unit, skill] of scopes)
      expect(parseGrade12BoardId(grade12BoardId(unit, skill))).toEqual({ unit, skill });
    expect(parseGrade12BoardId("g12-u13-reading-board")).toBeNull();
    expect(parseGrade12BoardId("g11-u1-reading-board")).toBeNull();
  });

  it("validates the 118 checked-in support records and their narration fingerprints", () => {
    expect(Object.entries(notes)).toHaveLength(118);
    for (const [key, note] of Object.entries(notes)) {
      expect(key).toMatch(/:[a-f0-9]{64}$/);
      expect(boardSupportSchema.safeParse(note).success, key).toBe(true);
      if ("parts" in note) expect(note.parts.map((part) => part.text).join("")).toBe(note.example);
    }
  });

  it("maps visual support independently from the spoken script and progress version", () => {
    const support = { title: "Key sentence", notes: ["Concise point"], focus: [], formulas: [] };
    const makeLesson = (note: string) =>
      buildGrade12BoardLesson(8, "grammar", "Lesson", "recording-revision", [
        { id: "saved-clip", text: "Exact narration", support: { ...support, notes: [note] } },
        { id: "supplemental-clip", text: "Next exact narration", support },
      ]);
    const original = makeLesson("Concise point");
    const edited = makeLesson("Edited visual note");
    expect(lessonClipCount(edited)).toBe(2);
    expect(spokenStepAt(edited, 0).narration).toBe("Exact narration");
    expect(spokenStepAt(edited, 1).narration).toBe("Next exact narration");
    expect(classroomBoardVersion(edited)).toEqual(classroomBoardVersion(original));
    expect(classroomBoardVersion({ id: "g10-u1-reading", version: "v1" })).toEqual({});
  });
});
