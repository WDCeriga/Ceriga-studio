-- Schedule (Figma "redesigned pages" → Schedule): production lines, minutes per garment, partners, planned moves,
-- events, daily piece counts and the log of date changes. Planning itself happens in supabase/functions/_shared/schedulePlanner.ts.
-- Moves never change the promised due date and never notify the brand.
begin;

create table if not exists public.factory_planning(
 manufacturer_id uuid primary key references public.manufacturer_profiles(user_id) on delete cascade,
 method text not null default 'monthly' check(method in('monthly','lines')),
 shift_hours numeric not null default 8 check(shift_hours between 1 and 24),
 efficiency integer not null default 80 check(efficiency between 10 and 100),
 buffer_days integer not null default 3 check(buffer_days between 0 and 60),
 overtime integer not null default 0 check(overtime between 0 and 5),
 warn_over integer not null default 90 check(warn_over between 50 and 100),
 pencil_quotes boolean not null default true,
 confirmed_at timestamptz,
 asked_at timestamptz,
 calendar_token text unique check(calendar_token is null or length(calendar_token)=64),
 updated_at timestamptz not null default now(),
 updated_by uuid references public.profiles(id) on delete set null
);
create table if not exists public.factory_partners(
 id uuid primary key default gen_random_uuid(),
 manufacturer_id uuid not null references public.manufacturer_profiles(user_id) on delete cascade,
 name text not null check(length(btrim(name)) between 1 and 120),
 service text not null check(service in('sewing','printing','embroidery','washes','labels','other')),
 days integer not null check(days between 1 and 180),
 archived_at timestamptz,
 created_at timestamptz not null default now(),
 unique(id,manufacturer_id)
);
create index if not exists factory_partners_factory_idx on public.factory_partners(manufacturer_id) where archived_at is null;
create table if not exists public.factory_lines(
 id uuid primary key default gen_random_uuid(),
 manufacturer_id uuid not null references public.manufacturer_profiles(user_id) on delete cascade,
 area text not null check(area in('sewing','cutting','printing','embroidery','washes')),
 name text not null check(length(btrim(name)) between 1 and 80),
 garments text[] not null default '{}' check(cardinality(garments)<=80),
 machines integer check(machines between 1 and 5000),
 people integer check(people between 1 and 20000),
 shifts integer not null default 1 check(shifts between 1 and 4),
 lead text not null default '' check(length(lead)<=80),
 daily_units integer check(daily_units between 1 and 1000000),
 partner_id uuid,
 position integer not null default 0,
 archived_at timestamptz,
 created_at timestamptz not null default now(),
 unique(id,manufacturer_id),
 foreign key(partner_id,manufacturer_id) references public.factory_partners(id,manufacturer_id)
);
create index if not exists factory_lines_factory_idx on public.factory_lines(manufacturer_id,position) where archived_at is null;
create index if not exists factory_lines_partner_idx on public.factory_lines(partner_id) where partner_id is not null;
create table if not exists public.factory_garment_minutes(
 manufacturer_id uuid not null references public.manufacturer_profiles(user_id) on delete cascade,
 garment text not null check(length(btrim(garment)) between 1 and 80),
 sewing numeric not null check(sewing>0 and sewing<=2000),
 finishing numeric check(finishing>=0 and finishing<=2000),
 line_id uuid,
 primary key(manufacturer_id,garment),
 foreign key(line_id,manufacturer_id) references public.factory_lines(id,manufacturer_id)
);
create index if not exists factory_garment_minutes_line_idx on public.factory_garment_minutes(line_id) where line_id is not null;
create table if not exists public.factory_schedule_plans(
 order_id uuid not null references public.orders(id) on delete cascade,
 manufacturer_id uuid not null references public.manufacturer_profiles(user_id) on delete cascade,
 line_id uuid,
 start_on date,
 finish_on date,
 revision integer not null default 1,
 updated_at timestamptz not null default now(),
 updated_by uuid references public.profiles(id) on delete set null,
 primary key(order_id,manufacturer_id),
 foreign key(line_id,manufacturer_id) references public.factory_lines(id,manufacturer_id)
);
create index if not exists factory_schedule_plans_factory_idx on public.factory_schedule_plans(manufacturer_id);
create table if not exists public.factory_schedule_events(
 id uuid primary key default gen_random_uuid(),
 manufacturer_id uuid not null references public.manufacturer_profiles(user_id) on delete cascade,
 kind text not null check(kind in('delivery','visit','maintenance','overtime','pencil')),
 on_day date not null,
 until_day date,
 title text not null check(length(btrim(title)) between 1 and 160),
 note text not null default '' check(length(note)<=500),
 order_id uuid references public.orders(id) on delete cascade,
 line_id uuid,
 half_day boolean not null default false,
 details jsonb not null default '{}' check(jsonb_typeof(details)='object' and octet_length(details::text)<=4000),
 removed_at timestamptz,
 created_by uuid references public.profiles(id) on delete set null,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 check(until_day is null or(until_day>=on_day and until_day<=on_day+365)),
 foreign key(line_id,manufacturer_id) references public.factory_lines(id,manufacturer_id)
);
create index if not exists factory_schedule_events_day_idx on public.factory_schedule_events(manufacturer_id,on_day) where removed_at is null;
create index if not exists factory_schedule_events_order_idx on public.factory_schedule_events(order_id) where order_id is not null;
create table if not exists public.factory_schedule_progress(
 manufacturer_id uuid not null references public.manufacturer_profiles(user_id) on delete cascade,
 order_id uuid not null references public.orders(id) on delete cascade,
 stage text not null check(stage in('materials','cutting','sewing','printing','embroidery','washes','finishing','qc','pack')),
 on_day date not null,
 done integer not null check(done between 0 and 1000000),
 updated_by uuid references public.profiles(id) on delete set null,
 updated_at timestamptz not null default now(),
 primary key(order_id,manufacturer_id,stage,on_day)
);
create index if not exists factory_schedule_progress_factory_idx on public.factory_schedule_progress(manufacturer_id,on_day);
create table if not exists public.factory_schedule_log(
 id uuid primary key default gen_random_uuid(),
 manufacturer_id uuid not null references public.manufacturer_profiles(user_id) on delete cascade,
 order_id uuid references public.orders(id) on delete cascade,
 kind text not null check(kind in('move','finish','delivery')),
 before_on date,
 after_on date,
 shift_days integer,
 misses_due boolean not null default false,
 reason text not null default '' check(length(reason)<=500),
 actor_id uuid references public.profiles(id) on delete set null,
 created_at timestamptz not null default now()
);
create index if not exists factory_schedule_log_factory_idx on public.factory_schedule_log(manufacturer_id,created_at desc);
create index if not exists factory_schedule_log_order_idx on public.factory_schedule_log(order_id,created_at desc);

