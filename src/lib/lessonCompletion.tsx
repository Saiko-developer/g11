import { createContext, useCallback, useContext, useMemo, type ReactNode } from "react";
import { putLearning } from "@/lib/offline-learning";
import { useLearningRecords } from "@/lib/use-learning";
import { useAuth } from "@/components/AuthGate";
import type { PracticeSkill } from "@/lib/practice";

export const lessonSkills = [
  "reading",
  "vocabulary",
  "grammar",
  "listening",
  "speaking",
  "writing",
] as const;
export type LessonGrade = 10 | 11 | 12;
export type Completion = { grade: number; unit: number; skill: string };
type Activity = Record<string, number | true>;
type CompletionStore = {
  activity: Activity;
  recordActivity: (
    grade: LessonGrade,
    unit: number,
    skill: PracticeSkill,
    progress: number | true,
  ) => void;
  userId?: string;
  rows: Completion[];
  ready: boolean;
  loadError: boolean;
  reload: () => void;
  save: (grade: LessonGrade, unit: number, skill: PracticeSkill) => Promise<Completion[]>;
};

const store = createContext<CompletionStore>({
  rows: [],
  activity: {},
  recordActivity: () => {},
  ready: false,
  loadError: false,
  reload: () => {},
  save: async () => [],
});

export function LessonCompletionProvider({ children }: { children: ReactNode }) {
  const { account } = useAuth();
  const userId = account?.id;
  const progress = useLearningRecords<Completion>(userId, "completion");
  const partial = useLearningRecords<{ value: number | true }>(userId, "activity");
  const activity = useMemo(
    () => Object.fromEntries(partial.records.map(({ id, data }) => [id, data.value])),
    [partial.records],
  );
  const recordActivity = useCallback(
    (grade: LessonGrade, unit: number, skill: PracticeSkill, value: number | true) => {
      if (!userId || !Number.isInteger(unit) || unit < 1 || unit > 12) return;
      void putLearning(userId, "activity", `${grade}:${unit}:${skill}`, { value }, true).catch(
        () => {},
      );
    },
    [userId],
  );

  async function save(grade: LessonGrade, unit: number, skill: PracticeSkill) {
    if (!userId) throw Error("Sign in to save completion.");
    const data = { grade, unit, skill };
    await putLearning(userId, "completion", `${grade}:${unit}:${skill}`, data, true);
    return [data];
  }

  return (
    <store.Provider
      value={{
        userId,
        activity,
        recordActivity,
        save,
        rows: progress.records.map(({ data }) => data),
        ready: progress.ready && !progress.error,
        loadError: progress.error,
        reload: () => window.location.reload(),
      }}
    >
      {children}
    </store.Provider>
  );
}

export const useLessonCompletions = () => useContext(store);

export function useCompletedSkills(grade: LessonGrade, unit: number) {
  const { rows } = useLessonCompletions();
  return new Set(
    rows.filter((row) => row.grade === grade && row.unit === unit).map((row) => row.skill),
  );
}
