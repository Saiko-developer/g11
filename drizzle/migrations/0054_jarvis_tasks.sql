-- JARVIS mission state, server-only. No existing Academy tables are modified.
create table if not exists public.jarvis_tasks (
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null,
 kind text not null default 'whiteboard' check (kind='whiteboard'),
 unit integer not null check (unit between 1 and 12),
 skill text not null check (skill in ('reading','vocabulary','grammar','listening','speaking','writing')),
 state text not null default 'queued' check (state in ('queued','running','paused','completed','failed')),
 items jsonb not null default '[]'::jsonb check (jsonb_typeof(items)='array'),
 events jsonb not null default '[]'::jsonb check (jsonb_typeof(events)='array'),
 lease_token uuid,
 lease_until timestamptz,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
alter table public.jarvis_tasks enable row level security;
revoke all on public.jarvis_tasks from public, anon, authenticated;
grant select,insert,update on public.jarvis_tasks to service_role;
create unique index if not exists jarvis_one_active_scope on public.jarvis_tasks(unit,skill)
 where state in ('queued','running','paused','failed');
create index if not exists jarvis_tasks_owner on public.jarvis_tasks(owner_id,created_at desc);