-- Row level security and superadmin access. Factory members only use the functions below.
select public.apply_superadmin_access();
revoke all on public.factory_planning,public.factory_partners,public.factory_lines,public.factory_garment_minutes,public.factory_schedule_plans,
 public.factory_schedule_events,public.factory_schedule_progress,public.factory_schedule_log from anon;

-- The setup step "Production lines" can be handed to a team member like the others.
alter table public.factory_setup_assignments drop constraint if exists factory_setup_assignments_section_check;
alter table public.factory_setup_assignments add constraint factory_setup_assignments_section_check
 check(section in('factory','make','decoration','capacity','shipping','how','labels','lines','calendar','quality','proof','work','team'));
do $patch$declare r record;d text;begin
 for r in select p.oid from pg_proc p where p.pronamespace='public'::regnamespace and p.prokind='f' and p.proname like 'factory_setup_%' loop
  d:=pg_get_functiondef(r.oid);
  if position('when ''calendar'' then ''Calendar''' in d)>0 and position('when ''lines'' then' in d)=0 then execute replace(d,'when ''calendar'' then ''Calendar''','when ''lines'' then ''Production lines'' when ''calendar'' then ''Calendar''');end if;
 end loop;
end$patch$;

create or replace function public.schedule_enter(p_permission text default 'calendar') returns uuid
language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare f uuid:=public.current_factory_id();
begin
 if auth.uid() is null or f is null or not(public.factory_has_permission(f,p_permission) or(p_permission='any' and(public.factory_has_permission(f,'calendar') or public.factory_has_permission(f,'settings'))))
  then raise exception 'You do not have access to this factory schedule' using errcode='42501';end if;
 return f;
end $$;
revoke all on function public.schedule_enter(text) from public,anon,authenticated;

create or replace function public.schedule_option(o public.orders) returns jsonb
language sql stable set search_path=pg_catalog,public as $$
 select v from jsonb_array_elements(case when jsonb_typeof(o.price_options)='array' then o.price_options else '[]'::jsonb end) v where v->>'id'=o.selected_price_option_id limit 1
$$;
create or replace function public.schedule_units(o public.orders) returns integer
language sql stable set search_path=pg_catalog,public as $$
 select case when coalesce(public.schedule_option(o)->>'totalUnits','')~'^[1-9][0-9]{0,8}$' then(public.schedule_option(o)->>'totalUnits')::int
  else(select nullif(sum((r->>'targetTotal')::numeric),0)::int from jsonb_array_elements(case when jsonb_typeof(o.order_quantities->'bulkRuns')='array' and jsonb_array_length(o.order_quantities->'bulkRuns')>0 then o.order_quantities->'bulkRuns' else jsonb_build_array(o.order_quantities->'sample') end) r where coalesce(r->>'targetTotal','')~'^[0-9]{1,8}$') end
$$;
create or replace function public.schedule_decoration(o public.orders) returns jsonb
language sql stable set search_path=pg_catalog,public as $$
 select coalesce(jsonb_agg(distinct d.v),'[]'::jsonb) from(select nullif(btrim(coalesce(q->>'printMethod',q->>'method','')),'') v
  from jsonb_array_elements(case when jsonb_typeof(o.specifications->'decoration')='array' then o.specifications->'decoration' else '[]'::jsonb end) q) d where d.v is not null
$$;
-- The promised date, in the factory's own time zone.
create or replace function public.schedule_due(o public.orders,p_zone text) returns date
language sql stable security definer set search_path=pg_catalog,public as $$
 select(public.production_promised_at(o.production_released_at,public.schedule_option(o)) at time zone p_zone)::date
