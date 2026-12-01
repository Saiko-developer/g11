-- Personal, self-reported textbook progress. Classroom assignments have their own records.
CREATE TABLE public.lesson_section_completions (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE DEFAULT auth.uid(),
  grade smallint NOT NULL CHECK (grade IN (10, 11, 12)),
  unit smallint NOT NULL CHECK (unit BETWEEN 1 AND 12),
  skill text NOT NULL CHECK (skill IN ('reading', 'vocabulary', 'grammar', 'listening', 'speaking', 'writing')),
  completed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, grade, unit, skill)
);
--> statement-breakpoint
ALTER TABLE public.lesson_section_completions ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON public.lesson_section_completions FROM PUBLIC, anon, authenticated;
--> statement-breakpoint
GRANT SELECT ON public.lesson_section_completions TO authenticated;
--> statement-breakpoint
GRANT INSERT (user_id, grade, unit, skill) ON public.lesson_section_completions TO authenticated;
--> statement-breakpoint
CREATE POLICY "Read own lesson completions" ON public.lesson_section_completions
  FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));
--> statement-breakpoint
CREATE POLICY "Record own lesson completions" ON public.lesson_section_completions
  FOR INSERT TO authenticated WITH CHECK (user_id = (SELECT auth.uid()));
