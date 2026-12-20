-- Manufacturer setup redesign: three levels, "ask per order" answers, shared steps and help from Ceriga.
-- Answers live on the existing factory profile (profile_details.factorySetup, profile_details.capabilityAnswers).
begin;

-- Who in the factory team was asked to finish which setup step.
create table if not exists public.factory_setup_assignments(
 manufacturer_id uuid not null references public.manufacturer_profiles(user_id) on delete cascade,
 section text not null check(section in('factory','make','decoration','capacity','shipping','how','labels','calendar','quality','proof','work','team')),
 member_id uuid not null references public.profiles(id) on delete cascade,
 assigned_by uuid references public.profiles(id) on delete set null,
 created_at timestamptz not null default now(),
 reminded_at timestamptz,
 primary key(manufacturer_id,section)
);
create index if not exists factory_setup_assignments_member_idx on public.factory_setup_assignments(member_id);

-- A factory asking Ceriga for a call, written help or a video tour. The work itself is an admin task.
create table if not exists public.factory_setup_requests(
 id uuid primary key default gen_random_uuid(),
 manufacturer_id uuid not null references public.manufacturer_profiles(user_id) on delete cascade,
 kind text not null check(kind in('call','help','video_tour')),
 language text not null default '' check(length(language)<=60),
 preferred_at timestamptz,
 message text not null default '' check(length(message)<=2000),
 task_id uuid references public.admin_tasks(id) on delete set null,
 created_by uuid references public.profiles(id) on delete set null,
 created_at timestamptz not null default now(),
 cancelled_at timestamptz
);
create index if not exists factory_setup_requests_factory_idx on public.factory_setup_requests(manufacturer_id,created_at desc);
create index if not exists factory_setup_requests_task_idx on public.factory_setup_requests(task_id) where task_id is not null;

alter table public.factory_setup_assignments enable row level security;
alter table public.factory_setup_requests enable row level security;
-- Members read their own factory's rows. Every change goes through the functions below.
drop policy if exists factory_setup_assignments_read on public.factory_setup_assignments;
create policy factory_setup_assignments_read on public.factory_setup_assignments for select to authenticated
 using(manufacturer_id=public.current_factory_id() and public.factory_has_permission(manufacturer_id,'settings'));
drop policy if exists factory_setup_requests_read on public.factory_setup_requests;
create policy factory_setup_requests_read on public.factory_setup_requests for select to authenticated
 using(manufacturer_id=public.current_factory_id() and public.factory_has_permission(manufacturer_id,'settings'));
select public.apply_superadmin_access();
revoke all on public.factory_setup_assignments,public.factory_setup_requests from anon;

-- Keep setup answers when an older client saves without them, and keep the saved shape safe to read.
create or replace function public.validate_factory_setup() returns trigger
language plpgsql security definer set search_path=public,pg_temp as $$
declare setup jsonb;answers jsonb;file jsonb;
begin
 if tg_op='UPDATE' then
  if old.profile_details?'factorySetup' and not(new.profile_details?'factorySetup') then new.profile_details:=new.profile_details||jsonb_build_object('factorySetup',old.profile_details->'factorySetup');end if;
  if old.profile_details?'capabilityAnswers' and not(new.profile_details?'capabilityAnswers') then new.profile_details:=new.profile_details||jsonb_build_object('capabilityAnswers',old.profile_details->'capabilityAnswers');end if;
 end if;
 answers:=new.profile_details->'capabilityAnswers';
 if answers is not null then
  if jsonb_typeof(answers) is distinct from 'object' or octet_length(answers::text)>60000 then raise exception 'Invalid setup answers';end if;
  if exists(select 1 from jsonb_each(answers) e where e.value not in('"ask"'::jsonb,'"no"'::jsonb)) then raise exception 'Invalid setup answers';end if;
 end if;
 setup:=new.profile_details->'factorySetup';
 if setup is null then return new;end if;
 if jsonb_typeof(setup) is distinct from 'object' or octet_length(setup::text)>250000 or setup->'version' is distinct from '3'::jsonb
  or jsonb_typeof(setup->'done') is distinct from 'array' or jsonb_array_length(setup->'done')>20 then raise exception 'Invalid factory setup';end if;
 if setup?'documents' then
  if jsonb_typeof(setup->'documents') is distinct from 'array' or jsonb_array_length(setup->'documents')>60 then raise exception 'Invalid setup documents';end if;
  for file in select value from jsonb_array_elements(setup->'documents') loop
   if jsonb_typeof(file) is distinct from 'object' or jsonb_typeof(file->'path') is distinct from 'string' or jsonb_typeof(file->'name') is distinct from 'string'
    or split_part(file->>'path','/',1)<>new.user_id::text or split_part(file->>'path','/',2)<>'onboarding'
    or not exists(select 1 from storage.objects where bucket_id='manufacturer-assets' and name=file->>'path') then raise exception 'Use documents belonging to this factory';end if;
  end loop;
 end if;
 return new;
