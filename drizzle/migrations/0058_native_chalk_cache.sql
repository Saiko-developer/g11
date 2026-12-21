-- Isolated textbook-only Chalk pilot; no existing lesson or progress tables are changed.
CREATE TABLE public.native_chalk_cache (
  cache_key text PRIMARY KEY CHECK (cache_key ~ '^(lesson|voice)-[0-9a-f]{64}$'),
  state text NOT NULL CHECK (state IN ('generating','ready')),
  lease_token uuid,
  lease_until timestamptz,
  payload jsonb,
  approved_at timestamptz,
  approved_by uuid,
  CHECK ((state = 'generating' AND payload IS NULL AND lease_token IS NOT NULL AND lease_until IS NOT NULL)
      OR (state = 'ready' AND payload IS NOT NULL AND lease_token IS NULL AND lease_until IS NULL)),
  CHECK ((approved_at IS NULL AND approved_by IS NULL) OR
    (approved_at IS NOT NULL AND approved_by IS NOT NULL AND state = 'ready' AND cache_key LIKE 'lesson-%'))
);
--> statement-breakpoint
ALTER TABLE public.native_chalk_cache ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON public.native_chalk_cache FROM PUBLIC, anon, authenticated;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON public.native_chalk_cache TO service_role;
--> statement-breakpoint

-- One producer per hash, even across server instances. Stale leases alone can be reclaimed.
CREATE FUNCTION public.native_chalk_claim(p_key text, p_token uuid)
RETURNS boolean LANGUAGE sql SECURITY INVOKER SET search_path = '' AS $$
  WITH claimed AS (
    INSERT INTO public.native_chalk_cache AS c (cache_key, state, lease_token, lease_until)
    VALUES (p_key, 'generating', p_token, now() + interval '3 minutes')
    ON CONFLICT (cache_key) DO UPDATE SET lease_token = excluded.lease_token, lease_until = excluded.lease_until
      WHERE c.state = 'generating' AND c.lease_until <= now()
    RETURNING 1
  ) SELECT EXISTS(SELECT 1 FROM claimed);
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.native_chalk_claim(text, uuid) FROM PUBLIC, anon, authenticated;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.native_chalk_claim(text, uuid) TO service_role;
--> statement-breakpoint

-- Only the trusted admin API derives the exact lesson/voice keys from validated
-- immutable payloads. Publication is an atomic check that every audio item is ready.
CREATE FUNCTION public.native_chalk_publish(p_key text, p_voice_keys text[], p_admin uuid)
RETURNS boolean LANGUAGE sql SECURITY INVOKER SET search_path = '' AS $$
  WITH approved AS (
    UPDATE public.native_chalk_cache AS c
    SET approved_at = coalesce(c.approved_at, now()), approved_by = coalesce(c.approved_by, p_admin)
    WHERE c.cache_key = p_key AND c.cache_key LIKE 'lesson-%' AND c.state = 'ready'
      AND p_admin IS NOT NULL
      AND cardinality(p_voice_keys) BETWEEN 1 AND 6
      AND cardinality(p_voice_keys) = jsonb_array_length(c.payload->'clip'->'segments')
      AND NOT EXISTS (
        SELECT 1 FROM unnest(p_voice_keys) AS v(key)
        WHERE NOT EXISTS (
          SELECT 1 FROM public.native_chalk_cache a
          WHERE a.cache_key = v.key AND a.cache_key LIKE 'voice-%' AND a.state = 'ready'
            AND a.payload->>'model' = 'gemini-4-live' AND a.payload->>'mime' = 'audio/wav'
        )
      )
    RETURNING 1
  ) SELECT EXISTS(SELECT 1 FROM approved);
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.native_chalk_publish(text,text[],uuid) FROM PUBLIC, anon, authenticated;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.native_chalk_publish(text,text[],uuid) TO service_role;
