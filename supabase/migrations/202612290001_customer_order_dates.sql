-- Delivery dates for customers: when the order should be ready, what changed and why.
-- The factory keeps using its own timeline and calendar; this only passes on what it sets there.
-- * order_date_updates: every date the customer was told, in order. Closed to direct access.
-- * customer_order_dates: what the customer's order page shows.
-- Replaces the "Production schedule update" messages, which repeated internal wording. Additive and repeatable.
begin;

create table if not exists public.order_date_updates(
  id bigint generated always as identity primary key,
  order_id uuid not null references public.orders(id) on delete cascade,
  manufacturer_id uuid not null,
  before_on date,
  after_on date,          -- null while the order is on hold
  reason text not null default '',
  first boolean not null default false,
  created_at timestamptz not null default clock_timestamp()
);
create index if not exists order_date_updates_order_idx on public.order_date_updates(order_id,id desc);
alter table public.order_date_updates enable row level security;
revoke all on public.order_date_updates from public,anon,authenticated;

/* The day the factory expects to finish: a date set on its calendar, unless a delay, hold or new estimate came after it. */
create or replace function public.order_ready_on(o public.orders) returns date
language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare t public.order_production_timelines; l public.factory_schedule_log; reported timestamptz;
begin
  select * into t from public.order_production_timelines where order_id=o.id and manufacturer_id=o.assigned_manufacturer_id;
  select * into l from public.factory_schedule_log where order_id=o.id and manufacturer_id=o.assigned_manufacturer_id and kind='finish' and after_on is not null order by created_at desc limit 1;
  select max(created_at) into reported from public.production_timeline_events where order_id=o.id and manufacturer_id=o.assigned_manufacturer_id
    and actor_id is not null and (kind in('block','resume','rules') or explanation like 'Completion estimate overridden%');
  if l.id is not null and l.created_at>=coalesce(reported,'-infinity') then return l.after_on; end if;
  return (t.expected_completion at time zone coalesce(t.config->>'timezone','UTC'))::date;
end $$;

/* The factory's own words, unless they carry contact details or its name. */
create or replace function public.customer_safe_reason(p_text text,p_factory uuid) returns text
language sql stable security definer set search_path=pg_catalog,public as $$
  select case when w='' or w ~* '(@|https?://|www[.]|[+]?[0-9][0-9 ()-]{8,}[0-9])'
    or exists(select 1 from public.manufacturer_profiles m where m.user_id=p_factory and length(btrim(m.factory_name))>2 and position(lower(btrim(m.factory_name)) in lower(w))>0)
    then '' else left(w,300) end from (select btrim(coalesce(p_text,'')) w) x
$$;

/* Notes a new date and tells the customer. A day's drift without a reason is left out, so nobody is messaged for nothing. */
create or replace function public.order_date_record(p_order uuid,p_reason text,p_done text default null) returns void
language plpgsql security definer set search_path=pg_catalog,public as $$
declare o public.orders; last public.order_date_updates; ready date; why text; gap integer; href text:='/orders/'||p_order; stage text;
begin
  select * into o from public.orders where id=p_order;
  if o.kind is distinct from 'production' or o.status not in('paid','processing') or o.production_released_at is null or o.assigned_manufacturer_id is null then return; end if;
  perform pg_advisory_xact_lock(hashtextextended('order-dates:'||p_order::text,0));
  ready:=public.order_ready_on(o); why:=public.customer_safe_reason(p_reason,o.assigned_manufacturer_id);
  select * into last from public.order_date_updates where order_id=p_order order by id desc limit 1;
  if last.id is null then
    insert into public.order_date_updates(order_id,manufacturer_id,after_on,first,created_at)
      select p_order,o.assigned_manufacturer_id,coalesce((select (t.original_completion at time zone coalesce(t.config->>'timezone','UTC'))::date
        from public.order_production_timelines t where t.order_id=p_order and t.manufacturer_id=o.assigned_manufacturer_id),ready),true,o.production_released_at returning * into last;
    if ready is not null and last.after_on=ready and why<>'' then
      -- There was no date before this one.
      perform public.notify_brand(o.user_id,'order','A date for your order',o.product_name||' should be ready to ship on '||to_char(ready,'FMDD FMMonth YYYY')||'.',href);
      return;
    end if;
  end if;
  gap:=ready-last.after_on;
  if ready is distinct from last.after_on and (gap is null or abs(gap)>=2 or why<>'') then
    insert into public.order_date_updates(order_id,manufacturer_id,before_on,after_on,reason) values(p_order,o.assigned_manufacturer_id,last.after_on,ready,why);
    perform public.notify_brand(o.user_id,'order',
      case when ready is null then 'Your order is on hold' when gap<0 then 'Your order is ahead of schedule' else 'New date for your order' end,
      case when ready is null then o.product_name||' is on hold at the factory.'||case when why='' then '' else ' Reason: '||rtrim(why,'. ')||'.' end||' You will get the new date as soon as there is one.'
        else o.product_name||' should be ready to ship on '||to_char(ready,'FMDD FMMonth YYYY')
          ||case when gap is null then '.' else ', '||abs(gap)||case when abs(gap)=1 then ' day ' else ' days ' end||case when gap<0 then 'earlier' else 'later' end||' than planned.' end
          ||case when why='' then '' else ' Reason: '||rtrim(why,'. ')||'.' end end,href);
  elsif p_done is not null then
    select public.production_stage_key(u.stage) into stage from public.order_production_updates u where u.order_id=p_order and u.manufacturer_id=o.assigned_manufacturer_id order by u.version desc limit 1;
    perform public.notify_brand(o.user_id,'order','Your order moved forward',o.product_name||' is now in '||case stage when 'cutting_sewing' then 'cutting and sewing' when 'finishing' then 'finishing' when 'quality_control' then 'final checks' else 'preparation' end||'.',href);
  end if;
