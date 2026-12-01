import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/components/AuthGate";
import { supabase } from "@/integrations/supabase/client";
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

function readActivity(storageKey: string): Activity {
  let entries: Activity = {};
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(storageKey) ?? "{}");
    if (parsed && typeof parsed === "object") {
      entries = Object.fromEntries(
        Object.entries(parsed).filter(
          ([, value]) => value === true || (typeof value === "number" && value > 0 && value < 1),
        ),
      );
    }
  } catch {
    // Use memory when browser storage is unavailable.
  }
  return entries;
}

export function LessonCompletionProvider({ children }: { children: ReactNode }) {
  const { session } = useAuth();
  const userId = session?.user.id;
  const queryClient = useQueryClient();
  const [local, setLocal] = useState<{ owner: string; entries: Activity }>();
  const storageKey = userId ? `lesson-section-activity:v1:${userId}` : undefined;
  const activity = local?.owner === userId ? (local?.entries ?? {}) : {};

  useEffect(() => {
    if (!userId || !storageKey) return;
    const entries = readActivity(storageKey);
    setLocal((previous) => (previous?.owner === userId ? previous : { owner: userId, entries }));
  }, [userId, storageKey]);

  useEffect(() => {
    if (!storageKey || !local || local.owner !== userId) return;
    try {
      localStorage.setItem(storageKey, JSON.stringify(local.entries));
    } catch {
      // The current session still has the activity state.
    }
  }, [local, storageKey, userId]);

  const recordActivity = useCallback(
    (grade: LessonGrade, unit: number, skill: PracticeSkill, value: number | true) => {
      if (!userId || !Number.isInteger(unit) || unit < 1 || unit > 12) return;
      const key = `${grade}:${unit}:${skill}`;
      setLocal((previous) => {
        const entries =
          previous?.owner === userId
            ? previous.entries
            : readActivity(`lesson-section-activity:v1:${userId}`);
        const prior = entries[key];
        if (value === true ? prior !== undefined : typeof prior === "number" && prior >= value)
          return previous;
        return { owner: userId, entries: { ...entries, [key]: value } };
      });
    },
    [userId],
  );
  const queryKey = ["lesson-section-completions", userId] as const;
  const progress = useQuery({
    queryKey,
    enabled: Boolean(userId),
    staleTime: 30_000,
    queryFn: async ({ signal }) => {
      const { data, error } = await supabase
        .from("lesson_section_completions")
        .select("grade,unit,skill")
        .eq("user_id", userId!)
        .abortSignal(signal);
      if (error) throw error;
      return data;
    },
  });

  async function save(grade: LessonGrade, unit: number, skill: PracticeSkill) {
    if (!userId) throw Error("Sign in to save completion.");
    const { data, error } = await supabase
      .from("lesson_section_completions")
      .upsert(
        { user_id: userId, grade, unit, skill },
        { onConflict: "user_id,grade,unit,skill", ignoreDuplicates: true },
      )
      .select("grade,unit,skill");
    if (error) throw error;
    if (data.length) {
      await queryClient.cancelQueries({ queryKey, exact: true });
      queryClient.setQueryData<Completion[]>(queryKey, (previous = []) => [...previous, ...data]);
    } else {
      void queryClient.invalidateQueries({ queryKey, exact: true });
    }
    return data;
  }

  return (
    <store.Provider
      value={{
        userId,
        activity,
        recordActivity,
        rows: progress.data ?? [],
        ready: progress.isSuccess,
        loadError: progress.isError,
        reload: () => void progress.refetch(),
        save,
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
