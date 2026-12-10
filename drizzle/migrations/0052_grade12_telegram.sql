BEGIN;
CREATE TABLE public.grade12_telegram_links (
 user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
 chat_id bigint UNIQUE NOT NULL,
 linked_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.grade12_telegram_codes (
 user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
 digest text UNIQUE NOT NULL,
 expires_at timestamptz NOT NULL
);
CREATE TABLE public.grade12_telegram_updates (
 update_id bigint PRIMARY KEY,
 received_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.grade12_telegram_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.grade12_telegram_codes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.grade12_telegram_updates ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.grade12_telegram_links,public.grade12_telegram_codes,public.grade12_telegram_updates FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.grade12_telegram_links,public.grade12_telegram_codes,public.grade12_telegram_updates TO service_role;
CREATE FUNCTION public.claim_grade12_telegram_code(p_digest text,p_chat bigint) RETURNS boolean
LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE uid uuid;
BEGIN
 DELETE FROM public.grade12_telegram_codes WHERE digest=p_digest AND expires_at>now() RETURNING user_id INTO uid;
 IF uid IS NULL THEN RETURN false; END IF;
 INSERT INTO public.grade12_telegram_links(user_id,chat_id) VALUES(uid,p_chat)
 ON CONFLICT(user_id) DO UPDATE SET chat_id=excluded.chat_id,linked_at=now();
 RETURN true;
EXCEPTION WHEN unique_violation THEN RETURN false;
END;
$$;
REVOKE ALL ON FUNCTION public.claim_grade12_telegram_code(text,bigint) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.claim_grade12_telegram_code(text,bigint) TO service_role;
COMMIT;