$$;
revoke all on function public.schedule_option(public.orders),public.schedule_units(public.orders),public.schedule_decoration(public.orders),public.schedule_due(public.orders,text) from public,anon,authenticated;

create or replace function public.schedule_capacity(f uuid) returns jsonb
language sql stable security definer set search_path=pg_catalog,public as $$
 select jsonb_build_object(
  'rules',jsonb_build_object('method',coalesce(p.method,'monthly'),'shiftHours',coalesce(p.shift_hours,8),'efficiency',coalesce(p.efficiency,80),'bufferDays',coalesce(p.buffer_days,3),
    'overtime',coalesce(p.overtime,0),'warnOver',coalesce(p.warn_over,90),'pencilQuotes',coalesce(p.pencil_quotes,true),'confirmedAt',p.confirmed_at,'askedAt',p.asked_at),
  'lines',coalesce((select jsonb_agg(jsonb_build_object('id',l.id,'area',l.area,'name',l.name,'garments',to_jsonb(l.garments),'machines',l.machines,'people',l.people,'shifts',l.shifts,'lead',l.lead,'dailyUnits',l.daily_units,'partnerId',l.partner_id) order by l.position,l.created_at,l.id)
    from public.factory_lines l where l.manufacturer_id=f and l.archived_at is null),'[]'::jsonb),
  'minutes',coalesce((select jsonb_agg(jsonb_build_object('garment',g.garment,'sewing',g.sewing,'finishing',g.finishing,'lineId',g.line_id) order by g.garment) from public.factory_garment_minutes g where g.manufacturer_id=f),'[]'::jsonb),
  'partners',coalesce((select jsonb_agg(jsonb_build_object('id',x.id,'name',x.name,'service',x.service,'days',x.days) order by x.created_at,x.id) from public.factory_partners x where x.manufacturer_id=f and x.archived_at is null),'[]'::jsonb),
  'monthly',m.monthly_capacity,'garments',to_jsonb(m.garments),'workdays',to_jsonb(m.calendar_workdays),'timezone',m.calendar_timezone,'revision',m.calendar_revision)
 from public.manufacturer_profiles m left join public.factory_planning p on p.manufacturer_id=m.user_id where m.user_id=f
$$;
revoke all on function public.schedule_capacity(uuid) from public,anon,authenticated;

