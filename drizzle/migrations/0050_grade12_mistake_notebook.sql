-- Personal learning notes; no privileged access or AI requests.
CREATE TABLE public.grade12_mistakes (
 user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 item_key text NOT NULL,
 entry jsonb NOT NULL CHECK (jsonb_typeof(entry) = 'object' AND octet_length(entry::text) <= 262144),
 updated_at bigint NOT NULL CHECK (updated_at >= 0),
 PRIMARY KEY (user_id,item_key)
);
--> statement-breakpoint
ALTER TABLE public.grade12_mistakes ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON public.grade12_mistakes FROM anon, PUBLIC;
GRANT SELECT, INSERT, UPDATE ON public.grade12_mistakes TO authenticated;
--> statement-breakpoint
CREATE POLICY grade12_mistake_select ON public.grade12_mistakes FOR SELECT TO authenticated USING ((SELECT auth.uid())=user_id);
CREATE POLICY grade12_mistake_insert ON public.grade12_mistakes FOR INSERT TO authenticated WITH CHECK ((SELECT auth.uid())=user_id);
CREATE POLICY grade12_mistake_update ON public.grade12_mistakes FOR UPDATE TO authenticated USING ((SELECT auth.uid())=user_id) WITH CHECK ((SELECT auth.uid())=user_id);
--> statement-breakpoint
CREATE FUNCTION public.merge_grade12_mistake(p_entry jsonb) RETURNS void
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE uid uuid := auth.uid(); question_id text := p_entry #>> '{question,id}'; stamp bigint;
BEGIN
 IF uid IS NULL OR question_id IS NULL OR length(question_id)=0 OR octet_length(p_entry::text)>262144 THEN RAISE EXCEPTION 'Invalid notebook entry'; END IF;
 stamp := (p_entry->>'updatedAt')::bigint;
 IF stamp IS NULL OR stamp<0 THEN RAISE EXCEPTION 'Invalid timestamp'; END IF;
 INSERT INTO public.grade12_mistakes(user_id,item_key,entry,updated_at) VALUES(uid,pg_catalog.md5(question_id),p_entry,stamp)
 ON CONFLICT(user_id,item_key) DO UPDATE SET entry=EXCLUDED.entry,updated_at=EXCLUDED.updated_at
 WHERE grade12_mistakes.updated_at<EXCLUDED.updated_at;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.merge_grade12_mistake(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.merge_grade12_mistake(jsonb) TO authenticated;
