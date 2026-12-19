import { expect, it } from "vitest";
import { chalkScene, isChalkPilot } from "./chalk-scene";
import { getMethodLesson } from "./method-lessons";
import { spokenStepAt } from "./types";
import type { Grade12BoardSupport } from "./grade12-board";
import type { ReadingCue } from "./reading-cues";

const lesson = getMethodLesson(10, 1, "grammar")!;
const narration = spokenStepAt(lesson, 5).narration;
const support: Grade12BoardSupport = {
  title: "Rule",
  notes: ["Use should to give advice."],
  focus: ["should"],
  formulas: ["Subject + should + Verb"],
  example: "You should read.",
};

it("uses the actual Grade 10 apposition diagram without changing the lesson", () => {
  expect(isChalkPilot(lesson)).toBe(true);
  const before = JSON.stringify(lesson);
  const scene = chalkScene({ lesson, cursor: 5, narration });
  expect(scene?.items.find((item) => item.kind === "parts")).toMatchObject({
    parts: expect.arrayContaining([
      expect.objectContaining({ text: "My son" }),
      expect.objectContaining({ text: "a musician" }),
    ]),
  });
  expect(JSON.stringify(lesson)).toBe(before);
  expect(chalkScene({ lesson, cursor: 5, narration: "Replacement audio" })).toBeNull();
});
it("does not substitute legacy content for Grade 12 or a different approved clip", () => {
  const scene = chalkScene({
    lesson: { ...lesson, grade: 12 },
    cursor: 0,
    narration: "You should read.",
    support,
  });
  const serialized = JSON.stringify(scene);
  expect(serialized).toContain("should");
  expect(serialized).not.toContain("Use should to give advice.");
  expect(serialized).not.toContain("Subject + should");
  expect(serialized).not.toContain("You should read.");
  expect(
    chalkScene({ lesson: { ...lesson, grade: 12 }, cursor: 0, narration: "Unrelated", support }),
  ).toBeNull();
});
it("does not reveal a writing answer in an approved guidance board", () => {
  const scene = chalkScene({
    lesson: { ...lesson, section: "writing" },
    cursor: 0,
    narration: "Plan an introduction.",
    support: {
      title: "Plan",
      notes: ["Plan an introduction."],
      focus: ["introduction"],
      formulas: [],
      example: "Final essay answer",
      guidanceOnly: true,
    },
  });
  expect(JSON.stringify(scene)).not.toContain("Final essay answer");
});
it("uses only the active progressive stage and defers to the approved timing", () => {
  const cue: ReadingCue = {
    id: "point",
    stage: "progressive",
    sentenceIds: [],
    anchor: "Second",
    title: "Second",
    notes: ["Second point"],
    focus: [],
    formulas: [],
    example: "",
    incorrect: "",
    reviewFlag: "",
  };
  const scene = chalkScene({
    lesson,
    cursor: 0,
    narration: "First point. Second point",
    support: { ...support, notes: ["First point"], focus: [], formulas: [] },
    cue,
  });
  expect(scene?.alreadyTimed).toBe(true);
  expect(JSON.stringify(scene)).toContain("Second point");
  expect(JSON.stringify(scene)).not.toContain("First point");
  expect(
    chalkScene({
      lesson,
      cursor: 0,
      narration: "First point. Second point",
      support,
      cue: { ...cue, stage: "translation" },
    }),
  ).toBeNull();
});
