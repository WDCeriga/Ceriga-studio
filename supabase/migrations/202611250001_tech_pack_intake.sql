-- Apply before deploying the tech-pack-intake Edge Function.
create table if not exists public.tech_pack_requests (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  filename text not null,
  storage_path text not null unique,
  purpose text not null check (purpose in ('sample','quote')),
  status text not null default 'draft' check (status in ('draft','analysing','review','submitted')),
  analysis jsonb,
  analysis_started_at timestamptz,
  answers jsonb not null default '{}'::jsonb,
  -- The answers exactly as the server last checked them. Submission must match these.
  answers_checked jsonb,
  contact_name text not null default '',
  email text not null default '',
  notes text not null default '',
  created_at timestamptz not null default now(),
  submitted_at timestamptz
);
create index if not exists tech_pack_requests_owner on public.tech_pack_requests(user_id,created_at desc);
alter table public.tech_pack_requests enable row level security;
create policy "tech_pack_read_own" on public.tech_pack_requests for select to authenticated using (user_id=auth.uid());
create policy "tech_pack_create_own" on public.tech_pack_requests for insert to authenticated
  with check (user_id=auth.uid() and status='draft' and analysis is null and submitted_at is null
    and storage_path=auth.uid()::text||'/'||id::text||'/techpack.pdf');
create policy "tech_pack_staff_read" on public.tech_pack_requests for select to authenticated
  using (auth.jwt()->'app_metadata'->>'role' in ('admin','superadmin'));
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('tech-packs','tech-packs',false,20971520,array['application/pdf'])
on conflict(id) do nothing;
create policy "tech_pack_upload_own" on storage.objects for insert to authenticated
  with check (bucket_id='tech-packs' and (storage.foldername(name))[1]=auth.uid()::text);
create policy "tech_pack_download_own" on storage.objects for select to authenticated
  using (bucket_id='tech-packs' and (storage.foldername(name))[1]=auth.uid()::text);
create policy "tech_pack_staff_download" on storage.objects for select to authenticated
  using (bucket_id='tech-packs' and auth.jwt()->'app_metadata'->>'role' in ('admin','superadmin'));
-- Analysis, answers and submission status are written by the authenticated Edge Function.
-- The service role is available only on the server.
