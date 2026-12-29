-- What the first live order showed on the factory side.
-- 1. An order without a garment picture shows its artwork, and an unnamed design is called by its garment.
-- 2. A sample's stages fit the lead time the factory quoted for it, instead of the lengths meant for a bulk run.
-- 3. Only the newest notice about an order asks for action, and older ones about the same order are marked read.
-- Repeatable: each edit is skipped when it is already there and stops when the text it expects is missing.
begin;

create or replace function public.factory_floor() returns jsonb
language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare f uuid:=public.current_factory_id(); covers jsonb; art jsonb; people jsonb; team jsonb;
begin
  if f is null or not public.factory_has_permission(f,'view_orders') then raise exception 'Order access denied' using errcode='42501'; end if;
  with files as materialized (
    select d.order_id,d.id,d.storage_path from (select id from public.orders where assigned_manufacturer_id=f order by created_at desc limit 300) o
    cross join lateral jsonb_array_elements(public.factory_order_documents_list(o.id)) a
    join public.factory_order_documents d on d.id=(a->>'id')::uuid
  ), fronts as (
    select distinct on(order_id) order_id,id from files where storage_path ~* '/[^/]*(submitted-mockup(-front)?|garment-front|front-mockup)[.]png$'
    order by order_id,(storage_path ~* '/[^/]*submitted-mockup[.]png$') desc,id
  ), prints as (
    select distinct on(order_id) order_id,id from files where storage_path ~* '/[^/]*(artwork-[0-9]+|studioArtwork-[0-9a-f]{8,})[.](png|jpe?g|webp)$'
      and order_id not in (select order_id from fronts) order by order_id,storage_path,id
  ) select coalesce((select jsonb_object_agg(order_id,id) from fronts),'{}'),coalesce((select jsonb_object_agg(order_id,id) from prints),'{}') into covers,art;
  select coalesce(jsonb_object_agg(order_id,ids),'{}') into people from (
    select a.order_id,jsonb_agg(a.user_id order by a.user_id) ids from public.manufacturer_team_order_assignments a
    join public.manufacturer_team_members m on m.manufacturer_id=f and m.user_id=a.user_id and m.removed_at is null
    where a.manufacturer_id=f and public.factory_order_visible(a.order_id) group by a.order_id) p;
  select coalesce(jsonb_agg(jsonb_build_object('id',m.user_id,'name',coalesce(nullif(btrim(m.member_name),''),nullif(btrim(p.full_name),''),split_part(p.email,'@',1)),'role',m.role,'me',m.user_id=auth.uid()) order by (m.user_id=auth.uid()) desc,m.joined_at),'[]') into team
  from public.manufacturer_team_members m join public.profiles p on p.id=m.user_id where m.manufacturer_id=f and m.removed_at is null;
  return jsonb_build_object('covers',covers,'art',art,'people',people,'team',team,'canAssign',coalesce(public.factory_has_permission(f,'team'),false));
end $$;

-- The same check as opening the file, for pictures of the design only.
create or replace function public.factory_authorize_order_cover(p_order uuid,p_document uuid) returns uuid
language plpgsql stable security definer set search_path=pg_catalog,public as $$
begin
  if not exists(select 1 from jsonb_array_elements(public.factory_order_documents_list(p_order)) a join public.factory_order_documents d on d.id=(a->>'id')::uuid
    where d.id=p_document and d.storage_path ~* '/[^/]*((submitted-mockup(-front)?|garment-front|front-mockup)[.]png|(artwork-[0-9]+|studioArtwork-[0-9a-f]{8,})[.](png|jpe?g|webp))$') then raise exception 'File access denied' using errcode='42501'; end if;
  return public.current_factory_id();
end $$;

/* Shortens the stages after the first p_keep so a sample is ready, with a day for checks and one for packing, by the promised day. */
create or replace function public.production_fit_sample(o public.orders,c jsonb,p_from date,p_keep integer default 0) returns jsonb
language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare promised date:=public.order_promised_on(o); room integer; total numeric;
begin
  if public.schedule_option(o)->>'kind' is distinct from 'sample' or promised is null or p_from is null
    or exists(select 1 from jsonb_array_elements(c->'stages') s where s->>'unit' is distinct from 'working_days' or s?'segments') then return c; end if;
  select count(*)-2 into room from generate_series(p_from,promised,interval '1 day') d
    where c->'workdays' @> to_jsonb(extract(isodow from d)::integer)
      and not exists(select 1 from public.manufacturer_availability a where a.manufacturer_id=o.assigned_manufacturer_id and a.status='approved' and d::date between a.starts_on and a.ends_on);
  select sum((s->>'duration')::numeric) into total from jsonb_array_elements(c->'stages') with ordinality x(s,n) where n>p_keep;
  if coalesce(total,0)=0 or total<=room then return c; end if;
  return jsonb_set(c,'{stages}',(select jsonb_agg(case when n<=p_keep then s else s||jsonb_build_object('duration',greatest(1,floor((s->>'duration')::numeric*greatest(room,0)/total))) end order by n)
    from jsonb_array_elements(c->'stages') with ordinality x(s,n)));
