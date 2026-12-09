-- Private draft staging; published question bank is a separate future migration.
CREATE TABLE public.past_paper_drafts (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 grade integer NOT NULL CHECK (grade IN (10,11,12)),
 exam_year integer NOT NULL CHECK (exam_year BETWEEN 2024 AND 2100),
 region text NOT NULL CHECK (length(region) BETWEEN 1 AND 500),
 paper_code text NOT NULL CHECK (length(paper_code) BETWEEN 1 AND 500),
 paper_type text NOT NULL CHECK (paper_type IN ('matriculation','official_sample','school_mock')),
 payload jsonb NOT NULL CHECK (jsonb_typeof(payload) = 'object' AND octet_length(payload::text) <= 2500000 AND (payload->>'grade') IS NOT NULL AND (payload->>'grade') = grade::text),
 created_by uuid NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE (grade, exam_year, region, paper_code, paper_type)
);
--> statement-breakpoint
ALTER TABLE public.past_paper_drafts ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON public.past_paper_drafts FROM PUBLIC, anon, authenticated;
--> statement-breakpoint
GRANT SELECT, INSERT ON public.past_paper_drafts TO service_role;