end $$;
revoke all on function public.validate_factory_setup() from public,anon,authenticated;
drop trigger if exists zz_factory_setup_validation on public.manufacturer_profiles;
create trigger zz_factory_setup_validation before insert or update on public.manufacturer_profiles for each row execute function public.validate_factory_setup();

-- Setup documents: readable by members who may submit verification, and kept while a saved setup points to them.
create or replace function public.factory_setup_document(p_path text,p_factory uuid) returns boolean
language sql stable security definer set search_path=pg_catalog,public as $$
 select exists(select 1 from public.manufacturer_profiles m,jsonb_array_elements(coalesce(m.profile_details->'factorySetup'->'documents','[]'::jsonb)) f
  where m.user_id=p_factory and f->>'path'=p_path)
$$;
revoke all on function public.factory_setup_document(text,uuid) from public,anon,authenticated;
do $patch$declare d text;begin
 select pg_get_functiondef('public.factory_asset_can_read(text,uuid)'::regprocedure) into d;
 if position('factory_setup_document' in d)=0 then
  d:=replace(d,'=public.current_factory_id()::text and(','=public.current_factory_id()::text and((public.factory_has_permission(public.current_factory_id(),''verification'') and public.factory_setup_document(p_path,public.current_factory_id())) or ');
  if position('factory_setup_document' in d)=0 then raise exception 'Asset access did not match the expected version';end if;
  execute d;
 end if;
 select pg_get_functiondef('public.factory_onboarding_evidence_unused(text)'::regprocedure) into d;
 if position('factory_setup_document' in d)=0 then
  d:=replace(d,' return not exists(',' return not public.factory_setup_document(p_path,nullif(split_part(p_path,''/'',1),'''')::uuid) and not exists(');
  if position('factory_setup_document' in d)=0 then raise exception 'Evidence retention did not match the expected version';end if;
  execute d;
 end if;
 -- Level 1 needs an answer about decoration. "Ask per order" and "No" are answers.
 select pg_get_functiondef('public.team_impl_save_manufacturer_profile(jsonb,boolean)'::regprocedure) into d;
 if position('capabilityAnswers' in d)=0 then
  d:=replace(d,'coalesce(p_profile->''capabilitiesMap'',''{}'')=''{}''then','(coalesce(p_profile->''capabilitiesMap'',''{}'')=''{}''and coalesce(p_profile->''capabilityAnswers'',''{}'')=''{}'')then');
  if position('capabilityAnswers' in d)=0 then raise exception 'Profile saving did not match the expected version';end if;
  execute d;
 end if;
end$patch$;

-- "Dress" orders and the "Dresses" garment choice are the same garment.
do $patch$declare d text;begin
 select pg_get_functiondef('public.calendar_garment_key(text)'::regprocedure) into d;
 if position('''dresses''' in d)=0 then
  d:=replace(d,'case k when ''tshirts''','case k when ''dress'' then ''dress'' when ''dresses'' then ''dress'' when ''tshirts''');
  if position('''dresses''' in d)=0 then raise exception 'Garment keys did not match the expected version';end if;
  execute d;
 end if;
end$patch$;

-- "Ask per order" never hides a factory: it becomes a question on the order instead of a failed requirement.
create or replace function public.matching_ask_tokens(s jsonb) returns text[]
language sql immutable set search_path='' as $$
 select array(select public.matching_token(key) from jsonb_each_text(case when jsonb_typeof(s->'capabilityAnswers')='object' then s->'capabilityAnswers' else '{}'::jsonb end) where value='ask')
