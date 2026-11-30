-- Apply saved edits when the Mac claims a queued clip, in the same transaction as its lease.
CREATE OR REPLACE FUNCTION public.lesson_mp3_local_claim_scoped()
RETURNS SETOF public.lesson_mp3_jobs LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE
  j lesson_mp3_jobs;
  selected_grade smallint;
  selected_unit smallint;
  selected_job uuid;
  saved_script text;
  catalog_hash text;
BEGIN
  PERFORM pg_advisory_xact_lock(740922);
  PERFORM lesson_mp3_local_expire();
  IF EXISTS (SELECT 1 FROM lesson_mp3_jobs WHERE engine = 'voxcpm2' AND state = 'running') THEN
    RETURN;
  END IF;

  SELECT local_grade, local_unit INTO selected_grade, selected_unit
  FROM lesson_mp3_control WHERE id = 1 FOR SHARE;
  IF selected_grade IS NULL OR selected_unit IS NULL THEN RETURN; END IF;

  -- Lock the draft with the job, so saving an edit and claiming a clip are serialized.
  SELECT q.id, c.script_draft, c.script_hash INTO selected_job, saved_script, catalog_hash
  FROM lesson_mp3_jobs q
  JOIN lesson_mp3_catalog c ON c.id = q.clip_id
  JOIN lesson_mp3_versions v ON v.id = q.version_id AND v.clip_id = c.id
  WHERE q.engine = 'voxcpm2' AND q.state = 'queued' AND v.status = 'queued'
    AND NOT c.removed_from_lesson AND c.grade = selected_grade AND c.unit = selected_unit
  ORDER BY c.lesson_id, c.segment_order, q.created_at
  FOR UPDATE OF q, c, v SKIP LOCKED LIMIT 1;
  IF NOT FOUND THEN RETURN; END IF;

  UPDATE lesson_mp3_jobs SET state = 'running', token = gen_random_uuid(),
    lease_until = now() + interval '2 minutes', attempts = attempts + 1,
    progress = 0, updated_at = now(),
    -- A WAV from an earlier attempt belongs to the previous text.
    asset_token = CASE WHEN saved_script IS NOT NULL THEN NULL ELSE asset_token END,
    allow_generation = allow_generation OR saved_script IS NOT NULL,
    regenerate = regenerate OR saved_script IS NOT NULL
  WHERE id = selected_job RETURNING * INTO j;

  UPDATE lesson_mp3_versions SET status = 'generating', last_error = NULL, updated_at = now(),
    script_text = COALESCE(saved_script, script_text),
    script_hash = CASE WHEN saved_script IS NOT NULL THEN catalog_hash ELSE script_hash END,
    script_version = CASE WHEN saved_script IS NOT NULL THEN 'edited-' || gen_random_uuid() ELSE script_version END
  WHERE id = j.version_id;

  IF saved_script IS NOT NULL THEN
    UPDATE lesson_mp3_catalog SET script_draft = NULL WHERE id = j.clip_id;
  END IF;
  RETURN NEXT j;
END $$;
