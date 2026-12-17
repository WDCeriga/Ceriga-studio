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


-- Account setup follows the authenticated account, never the device.
create table if not exists public.user_account_settings (
 user_id uuid primary key references auth.users(id) on delete cascade,
 onboarding_completed_at timestamptz,
 persona text check(persona is null or persona in ('brand','manufacturer','agency','creator')),
 brand_name text not null default '',
 updated_at timestamptz not null default now()
);
alter table public.user_account_settings enable row level security;
drop policy if exists "account settings owner" on public.user_account_settings;
create policy "account settings owner" on public.user_account_settings for all to authenticated using(user_id=auth.uid()) with check(user_id=auth.uid());
revoke all on public.brands,public.brand_items,public.user_account_settings from anon,public;
grant select,insert,update,delete on public.brands,public.brand_items,public.user_account_settings to authenticated;
-- Existing customers who already created work have passed initial setup.
insert into public.user_account_settings(user_id,onboarding_completed_at)
 select user_id,min(created_at) from (
 select user_id,created_at from public.projects where user_id is not null
 union all select owner_id,created_at from public.brands
 ) existing group by user_id on conflict(user_id) do nothing;

-- One transactional save replaces the old sequence of separate browser requests.
create or replace function public.save_brand_kit(p_kit jsonb) returns boolean
language plpgsql security invoker set search_path=public,pg_temp as $$
declare owner uuid:=auth.uid(); kit_id uuid:=(p_kit->>'id')::uuid; stamp timestamptz:=(p_kit->>'updatedAt')::timestamptz; item jsonb;
begin
 if owner is null then raise exception 'Sign in to sync your brand kit';end if;
 if jsonb_typeof(p_kit->'items') is distinct from 'array' or jsonb_array_length(p_kit->'items')>1000 then raise exception 'Invalid brand items';end if;
 if exists(select 1 from public.brands where id=kit_id and owner_id<>owner) then raise exception 'Brand belongs to another account';end if;
 insert into public.brands(id,owner_id,name,profile,updated_at) values(kit_id,owner,coalesce(nullif(p_kit->>'name',''),'My brand'),coalesce(p_kit->'profile','{}'),stamp)
 on conflict(id) do update set name=excluded.name,profile=excluded.profile,updated_at=excluded.updated_at
 where brands.owner_id=owner and brands.updated_at<=excluded.updated_at;
 if not found then return false;end if;
 for item in select value from jsonb_array_elements(p_kit->'items') loop
  insert into public.brand_items(id,brand_id,kind,role,name,asset_id,data,version,sort,updated_at)
   values((item->>'id')::uuid,kit_id,item->>'kind',item->>'role',coalesce(item->>'name',''),nullif(item->>'assetId','')::uuid,coalesce(item->'data','{}'),coalesce((item->>'version')::int,1),coalesce((item->>'sort')::bigint,0),coalesce((item->>'updatedAt')::timestamptz,stamp))
  on conflict(id) do update set kind=excluded.kind,role=excluded.role,name=excluded.name,asset_id=excluded.asset_id,data=excluded.data,version=excluded.version,sort=excluded.sort,updated_at=excluded.updated_at
  where brand_items.brand_id=kit_id;
  if not found then raise exception 'Brand item belongs to another kit';end if;
 end loop;
 delete from public.brand_items where brand_id=kit_id and id not in(select (value->>'id')::uuid from jsonb_array_elements(p_kit->'items'));
 return true;
end $$;
revoke all on function public.save_brand_kit(jsonb) from public,anon;
grant execute on function public.save_brand_kit(jsonb) to authenticated;
select public.apply_superadmin_access();
notify pgrst,'reload schema';