$$;
revoke all on function public.matching_ask_tokens(jsonb) from public,anon,authenticated;
-- The last finished review decides. A renewal that is still being checked does not remove the badge.
create or replace function public.factory_is_verified(p_factory uuid) returns boolean
language sql stable security definer set search_path=pg_catalog,public as $$
 select coalesce((select status='verified' from public.manufacturer_verification_submissions where manufacturer_id=p_factory and status<>'pending_review' order by version desc limit 1),false)
$$;
revoke all on function public.factory_is_verified(uuid) from public,anon,authenticated;
do $patch$declare d text;begin
 select replace(pg_get_functiondef('public.matching_requirements(public.orders,public.manufacturer_profiles,jsonb)'::regprocedure),chr(13),'') into d;
 if position('matching_ask_tokens' in d)=0 then
  d:=replace(d,'    if not public.matching_token(item)=any(capabilities) then','    if not public.matching_token(item)=any(capabilities) and public.matching_token(item)=any(public.matching_ask_tokens(s)) then
      warnings := array_append(warnings, ''Ask the factory: '' || item);
    elsif not public.matching_token(item)=any(capabilities) then');
  d:=replace(d,'      if not public.matching_token(item)=any(styles) then','      if not public.matching_token(item)=any(styles) and public.matching_token(item)=any(public.matching_ask_tokens(s)) then
        warnings := array_append(warnings, ''Ask the factory: '' || item);
      elsif not public.matching_token(item)=any(styles) then');
  if (length(d)-length(replace(d,'Ask the factory','')))/length('Ask the factory')<>2 then raise exception 'Matching requirements did not match the expected version';end if;
  execute d;
 end if;
 -- Verified is a small boost (2 of 100 points). It never outranks a clearly better fit.
 select replace(pg_get_functiondef('public.rank_manufacturers_for_order(uuid,date)'::regprocedure),chr(13),'') into d;
 if position('factory_is_verified' in d)=0 then
  d:=replace(d,'- 2*jsonb_array_length(match->''warnings'')) suitability','- 2*jsonb_array_length(match->''warnings'')
        + case when public.factory_is_verified(id) then 2 else 0 end) suitability');
  if position('factory_is_verified' in d)=0 then raise exception 'Factory ranking did not match the expected version';end if;
  execute d;
 end if;
end$patch$;

-- Shared guard: returns the factory the caller may set up.
create or replace function public.factory_setup_enter() returns uuid
language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare f uuid:=public.current_factory_id();
begin
 if auth.uid() is null or f is null or not public.factory_has_permission(f,'settings') then raise exception 'Factory settings permission required' using errcode='42501';end if;
 return f;
end $$;
revoke all on function public.factory_setup_enter() from public,anon,authenticated;

create or replace function public.factory_setup_state() returns jsonb
language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare f uuid:=public.factory_setup_enter();
begin
 return jsonb_build_object(
  'members',coalesce((select jsonb_agg(jsonb_build_object('id',m.user_id,'name',coalesce(nullif(btrim(m.member_name),''),nullif(btrim(p.full_name),''),p.email),'role',m.role,
     'canEdit','settings'=any(case when m.role='owner' then public.factory_role_permissions('owner') else coalesce(m.permissions,public.factory_role_permissions(m.role)) end)) order by m.joined_at,m.role<>'owner',m.user_id)
    from public.manufacturer_team_members m join public.profiles p on p.id=m.user_id where m.manufacturer_id=f and m.removed_at is null),'[]'::jsonb),
  'assignments',coalesce((select jsonb_agg(jsonb_build_object('section',a.section,'member',a.member_id,'at',a.created_at,'remindedAt',a.reminded_at) order by a.section)
    from public.factory_setup_assignments a join public.manufacturer_team_members m on m.manufacturer_id=f and m.user_id=a.member_id and m.removed_at is null where a.manufacturer_id=f),'[]'::jsonb),
  'requests',coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'kind',r.kind,'language',r.language,'preferredAt',r.preferred_at,'message',r.message,'at',r.created_at,
     'status',case when r.cancelled_at is not null or t.status='cancelled' then 'cancelled' when t.status='done' then 'done' when t.status in('in_progress','in_review') then 'in_progress' else 'open' end) order by r.created_at desc)
    from (select * from public.factory_setup_requests where manufacturer_id=f order by created_at desc limit 20) r left join public.admin_tasks t on t.id=r.task_id),'[]'::jsonb),
  'calendar',(select jsonb_build_object('workdays',to_jsonb(calendar_workdays),'timezone',calendar_timezone,'revision',calendar_revision) from public.manufacturer_profiles where user_id=f),
  'verification',coalesce((select jsonb_build_object('status',v.status,'submittedAt',v.submitted_at,'feedback',case when public.factory_has_permission(f,'verification') then v.feedback end)
    from public.manufacturer_verification_submissions v where v.manufacturer_id=f order by v.version desc limit 1),jsonb_build_object('status','not_submitted')),
  'verified',public.factory_is_verified(f),
  'portfolio',(select count(*) from public.manufacturer_portfolio_items where manufacturer_id=f));
