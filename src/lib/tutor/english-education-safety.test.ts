import { describe, expect, it } from "vitest";
import { ENGLISH_EDUCATION_SAFETY, withEnglishEducationSafety } from "./english-education-safety";
describe("shared English education safety", () => {
  it("retains existing teaching instructions and appends the shared policy", () => {
    expect(withEnglishEducationSafety("Existing teaching policy")).toBe("Existing teaching policy\n\n" + ENGLISH_EDUCATION_SAFETY);
  });
  it("covers both response languages and all output surfaces", () => {
    expect(ENGLISH_EDUCATION_SAFETY).toContain("Burmese or English");
    expect(ENGLISH_EDUCATION_SAFETY).toContain("whiteboards and fallback/recovery generation");
  });
});
