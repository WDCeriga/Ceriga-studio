-- Tester feedback: bug reports, ideas and other notes sent from the floating Feedback button on every page.
-- Signed-in people send and read their own; superadmin reads all and sets the status.
create table if not exists public.tester_feedback (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  email text,
  kind text not null check (kind in ('bug', 'idea', 'other')),
  message text not null check (char_length(message) between 1 and 5000),
  page text,
  context jsonb not null default '{}'::jsonb,
  screenshot_path text,
  status text not null default 'new' check (status in ('new', 'seen', 'done')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists tester_feedback_created_idx on public.tester_feedback (created_at desc);
create index if not exists tester_feedback_user_idx on public.tester_feedback (user_id);

alter table public.tester_feedback enable row level security;

drop policy if exists "tester_feedback_insert_own" on public.tester_feedback;
create policy "tester_feedback_insert_own" on public.tester_feedback for insert to authenticated
  with check (user_id = (select auth.uid()) and status = 'new');
drop policy if exists "tester_feedback_read" on public.tester_feedback;
create policy "tester_feedback_read" on public.tester_feedback for select to authenticated
  using (user_id = (select auth.uid()) or public.is_superadmin());
drop policy if exists "tester_feedback_staff_update" on public.tester_feedback;
create policy "tester_feedback_staff_update" on public.tester_feedback for update to authenticated
  using (public.is_superadmin()) with check (public.is_superadmin());

create or replace function public.set_tester_feedback_updated_at() returns trigger
language plpgsql set search_path = public as $$
begin new.updated_at = now(); return new; end $$;
drop trigger if exists tester_feedback_updated_at on public.tester_feedback;
create trigger tester_feedback_updated_at before update on public.tester_feedback
  for each row execute function public.set_tester_feedback_updated_at();

-- Optional screenshot, stored under <user>/<file>. Private: the sender writes, superadmin reads.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('tester-feedback', 'tester-feedback', false, 10485760, array['image/png', 'image/jpeg', 'image/webp', 'image/gif'])
on conflict (id) do nothing;
drop policy if exists "tester_feedback_upload_own" on storage.objects;
create policy "tester_feedback_upload_own" on storage.objects for insert to authenticated
  with check (bucket_id = 'tester-feedback' and (storage.foldername(name))[1] = (select auth.uid())::text);
drop policy if exists "tester_feedback_read_own" on storage.objects;
create policy "tester_feedback_read_own" on storage.objects for select to authenticated
  using (bucket_id = 'tester-feedback' and (storage.foldername(name))[1] = (select auth.uid())::text);
drop policy if exists "tester_feedback_staff_read" on storage.objects;
create policy "tester_feedback_staff_read" on storage.objects for select to authenticated
  using (bucket_id = 'tester-feedback' and public.is_superadmin());
