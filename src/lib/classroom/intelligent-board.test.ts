import { describe, expect, it } from "vitest";
import { intelligentBoard, boardTextParts } from "./intelligent-board";
import { narration, support } from "./script-faithful-board.fixture";
import type { ReadingCue } from "./reading-cues";

const cue = (index: number): ReadingCue => ({
  ...support.progressiveStages![index],
  id: "stage:" + index,
  stage: "progressive",
  sentenceIds: [],
  example: "",
  incorrect: "",
  reviewFlag: "",
});

describe("intelligent approved board presentation", () => {
  it("keeps the full bilingual sentence and exact source for existing approved boards", () => {
    const legacy = { ...support, scriptFaithful: undefined };
    const before = JSON.stringify(legacy);
    const board = intelligentBoard(narration, legacy);
    expect(board.pair).toEqual(support.currentSentence);
    expect(board.excerpt).toBe(narration.split("\n")[1]);
    expect(JSON.stringify(legacy)).toBe(before);
  });
  it("uses only the active timed source span and does not reveal the next point", () => {
    const pattern = intelligentBoard(narration, support, cue(1));
    const pronoun = intelligentBoard(narration, support, cue(2));
    expect(pattern.pair).toEqual(pronoun.pair);
    expect(pattern.excerpt).toContain("Adjective Preposition Pattern");
    expect(pattern.excerpt).not.toContain("Demonstrative Pronoun");
    expect(pronoun.excerpt).toContain("other people’s answers");
    expect(pronoun.excerpt).not.toContain("Adjective Preposition Pattern");
    expect(intelligentBoard(narration, support, cue(0)).excerpt).toBe("");
  });
  it("never uses invalid timing anchors or invented notes", () => {
    const source = "Teach this. Keep every word.";
    const result = intelligentBoard(source, { ...support, notes: ["Invented note"] }, cue(1));
    expect(result.excerpt).toBe(source);
    expect(result.active).toBe(false);
    expect(result.pair).toBeUndefined();
  });
  it("preserves every character of explicit formulas and source phrases", () => {
    const source = "Use Subject + V1 → answer.  မူရင်းစာ။";
    const parts = boardTextParts(source, ["Subject + V1 → answer", "V1"]);
    expect(parts.map((p) => p.text).join("")).toBe(source);
    expect(parts.find((p) => p.formula)?.text).toBe("Subject + V1 → answer");
  });
});

import { prepareIntelligentStages } from "./intelligent-board";
it("prepares deterministic exact stage drafts without timing or mutating the saved script", () => {
  const stages = prepareIntelligentStages(narration)!;
  expect(stages).toHaveLength(2);
  expect(
    stages.every((stage) => narration.includes(stage.anchor) && narration.includes(stage.notes[0])),
  ).toBe(true);
  expect(prepareIntelligentStages("Same line\nSame line")).toBeUndefined();
  expect(prepareIntelligentStages("Single point")).toBeUndefined();
});