-- Everything the planner needs for one factory. p_root shows real order names (superadmin); p_check applies the member's own order access:
-- hidden orders still take up capacity, but without a name or id.
create or replace function public.schedule_facts(f uuid,p_root boolean,p_check boolean) returns jsonb
language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare v_orders jsonb;base jsonb;today date;tz text;
begin
 select coalesce(calendar_timezone,'UTC') into tz from public.manufacturer_profiles where user_id=f;
 today:=(now() at time zone tz)::date;
 select coalesce(jsonb_agg(jsonb_build_object(
   'id',case when v.visible then o.id end,'key',md5(o.id::text||f::text),
   'name',case when not v.visible then null when p_root then o.product_name else public.factory_safe_order_title(o.product_name,o.garment_type,o.user_id,o.contact_name,o.contact_email) end,
   'garment',coalesce(o.garment_type,''),'units',public.schedule_units(o),
   'state',case when o.status in('paid','processing') then case when o.production_released_at is not null then 'active' else 'waiting' end else 'quote' end,
   'createdOn',(o.created_at at time zone tz)::date,'releasedOn',(o.production_released_at at time zone tz)::date,'dueOn',public.schedule_due(o,tz),
   'stage',case when o.qc_status='approved' then 'pack' when o.qc_status in('pending_review','changes_required') then 'quality_control' else public.production_stage_key(coalesce(u.stage,'preparation')) end,
   'rework',o.qc_status is not distinct from 'changes_required',
   'stageOn',(coalesce(t.stage_started_at,u.created_at,o.production_released_at) at time zone tz)::date,
   'history',coalesce((select jsonb_agg(jsonb_build_object('stage',h.stage,'on',h.d) order by h.d) from(select public.production_stage_key(e.stage) stage,min((e.created_at at time zone tz)::date) d from public.order_production_updates e where e.order_id=o.id and e.manufacturer_id=f group by 1) h),'[]'::jsonb),
   'expectedOn',(t.override_completion at time zone tz)::date,
   'stages',coalesce(t.config,mt.config,public.production_default_timeline(f))->'stages',
   'problem',case when v.visible then nullif(btrim(coalesce((select b->>'reason' from jsonb_array_elements(coalesce(t.blocks,'[]'::jsonb)) b where b->>'resolved' is distinct from 'true' limit 1),u.delay_reason,'')),'') end,
   'decoration',public.schedule_decoration(o),
   'lineId',p.line_id,'startOn',p.start_on,'finishOn',p.finish_on,'revision',coalesce(p.revision,0),
   'progress',coalesce((select jsonb_agg(jsonb_build_object('stage',g.stage,'on',g.on_day,'done',g.done) order by g.on_day) from public.factory_schedule_progress g where g.order_id=o.id and g.manufacturer_id=f),'[]'::jsonb)
  ) order by o.created_at,o.id),'[]'::jsonb) into v_orders
 from public.orders o cross join lateral(select(not p_check or public.single_factory_order_visible(o.id)) visible) v
  left join public.order_production_timelines t on t.order_id=o.id and t.manufacturer_id=f
  left join public.manufacturer_production_timelines mt on mt.manufacturer_id=f
  left join public.factory_schedule_plans p on p.order_id=o.id and p.manufacturer_id=f
  left join lateral(select w.stage,w.created_at,w.delay_reason from public.order_production_updates w where w.order_id=o.id and w.manufacturer_id=f order by w.version desc limit 1) u on true
 where o.assigned_manufacturer_id=f and o.kind='production' and o.fully_dispatched_at is null
  and(o.status in('paid','processing') or(o.factory_status='quoted' and o.status in('submitted','priced','awaiting_payment') and coalesce(o.quote_expires_at,now()+interval '1 day')>now()));
 select public.schedule_capacity(f)||jsonb_build_object('id',f,'name',m.factory_name,'city',coalesce(m.city,''),'country',coalesce(m.country,''),'today',today,'orders',v_orders,
   'closures',coalesce((select jsonb_agg(jsonb_build_object('id',a.id,'start',a.starts_on,'end',a.ends_on,'reason',a.reason,'revision',a.revision) order by a.starts_on) from public.manufacturer_availability a where a.manufacturer_id=f and a.status='approved' and a.ends_on>=today-90),'[]'::jsonb),
   'events',coalesce((select jsonb_agg(jsonb_build_object('id',e.id,'kind',e.kind,'on',e.on_day,'until',e.until_day,'title',e.title,'note',e.note,'orderId',e.order_id,'lineId',e.line_id,'halfDay',e.half_day,'details',e.details) order by e.on_day,e.created_at)
     from public.factory_schedule_events e where e.manufacturer_id=f and e.removed_at is null and coalesce(e.until_day,e.on_day)>=today-90 and(not p_check or e.order_id is null or public.single_factory_order_visible(e.order_id))),'[]'::jsonb),
   'log',coalesce((select jsonb_agg(l.j order by l.at desc) from(select g.created_at at,jsonb_build_object('id',g.id,'at',g.created_at,'orderId',g.order_id,
       'order',case when p_root then o.product_name else public.factory_safe_order_title(o.product_name,o.garment_type,o.user_id,o.contact_name,o.contact_email) end,
       'kind',g.kind,'before',g.before_on,'after',g.after_on,'days',g.shift_days,'missesDue',g.misses_due,'reason',g.reason,'who',coalesce(nullif(btrim(tm.member_name),''),nullif(btrim(pr.full_name),''),'')) j
     from public.factory_schedule_log g left join public.orders o on o.id=g.order_id left join public.profiles pr on pr.id=g.actor_id left join public.manufacturer_team_members tm on tm.manufacturer_id=f and tm.user_id=g.actor_id
     where g.manufacturer_id=f and(not p_check or g.order_id is null or public.single_factory_order_visible(g.order_id)) order by g.created_at desc limit 60) l),'[]'::jsonb))
  into base from public.manufacturer_profiles m where m.user_id=f;
 return base;
end $$;
revoke all on function public.schedule_facts(uuid,boolean,boolean) from public,anon,authenticated;

create or replace function public.factory_schedule() returns jsonb
language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare f uuid:=public.schedule_enter('calendar');
begin return public.schedule_facts(f,false,true);end $$;

create or replace function public.factory_capacity() returns jsonb
language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare f uuid:=public.schedule_enter('any');
begin return public.schedule_capacity(f);end $$;

create or replace function public.admin_schedule() returns jsonb
language plpgsql stable security definer set search_path=pg_catalog,public as $$
begin
 if not coalesce(public.is_superadmin(),false) then raise exception 'Superadmin authorization required' using errcode='42501';end if;
 return jsonb_build_object(
  'staleDays',coalesce((select case when value->>'capacityStaleDays'~'^[0-9]{1,4}$' then(value->>'capacityStaleDays')::int end from public.platform_settings where key='matching_rules'),30),
  'factories',coalesce((select jsonb_agg(public.schedule_facts(m.user_id,true,false)||jsonb_build_object(
     'capabilities',(select coalesce(jsonb_agg(c.key),'[]'::jsonb) from jsonb_each_text(case when jsonb_typeof(m.profile_details->'capabilitiesMap')='object' then m.profile_details->'capabilitiesMap' else '{}'::jsonb end) c where c.value in('in_house','outsourced')),
     'regions',to_jsonb(m.shipping_regions),'setup',coalesce(m.profile_details->'factorySetup'->'done','[]'::jsonb),'verified',public.factory_is_verified(m.user_id),
     'record',(select jsonb_build_object('orders',count(*),'onTime',count(*) filter(where d.sent<=d.due)) from(select o.fully_dispatched_at sent,public.production_promised_at(o.production_released_at,public.schedule_option(o)) due
        from public.orders o where o.assigned_manufacturer_id=m.user_id and o.kind='production' and o.fully_dispatched_at>now()-interval '1 year') d where d.due is not null)) order by m.factory_name)
    from public.manufacturer_profiles m where m.onboarding_complete and m.status is distinct from 'paused'),'[]'::jsonb),
  'openOrders',coalesce((select jsonb_agg(q.j order by q.at desc) from(select o.created_at at,jsonb_build_object('id',o.id,'name',o.product_name,'garment',coalesce(o.garment_type,''),'units',public.schedule_units(o),
      'country',coalesce(o.delivery_address->>'country',''),'decoration',public.schedule_decoration(o)) j
     from public.orders o where o.kind='production' and o.assigned_manufacturer_id is null and o.status='submitted' order by o.created_at desc limit 100) q),'[]'::jsonb));
