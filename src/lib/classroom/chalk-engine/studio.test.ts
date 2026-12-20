import { describe, it, expect } from "vitest";
import {
  applyStudioResponse,
  deleteObject,
  moveObject,
  resizeObject,
  suggestStudioTiming,
  studioWarnings,
} from "./studio";
import type { DirectorDraft } from "./lesson-director";
import { timingIssues } from "./director-timing";
const draft: DirectorDraft = {
  narration: "First we read. Then explain the grammar. Now recap.",
  pages: [
    {
      title: "Grammar",
      anchor: "",
      elements: [
        { type: "text", id: "source", cue: "", x: 50, y: 85, text: "can be", size: "md" },
        {
          type: "highlight",
          id: "mark",
          cue: "explain the grammar",
          target: "source",
          style: "underline",
        },
        { type: "text", id: "summary", cue: "Now recap", x: 50, y: 300, text: "Modal + base verb" },
      ],
    },
  ],
};
describe("Studio draft operations", () => {
  it("allows only selected-object changes and rejects additional content or IDs", () => {
    const replacement = { ...draft.pages[0].elements[0], color: "green" };
    const result = applyStudioResponse(draft, { element: replacement }, { page: 0, id: "source" });
    expect(result.narration).toBe(draft.narration);
    expect(result.pages[0].elements[0]).toEqual(replacement);
    expect(result.pages[0].elements.slice(1)).toEqual(draft.pages[0].elements.slice(1));
    expect(() =>
      applyStudioResponse(
        draft,
        { element: replacement, narration: "changed" },
        { page: 0, id: "source" },
      ),
    ).toThrow();
    expect(() =>
      applyStudioResponse(
        draft,
        { element: { ...replacement, id: "new" } },
        { page: 0, id: "source" },
      ),
    ).toThrow();
    expect(() =>
      applyStudioResponse(draft, { pages: draft.pages, narration: "changed" }),
    ).toThrow();
  });
  it("moves and resizes without mutating the original and removes dependent highlights", () => {
    expect(moveObject(draft.pages[0].elements[0], 10, 10)).toMatchObject({ x: 60, y: 95 });
    expect(resizeObject(draft.pages[0].elements[0], 1.1)).toMatchObject({ size: "lg" });
    expect(draft.pages[0].elements[0]).toMatchObject({ x: 50, y: 85, size: "md" });
    expect(deleteObject(draft.pages[0].elements, "source").map((e) => e.id)).toEqual(["summary"]);
  });
  it("estimates timing from quiet bins, keeps reviewed marks and rejects contradictory suggestions", () => {
    const timed = {
      ...draft,
      timing: { duration: 40, marks: [{ anchor: "explain the grammar", startSeconds: 18 }] },
    };
    const result = suggestStudioTiming(timed, 40, Array(160).fill(0.02))!;
    expect(result.marks[0]).toEqual({ anchor: "explain the grammar", startSeconds: 18 });
    expect(timingIssues(result, draft.pages, draft.narration, 40)).toEqual([]);
    expect(suggestStudioTiming(draft, 40, Array(160).fill(0.9))).toBeUndefined();
  });
  it("warns about overlapping text and unreviewed audio", () => {
    const overlap = {
      ...draft,
      pages: [
        {
          ...draft.pages[0],
          elements: [
            ...draft.pages[0].elements,
            {
              type: "text" as const,
              id: "overlap",
              cue: "Now recap",
              x: 50,
              y: 300,
              text: "Another label",
            },
          ],
        },
      ],
    };
    expect(studioWarnings(overlap)).toContain("Page 1: possible overlapping text");
    expect(studioWarnings(overlap)).toContain("Audio cues are estimated; listen and review.");
  });
});
