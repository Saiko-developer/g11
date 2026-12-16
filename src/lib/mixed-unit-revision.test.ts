import { expect, it } from "vitest";
import { selectMixedExamSection } from "./mixed-unit-revision";

it("keeps a generated mixed set out of a subset of its source units", () => {
  const items = Array.from({ length: 10 }, (_, position) => ({
    id: "generated-mixed:" + position,
    category: "vocabulary",
    text: "Test fixture " + position,
    answer: "fixture",
    instruction: "Complete the sentence.",
    topic: "Vocabulary",
    source: "Isolated test",
  }));
  const drafts = [{
    id: "today-exam:v1:mixed-revision:12:10-11:I",
    data: { unit: 10, units: [10, 11], section: "I", items },
    updatedAt: 10,
  }];

  expect(selectMixedExamSection([10], "I", drafts).map(question => question.item.id))
    .not.toContain(items[0].id);
  expect(selectMixedExamSection([10, 11], "I", drafts).map(question => question.item.id))
    .toEqual(items.map(item => item.id));
});