end $$;

-- Capacity & lines (settings permission). Every save also confirms that the numbers are current.
create or replace function public.schedule_touch_capacity(f uuid) returns void
language sql security definer set search_path=pg_catalog,public as $$
 insert into public.factory_planning(manufacturer_id,confirmed_at,updated_by) values(f,now(),public.team_actor())
 on conflict(manufacturer_id) do update set confirmed_at=now(),asked_at=null,updated_at=now(),updated_by=excluded.updated_by
$$;
revoke all on function public.schedule_touch_capacity(uuid) from public,anon,authenticated;

-- An empty change only confirms that the saved capacity is still right.
create or replace function public.factory_planning_save(p_rules jsonb default '{}') returns jsonb
language plpgsql security definer set search_path=pg_catalog,public as $$
declare f uuid:=public.schedule_enter(case when coalesce(p_rules,'{}')='{}'::jsonb then 'any' else 'settings' end);
begin
 if jsonb_typeof(p_rules) is distinct from 'object' or exists(select 1 from jsonb_object_keys(p_rules) k where k not in('method','shiftHours','efficiency','bufferDays','overtime','warnOver','pencilQuotes')) then raise exception 'Unknown planning rule';end if;
 if p_rules->>'method'='lines' and not exists(select 1 from public.factory_lines where manufacturer_id=f and area='sewing' and archived_at is null) then raise exception 'Add a sewing line first';end if;
 perform public.schedule_touch_capacity(f);
 update public.factory_planning set method=coalesce(p_rules->>'method',method),shift_hours=coalesce((p_rules->>'shiftHours')::numeric,shift_hours),efficiency=coalesce((p_rules->>'efficiency')::int,efficiency),
  buffer_days=coalesce((p_rules->>'bufferDays')::int,buffer_days),overtime=coalesce((p_rules->>'overtime')::int,overtime),warn_over=coalesce((p_rules->>'warnOver')::int,warn_over),pencil_quotes=coalesce((p_rules->>'pencilQuotes')::boolean,pencil_quotes) where manufacturer_id=f;
 return public.schedule_capacity(f);
exception when check_violation or invalid_text_representation or numeric_value_out_of_range then raise exception 'That value is outside the allowed range' using errcode='22023';
end $$;

create or replace function public.factory_line_save(p_id uuid,p_line jsonb,p_remove boolean default false) returns jsonb
language plpgsql security definer set search_path=pg_catalog,public as $$
declare f uuid:=public.schedule_enter('settings');partner uuid;made text[];
begin
 perform pg_advisory_xact_lock(hashtextextended('lines:'||f::text,0));
 if p_id is not null and not exists(select 1 from public.factory_lines where id=p_id and manufacturer_id=f and archived_at is null) then raise exception 'This line no longer exists. Refresh and try again';end if;
 if p_remove then
  update public.factory_lines set archived_at=now() where id=p_id and manufacturer_id=f;
  update public.factory_garment_minutes set line_id=null where line_id=p_id and manufacturer_id=f;
  update public.factory_schedule_plans set line_id=null,revision=revision+1 where line_id=p_id and manufacturer_id=f;
  if not exists(select 1 from public.factory_lines where manufacturer_id=f and area='sewing' and archived_at is null) then update public.factory_planning set method='monthly' where manufacturer_id=f;end if;
 else
  if jsonb_typeof(p_line) is distinct from 'object' or length(btrim(coalesce(p_line->>'name','')))=0 then raise exception 'Give the line a name';end if;
  partner:=nullif(p_line->>'partnerId','')::uuid;
  if partner is not null and not exists(select 1 from public.factory_partners where id=partner and manufacturer_id=f and archived_at is null) then raise exception 'Choose one of your partners';end if;
  if p_line->>'area'='sewing' and nullif(p_line->>'machines','') is null and nullif(p_line->>'people','') is null then raise exception 'Add the machines or people on this line';end if;
  if p_line->>'area'<>'sewing' and partner is null and nullif(p_line->>'dailyUnits','') is null then raise exception 'Add how many pieces a day, or choose a partner';end if;
  made:=array(select jsonb_array_elements_text(case when jsonb_typeof(p_line->'garments')='array' then p_line->'garments' else '[]'::jsonb end));
  if p_id is null then
   if(select count(*) from public.factory_lines where manufacturer_id=f and archived_at is null)>=60 then raise exception 'A factory can have up to 60 lines';end if;
   insert into public.factory_lines(manufacturer_id,area,name,garments,machines,people,shifts,lead,daily_units,partner_id,position)
   values(f,p_line->>'area',btrim(p_line->>'name'),made,nullif(p_line->>'machines','')::int,nullif(p_line->>'people','')::int,coalesce(nullif(p_line->>'shifts','')::int,1),btrim(coalesce(p_line->>'lead','')),nullif(p_line->>'dailyUnits','')::int,partner,
    coalesce((select max(position)+1 from public.factory_lines where manufacturer_id=f),0));
  else
   update public.factory_lines set name=btrim(p_line->>'name'),garments=made,machines=nullif(p_line->>'machines','')::int,people=nullif(p_line->>'people','')::int,
    shifts=coalesce(nullif(p_line->>'shifts','')::int,1),lead=btrim(coalesce(p_line->>'lead','')),daily_units=nullif(p_line->>'dailyUnits','')::int,partner_id=partner where id=p_id and manufacturer_id=f;
  end if;
 end if;
 perform public.schedule_touch_capacity(f);
 return public.schedule_capacity(f);
