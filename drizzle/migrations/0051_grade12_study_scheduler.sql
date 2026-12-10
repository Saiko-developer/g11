-- Opt-in daily study jobs. No conversation or microphone data is stored.
CREATE TABLE IF NOT EXISTS public.grade12_study_settings (
 user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
 enabled boolean NOT NULL DEFAULT false,
 minutes integer NOT NULL DEFAULT 30 CHECK(minutes IN (15,30,60)),
 exam_date date,
 reminder time NOT NULL DEFAULT '18:00',
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.grade12_study_jobs (
 user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 study_date date NOT NULL,
 plan jsonb NOT NULL CHECK(jsonb_typeof(plan)='object' AND octet_length(plan::text)<=1048576),
 created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(user_id,study_date)
);
ALTER TABLE public.grade12_study_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.grade12_study_jobs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.grade12_study_settings,public.grade12_study_jobs FROM PUBLIC,anon;
GRANT SELECT,INSERT,UPDATE ON public.grade12_study_settings TO authenticated;
GRANT SELECT ON public.grade12_study_jobs TO authenticated;
GRANT SELECT,INSERT,UPDATE ON public.grade12_study_settings,public.grade12_study_jobs TO service_role;
CREATE POLICY study_settings_own ON public.grade12_study_settings FOR ALL TO authenticated USING(auth.uid()=user_id) WITH CHECK(auth.uid()=user_id);
CREATE POLICY study_jobs_own ON public.grade12_study_jobs FOR SELECT TO authenticated USING(auth.uid()=user_id);
