import type { MockExamPaper } from "./mockExam";
import { parseExamGrade } from "./examBlueprint";

export const EXAM_PAPERS_PAGE_SIZE = 10;

export function isExamPaperId(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i.test(value)
  );
}

export function savedExamLink(paper: {
  id: string;
  unit: number;
  grade?: unknown;
  configKey?: string | null;
}) {
  const [keyGrade, units, sections, count] = (paper.configKey ?? "").split("|");
  return {
    to: "/mock-exam/$unit" as const,
    params: { unit: String(paper.unit) },
    search: {
      paperId: paper.id,
      grade:
        parseExamGrade(paper.grade) ?? parseExamGrade(keyGrade.match(/^g(10|11|12)-v\d+$/)?.[1]),
      units: units || undefined,
      sections: sections || undefined,
      count: count === "5" ? 5 : count === "10" ? 10 : undefined,
    },
  };
}

const protectedFields = new Set([
  "answer",
  "answerkey",
  "answers",
  "sampleanswers",
  "sourceevidence",
  "explanation",
  "explanations",
]);
export function examQuestions(paper: MockExamPaper): MockExamPaper {
  return JSON.parse(
    JSON.stringify(paper, (key, value) =>
      protectedFields.has(key.toLowerCase()) ? undefined : value,
    ),
  ) as MockExamPaper;
}
