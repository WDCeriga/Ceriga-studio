-- Asset Library (Artwork Studio documents: logos, prints, graphics).
-- The app already reads and writes this table (src/app/lib/assetLibrary.ts) but it was never defined in the repo.
-- Until it exists, artwork stays in the browser; once applied, signed-in artwork syncs.
-- Ids are text, not uuid: guests create ids on their device and keep them when they sign in.

create table if not exists public.asset_projects (
  id text not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null default 'Untitled artwork',
  width double precision not null check (width > 0),
  height double precision not null check (height > 0),
  elements jsonb not null default '[]'::jsonb,   -- DesignElement[]; the canvas background is element '__asset_canvas_background__'
  preview text not null default '',              -- small preview image
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, id)                      -- the app upserts on (user_id, id)
);
create index if not exists asset_projects_user_updated_idx on public.asset_projects(user_id, updated_at desc);

create or replace function public.set_asset_projects_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;
drop trigger if exists asset_projects_set_updated_at on public.asset_projects;
create trigger asset_projects_set_updated_at before update on public.asset_projects
  for each row execute function public.set_asset_projects_updated_at();

alter table public.asset_projects enable row level security;
drop policy if exists "asset_projects owner" on public.asset_projects;
create policy "asset_projects owner" on public.asset_projects
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());
