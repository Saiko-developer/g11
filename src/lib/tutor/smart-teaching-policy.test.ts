import { describe, expect, it } from "vitest";
import { SMART_TEACHING_POLICY } from "./smart-teaching-policy";
import { generalLiveTutorPrompt, popupLiveRetrievalPrompt } from "../popup-live-prompt.server";
import { POPUP_TEACHING_POLICY } from "../popup-tutor.server";
describe("shared smart teaching policy", () => {
  it("includes the same policy exactly once in each prompt family", () => {
    for (const prompt of [generalLiveTutorPrompt(), popupLiveRetrievalPrompt(12, "Grade 12 English · Unit 2"), POPUP_TEACHING_POLICY]) {
      expect(prompt.split(SMART_TEACHING_POLICY)).toHaveLength(2);
    }
  });
  it("protects depth and adaptive teaching requirements", () => {
    for (const phrase of ["incomplete questions", "Never cut necessary depth", "immediate natural Burmese meaning", "personal-response", "coach rather than compose", "auxiliary-subject inversion"]) expect(SMART_TEACHING_POLICY).toContain(phrase);
  });
});
