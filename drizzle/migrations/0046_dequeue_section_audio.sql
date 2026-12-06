CREATE FUNCTION public.lesson_mp3_dequeue_section(
  p_grade integer, p_unit integer, p_section text, p_clip text DEFAULT NULL
) RETURNS integer
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  queued record;
  removed integer := 0;
BEGIN
  FOR queued IN
    SELECT j.id AS job_id, v.id AS version_id, c.id AS clip_id, v.script_text,
      v.script_hash, v.created_at
    FROM public.lesson_mp3_jobs j
    JOIN public.lesson_mp3_versions v ON v.id = j.version_id AND v.clip_id = j.clip_id
    JOIN public.lesson_mp3_catalog c ON c.id = j.clip_id
    WHERE c.grade = p_grade AND c.unit = p_unit AND c.section = p_section
      AND NOT c.removed_from_lesson AND (p_clip IS NULL OR c.id = p_clip)
      AND j.state = 'queued' AND v.status IN ('queued', 'failed')
    ORDER BY c.id, j.id
    FOR UPDATE OF j, v, c SKIP LOCKED
  LOOP
    -- Some providers consume a pending draft when they enqueue it.
    UPDATE public.lesson_mp3_catalog c SET script_draft = queued.script_text
    WHERE c.id = queued.clip_id AND c.script_draft IS NULL AND queued.script_text IS NOT NULL
      AND c.script_hash = queued.script_hash
      AND NOT EXISTS (
        SELECT 1 FROM public.lesson_mp3_versions newer
        WHERE newer.clip_id = c.id AND newer.script_text IS NOT NULL
          AND (newer.created_at, newer.id) > (queued.created_at, queued.version_id)
      );
    UPDATE public.lesson_mp3_versions
    SET status = 'rejected', last_error = NULL, updated_at = now()
    WHERE id = queued.version_id;
    UPDATE public.lesson_mp3_jobs
    SET state = 'interrupted', token = NULL, lease_until = NULL, allow_generation = false, updated_at = now()
    WHERE id = queued.job_id;
    removed := removed + 1;
  END LOOP;
  RETURN removed;
END
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.lesson_mp3_dequeue_section(integer,integer,text,text) FROM PUBLIC, anon, authenticated;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.lesson_mp3_dequeue_section(integer,integer,text,text) TO service_role;
