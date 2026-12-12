-- Builder session tracking: how long customers actively work in the builder, which steps and tools they use,
-- and where sessions end. Customers write only through validated RPCs; super admins read everything.
begin;

create table if not exists public.builder_sessions (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  project_id uuid references public.projects(id) on delete set null,
  garment_type text check (garment_type is null or length(garment_type) between 1 and 40),
  device text not null default 'desktop' check (device in ('desktop','tablet','mobile')),
  started_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  ended_at timestamptz,
  active_seconds integer not null default 0 check (active_seconds between 0 and 86400),
  first_edit_at timestamptz,
  first_step integer check (first_step between 1 and 13),
  last_step integer check (last_step between 1 and 13),
  saved boolean not null default false,
  exported boolean not null default false,
  order_started boolean not null default false
);
create index if not exists builder_sessions_started_idx on public.builder_sessions (started_at desc);
create index if not exists builder_sessions_user_idx on public.builder_sessions (user_id, started_at desc);
create index if not exists builder_sessions_project_idx on public.builder_sessions (project_id) where project_id is not null;

create table if not exists public.builder_session_events (
  id bigint generated always as identity primary key,
  session_id uuid not null references public.builder_sessions(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  event_type text not null check (event_type in ('step_viewed','first_edit','feature_used','design_saved','artwork_uploaded','artwork_upload_failed','techpack_exported','techpack_export_failed','order_started','session_ended')),
  step integer check (step between 1 and 13),
  feature text check (feature is null or feature in ('sizing','fabrics','construction','artwork','labels_packaging','quantities','review')),
  quantity integer not null default 1 check (quantity between 1 and 1000),
  occurred_at timestamptz not null default now()
);
create index if not exists builder_session_events_session_idx on public.builder_session_events (session_id, occurred_at);
create index if not exists builder_session_events_type_idx on public.builder_session_events (event_type, occurred_at desc);
create index if not exists builder_session_events_user_idx on public.builder_session_events (user_id, occurred_at desc);

alter table public.builder_sessions enable row level security;
alter table public.builder_session_events enable row level security;
drop policy if exists builder_sessions_select_own on public.builder_sessions;
create policy builder_sessions_select_own on public.builder_sessions for select to authenticated using (user_id = auth.uid());
drop policy if exists builder_session_events_select_own on public.builder_session_events;
create policy builder_session_events_select_own on public.builder_session_events for select to authenticated using (user_id = auth.uid());

-- Starts (or resumes) a session with a client-generated id so tracking never blocks the builder.
create or replace function public.builder_session_start(p_session uuid, p_project uuid default null, p_garment text default null, p_device text default 'desktop', p_step integer default 1)
returns void language plpgsql security definer set search_path=pg_catalog,public as $$
declare uid uuid:=auth.uid();
begin
 if uid is null then raise exception 'Sign in required' using errcode='42501'; end if;
 if p_session is null then raise exception 'Session id required' using errcode='22023'; end if;
 if p_device is null or p_device not in ('desktop','tablet','mobile') then raise exception 'Unknown device' using errcode='22023'; end if;
 if p_step is null or p_step<1 or p_step>13 then raise exception 'Unknown builder step' using errcode='22023'; end if;
 if p_garment is not null and length(p_garment) not between 1 and 40 then raise exception 'Unknown garment' using errcode='22023'; end if;
 if p_project is not null and not exists(select 1 from public.projects where id=p_project and user_id=uid) then raise exception 'Project not found' using errcode='42501'; end if;
 if exists(select 1 from public.builder_sessions where id=p_session and user_id<>uid) then raise exception 'Session not found' using errcode='42501'; end if;
 if not exists(select 1 from public.builder_sessions where id=p_session)
    and (select count(*) from public.builder_sessions where user_id=uid and started_at>now()-interval '1 day')>=300 then
  raise exception 'Too many builder sessions today' using errcode='54000';
 end if;
 insert into public.builder_sessions(id,user_id,project_id,garment_type,device,first_step,last_step)
 values(p_session,uid,p_project,p_garment,p_device,p_step,p_step)
 on conflict (id) do update set last_seen_at=now(),project_id=coalesce(excluded.project_id,builder_sessions.project_id),ended_at=null;
end$$;

-- Records a batch of events and the active time so far. Active time only grows and never exceeds wall-clock time.
create or replace function public.builder_session_track(p_session uuid, p_active_seconds integer, p_last_step integer default null, p_project uuid default null, p_events jsonb default '[]'::jsonb)
returns void language plpgsql security definer set search_path=pg_catalog,public as $$
declare uid uuid:=auth.uid(); s public.builder_sessions; e jsonb; kind text; feat text; stp integer; qty integer; at timestamptz;
begin
 if uid is null then raise exception 'Sign in required' using errcode='42501'; end if;
 select * into s from public.builder_sessions where id=p_session and user_id=uid for update;
 if not found then raise exception 'Session not found' using errcode='42501'; end if;
 if s.started_at<now()-interval '1 day' then raise exception 'Session has expired' using errcode='22023'; end if;
 if p_active_seconds is null or p_active_seconds<0 then raise exception 'Invalid active time' using errcode='22023'; end if;
 if p_last_step is not null and (p_last_step<1 or p_last_step>13) then raise exception 'Unknown builder step' using errcode='22023'; end if;
 if jsonb_typeof(coalesce(p_events,'[]'::jsonb))<>'array' or jsonb_array_length(coalesce(p_events,'[]'::jsonb))>60 then raise exception 'Too many events' using errcode='22023'; end if;
 if p_project is not null and not exists(select 1 from public.projects where id=p_project and user_id=uid) then raise exception 'Project not found' using errcode='42501'; end if;
 for e in select * from jsonb_array_elements(coalesce(p_events,'[]'::jsonb)) loop
  kind:=e->>'type'; feat:=nullif(e->>'feature','');
  stp:=case when e ? 'step' and (e->>'step') ~ '^[0-9]{1,2}$' then (e->>'step')::integer end;
  qty:=case when e ? 'quantity' and (e->>'quantity') ~ '^[0-9]{1,4}$' then least((e->>'quantity')::integer,1000) else 1 end;
  at:=case when e ? 'at' then least(greatest((e->>'at')::timestamptz,s.started_at),now()) else now() end;
  insert into public.builder_session_events(session_id,user_id,event_type,step,feature,quantity,occurred_at)
  values(s.id,uid,kind,stp,feat,greatest(qty,1),at);
  if kind='first_edit' and s.first_edit_at is null then s.first_edit_at:=at; end if;
  if kind='design_saved' then s.saved:=true; end if;
  if kind='techpack_exported' then s.exported:=true; end if;
  if kind='order_started' then s.order_started:=true; end if;
  if kind='session_ended' then s.ended_at:=at; end if;
 end loop;
 update public.builder_sessions set
  active_seconds=greatest(active_seconds,least(p_active_seconds,86400,ceil(extract(epoch from now()-started_at))::integer)),
  last_step=coalesce(p_last_step,last_step),project_id=coalesce(p_project,project_id),last_seen_at=now(),
  first_edit_at=s.first_edit_at,saved=s.saved,exported=s.exported,order_started=s.order_started,
  ended_at=case when s.ended_at is not null then s.ended_at else null end
 where id=s.id;
end$$;

revoke all on function public.builder_session_start(uuid,uuid,text,text,integer) from public,anon,authenticated;
revoke all on function public.builder_session_track(uuid,integer,integer,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.builder_session_start(uuid,uuid,text,text,integer) to authenticated;
grant execute on function public.builder_session_track(uuid,integer,integer,uuid,jsonb) to authenticated;

-- Session metrics for the superadmin Statistics page.
create or replace function public.admin_statistics_sessions(p_days integer default 30)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare since_at timestamptz; result jsonb;
begin
 if auth.uid() is null or not coalesce(public.is_superadmin(),false) then raise exception 'Superadmin access required' using errcode='42501'; end if;
 if p_days is null or p_days<1 or p_days>3660 then raise exception 'Reporting period must be between 1 and 3660 days' using errcode='22023'; end if;
 since_at:=now()-make_interval(days=>p_days);
 with s as (select * from public.builder_sessions where started_at>=since_at),
 ev as (select e.* from public.builder_session_events e join s on s.id=e.session_id),
 o as (select distinct user_id from public.orders where kind='production' and status not in('draft','admin_draft','cancelled') and created_at>=since_at),
 outcomes as (select s.*,case when s.user_id in(select user_id from o) and s.order_started then 'ordered' when s.exported then 'exported' when s.saved then 'saved' else 'left' end outcome from s),
 ends as (select last_step step,count(*) sessions,round((percentile_cont(.5) within group(order by active_seconds))::numeric) median_active from outcomes where outcome='left' and last_step is not null group by last_step),
 feature_users as (select feature,user_id,count(distinct session_id) session_count,sum(quantity) uses from ev where event_type='feature_used' and feature is not null group by feature,user_id),
 features as (select feature,count(*) users,sum(uses) uses,count(*) filter(where session_count>=2) repeat_users from feature_users group by feature),
 first_edit as (select extract(epoch from first_edit_at-started_at) secs from s where first_edit_at is not null)
 select jsonb_build_object(
  'trackingSince',(select min(started_at) from public.builder_sessions),
  'sessions',(select count(*) from s),
  'users',(select count(distinct user_id) from s),
  'totalActiveSeconds',coalesce((select sum(active_seconds) from s),0),
  'medianActiveSeconds',(select round((percentile_cont(.5) within group(order by active_seconds))::numeric) from s),
  'medianSecondsToFirstEdit',(select round((percentile_cont(.5) within group(order by secs))::numeric) from first_edit),
  'funnel',jsonb_build_object(
   'opened',(select count(distinct user_id) from s),
   'edited',(select count(distinct user_id) from s where first_edit_at is not null),
   'saved',(select count(distinct user_id) from s where saved),
   'exported',(select count(distinct user_id) from s where exported),
   'ordered',(select count(distinct user_id) from s where user_id in(select user_id from o))),
  'outcomes',jsonb_build_object('left',(select count(*) from outcomes where outcome='left'),'saved',(select count(*) from outcomes where outcome='saved'),'exported',(select count(*) from outcomes where outcome='exported'),'ordered',(select count(*) from outcomes where outcome='ordered')),
  'ends',coalesce((select jsonb_agg(to_jsonb(ends) order by sessions desc,step) from ends),'[]'),
  'features',coalesce((select jsonb_agg(to_jsonb(features) order by users desc,uses desc) from features),'[]'),
  'uploads',jsonb_build_object('attempts',coalesce((select sum(quantity) from ev where event_type in('artwork_uploaded','artwork_upload_failed')),0),'failed',coalesce((select sum(quantity) from ev where event_type='artwork_upload_failed'),0)),
  'returnedWithin7Days',(select count(distinct p.id) from public.projects p where p.created_at>=since_at and exists(select 1 from public.builder_sessions b where b.project_id=p.id and b.started_at>p.created_at+interval '30 minutes' and b.started_at<=p.created_at+interval '7 days')),
  'devices',coalesce((select jsonb_object_agg(device,n) from (select device,count(*) n from s group by device) d),'{}')
 ) into result;
 return result;
end$$;
revoke all on function public.admin_statistics_sessions(integer) from public,anon,authenticated;
grant execute on function public.admin_statistics_sessions(integer) to authenticated;

-- One customer's builder activity for the individual drill-down (orders are not readable column-by-column from the browser).
create or replace function public.admin_statistics_builder_user(p_user uuid, p_days integer default 30)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare since_at timestamptz; latest uuid; result jsonb;
begin
 if auth.uid() is null or not coalesce(public.is_superadmin(),false) then raise exception 'Superadmin access required' using errcode='42501'; end if;
 if p_user is null then raise exception 'User required' using errcode='22023'; end if;
 if p_days is null or p_days<1 or p_days>3660 then raise exception 'Reporting period must be between 1 and 3660 days' using errcode='22023'; end if;
 since_at:=now()-make_interval(days=>p_days);
 select id into latest from public.builder_sessions where user_id=p_user and started_at>=since_at order by started_at desc limit 1;
 select jsonb_build_object(
  'designs',coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',name,'garment_type',garment_type,'current_step',current_step,'progress',progress,'created_at',created_at,'updated_at',updated_at) order by updated_at desc) from (select * from public.projects where user_id=p_user order by updated_at desc limit 20) p),'[]'),
  'orders',coalesce((select jsonb_agg(jsonb_build_object('id',id,'status',status,'created_at',created_at,'product_name',product_name) order by created_at desc) from (select * from public.orders where user_id=p_user and kind='production' and status not in('draft','admin_draft') order by created_at desc limit 20) o),'[]'),
  'sessions',(select count(*) from public.builder_sessions where user_id=p_user and started_at>=since_at),
  'activeSeconds',coalesce((select sum(active_seconds) from public.builder_sessions where user_id=p_user and started_at>=since_at),0),
  'latestSession',(select jsonb_build_object('id',b.id,'startedAt',b.started_at,'device',b.device,'activeSeconds',b.active_seconds,'lastStep',b.last_step,'saved',b.saved,'exported',b.exported,
     'events',coalesce((select jsonb_agg(jsonb_build_object('type',e.event_type,'step',e.step,'feature',e.feature,'quantity',e.quantity,'at',e.occurred_at) order by e.occurred_at) from (select * from public.builder_session_events where session_id=b.id order by occurred_at desc limit 40) e),'[]'))
   from public.builder_sessions b where b.id=latest)
 ) into result;
 return result;
end$$;
revoke all on function public.admin_statistics_builder_user(uuid,integer) from public,anon,authenticated;
grant execute on function public.admin_statistics_builder_user(uuid,integer) to authenticated;

-- The journeys list also reports tracked sessions, active time and device per customer.
create or replace function public.admin_statistics_builder_users(p_days integer default 30,p_search text default '',p_outcome text default 'all',p_limit integer default 25,p_offset integer default 0)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare since_at timestamptz; needle text; result jsonb;
begin
 if auth.uid() is null or not coalesce(public.is_superadmin(),false) then
  raise exception 'Superadmin access required' using errcode='42501';
 end if;
 if p_days is null or p_days<1 or p_days>3660 then raise exception 'Reporting period must be between 1 and 3660 days' using errcode='22023'; end if;
 if p_outcome is null or p_outcome not in('all','ordered','completed','draft') then raise exception 'Unknown outcome filter' using errcode='22023'; end if;
 if p_limit is null or p_limit<1 or p_limit>100 or p_offset is null or p_offset<0 then raise exception 'Invalid page' using errcode='22023'; end if;
 since_at:=now()-make_interval(days=>p_days);
 needle:=lower(btrim(coalesce(p_search,'')));
 if length(needle)>120 then raise exception 'Search is too long' using errcode='22023'; end if;
 with p as (
  select * from public.projects where created_at>=since_at or updated_at>=since_at
 ), sess as (
  select user_id,count(*) sessions,sum(active_seconds) active_seconds,max(last_seen_at) last_seen,(array_agg(device order by started_at desc))[1] device,(array_agg(last_step order by started_at desc))[1] session_step
  from public.builder_sessions where started_at>=since_at group by user_id
 ), people as (
  select user_id from p union select user_id from sess
 ), per_user as (
  select pe.user_id,count(p.id) designs,greatest(max(p.updated_at),max(se.last_seen)) last_active,coalesce(max(p.progress),0) max_progress,
   coalesce((array_agg(se.session_step) filter(where se.session_step is not null))[1],(array_agg(p.current_step order by p.updated_at desc) filter(where p.id is not null))[1],1) last_step,
   (array_agg(p.garment_type order by p.updated_at desc) filter(where p.id is not null))[1] last_garment,
   coalesce(max(se.sessions),0) sessions,coalesce(max(se.active_seconds),0) active_seconds,max(se.device) device
  from people pe left join p on p.user_id=pe.user_id left join sess se on se.user_id=pe.user_id group by pe.user_id
 ), enriched as (
  select u.*,pr.full_name,pr.email,
   (select count(*) from public.orders o where o.user_id=u.user_id and o.kind='production' and o.status not in('draft','admin_draft','cancelled') and o.created_at>=since_at) orders,
   case when exists(select 1 from public.orders o where o.user_id=u.user_id and o.kind='production' and o.status not in('draft','admin_draft','cancelled') and o.created_at>=since_at) then 'ordered'
        when u.max_progress>=100 then 'completed' else 'draft' end outcome
  from per_user u left join public.profiles pr on pr.id=u.user_id
 ), filtered as (
  select * from enriched
  where (p_outcome='all' or outcome=p_outcome)
   and (needle='' or lower(coalesce(full_name,'')) like '%'||needle||'%' or lower(coalesce(email,'')) like '%'||needle||'%' or user_id::text like needle||'%')
 )
 select jsonb_build_object('total',(select count(*) from filtered),
  'rows',coalesce((select jsonb_agg(jsonb_build_object('userId',user_id,'name',full_name,'email',email,'designs',designs,'orders',orders,'lastActive',last_active,'lastStep',last_step,'lastGarment',last_garment,'outcome',outcome,'sessions',sessions,'activeSeconds',active_seconds,'device',device) order by last_active desc nulls last)
   from (select * from filtered order by last_active desc nulls last,user_id limit p_limit offset p_offset) page),'[]'))
 into result;
 return result;
end$$;
revoke all on function public.admin_statistics_builder_users(integer,text,text,integer,integer) from public,anon,authenticated;
grant execute on function public.admin_statistics_builder_users(integer,text,text,integer,integer) to authenticated;

select public.apply_superadmin_access();
notify pgrst,'reload schema';
commit;