end $$;
revoke all on function public.production_fit_sample(public.orders,jsonb,date,integer) from public,anon,authenticated;

do $edit$
declare step record; body text;
begin
  for step in select * from (values
    ('public.factory_safe_order_title(text,text,uuid,text,text)',
      $a$then coalesce(nullif(p_garment,''),'Garment') else p_title end$a$,
      $b$then coalesce(nullif(p_garment,''),'Garment') when p_title ~* '^\s*untitled(\s+(garment|design|project|artwork))?\s*$' then case regexp_replace(lower(coalesce(p_garment,'')),'[^a-z]','','g') when 'tshirt' then 'T-shirt' when 'tanktop' then 'Tank top' when '' then 'Garment' else initcap(btrim(p_garment)) end else p_title end$b$),
    ('public.production_ensure_plan(uuid)',
      $a$c:=coalesce(c,public.production_default_timeline(o.assigned_manufacturer_id));$a$,
      $b$c:=coalesce(c,public.production_default_timeline(o.assigned_manufacturer_id));c:=public.production_fit_sample(o,c,(o.production_released_at at time zone coalesce(c->>'timezone','UTC'))::date);$b$),
    ('public.factory_notifications_inbox(text,text,text,integer)',
      $a$from grouped g left join order_work w on w.id=g.order_id left join$a$,
      $b$from(select r.*,row_number()over(partition by r.order_id order by r.at desc,r.id)=1 newest from grouped r)g left join lateral(select k.id,k.product,case when g.newest then k.task end task from order_work k where k.id=g.order_id)w on true left join$b$)
  ) as edits(target,was,becomes) loop
    body:=pg_get_functiondef(step.target::regprocedure);
    if position(step.becomes in body)>0 then continue; end if;
    if position(step.was in body)=0 then raise exception 'live_order_fixes: % is not as expected',step.target; end if;
    execute replace(body,step.was,step.becomes);
  end loop;
end $edit$;

create or replace function public.settle_older_notices() returns trigger
language plpgsql security definer set search_path=pg_catalog,public as $$
begin
  update public.portal_notifications n set read=true where n.audience='manufacturer' and n.user_id=new.user_id and n.order_id=new.order_id
    and n.id<>new.id and not n.read and n.category::text in('order','pricing') and n.created_at<=new.created_at;
  return null;
end $$;
revoke all on function public.settle_older_notices() from public,anon,authenticated;
drop trigger if exists settle_older_notices on public.portal_notifications;
create trigger settle_older_notices after insert on public.portal_notifications for each row
  when (new.audience='manufacturer' and new.order_id is not null and new.category::text in('order','pricing')) execute function public.settle_older_notices();

update public.portal_notifications n set read=true where n.audience='manufacturer' and not n.read and n.order_id is not null and n.category::text in('order','pricing')
  and exists(select 1 from public.portal_notifications m where m.audience='manufacturer' and m.user_id=n.user_id and m.order_id=n.order_id and m.category::text in('order','pricing') and (m.created_at,m.id)>(n.created_at,n.id));

-- Samples already being made keep the stage they are in; the ones after it are fitted. Nobody is told, because no promise moves.
do $samples$
declare row record; o public.orders; fitted jsonb;
begin
  for row in select t.* from public.order_production_timelines t where t.workflow_version=2 and t.override_completion is null and jsonb_array_length(t.schedule)>0 and t.schedule->0->>'end' is not null
      and not exists(select 1 from public.order_production_updates u where u.order_id=t.order_id) and not exists(select 1 from public.production_timeline_events e where e.order_id=t.order_id)
      and not exists(select 1 from public.order_date_updates d where d.order_id=t.order_id) loop
    select * into o from public.orders where id=row.order_id;
    continue when o.status<>'processing' or o.assigned_manufacturer_id is distinct from row.manufacturer_id;
    fitted:=public.production_fit_sample(o,row.config,((row.schedule->0->>'end')::timestamptz at time zone coalesce(row.config->>'timezone','UTC'))::date+1,1);
    continue when fitted=row.config;
    update public.order_production_timelines set config=fitted,original_completion=null where order_id=row.order_id and manufacturer_id=row.manufacturer_id;
    perform set_config('app.production_action',row.order_id::text,true);
    perform public.production_refresh(row.order_id,row.manufacturer_id);
    perform set_config('app.production_action','',true);
  end loop;
end $samples$;

notify pgrst,'reload schema';
commit;
