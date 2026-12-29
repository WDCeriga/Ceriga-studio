-- Ceriga AI for factories: job card instructions and photo checks. One paid answer per order, language and version, shared by the whole team.
begin;
create table if not exists public.factory_ai_notes(
  id uuid primary key default gen_random_uuid(),
  manufacturer_id uuid not null references public.manufacturer_profiles(user_id) on delete cascade,
  order_id uuid not null references public.orders(id) on delete cascade,
  kind text not null check(kind in ('card','photos')),
  key text not null check(length(key) between 1 and 200),
  result jsonb,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists factory_ai_notes_lookup_idx on public.factory_ai_notes(manufacturer_id,order_id,kind,key,created_at desc);
create index if not exists factory_ai_notes_day_idx on public.factory_ai_notes(manufacturer_id,created_at desc);
alter table public.factory_ai_notes enable row level security;
revoke all on public.factory_ai_notes from public,anon,authenticated;
grant select,insert,update,delete on public.factory_ai_notes to service_role;

-- Answers with the saved result, or books one new answer. p_start=false only looks.
create or replace function public.factory_ai_begin(p_order uuid,p_kind text,p_key text,p_start boolean default true) returns jsonb
language plpgsql security definer set search_path=pg_catalog,public as $$
declare f uuid:=public.current_factory_id(); saved public.factory_ai_notes; booked uuid;
begin
  if auth.uid() is null or f is null or not public.factory_order_visible(p_order) or not public.factory_has_permission(f,'view_orders')
    or (p_kind='photos' and not(public.factory_has_permission(f,'production') or public.factory_has_permission(f,'qc'))) then raise exception 'Order access denied' using errcode='42501'; end if;
  if p_kind is null or p_kind not in ('card','photos') or coalesce(length(p_key),0) not between 1 and 200 then raise exception 'Unknown request'; end if;
  select * into saved from public.factory_ai_notes where manufacturer_id=f and order_id=p_order and kind=p_kind and key=p_key and result is not null order by created_at desc limit 1;
  if found then return jsonb_build_object('result',saved.result,'at',saved.created_at); end if;
  if not p_start then return jsonb_build_object('result',null); end if;
  perform pg_advisory_xact_lock(hashtextextended('factory-ai:'||f::text,0));
  if exists(select 1 from public.factory_ai_notes where manufacturer_id=f and order_id=p_order and kind=p_kind and key=p_key and result is null and created_at>now()-interval '2 minutes')
    then raise exception 'Ceriga AI is already working on this. Try again in a minute.'; end if;
  if (select count(*) from public.factory_ai_notes where manufacturer_id=f and created_at>now()-interval '24 hours')>=60 then raise exception 'Your factory has used Ceriga AI 60 times today. Try again tomorrow.'; end if;
  insert into public.factory_ai_notes(manufacturer_id,order_id,kind,key,created_by) values(f,p_order,p_kind,p_key,auth.uid()) returning id into booked;
  return jsonb_build_object('id',booked);
end $$;
revoke all on function public.factory_ai_begin(uuid,text,text,boolean) from public,anon;
grant execute on function public.factory_ai_begin(uuid,text,text,boolean) to authenticated;
notify pgrst,'reload schema';
commit;
