-- Server-only shared exam cache. No student answers or account data are stored here.
create table if not exists public.today_exam_bank (
 id uuid primary key default gen_random_uuid(),
 config_key text not null,
 fingerprint text not null,
 paper jsonb not null,
 created_at timestamptz not null default now(),
 unique(config_key,fingerprint)
);
create index if not exists today_exam_bank_config on public.today_exam_bank(config_key,created_at);
alter table public.today_exam_bank enable row level security;
revoke all on public.today_exam_bank from anon, authenticated;
grant select,insert on public.today_exam_bank to service_role;
create table if not exists public.today_exam_bank_leases (
 config_key text primary key,
 owner uuid not null,
 expires_at timestamptz not null
);
alter table public.today_exam_bank_leases enable row level security;
revoke all on public.today_exam_bank_leases from anon, authenticated;
grant select,insert,update,delete on public.today_exam_bank_leases to service_role;
create or replace function public.claim_today_exam_bank(p_key text,p_owner uuid)
returns boolean language plpgsql security invoker set search_path=public as $$
declare claimed uuid;
begin
 insert into public.today_exam_bank_leases(config_key,owner,expires_at)
 values(p_key,p_owner,now()+interval '5 minutes')
 on conflict(config_key) do update set owner=excluded.owner,expires_at=excluded.expires_at
 where today_exam_bank_leases.expires_at<now()
 returning owner into claimed;
 return claimed=p_owner and claimed is not null;
end $$;
revoke all on function public.claim_today_exam_bank(text,uuid) from public,anon,authenticated;
grant execute on function public.claim_today_exam_bank(text,uuid) to service_role;
