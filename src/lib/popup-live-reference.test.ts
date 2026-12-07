import { describe, it, expect } from "vitest";
import { detectReference } from "./popup-live-reference";
describe("explicit spoken textbook references", () => {
  it("Exercise C No.9 ကို ရှင်းပြပါ", () => expect(detectReference("Exercise C No.9 ကို ရှင်းပြပါ")).toEqual({"scope":"question","exercise":"C","number":9}));
  it("Exercise C ရဲ့ နံပါတ် ၉ ကို ရှင်းပြပါ", () => expect(detectReference("Exercise C ရဲ့ နံပါတ် ၉ ကို ရှင်းပြပါ")).toEqual({"scope":"question","exercise":"C","number":9}));
  it("Exercise C question 10", () => expect(detectReference("Exercise C question 10")).toEqual({"scope":"question","exercise":"C","number":10}));
  it("Exercise C 9 and Exercise C 10", () => expect(detectReference("Exercise C 9 and Exercise C 10")).toEqual(null));
  it("Explain whole Exercise C 9", () => expect(detectReference("Explain whole Exercise C 9")).toEqual(null));
  it("Present perfect tense", () => expect(detectReference("Present perfect tense")).toEqual(null));
});
