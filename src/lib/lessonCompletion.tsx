import { createContext, useContext, type ReactNode } from "react";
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
type CompletionStore = {
  userId?: string;
  rows: Completion[];
  ready: boolean;
  loadError: boolean;
  reload: () => void;
  save: (grade: LessonGrade, unit: number, skill: PracticeSkill) => Promise<Completion[]>;
};

const store = createContext<CompletionStore>({
  rows: [],
  ready: false,
  loadError: false,
  reload: () => {},
  save: async () => [],
});

export function LessonCompletionProvider({ children }: { children: ReactNode }) {
  const { session } = useAuth();
  const userId = session?.user.id;
  const queryClient = useQueryClient();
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
