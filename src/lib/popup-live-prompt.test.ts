import { describe, expect, it } from "vitest";
import { compactIndexedLesson, compactPopupContext, compactScreenBlocks } from "./popup-live-prompt.server";

const heading = "C. Join the sentences using ‘not only ... but also’.";
const question = "[Exercise C · Question 1 | source Grade 12 Unit 3] They will sing. They will dance.";
describe("Live textbook context", () => {
  it("removes repeated group instructions without changing questions", () => {
    expect(compactIndexedLesson([heading, question + "\n" + heading].join("\n\n"))).toBe(heading + "\n\n" + question);
  });
  it("preserves choices and distinct details", () => {
    const source = heading + "\n\n" + question + "\na · b";
    expect(compactIndexedLesson(source)).toBe(source);
  });
  it("does not discard instructions if the group heading is absent", () => {
    expect(compactIndexedLesson(question + "\n" + heading)).toBe(question + "\n" + heading);
  });
  it("preserves reading paragraphs and formatting", () => {
    const source = "[Paragraph 1] First.\n\n[Paragraph 2] Second.";
    expect(compactIndexedLesson(source)).toBe(source);
  });
  it("retains distinct screen context", () => {
    expect(compactPopupContext("Lesson text", "Other exercise")).toEqual({ lesson: "Lesson text", section: "Other exercise" });
  });
});

describe("Live screen deduplication", () => {
  it("removes exact duplicate long blocks but retains new content and short context markers", () => {
    const passage = "This is the original textbook paragraph with all of its words.";
    expect(compactScreenBlocks(passage, passage + "\n\nQuestion 2\n\nA different question that must remain available.")).toBe("Question 2\n\nA different question that must remain available.");
  });
  it("preserves distinct wording including negation", () => {
    expect(compactScreenBlocks("The student should always agree with the statement.", "The student should never agree with the statement.")).toBe("The student should never agree with the statement.");
  });
});
