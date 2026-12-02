import { expect, it } from "vitest";
import { examSectionInstructions, grammarTopic, sectionThreeItem } from "./examGrammarTopics";
import { questionBody } from "./examPrint";
import type { ExamSection } from "./mockExam";

it.each([
  ["Use 'must'", "It is necessary to be polite.", "Modal verbs"],
  ["Join using 'who'", "", "Relative clauses"],
  ["Use 'should'", "", "Modal verbs"],
  ["Join using 'where'", "", "Relative clauses"],
  ["Use 'can'", "", "Modal verbs"],
  ["Join using 'whose'", "", "Relative clauses"],
  ["Rewrite using 'if'", "", "Conditionals"],
  ["Join using 'because'", "", "Clauses of reason"],
  ["Rewrite using 'We'", "Manners are acquired at home.", "Active voice"],
  ["Join using 'which'", "", "Relative clauses"],
  ["Passive voice without agents", "", "Passive voice"],
  ["Use neither…nor", "", "Correlative conjunctions"],
  ["Reported speech", "", "Reported speech"],
])("%s displays %s as a grammar topic", (instruction, sentence, topic) => {
  expect(grammarTopic(instruction, sentence)).toBe(topic);
});

it("keeps questions, model answers and target underlines while removing inline legacy hints", () => {
  const item = {
    number: 1,
    sentence:
      "1. The man (a scientist) gave us advice. He knows the answer. **[Join using 'who']**",
    instruction: "Combine the sentences.",
    underline: "The man",
    answer: "The man who knows the answer gave us advice.",
  };
  const normalized = sectionThreeItem(item);
  expect(normalized).toEqual({
    ...item,
    sentence: "The man (a scientist) gave us advice. He knows the answer.",
    instruction: "Relative clauses",
  });
  expect(sectionThreeItem(normalized)).toEqual(normalized);
});

it("prints only the topic for old Section III questions and omits unknown hint text", () => {
  const section: ExamSection = {
    id: "III",
    title: "Sentence transformation",
    type: "transformation",
    marks: 2,
    instructions: "Remember the target words.",
    items: [
      {
        number: 1,
        sentence: "1. Be polite.",
        instruction: "Use 'must'",
        answer: "You must be polite.",
      },
      {
        number: 2,
        sentence: "Keep the peace (as a team).",
        instruction: "Start with the teacher",
        answer: "The teacher keeps the peace.",
      },
    ],
  };
  const html = questionBody(section);
  expect(html).toContain("1. Be polite. <strong>(Modal verbs)</strong>");
  expect(html).toContain("Keep the peace (as a team). <strong>(Sentence transformation)</strong>");
  expect(html).not.toMatch(/1\. 1\.|Use 'must'|Start with|You must be polite/);
  expect(examSectionInstructions(section)).toBe("Rewrite each item using the grammar topic shown.");
});