exception when check_violation or invalid_text_representation or not_null_violation or numeric_value_out_of_range then raise exception 'Check the line details and try again' using errcode='22023';
end $$;

create or replace function public.factory_minutes_save(p_rows jsonb) returns jsonb
language plpgsql security definer set search_path=pg_catalog,public as $$
declare f uuid:=public.schedule_enter('settings');r jsonb;line uuid;
begin
 if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows)>120 then raise exception 'Check the garment times and try again';end if;
 for r in select value from jsonb_array_elements(p_rows) loop
  line:=nullif(r->>'lineId','')::uuid;
  if line is not null and not exists(select 1 from public.factory_lines where id=line and manufacturer_id=f and area='sewing' and archived_at is null) then raise exception 'Choose one of your sewing lines';end if;
  if nullif(r->>'sewing','') is null then delete from public.factory_garment_minutes where manufacturer_id=f and garment=btrim(r->>'garment');
  else insert into public.factory_garment_minutes(manufacturer_id,garment,sewing,finishing,line_id) values(f,btrim(r->>'garment'),(r->>'sewing')::numeric,nullif(r->>'finishing','')::numeric,line)
   on conflict(manufacturer_id,garment) do update set sewing=excluded.sewing,finishing=excluded.finishing,line_id=excluded.line_id;end if;
 end loop;
 perform public.schedule_touch_capacity(f);
 return public.schedule_capacity(f);
exception when check_violation or invalid_text_representation or not_null_violation then raise exception 'Use a time between 0 and 2,000 minutes' using errcode='22023';
end $$;

create or replace function public.factory_partner_save(p_id uuid,p_partner jsonb,p_remove boolean default false) returns jsonb
language plpgsql security definer set search_path=pg_catalog,public as $$
declare f uuid:=public.schedule_enter('settings');
begin
 if p_id is not null and not exists(select 1 from public.factory_partners where id=p_id and manufacturer_id=f and archived_at is null) then raise exception 'This partner no longer exists. Refresh and try again';end if;
 if p_remove then
  if exists(select 1 from public.factory_lines where partner_id=p_id and manufacturer_id=f and archived_at is null) then raise exception 'One of your areas uses this partner. Change that area first';end if;
  update public.factory_partners set archived_at=now() where id=p_id and manufacturer_id=f;
 elsif p_id is null then
  if(select count(*) from public.factory_partners where manufacturer_id=f and archived_at is null)>=60 then raise exception 'A factory can have up to 60 partners';end if;
  insert into public.factory_partners(manufacturer_id,name,service,days) values(f,btrim(p_partner->>'name'),p_partner->>'service',(p_partner->>'days')::int);
 else update public.factory_partners set name=btrim(p_partner->>'name'),service=p_partner->>'service',days=(p_partner->>'days')::int where id=p_id and manufacturer_id=f;end if;
 perform public.schedule_touch_capacity(f);
 return public.schedule_capacity(f);
exception when check_violation or invalid_text_representation or not_null_violation or numeric_value_out_of_range then raise exception 'Add a name, a service and 1 to 180 days' using errcode='22023';
end $$;

-- Planning an order (calendar permission). The promised due date is never touched and the brand is never told from here.
create or replace function public.schedule_order(p_order uuid,f uuid) returns public.orders
language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare o public.orders%rowtype;
begin
 select * into o from public.orders where id=p_order and assigned_manufacturer_id=f and fully_dispatched_at is null and public.single_factory_order_visible(id);
 if not found then raise exception 'This order is not on your schedule' using errcode='42501';end if;
 return o;
end $$;
revoke all on function public.schedule_order(uuid,uuid) from public,anon,authenticated;

