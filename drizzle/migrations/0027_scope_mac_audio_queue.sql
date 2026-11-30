-- Start paused. Existing queued jobs and in-flight leases keep their state.
ALTER TABLE public.lesson_mp3_control
  ADD COLUMN local_grade smallint,
  ADD COLUMN local_unit smallint,
  ADD CONSTRAINT lesson_mp3_local_scope_check CHECK (
    (local_grade IS NULL AND local_unit IS NULL)
    OR (local_grade IS NOT NULL AND local_unit IS NOT NULL
        AND local_grade IN (10, 11, 12) AND local_unit BETWEEN 1 AND 12)
  );
--> statement-breakpoint
CREATE FUNCTION public.lesson_mp3_local_claim_scoped()
RETURNS SETOF public.lesson_mp3_jobs LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE
  j lesson_mp3_jobs;
  selected_grade smallint;
  selected_unit smallint;
BEGIN
  PERFORM pg_advisory_xact_lock(740922);
  PERFORM lesson_mp3_local_expire();
  IF EXISTS (SELECT 1 FROM lesson_mp3_jobs WHERE engine = 'voxcpm2' AND state = 'running') THEN
    RETURN;
  END IF;

  -- Serialize a new claim with an admin switch or pause.
  SELECT local_grade, local_unit INTO selected_grade, selected_unit
  FROM lesson_mp3_control WHERE id = 1 FOR SHARE;
  IF selected_grade IS NULL OR selected_unit IS NULL THEN RETURN; END IF;

  SELECT q.* INTO j FROM lesson_mp3_jobs q JOIN lesson_mp3_catalog c ON c.id = q.clip_id
  WHERE q.engine = 'voxcpm2' AND q.state = 'queued' AND NOT c.removed_from_lesson
    AND c.grade = selected_grade AND c.unit = selected_unit
  ORDER BY c.lesson_id, c.segment_order, q.created_at
  FOR UPDATE OF q SKIP LOCKED LIMIT 1;
  IF NOT FOUND THEN RETURN; END IF;

  UPDATE lesson_mp3_jobs SET state = 'running', token = gen_random_uuid(),
    lease_until = now() + interval '2 minutes', attempts = attempts + 1,
    progress = 0, updated_at = now()
  WHERE id = j.id RETURNING * INTO j;
  UPDATE lesson_mp3_versions SET status = 'generating', last_error = NULL, updated_at = now()
  WHERE id = j.version_id;
  RETURN NEXT j;
END $$;
--> statement-breakpoint
-- Older application revisions also respect the selected unit.
CREATE OR REPLACE FUNCTION public.lesson_mp3_local_claim()
RETURNS SETOF public.lesson_mp3_jobs LANGUAGE sql SECURITY INVOKER SET search_path = public AS $$
  SELECT * FROM public.lesson_mp3_local_claim_scoped();
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.lesson_mp3_local_claim_scoped() FROM PUBLIC, anon, authenticated;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.lesson_mp3_local_claim_scoped() TO service_role;
