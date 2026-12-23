-- Project groups: folders on the Projects page. A project sits in one group at most (project_id is the key).
-- Separate from drops (collections): a drop is a release with prices and can share projects with other drops.
-- Deleting a group keeps its projects; deleting a project takes it out of its group.
-- Membership has its own table so moving a project never changes when it was last edited.

create table if not exists public.project_groups (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 80),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists project_groups_owner_idx on public.project_groups(owner_id, updated_at desc);

create table if not exists public.project_group_items (
  project_id uuid primary key references public.projects(id) on delete cascade,
  group_id uuid not null references public.project_groups(id) on delete cascade,
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  added_at timestamptz not null default now()
);
create index if not exists project_group_items_group_idx on public.project_group_items(group_id);
create index if not exists project_group_items_owner_idx on public.project_group_items(owner_id);

alter table public.project_groups enable row level security;
alter table public.project_group_items enable row level security;
revoke all on public.project_groups, public.project_group_items from public, anon;
grant select, insert, update, delete on public.project_groups, public.project_group_items to authenticated;

drop policy if exists "project_groups owner" on public.project_groups;
create policy "project_groups owner" on public.project_groups for all to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));

-- Both the group and the project must belong to the person making the change.
drop policy if exists "project_group_items owner" on public.project_group_items;
create policy "project_group_items owner" on public.project_group_items for all to authenticated
  using (owner_id = (select auth.uid()))
  with check (
    owner_id = (select auth.uid())
    and exists (select 1 from public.project_groups g where g.id = group_id and g.owner_id = (select auth.uid()))
    and exists (select 1 from public.projects p where p.id = project_id and p.user_id = (select auth.uid()))
  );

select public.apply_superadmin_access();
revoke all on function public.apply_superadmin_access() from public, anon, authenticated;
notify pgrst, 'reload schema';