end $$;

create or replace function public.order_dates_changed() returns trigger
language plpgsql security definer set search_path=pg_catalog,public as $$
declare row jsonb:=to_jsonb(new); why text; done text; since timestamptz;
begin
  if tg_table_name='factory_schedule_log' then
    -- Moving work about is the factory's own planning. Only a finish date it sets is passed on.
    if row->>'kind' is distinct from 'finish' then return null; end if;
    why:=row->>'reason';
  elsif row->>'kind'='undo' then
    -- The factory took back a slip of the finger within seconds: take the message back too.
    select created_at into since from public.production_timeline_events where order_id=new.order_id and id=public.uuid_or_null(row#>>'{details,data,event}');
    delete from public.order_date_updates where order_id=new.order_id and not first and created_at>=since;
    delete from public.brand_notifications where href='/orders/'||new.order_id and created_at>=since
      and title in('New date for your order','Your order is ahead of schedule','Your order moved forward');
    return null;
  else
    if row->>'kind' in('block','schedule') then
      why:=coalesce(row#>>'{details,data,reason}',(select legacy_delay from public.order_production_timelines where order_id=new.order_id and manufacturer_id=new.manufacturer_id and row->>'actor_id' is null));
    end if;
    if row->>'kind'='manual' then done:=row#>>'{details,completedStage}'; end if;
  end if;
  perform public.order_date_record(new.order_id,why,done);
  return null;
exception when others then
  -- Telling the customer must never stop the factory from saving its work.
  raise warning 'Order dates not passed on for %: %',new.order_id,sqlerrm;
  return null;
end $$;
drop trigger if exists order_dates_changed on public.production_timeline_events;
create trigger order_dates_changed after insert on public.production_timeline_events for each row execute function public.order_dates_changed();
drop trigger if exists order_dates_changed on public.factory_schedule_log;
create trigger order_dates_changed after insert on public.factory_schedule_log for each row execute function public.order_dates_changed();

-- The two older messages to customers are replaced by the ones above.
do $old$
declare f regprocedure; d text;
begin
  foreach f in array array['public.production_action(uuid,text,jsonb,integer,integer,uuid)'::regprocedure,'public.production_refresh(uuid,uuid)'::regprocedure] loop
    d:=pg_get_functiondef(f);
    if position('Production schedule update' in d)>0 then
      d:=regexp_replace(d,'insert into brand_notifications\(user_id,category,title,body,href\)[^;]*Production schedule update[^;]*;','');
      if position('Production schedule update' in d)>0 then raise exception 'Could not replace the old message in %',f; end if;
      execute d;
    end if;
  end loop;
end $old$;

/* What the customer sees. Null until production is released. */
create or replace function public.customer_order_dates(p_order uuid) returns jsonb
language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare o public.orders; ready date; first_on date; transit integer; eta date; stage text; since timestamptz; hold text; days text; changes jsonb;
begin
  select * into o from public.orders where id=p_order;
  if auth.uid() is null or o.id is null or not(o.user_id=auth.uid() or public.is_superadmin()) then raise exception 'Order access denied' using errcode='42501'; end if;
  if o.kind<>'production' or o.production_released_at is null or o.assigned_manufacturer_id is null then return null; end if;
  ready:=public.order_ready_on(o);
  select coalesce((select after_on from public.order_date_updates where order_id=p_order and first order by id limit 1),(t.original_completion at time zone coalesce(t.config->>'timezone','UTC'))::date,ready)
    into first_on from (select 1) x left join public.order_production_timelines t on t.order_id=p_order and t.manufacturer_id=o.assigned_manufacturer_id;
  select public.production_stage_key(u.stage) into stage from public.order_production_updates u where u.order_id=p_order and u.manufacturer_id=o.assigned_manufacturer_id order by u.version desc limit 1;
  select b->>'reason' into hold from public.order_production_timelines t,jsonb_array_elements(t.blocks) b where t.order_id=p_order and t.manufacturer_id=o.assigned_manufacturer_id and b->>'resolved' is distinct from 'true' limit 1;
  select nullif(e.details->>'eta','')::date into eta from public.order_logistics_events e where e.order_id=p_order and nullif(e.details->>'eta','') is not null order by e.created_at desc limit 1;
  days:=public.schedule_option(o)#>>'{shipping,transitDays}';
  if days ~ '^[1-9][0-9]{0,2}$' then transit:=days::integer; end if;
  select coalesce(jsonb_agg(jsonb_build_object('at',u.created_at,'before',u.before_on,'after',u.after_on,'reason',u.reason) order by u.id desc),'[]') into changes from public.order_date_updates u where u.order_id=p_order and not u.first;
  return jsonb_build_object(
    'stage',case when o.status in('shipping','completed') then 'shipped' when o.qc_status='approved' then 'packing' when o.qc_status in('pending_review','changes_required') then 'quality_control' else coalesce(stage,'preparation') end,
    'readyOn',ready,'firstOn',first_on,'onHold',ready is null and hold is not null,'holdReason',public.customer_safe_reason(hold,o.assigned_manufacturer_id),
    'arrivesOn',coalesce(eta,(coalesce(o.fully_dispatched_at::date,ready)+transit)),
    'shipping',(select e.status from public.order_logistics_events e where e.order_id=p_order order by e.created_at desc limit 1),
    'changes',changes);
end $$;

revoke all on function public.order_ready_on(public.orders),public.customer_safe_reason(text,uuid),public.order_date_record(uuid,text,text),public.order_dates_changed(),public.customer_order_dates(uuid) from public,anon,authenticated;
grant execute on function public.customer_order_dates(uuid) to authenticated;
notify pgrst,'reload schema';
commit;