end $$;

create or replace function public.factory_setup_assign(p_section text,p_member uuid) returns jsonb
language plpgsql security definer set search_path=pg_catalog,public as $$
declare f uuid:=public.factory_setup_enter();member_name text;label text;
begin
 label:=case p_section when 'factory' then 'Factory' when 'make' then 'What you make' when 'decoration' then 'Decoration' when 'capacity' then 'Capacity & price' when 'shipping' then 'Shipping regions'
  when 'how' then 'How you make it' when 'labels' then 'Labels & packaging' when 'calendar' then 'Calendar' when 'quality' then 'Quality checks' when 'proof' then 'Proof' when 'work' then 'Portfolio' when 'team' then 'Team' end;
 if label is null then raise exception 'Choose a setup step' using errcode='22023';end if;
 if p_member is null then delete from public.factory_setup_assignments where manufacturer_id=f and section=p_section;
 else
  select coalesce(nullif(btrim(m.member_name),''),nullif(btrim(p.full_name),''),p.email) into member_name
   from public.manufacturer_team_members m join public.profiles p on p.id=m.user_id
   where m.manufacturer_id=f and m.user_id=p_member and m.removed_at is null
    and 'settings'=any(case when m.role='owner' then public.factory_role_permissions('owner') else coalesce(m.permissions,public.factory_role_permissions(m.role)) end);
  if not found then raise exception 'Choose an active team member who can manage factory settings' using errcode='22023';end if;
  insert into public.factory_setup_assignments(manufacturer_id,section,member_id,assigned_by) values(f,p_section,p_member,auth.uid())
   on conflict(manufacturer_id,section) do update set member_id=excluded.member_id,assigned_by=excluded.assigned_by,created_at=now(),reminded_at=null
   where factory_setup_assignments.member_id<>excluded.member_id;
  if found and p_member<>auth.uid() then perform public.notify_manufacturer(f,'team','Setup step for '||member_name,label||' needs your answers.','/manufacturer/onboarding?step='||p_section,null);end if;
 end if;
 return public.factory_setup_state();
end $$;

create or replace function public.factory_setup_remind(p_section text) returns jsonb
language plpgsql security definer set search_path=pg_catalog,public as $$
declare f uuid:=public.factory_setup_enter();a public.factory_setup_assignments;member_name text;
begin
 select * into a from public.factory_setup_assignments where manufacturer_id=f and section=p_section for update;
 if not found then raise exception 'This step is not assigned' using errcode='22023';end if;
 if a.reminded_at>now()-interval '12 hours' then raise exception 'A reminder was already sent today' using errcode='22023';end if;
 select coalesce(nullif(btrim(m.member_name),''),nullif(btrim(p.full_name),''),p.email) into member_name
  from public.manufacturer_team_members m join public.profiles p on p.id=m.user_id where m.manufacturer_id=f and m.user_id=a.member_id and m.removed_at is null;
 if not found then raise exception 'This team member is no longer active' using errcode='22023';end if;
 update public.factory_setup_assignments set reminded_at=now() where manufacturer_id=f and section=p_section;
 perform public.notify_manufacturer(f,'team','Reminder for '||member_name,'A factory setup step is still waiting for your answers.','/manufacturer/onboarding?step='||p_section,null);
 return public.factory_setup_state();
end $$;

