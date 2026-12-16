import {describe,it,expect} from "vitest";import {parseMultipleChoice,questionCategory} from "./student-ui";describe("student practice UI",()=>{it("parses printed choices only when all labels are present",()=>{expect(parseMultipleChoice("She is ___ (A) bored (B) pleased (C) scared")?.options.map(o=>o.value)).toEqual(["bored","pleased","scared"]);expect(parseMultipleChoice("Incomplete (A) one (C) three")).toBeNull();});it("distinguishes Roman sections",()=>{expect(questionCategory("VII (B)")).toBe("VII");expect(questionCategory("IV (A)")).toBe("IV-A");expect(questionCategory("VI")).toBe("VI");});});
it("maps both canonical Grade 12 section spellings and observed scanning variants", () => {
  expect(["IV-B", "IV (B)", "TV (B)", "VIII", "VIEL."].map(questionCategory))
    .toEqual(["IV-B", "IV-B", "IV-B", "VIII", "VIII"]);
});
