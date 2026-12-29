-- A private link that opens one order on a phone without signing in: on track, delayed or photos, and nothing else.
-- * The link is a 256-bit secret kept only as a hash. It stops working when it is turned off, after 90 days, when the
--   order leaves production or when it moves to another factory.
-- * What it sends goes through the same steps as the factory's own pages, in the factory account's name.
-- * It never shows the client, prices, messages or any other order.
begin;

create table if not exists public.order_update_links(
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  manufacturer_id uuid not null references auth.users(id) on delete cascade,
  token_hash text not null unique,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now()+interval '90 days',
  revoked_at timestamptz,
  opened_at timestamptz,
  sent_at timestamptz,
  sent_kind text check(sent_kind in('onTrack','delayed','photos')),
  day date not null default current_date,
  day_count integer not null default 0
);
create index if not exists order_update_links_order_idx on public.order_update_links(order_id,created_at desc);
alter table public.order_update_links enable row level security;
revoke all on public.order_update_links from public,anon,authenticated;

/* The factory of an order the signed-in person may hand a link out for. */
create or replace function public.update_link_factory(p_order uuid) returns uuid
language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare o public.orders;
begin
  select * into o from public.orders where id=p_order;
  if auth.uid() is null or o.id is null or not(public.is_superadmin()
    or (o.assigned_manufacturer_id=public.current_factory_id() and public.factory_order_visible(p_order) and public.factory_has_permission(o.assigned_manufacturer_id,'production')))
    then raise exception 'Order access denied' using errcode='42501'; end if;
  return o.assigned_manufacturer_id;
end $$;

create or replace function public.order_update_link_status(p_order uuid) returns jsonb
language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare f uuid:=public.update_link_factory(p_order); o public.orders;
begin
  select * into o from public.orders where id=p_order;
  return (select jsonb_build_object('ready',o.kind='production' and o.status='processing' and o.production_released_at is not null and coalesce(o.factory_status='in_production',false),
    'active',count(*) filter(where l.revoked_at is null and l.expires_at>now()),'openedAt',max(l.opened_at),'sentAt',max(l.sent_at),
    'sentKind',(array_agg(l.sent_kind order by l.sent_at desc nulls last))[1])
    from public.order_update_links l where l.order_id=p_order and l.manufacturer_id=f);
end $$;

create or replace function public.order_update_link_create(p_order uuid) returns text
language plpgsql security definer set search_path=pg_catalog,public as $$
declare f uuid:=public.update_link_factory(p_order); o public.orders; secret text:=replace(gen_random_uuid()::text||gen_random_uuid()::text,'-','');
begin
  select * into o from public.orders where id=p_order for update;
  if f is null or o.kind<>'production' or o.status<>'processing' or o.production_released_at is null or o.factory_status is distinct from 'in_production' then raise exception 'The link opens once production has started'; end if;
  if not public.factory_password_ready(f) then raise exception 'The factory has to finish setting up its account first'; end if;
  insert into public.order_update_links(order_id,manufacturer_id,token_hash,created_by) values(p_order,f,encode(sha256(secret::bytea),'hex'),auth.uid());
  update public.order_update_links set revoked_at=now() where order_id=p_order and revoked_at is null
    and id not in(select id from public.order_update_links where order_id=p_order and revoked_at is null order by created_at desc,id limit 10);
  return secret;
end $$;

create or replace function public.order_update_link_off(p_order uuid) returns void
language plpgsql security definer set search_path=pg_catalog,public as $$
begin
  perform public.update_link_factory(p_order);
  update public.order_update_links set revoked_at=now() where order_id=p_order and revoked_at is null;
end $$;

-- ---------------------------------------------------------------- what the link itself can do; only the order-update service may ask

create or replace function public.update_link_find(p_token text) returns public.order_update_links
language plpgsql security definer set search_path=pg_catalog,public as $$
declare l public.order_update_links; o public.orders;
begin
  if coalesce(p_token,'')!~'^[0-9a-f]{64}$' then raise exception 'closed'; end if;
  select * into l from public.order_update_links where token_hash=encode(sha256(p_token::bytea),'hex');
  select * into o from public.orders where id=l.order_id;
  if l.id is null or l.revoked_at is not null or l.expires_at<=now() or o.assigned_manufacturer_id is distinct from l.manufacturer_id
    or o.kind<>'production' or o.status<>'processing' or o.production_released_at is null or o.factory_status is distinct from 'in_production' then raise exception 'closed'; end if;
  return l;
end $$;