create or replace function public.factory_setup_request(p_kind text,p_language text default '',p_preferred timestamptz default null,p_message text default '') returns jsonb
language plpgsql security definer set search_path=pg_catalog,public as $$
declare f uuid:=public.factory_setup_enter();factory text;title text;task uuid;
begin
 if p_kind is null or p_kind not in('call','help','video_tour') then raise exception 'Choose what you need help with' using errcode='22023';end if;
 if length(coalesce(p_language,''))>60 or length(coalesce(p_message,''))>2000 then raise exception 'Keep the message under 2,000 characters' using errcode='22023';end if;
 if p_kind='help' and length(btrim(coalesce(p_message,'')))<3 then raise exception 'Write your question first' using errcode='22023';end if;
 if p_kind<>'help' and(p_preferred is null or p_preferred<now() or p_preferred>now()+interval '90 days') then raise exception 'Choose a time in the next 90 days' using errcode='22023';end if;
 select factory_name into factory from public.manufacturer_profiles where user_id=f for update;
 if (select count(*) from public.factory_setup_requests r left join public.admin_tasks t on t.id=r.task_id where r.manufacturer_id=f and r.cancelled_at is null and coalesce(t.status,'todo') not in('done','cancelled'))>=5 then
  raise exception 'You already have open requests. Ceriga will answer those first.' using errcode='22023';end if;
 title:=case p_kind when 'call' then 'Setup call with ' when 'video_tour' then 'Factory video tour with ' else 'Setup help for ' end||left(coalesce(nullif(btrim(factory),''),'a factory'),120);
 insert into public.admin_tasks(title,description,status,priority,due_on,manufacturer_id,created_by)
  values(title,concat_ws(E'\n',case when p_preferred is not null then 'Preferred time: '||to_char(p_preferred at time zone 'UTC','YYYY-MM-DD HH24:MI')||' UTC' end,
   case when btrim(coalesce(p_language,''))<>'' then 'Language: '||btrim(p_language) end,nullif(btrim(coalesce(p_message,'')),'')),'todo','high',
   case when p_preferred is not null then (p_preferred at time zone 'UTC')::date else current_date+1 end,f,null) returning id into task;
 insert into public.factory_setup_requests(manufacturer_id,kind,language,preferred_at,message,task_id,created_by)
  values(f,p_kind,btrim(coalesce(p_language,'')),p_preferred,btrim(coalesce(p_message,'')),task,auth.uid());
 perform public.notify_superadmin('system',title,'A factory asked for help with setup. It is in Tasks.','/superadmin/tasks',null);
 return public.factory_setup_state();
end $$;

create or replace function public.factory_setup_request_cancel(p_id uuid) returns jsonb
language plpgsql security definer set search_path=pg_catalog,public as $$
declare f uuid:=public.factory_setup_enter();task uuid;
begin
 update public.factory_setup_requests set cancelled_at=now() where id=p_id and manufacturer_id=f and cancelled_at is null returning task_id into task;
 if not found then raise exception 'Request not found' using errcode='22023';end if;
 update public.admin_tasks set status='cancelled',revision=revision+1,updated_at=now() where id=task and status not in('done','cancelled');
 return public.factory_setup_state();
end $$;

