-- Opt-in, structural telemetry only. Approval content is never writable by app clients.
create table if not exists public.ai_traces(id text primary key,owner_id uuid not null references auth.users(id) on delete cascade,trace jsonb not null,created_at timestamptz not null default now());
alter table public.ai_traces enable row level security;
create policy "Own AI traces" on public.ai_traces for all to authenticated using(auth.uid()=owner_id) with check(auth.uid()=owner_id and octet_length(trace::text)<40000);
create table if not exists public.ai_lessons(id text primary key,version integer not null check(version>0),rule text not null,evidence text[] not null default '{}',status text not null check(status in ('proposed','approved','retired')),areas text[] not null default '{}',topics text[] not null default '{}',evaluation jsonb,created_at timestamptz not null default now());
alter table public.ai_lessons enable row level security;
-- No client write policy. A reviewed dev command publishes approved lessons in the build.
