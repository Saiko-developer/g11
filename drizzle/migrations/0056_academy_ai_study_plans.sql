CREATE TABLE public.academy_ai_study_plans (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  grade smallint NOT NULL CHECK (grade IN (10, 11, 12)),
  study_date date NOT NULL,
  plan jsonb NOT NULL CHECK (jsonb_typeof(plan) = 'object'),
  PRIMARY KEY (user_id, grade, study_date)
);
ALTER TABLE public.academy_ai_study_plans ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.academy_ai_study_plans FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT ON TABLE public.academy_ai_study_plans TO service_role;