-- How many recent orders this factory would fit. Totals only: no order, customer or wording used by one customer is returned.
create or replace function public.factory_setup_matches() returns jsonb
language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare f uuid:=public.factory_setup_enter();m public.manufacturer_profiles;s jsonb;o public.orders;r jsonb;fails text[];total integer:=0;fit integer:=0;misses jsonb:='[]';v text;miss text;
begin
 select * into m from public.manufacturer_profiles where user_id=f;
 select settings into s from public.manufacturer_customisation_settings where user_id=f;
 s:=coalesce(s,'{}')-'acceptingNewOrders';m.onboarding_complete:=true;m.status:='active';
 for o in select * from public.orders x where x.kind='production' and x.status<>'admin_draft' and btrim(coalesce(x.garment_type,''))<>'' and x.created_at>now()-interval '90 days' order by x.created_at desc limit 300 loop
  r:=public.matching_requirements(o,m,s);
  continue when r->'failures' ? 'Sample or bulk quantities are not recorded';
  total:=total+1;
  fails:=array(select x from jsonb_array_elements_text(r->'failures') x where x not in('Previously rejected for this order','Factory is paused or has not completed onboarding'));
  if cardinality(fails)=0 then fit:=fit+1;
  elsif cardinality(fails)=1 then
   v:=fails[1];
   miss:=case when v like 'Garment%' then 'garment' when v like 'Decoration%' then 'decoration' when v like 'Fabric not%' then 'fabric' when v like 'Fabric weight%' then 'weight' when v like 'Style%' then 'construction'
     when v like '%below%' then 'minimum' when v like 'Exceeds%' then 'capacity' when v like 'Delivery%' then 'region' when v like '%lead time%' then 'lead' else 'other' end;
   misses:=misses||jsonb_build_array(jsonb_build_object('k',miss,'u',o.user_id,'d',case when miss='garment' then initcap(o.garment_type) when miss in('decoration','fabric','construction') then left(split_part(v,': ',2),80) else '' end));
  end if;
 end loop;
 return jsonb_build_object('orders',total,'fit',fit,'gains',coalesce((select jsonb_agg(jsonb_build_object('kind',g.k,'detail',g.d,'count',g.n) order by g.n desc,g.k,g.d)
  from(select k,d,sum(n)::integer n from(
    select x->>'k' k,case when count(distinct x->>'u')>1 then x->>'d' else '' end d,count(*) n from jsonb_array_elements(misses) x group by x->>'k',x->>'d') by_detail
   group by k,d order by n desc,k,d limit 4) g),'[]'::jsonb));
end $$;

-- Superadmin: the existing checklist, plus the new setup answers.
create or replace function public.factory_onboarding_checklist(p_manufacturer uuid) returns jsonb
language plpgsql stable security definer set search_path=public as $$
declare factory public.manufacturer_profiles%rowtype;verification_status text;
begin
 if not public.is_superadmin() then raise exception 'Superadmin access required' using errcode='42501';end if;
 select * into factory from public.manufacturer_profiles where user_id=p_manufacturer;
 if not found and not exists(select 1 from public.profiles where id=p_manufacturer and role='manufacturer') then return null;end if;
 select status into verification_status from public.manufacturer_verification_submissions where manufacturer_id=p_manufacturer order by version desc limit 1;
 return jsonb_build_object(
  'setup_complete',coalesce(factory.onboarding_complete,false),
  'completed_steps',factory.profile_details->'completedSteps',
  'onboarding_step',factory.profile_details->'onboardingStep',
  'verification_status',coalesce(verification_status,'not_submitted'),
  'verified',public.factory_is_verified(p_manufacturer),
  'setup',factory.profile_details->'factorySetup',
  'capabilities',coalesce(factory.profile_details->'capabilitiesMap','{}'::jsonb)||coalesce(factory.profile_details->'capabilityAnswers','{}'::jsonb),
  'members',coalesce((select jsonb_agg(jsonb_build_object('id',m.user_id,'name',coalesce(nullif(btrim(m.member_name),''),nullif(btrim(p.full_name),''),p.email)) order by m.joined_at,m.user_id)
   from public.manufacturer_team_members m join public.profiles p on p.id=m.user_id where m.manufacturer_id=p_manufacturer and m.removed_at is null),'[]'::jsonb),
  'requests',coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'kind',r.kind,'language',r.language,'preferredAt',r.preferred_at,'message',r.message,'at',r.created_at,
     'status',case when r.cancelled_at is not null or t.status='cancelled' then 'cancelled' when t.status='done' then 'done' when t.status in('in_progress','in_review') then 'in_progress' else 'open' end) order by r.created_at desc)
   from public.factory_setup_requests r left join public.admin_tasks t on t.id=r.task_id where r.manufacturer_id=p_manufacturer),'[]'::jsonb));
end $$;
revoke all on function public.factory_setup_state(),public.factory_setup_assign(text,uuid),public.factory_setup_remind(text),public.factory_setup_request(text,text,timestamptz,text),
 public.factory_setup_request_cancel(uuid),public.factory_setup_matches(),public.factory_onboarding_checklist(uuid) from public,anon;
grant execute on function public.factory_setup_state(),public.factory_setup_assign(text,uuid),public.factory_setup_remind(text),public.factory_setup_request(text,text,timestamptz,text),
 public.factory_setup_request_cancel(uuid),public.factory_setup_matches(),public.factory_onboarding_checklist(uuid) to authenticated;
notify pgrst,'reload schema';
commit;
