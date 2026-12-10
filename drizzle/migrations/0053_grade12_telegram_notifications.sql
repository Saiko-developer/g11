BEGIN;
ALTER TABLE public.grade12_telegram_links ADD COLUMN reminders_enabled boolean NOT NULL DEFAULT false, ADD COLUMN weekly_enabled boolean NOT NULL DEFAULT false;
CREATE TABLE public.grade12_telegram_deliveries (
 user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 kind text NOT NULL CHECK(kind IN ('daily','weekly')),
 period date NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(user_id,kind,period)
);
ALTER TABLE public.grade12_telegram_deliveries ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.grade12_telegram_deliveries FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT,DELETE ON public.grade12_telegram_deliveries TO service_role;
COMMIT;
