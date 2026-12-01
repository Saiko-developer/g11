-- Snapshot the reviewed script and create a pending version without enqueuing TTS.
CREATE FUNCTION public.lesson_mp3_import(
  p_clip text, p_hash text, p_compiled_script text, p_reviewed_script text DEFAULT NULL,
  p_version uuid DEFAULT NULL, p_user uuid DEFAULT NULL, p_bytes bigint DEFAULT NULL,
  p_duration double precision DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE
  clip lesson_mp3_catalog;
  narration text;
  path text;
BEGIN
  SELECT * INTO clip FROM lesson_mp3_catalog WHERE id = p_clip FOR UPDATE;
  IF NOT FOUND OR clip.script_hash IS DISTINCT FROM p_hash OR clip.removed_from_lesson THEN
    RETURN jsonb_build_object('state', 'unavailable');
  END IF;

  narration := COALESCE(clip.script_draft, (
    SELECT script_text FROM lesson_mp3_versions
    WHERE clip_id = p_clip AND script_hash = p_hash AND script_text IS NOT NULL
    ORDER BY created_at DESC, id DESC LIMIT 1
  ), p_compiled_script);

  IF EXISTS (SELECT 1 FROM lesson_mp3_versions
             WHERE clip_id = p_clip AND status IN ('queued', 'generating', 'pending')) THEN
    RETURN jsonb_build_object('state', 'active');
  END IF;
  IF p_version IS NULL THEN
    RETURN jsonb_build_object('state', 'ready', 'script', narration);
  END IF;
  IF narration IS DISTINCT FROM p_reviewed_script THEN
    RETURN jsonb_build_object('state', 'changed');
  END IF;
  IF p_user IS NULL OR p_bytes IS NULL OR p_bytes NOT BETWEEN 100 AND 8388608
     OR p_duration IS NULL OR NOT (p_duration > 0 AND p_duration < 'Infinity'::double precision)
     OR narration IS NULL OR btrim(narration) = '' THEN
    RAISE EXCEPTION 'Invalid MP3 import metadata';
  END IF;

  path := format('grade-%s/unit-%s/%s/%s/audio.mp3', clip.grade,
                 lpad(clip.unit::text, 2, '0'), clip.section, p_version);
  INSERT INTO lesson_mp3_versions
    (id, clip_id, script_hash, script_version, script_text, status, storage_path,
     bytes, duration, voice, provider, created_by)
  VALUES
    (p_version, p_clip, p_hash, 'uploaded-' || p_version, narration, 'pending', path,
     p_bytes, p_duration, 'Uploaded MP3', 'manual_upload', p_user)
  ON CONFLICT (clip_id) WHERE status IN ('queued', 'generating', 'pending') DO NOTHING;
  IF NOT FOUND THEN RETURN jsonb_build_object('state', 'active'); END IF;

  UPDATE lesson_mp3_catalog SET script_draft = NULL
  WHERE id = p_clip AND script_draft IS NOT NULL;
  INSERT INTO lesson_mp3_events(version_id, kind) VALUES (p_version, 'mp3_uploaded');
  RETURN jsonb_build_object('state', 'pending');
END
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.lesson_mp3_import(text, text, text, text, uuid, uuid, bigint, double precision)
  FROM PUBLIC, anon, authenticated;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.lesson_mp3_import(text, text, text, text, uuid, uuid, bigint, double precision)
  TO service_role;
