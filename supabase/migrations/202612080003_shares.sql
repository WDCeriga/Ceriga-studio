-- Share links: a read-only snapshot of a drop or a design that anyone with the link can open at /s/<token>.
-- The snapshot holds the pictures and facts the owner chose to share, never the live project.
-- Nobody can list shares: a visitor reads exactly one, by its token, through get_share().

create table if not exists public.shares (
  token text primary key check (char_length(token) between 10 and 40),
  owner_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('drop', 'project')),
  ref_id text not null,                    -- the drop or project it was made from
  title text not null,
  payload jsonb not null,                  -- brand, title, meta, pieces [{name, code, facts, colourways, prices, image}]
  revoked boolean not null default false,
  views integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists shares_owner_ref_idx on public.shares(owner_id, kind, ref_id);
alter table public.shares enable row level security;
drop policy if exists "shares owner" on public.shares;
create policy "shares owner" on public.shares
  for all using (owner_id = auth.uid()) with check (owner_id = auth.uid());

-- Public read by token only. Counts the view.
create or replace function public.get_share(share_token text)
returns table (kind text, title text, payload jsonb, updated_at timestamptz)
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.shares s set views = s.views + 1 where s.token = share_token and not s.revoked;
  return query
    select s.kind, s.title, s.payload, s.updated_at
    from public.shares s
    where s.token = share_token and not s.revoked;
end;
$$;
revoke all on function public.get_share(text) from public;
grant execute on function public.get_share(text) to anon, authenticated;
