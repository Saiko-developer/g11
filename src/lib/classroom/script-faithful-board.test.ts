import { describe, expect, it } from "vitest";
import { faithfulSentence, prepareFaithfulBoard, scriptFaithfulPilot, validateFaithfulBoard } from "./script-faithful-board";

import { narration, support } from "./script-faithful-board.fixture";
describe("script-faithful reading", () => {
  it("reassembles the full bilingual sentence from the real interleaved script", () => {
    expect(faithfulSentence(support.currentSentence, narration)).toEqual(support.currentSentence);
    expect(validateFaithfulBoard(support, narration)).toBe(true);
  });
  it("rejects missing words, new explanations and out-of-order stage notes", () => {
    expect(validateFaithfulBoard({...support, currentSentence: {...support.currentSentence!, english: "Your answer may be different."}}, narration)).toBe(false);
    expect(validateFaithfulBoard({...support, notes: ["A new explanation"]}, narration)).toBe(false);
    const stages = support.progressiveStages!;
    expect(validateFaithfulBoard({...support, progressiveStages: [stages[1], stages[0], stages[2]]}, narration)).toBe(false);
    expect(validateFaithfulBoard({...support, progressiveStages: [{...stages[0], notes: ["Demonstrative Pronoun those"]}, stages[1], stages[2]]}, narration)).toBe(false);
  });
  it("restores the opening even when the AI omits the bilingual sentence", () => {
    expect(prepareFaithfulBoard({...support, currentSentence: undefined}, narration).currentSentence).toEqual(support.currentSentence);
  });
  it("allows a fully spoken sentence and translation on separate lines", () => {
    const separate = "Happiness is different for everyone.\nပျော်ရွှင်မှုဟာ လူတိုင်းအတွက် ကွဲပြားပါတယ်။";
    expect(faithfulSentence({english: "Happiness is different for everyone.", burmese: "ပျော်ရွှင်မှုဟာ လူတိုင်းအတွက် ကွဲပြားပါတယ်။"}, separate)).toBeDefined();
  });
  it("leaves other grade 12 units and older boards unchanged", () => {
    expect(scriptFaithfulPilot(2, "reading")).toBe(true);
    expect(scriptFaithfulPilot(3, "reading")).toBe(false);
    expect(validateFaithfulBoard({...support, scriptFaithful: undefined, notes: ["legacy"]}, narration)).toBe(true);
  });
});
