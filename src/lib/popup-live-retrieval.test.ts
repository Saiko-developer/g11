import { describe, it, expect } from "vitest";
import { createTextbookLookup } from "./popup-live-retrieval.server";
import { popupLiveRetrievalPrompt } from "./popup-live-prompt.server";
describe("Popup on-demand textbook evidence", () => {
  const lesson = "Grade 12 English · Unit 2 · reading\n[Paragraph 1]\nFirst exact paragraph.\n\n[Paragraph 2]\nSecond exact paragraph.";
  it("does not include full lesson in setup", () => {
    const prompt = popupLiveRetrievalPrompt(12, lesson);
    expect(prompt).not.toContain("First exact paragraph.");
    expect(prompt).toContain("get_textbook_context");
  });
  it("returns exact numbered paragraph", () => {
    const result = createTextbookLookup(12, lesson, "")({ scope: "paragraph", number: 1 });
    expect(result.evidence).toContain("First exact paragraph.");
    expect(result.evidence).not.toContain("Second exact paragraph.");
  });
  it("falls back to full evidence for missing or ambiguous references", () => {
    expect(createTextbookLookup(12, lesson, "")({ scope: "question", number: 10 }).evidence).toContain("Second exact paragraph.");
  });
  it("keeps all distinct screen evidence", () => {
    expect(createTextbookLookup(12, lesson, "Extra visible instruction")({ scope: "all" }).evidence).toContain("Extra visible instruction");
  });
});

import { grade12TutorContext } from "./grade12TutorContext";
describe("Grade 12 actual indexed textbook retrieval", () => {
  it("retrieves Unit 2 Reading C9 with the matching sweet memories paragraph", () => {
    const source = grade12TutorContext("reading", 2);
    const result = createTextbookLookup(12, source, "")({ scope: "question", exercise: "C", number: 9 });
    expect(result.scope).toBe("question");
    expect(result.evidence).toContain("What can improve your mood and make you more cheerful?");
    expect(result.evidence).toContain("thinking back to pleasant incidents in the past");
    expect(result.evidence).not.toContain("What will happen to your body and mind when you practise meditation?");
    expect(result.evidence!.length).toBeLessThan(2000);
  });
  it("retains shared word banks in vocabulary exercises", () => {
    const result = createTextbookLookup(12, grade12TutorContext("vocabulary", 2), "")({ scope: "question", exercise: "C", number: 1 });
    expect(result.evidence).toContain("constant · vital · cheerful · potential · crave · achieve");
  });
  it("does not include the next heading when retrieving a numbered paragraph", () => {
    const result = createTextbookLookup(12, grade12TutorContext("reading", 2), "")({ scope: "paragraph", number: 3 });
    expect(result.evidence).not.toContain("1. Have a good relationship");
  });
});
