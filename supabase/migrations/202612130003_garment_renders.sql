-- Real view: one row per realistic garment photo made, so the AI function can cap them per account per day.
create table if not exists public.garment_renders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  view text not null default 'front' check (view in ('front', 'back')),
  created_at timestamptz not null default now()
);
create index if not exists garment_renders_user_created on public.garment_renders (user_id, created_at desc);
alter table public.garment_renders enable row level security;
create policy "garment_renders own insert" on public.garment_renders for insert to authenticated with check (user_id = auth.uid());
create policy "garment_renders own read" on public.garment_renders for select to authenticated using (user_id = auth.uid() or public.is_superadmin());
