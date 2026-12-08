-- Drops: groups of projects released together, with line sheet prices.
-- The app works without this table (drops stay in the browser); once applied, signed-in drops sync.

create table if not exists public.drops (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  data jsonb not null default '{}',       -- season, launch, currency, terms, pieces [{projectId, wholesaleCents, retailCents, note}]
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists drops_owner_idx on public.drops(owner_id);
alter table public.drops enable row level security;
drop policy if exists "drops owner" on public.drops;
create policy "drops owner" on public.drops
  for all using (owner_id = auth.uid()) with check (owner_id = auth.uid());
