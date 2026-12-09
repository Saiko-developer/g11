-- Add review state to private drafts. No existing content is published.
ALTER TABLE public.past_paper_drafts
 ADD COLUMN revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
 ADD COLUMN reviewed_by uuid,
 ADD COLUMN reviewed_at timestamptz,
 ADD COLUMN published_at timestamptz,
 ADD CONSTRAINT past_paper_review_state CHECK (
 (reviewed_by IS NULL AND reviewed_at IS NULL AND published_at IS NULL)
 OR (reviewed_by IS NOT NULL AND reviewed_at IS NOT NULL)
 );
--> statement-breakpoint
GRANT UPDATE, DELETE ON public.past_paper_drafts TO service_role;
--> statement-breakpoint
CREATE INDEX past_paper_published_grade_year_idx ON public.past_paper_drafts(grade,exam_year) WHERE published_at IS NOT NULL;