create or replace function public.factory_schedule_move(p_order uuid,p_start date,p_line uuid,p_reason text,p_before date,p_after date,p_days integer,p_revision integer) returns jsonb
language plpgsql security definer set search_path=pg_catalog,public as $$
declare f uuid:=public.schedule_enter('calendar');o public.orders%rowtype;tz text;
begin
 o:=public.schedule_order(p_order,f);
 if length(btrim(coalesce(p_reason,'')))<3 or length(p_reason)>500 then raise exception 'Add a short reason for the log';end if;
 if p_start is not null and(p_start<current_date-1 or p_start>current_date+730) then raise exception 'Choose a start date from today onwards';end if;
 if p_line is not null and not exists(select 1 from public.factory_lines where id=p_line and manufacturer_id=f and area='sewing' and archived_at is null) then raise exception 'Choose one of your sewing lines';end if;
 perform pg_advisory_xact_lock(hashtextextended('plan:'||p_order::text,0));
 if coalesce((select revision from public.factory_schedule_plans where order_id=p_order and manufacturer_id=f),0) is distinct from coalesce(p_revision,0) then raise exception 'Someone else moved this order. Refresh and try again';end if;
 insert into public.factory_schedule_plans(order_id,manufacturer_id,line_id,start_on,updated_by) values(p_order,f,p_line,p_start,public.team_actor())
  on conflict(order_id,manufacturer_id) do update set line_id=excluded.line_id,start_on=excluded.start_on,revision=factory_schedule_plans.revision+1,updated_at=now(),updated_by=excluded.updated_by;
 select calendar_timezone into tz from public.manufacturer_profiles where user_id=f;
 insert into public.factory_schedule_log(manufacturer_id,order_id,kind,before_on,after_on,shift_days,misses_due,reason,actor_id)
  values(f,p_order,'move',p_before,p_after,p_days,coalesce(p_after>public.schedule_due(o,tz),false),btrim(p_reason),public.team_actor());
 return public.schedule_facts(f,false,true);
end $$;

create or replace function public.factory_schedule_finish(p_order uuid,p_finish date,p_reason text,p_before date) returns jsonb
language plpgsql security definer set search_path=pg_catalog,public as $$
declare f uuid:=public.schedule_enter('calendar');o public.orders%rowtype;tz text;
begin
 o:=public.schedule_order(p_order,f);
 if length(btrim(coalesce(p_reason,'')))<3 or length(p_reason)>500 then raise exception 'Add a short reason for the log';end if;
 if p_finish is null or p_finish<current_date-1 or p_finish>current_date+730 then raise exception 'Choose a finish date from today onwards';end if;
 insert into public.factory_schedule_plans(order_id,manufacturer_id,finish_on,updated_by) values(p_order,f,p_finish,public.team_actor())
  on conflict(order_id,manufacturer_id) do update set finish_on=excluded.finish_on,revision=factory_schedule_plans.revision+1,updated_at=now(),updated_by=excluded.updated_by;
 select calendar_timezone into tz from public.manufacturer_profiles where user_id=f;
 insert into public.factory_schedule_log(manufacturer_id,order_id,kind,before_on,after_on,misses_due,reason,actor_id)
  values(f,p_order,'finish',p_before,p_finish,coalesce(p_finish>public.schedule_due(o,tz),false),btrim(p_reason),public.team_actor());
 return public.schedule_facts(f,false,true);
end $$;

create or replace function public.factory_schedule_event_save(p_id uuid,p_event jsonb,p_remove boolean default false) returns jsonb
language plpgsql security definer set search_path=pg_catalog,public as $$
declare f uuid:=public.schedule_enter('calendar');old public.factory_schedule_events%rowtype;target uuid;line uuid;allowed integer;
begin
 if p_id is not null then
  select * into old from public.factory_schedule_events where id=p_id and manufacturer_id=f and removed_at is null for update;
  if not found then raise exception 'This entry was already removed. Refresh and try again';end if;
  if old.order_id is not null then perform public.schedule_order(old.order_id,f);end if;
 end if;
 if p_remove then
  update public.factory_schedule_events set removed_at=now(),updated_at=now() where id=p_id;
  return public.schedule_facts(f,false,true);
 end if;
 if jsonb_typeof(p_event) is distinct from 'object' then raise exception 'Check the entry and try again';end if;
 target:=nullif(p_event->>'orderId','')::uuid;line:=nullif(p_event->>'lineId','')::uuid;
 if target is not null then perform public.schedule_order(target,f);end if;
 if line is not null and not exists(select 1 from public.factory_lines where id=line and manufacturer_id=f and archived_at is null) then raise exception 'Choose one of your lines';end if;
 if(p_event->>'on')::date<current_date-1 or(p_event->>'on')::date>current_date+730 then raise exception 'Choose a date from today onwards';end if;
 if coalesce(old.kind,p_event->>'kind')='overtime' then
  perform pg_advisory_xact_lock(hashtextextended('overtime:'||f::text,0));
  select overtime into allowed from public.factory_planning where manufacturer_id=f;
  if(select count(*) from public.factory_schedule_events where manufacturer_id=f and kind='overtime' and removed_at is null and id is distinct from p_id and date_trunc('month',on_day)=date_trunc('month',(p_event->>'on')::date))>=coalesce(allowed,0) then raise exception 'You have used all the overtime days you allow this month';end if;
 end if;
 if p_id is null then
  if(select count(*) from public.factory_schedule_events where manufacturer_id=f and removed_at is null and coalesce(until_day,on_day)>=current_date)>=500 then raise exception 'Remove old entries before adding more';end if;
  insert into public.factory_schedule_events(manufacturer_id,kind,on_day,until_day,title,note,order_id,line_id,half_day,details,created_by)
  values(f,p_event->>'kind',(p_event->>'on')::date,nullif(p_event->>'until','')::date,btrim(p_event->>'title'),coalesce(p_event->>'note',''),target,line,coalesce((p_event->>'halfDay')::boolean,false),coalesce(p_event->'details','{}'::jsonb),public.team_actor());
 else
  update public.factory_schedule_events set on_day=(p_event->>'on')::date,until_day=nullif(p_event->>'until','')::date,title=btrim(p_event->>'title'),note=coalesce(p_event->>'note',''),order_id=target,line_id=line,half_day=coalesce((p_event->>'halfDay')::boolean,false),updated_at=now() where id=p_id;
  if old.kind='delivery' and old.on_day is distinct from(p_event->>'on')::date then
   insert into public.factory_schedule_log(manufacturer_id,order_id,kind,before_on,after_on,reason,actor_id) values(f,target,'delivery',old.on_day,(p_event->>'on')::date,coalesce(p_event->>'note',''),public.team_actor());end if;
 end if;
 return public.schedule_facts(f,false,true);
