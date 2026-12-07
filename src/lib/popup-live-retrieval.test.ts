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