/* From here to the end of the request the factory's own account is the one acting. */
create or replace function public.update_link_enter(l public.order_update_links) returns void
language plpgsql security definer set search_path=pg_catalog,public as $$
begin
  perform set_config('app.team_actor','',true);
  perform set_config('request.headers',jsonb_build_object('x-ceriga-factory',l.manufacturer_id)::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',l.manufacturer_id,'role','authenticated','aal','aal2')::text,true);
end $$;

create or replace function public.order_update_open(p_token text) returns jsonb
language plpgsql security definer set search_path=pg_catalog,public as $$
declare l public.order_update_links:=public.update_link_find(p_token); o public.orders; u public.order_production_updates; picture text;
begin
  update public.order_update_links set opened_at=now() where id=l.id;
  select * into o from public.orders where id=l.order_id;
  select * into u from public.order_production_updates where order_id=o.id and manufacturer_id=l.manufacturer_id order by version desc limit 1;
  select d.storage_path into picture from public.factory_order_documents d where d.order_id=o.id and d.manufacturer_id=l.manufacturer_id and not d.withdrawn and (o.quote_request->'storagePaths') ? d.storage_path
    and d.storage_path ~* '/[^/]*((submitted-mockup(-front)?|garment-front|front-mockup)[.]png|(artwork-[0-9]+|studioArtwork-[0-9a-f]{8,})[.](png|jpe?g|webp))$'
    order by d.storage_path ~* '/[^/]*(submitted-mockup(-front)?|garment-front|front-mockup)[.]png$' desc,d.storage_path limit 1;
  return jsonb_build_object('title',public.factory_safe_order_title(o.product_name,o.garment_type,o.user_id,o.contact_name,o.contact_email),'code','ORD-'||upper(left(o.id::text,8)),
    'units',public.schedule_units(o),'sample',public.schedule_option(o)->>'kind'='sample','due',public.order_promised_on(o),'expected',public.order_ready_on(o),
    'stage',public.production_stage_key(coalesce(u.stage,'preparation')),'canReport',coalesce(o.qc_status,'not_submitted') not in('pending_review','approved'),
    'version',coalesce(u.version,0),'sentAt',l.sent_at,'sentKind',l.sent_kind,'picture',picture,
    'photos',(select coalesce(jsonb_agg(path order by created_at desc),'[]') from (select path,created_at from public.order_progress_photos where order_id=o.id and manufacturer_id=l.manufacturer_id order by created_at desc limit 6) x));
end $$;

/* Counts one thing sent. 40 a day is far more than an order needs and stops a leaked link from flooding anyone. */
create or replace function public.update_link_count(p_id uuid,p_kind text default null) returns void
language plpgsql security definer set search_path=pg_catalog,public as $$
declare n integer;
begin
  update public.order_update_links set day=current_date,day_count=case when day=current_date then day_count+1 else 1 end,
    sent_at=case when p_kind is null then sent_at else now() end,sent_kind=coalesce(p_kind,sent_kind) where id=p_id returning day_count into n;
  if n>40 then raise exception 'limit'; end if;
end $$;

create or replace function public.order_update_report(p_token text,p_version integer,p_date date default null,p_reason text default '') returns jsonb
language plpgsql security definer set search_path=pg_catalog,public as $$
declare l public.order_update_links:=public.update_link_find(p_token); o public.orders; u public.order_production_updates; ready date; zone text; today date; words text:=btrim(coalesce(p_reason,''));
begin
  select * into o from public.orders where id=l.order_id for update;
  select * into u from public.order_production_updates where order_id=o.id order by version desc limit 1;
  if coalesce(o.qc_status,'not_submitted') in('pending_review','approved') then raise exception 'closed'; end if;
  if coalesce(u.version,0) is distinct from p_version then raise exception 'changed'; end if;
  select coalesce(calendar_timezone,'UTC') into zone from public.manufacturer_profiles where user_id=l.manufacturer_id; today:=greatest((now() at time zone coalesce(zone,'UTC'))::date,current_date);
  ready:=public.order_ready_on(o);
  if p_date is null then
    if ready<today then raise exception 'date'; end if;
  else
    if p_date<today or p_date>today+365 or p_date<=ready then raise exception 'date'; end if;
    if length(words) not between 3 and 200 or public.customer_safe_reason(words,l.manufacturer_id)='' then raise exception 'words'; end if;
  end if;
  perform public.update_link_count(l.id,case when p_date is null then 'onTrack' else 'delayed' end);
  perform public.update_link_enter(l);
  perform public.update_order_production(o.id,coalesce(u.stage,'preparation'),case when p_date is null then 'Phone link: on track' else 'Phone link: delayed' end||' ('||to_char(today,'FMDD Mon YYYY')||')',
    coalesce(p_date,ready),case when p_date is null then '' else words end,p_version);
  return public.order_update_open(p_token);
end $$;

/* Asked before any photo is stored: where they go, while the link and the day allow it. */
create or replace function public.order_update_photo_folder(p_token text) returns text
language plpgsql security definer set search_path=pg_catalog,public as $$
declare l public.order_update_links:=public.update_link_find(p_token);
begin
  perform public.update_link_count(l.id);
  return l.manufacturer_id::text||'/'||l.order_id::text;
end $$;

create or replace function public.order_update_photos(p_token text,p_paths text[]) returns jsonb
language plpgsql security definer set search_path=pg_catalog,public as $$
declare l public.order_update_links:=public.update_link_find(p_token);
begin
  if coalesce(cardinality(p_paths),0) not between 1 and 6 then raise exception 'photo'; end if;
  update public.order_update_links set sent_at=now(),sent_kind='photos' where id=l.id;
  perform public.update_link_enter(l);
  perform public.order_progress_photo_add(l.order_id,p_paths,'');
  return public.order_update_open(p_token);
end $$;

revoke all on function public.update_link_factory(uuid),public.update_link_find(text),public.update_link_enter(public.order_update_links),public.update_link_count(uuid,text) from public,anon,authenticated;
revoke all on function public.order_update_link_status(uuid),public.order_update_link_create(uuid),public.order_update_link_off(uuid) from public,anon;
grant execute on function public.order_update_link_status(uuid),public.order_update_link_create(uuid),public.order_update_link_off(uuid) to authenticated;
revoke all on function public.order_update_open(text),public.order_update_report(text,integer,date,text),public.order_update_photo_folder(text),public.order_update_photos(text,text[]) from public,anon,authenticated;
grant execute on function public.order_update_open(text),public.order_update_report(text,integer,date,text),public.order_update_photo_folder(text),public.order_update_photos(text,text[]) to service_role;
notify pgrst,'reload schema';
commit;
