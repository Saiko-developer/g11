// These recordings were approved against the wrong lesson keys. Match only
// those versions so a subsequent correctly assigned approval takes priority.
export const grade12GrammarApprovedRouting = {
  "grade12-unit3-participle": {
    misplaced: "904ba429-74a4-4d4d-a69b-e9ff53e5948c",
    lessonId: "grade12-unit3-emphasis",
    recording: "d9821c4c-0943-45b5-833e-02652fefd02b",
  },
  "grade12-unit3-emphasis": {
    misplaced: "d9821c4c-0943-45b5-833e-02652fefd02b",
    lessonId: "grade12-unit3-parallel",
    recording: "7648a06f-e3f8-4c58-8780-ef2373855475",
  },
  "grade12-unit3-parallel": {
    misplaced: "7648a06f-e3f8-4c58-8780-ef2373855475",
    lessonId: "grade12-unit3-participle",
    recording: "904ba429-74a4-4d4d-a69b-e9ff53e5948c",
  },
  "grade12-unit7-cause-verbs": {
    misplaced: "23b12461-cb22-43a5-9de7-6a80cf21be87",
    lessonId: "grade12-unit7-cause-links",
    recording: "ce4070e6-0cbf-4abb-a403-f15208f78811",
  },
  "grade12-unit7-cause-links": {
    misplaced: "ce4070e6-0cbf-4abb-a403-f15208f78811",
    lessonId: "grade12-unit7-cause-verbs",
    recording: "23b12461-cb22-43a5-9de7-6a80cf21be87",
  },
} satisfies Record<string, { misplaced: string; lessonId: string; recording: string }>;

export function correctedGrammarRecording(lessonId: string, index: number, versionId: string) {
  if (index !== 0 || !Object.hasOwn(grade12GrammarApprovedRouting, lessonId)) return undefined;
  const entry =
    grade12GrammarApprovedRouting[lessonId as keyof typeof grade12GrammarApprovedRouting];
  return entry.misplaced === versionId ? entry : undefined;
}
