-- Brand Kit (Phase 1). The app works without these tables (the kit stays in the browser);
-- once applied, signed-in kits sync across devices.

create table if not exists public.brands (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  workspace_id uuid null,                 -- reserved for teams
  name text not null,
  profile jsonb not null default '{}',    -- description, website, company, address, origin, rn, ca
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  archived_at timestamptz null
);

create table if not exists public.brand_items (
  id uuid primary key default gen_random_uuid(),
  brand_id uuid not null references public.brands(id) on delete cascade,
  kind text not null check (kind in ('logo','graphic','pattern','colour','palette','font','type_role',
        'label','label_set','care_profile','packaging','guideline','fabric','trim','method','fit')),
  role text null,
  name text not null default '',
  asset_id uuid null,                     -- points at public.asset_projects(id); not a FK so guests' ids never block a sync
  data jsonb not null default '{}',
  version int not null default 1,
  sort bigint not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  archived_at timestamptz null
);

create index if not exists brands_owner_idx on public.brands(owner_id);
create index if not exists brand_items_brand_idx on public.brand_items(brand_id);

alter table public.brands enable row level security;
alter table public.brand_items enable row level security;

drop policy if exists "brands owner" on public.brands;
create policy "brands owner" on public.brands
  for all using (owner_id = auth.uid()) with check (owner_id = auth.uid());

drop policy if exists "brand items via brand" on public.brand_items;
create policy "brand items via brand" on public.brand_items
  for all using (exists (select 1 from public.brands b where b.id = brand_id and b.owner_id = auth.uid()))
  with check (exists (select 1 from public.brands b where b.id = brand_id and b.owner_id = auth.uid()));

-- Projects can optionally belong to a brand. Existing projects keep null and behave as before.
alter table public.projects add column if not exists brand_id uuid null references public.brands(id) on delete set null;
