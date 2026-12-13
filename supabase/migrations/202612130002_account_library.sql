-- Brand libraries that the builders used to keep only in one browser (saved brushes, brush tips, text styles,
-- uploaded fonts, artwork uploads, brand inks, saved colours, packaging and measurement guides) are mirrored here,
-- one row per library, so they follow the account to any device. Large images and font files go to the
-- private project-images bucket and are referenced from data. Owner-only.
create table if not exists public.account_library (
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  key text not null check (char_length(key) between 1 and 80),
  data jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (owner_id, key)
);

alter table public.account_library enable row level security;

drop policy if exists "account_library_owner_all" on public.account_library;
create policy "account_library_owner_all" on public.account_library for all to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
drop policy if exists "account_library_superadmin_read" on public.account_library;
create policy "account_library_superadmin_read" on public.account_library for select to authenticated
  using (public.is_superadmin());
