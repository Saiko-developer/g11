-- Durable authorization; existing missions remain manual by default.
alter table public.jarvis_tasks add column if not exists background_remaining integer not null default 0 check (background_remaining between 0 and 10000);
alter table public.jarvis_tasks add column if not exists background_until timestamptz;
create index if not exists jarvis_background_queue on public.jarvis_tasks(updated_at) where background_remaining > 0;