exception when check_violation or invalid_text_representation or not_null_violation or datetime_field_overflow or invalid_datetime_format then raise exception 'Check the entry and try again' using errcode='22023';
end $$;

create or replace function public.factory_schedule_progress_save(p_order uuid,p_stage text,p_day date,p_done integer) returns jsonb
language plpgsql security definer set search_path=pg_catalog,public as $$
declare f uuid:=public.schedule_enter('calendar');
begin
 perform public.schedule_order(p_order,f);
 if p_day is null or p_day>current_date+1 or p_day<current_date-31 then raise exception 'Record pieces for today or the last month';end if;
 insert into public.factory_schedule_progress(manufacturer_id,order_id,stage,on_day,done,updated_by) values(f,p_order,p_stage,p_day,p_done,public.team_actor())
  on conflict(order_id,manufacturer_id,stage,on_day) do update set done=excluded.done,updated_by=excluded.updated_by,updated_at=now();
 return public.schedule_facts(f,false,true);
exception when check_violation or not_null_violation then raise exception 'Enter how many pieces were done' using errcode='22023';
end $$;

-- A private read-only calendar address. Resetting it stops the old address at once.
create or replace function public.factory_calendar_link(p_reset boolean default false) returns text
language plpgsql security definer set search_path=pg_catalog,public as $$
declare f uuid:=public.schedule_enter('calendar');result text;
begin
 insert into public.factory_planning(manufacturer_id) values(f) on conflict do nothing;
 update public.factory_planning set calendar_token=case when p_reset or calendar_token is null then replace(gen_random_uuid()::text||gen_random_uuid()::text,'-','') else calendar_token end where manufacturer_id=f returning calendar_token into result;
 return result;
end $$;
create or replace function public.factory_calendar_feed(p_token text) returns jsonb
language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare f uuid;
begin
 if p_token is null or p_token!~'^[0-9a-f]{64}$' then return null;end if;
 select manufacturer_id into f from public.factory_planning where calendar_token=p_token;
 return case when f is not null then public.schedule_facts(f,false,false)-'log' end;
end $$;
revoke all on function public.factory_calendar_feed(text) from public,anon,authenticated;
grant execute on function public.factory_calendar_feed(text) to service_role;

create or replace function public.admin_schedule_ask_capacity(p_factories uuid[]) returns integer
language plpgsql security definer set search_path=pg_catalog,public as $$
declare f uuid;n integer:=0;
begin
 if not coalesce(public.is_superadmin(),false) then raise exception 'Superadmin authorization required' using errcode='42501';end if;
 if coalesce(cardinality(p_factories),0) not between 1 and 200 then raise exception 'Choose a factory to ask';end if;
 for f in select distinct m.user_id from public.manufacturer_profiles m where m.user_id=any(p_factories) and m.onboarding_complete loop
  insert into public.factory_planning(manufacturer_id,asked_at) values(f,now()) on conflict(manufacturer_id) do update set asked_at=now() where factory_planning.asked_at is null or factory_planning.asked_at<now()-interval '1 day';
  if found then
   n:=n+1;
   perform public.notify_manufacturer(f,'capacity','Is your capacity still right?','Ceriga would like you to check your lines and monthly capacity. It takes a minute and keeps your schedule accurate.','/manufacturer/schedule?view=capacity',null);
  end if;
 end loop;
 return n;
end $$;

do $grants$declare s text;begin
 foreach s in array array['factory_schedule()','factory_capacity()','admin_schedule()','factory_planning_save(jsonb)','factory_line_save(uuid,jsonb,boolean)','factory_minutes_save(jsonb)','factory_partner_save(uuid,jsonb,boolean)',
  'factory_schedule_move(uuid,date,uuid,text,date,date,integer,integer)','factory_schedule_finish(uuid,date,text,date)','factory_schedule_event_save(uuid,jsonb,boolean)','factory_schedule_progress_save(uuid,text,date,integer)',
  'factory_calendar_link(boolean)','admin_schedule_ask_capacity(uuid[])'] loop
  execute format('revoke all on function public.%s from public,anon',s);execute format('grant execute on function public.%s to authenticated',s);
 end loop;
end$grants$;
notify pgrst,'reload schema';
commit;
