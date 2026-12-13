import type { MockExamPaper } from "@/lib/mockExam";
import { putLearning } from "@/lib/offline-learning";
import { examQuestions } from "@/lib/saved-exams";

export type SavedExam = { id: string; unit: number; created_at?: string; paper: MockExamPaper };
export function isSavedExam(value: unknown): value is SavedExam {
  const row = value as SavedExam | null;
  return (
    !!row &&
    typeof row.id === "string" &&
    Number.isInteger(row.unit) &&
    typeof row.paper?.title === "string" &&
    Array.isArray(row.paper.sections)
  );
}
export async function rememberExam(
  uid: string,
  id: string,
  paper: MockExamPaper,
  createdAt?: string,
) {
  const practice = paper.configKey?.includes("|practice-set:");
  try {
    await putLearning(uid, practice ? "practiceSet" : "paper", id, {
      id,
      unit: paper.units?.[0] ?? paper.unit,
      created_at: createdAt,
      paper: practice ? paper : examQuestions(paper),
    } satisfies SavedExam);
  } finally {
    window.dispatchEvent(new Event("academy-cloud-learning-saved"));
  }
}
