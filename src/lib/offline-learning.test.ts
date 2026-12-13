import { expect, it } from "vitest";
import { OFFLINE_WINDOW, validOfflineGrant } from "@/lib/offline-learning";
import { examQuestions } from "@/lib/saved-exams";
import type { MockExamPaper } from "@/lib/mockExam";

it("accepts a previous server verification for seven days and rejects future timestamps", () => {
  const grant = {
    account: { id: "verified-student", user_metadata: {} },
    verifiedAt: Date.UTC(2026, 0, 1),
  };
  expect(validOfflineGrant(grant, grant.verifiedAt - 1)).toBe(false);
  expect(validOfflineGrant(grant, grant.verifiedAt)).toBe(true);
  expect(validOfflineGrant(grant, grant.verifiedAt + OFFLINE_WINDOW - 1)).toBe(true);
  expect(validOfflineGrant(grant, grant.verifiedAt + OFFLINE_WINDOW)).toBe(false);
  expect(validOfflineGrant(undefined, grant.verifiedAt)).toBe(false);
});

it("prepares a question-only exam and leaves the authorized online paper intact", () => {
  const original: MockExamPaper = {
    title: "Sample",
    unit: 2,
    grade: 12,
    unitTopics: "Writing",
    durationMinutes: 60,
    totalMarks: 20,
    sections: [
      {
        id: "I",
        title: "Fill",
        marks: 10,
        instructions: "Fill in the blank",
        type: "fill",
        items: [{ number: 1, sentence: "Keep this question.", answer: "private key" }],
      },
      {
        id: "IX",
        title: "Writing",
        marks: 10,
        instructions: "Write a response",
        type: "writing",
        maxWords: 300,
        prompts: ["Keep this prompt."],
        sampleAnswers: ["private sample"],
      },
    ],
  };
  const offline = JSON.stringify(examQuestions(original));
  expect(offline).toContain("Keep this question.");
  expect(offline).toContain("Keep this prompt.");
  expect(offline).not.toContain("private");
  expect(JSON.stringify(original)).toContain("private key");
});
