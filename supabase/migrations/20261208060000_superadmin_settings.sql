-- Settings redesign (Figma "Superadmin · Refined" → Settings): my profile, security sessions,
-- workspace defaults and a settings audit log. Notification preferences reuse
-- admin_notification_preferences (20261208040000_admin_notification_workspace).

alter table public.profiles add column if not exists preferred_timezone text;

create table if not exists public.admin_settings_audit(
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references auth.users(id) on delete set null,
  action text not null check (action ~ '^[a-z_]{3,40}$'),
  record text not null default '',
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists admin_settings_audit_created_idx on public.admin_settings_audit(created_at desc);
alter table public.admin_settings_audit enable row level security;
revoke all on public.admin_settings_audit from anon;
grant select, insert, update, delete on public.admin_settings_audit to authenticated;
select public.apply_superadmin_access();

create or replace function public.admin_settings_log(p_action text, p_record text, p_details jsonb default '{}'::jsonb)
returns void language sql security definer set search_path=pg_catalog,public as $$
  insert into public.admin_settings_audit(actor_id,action,record,details) values(auth.uid(),p_action,left(coalesce(p_record,''),200),coalesce(p_details,'{}'::jsonb));
$$;
revoke all on function public.admin_settings_log(text,text,jsonb) from public,anon,authenticated;

create or replace function public.admin_valid_timezone(p_zone text)
returns boolean language sql stable set search_path=pg_catalog as $$
  select p_zone is not null and exists(select 1 from pg_timezone_names where name=p_zone);
$$;

/* ---------- my profile ---------- */
create or replace function public.admin_my_profile()
returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare result jsonb;
begin
  if not public.is_superadmin() then raise exception 'Super admin access required'; end if;
  select jsonb_build_object('name',coalesce(p.full_name,''),'email',u.email,'email_confirmed',u.email_confirmed_at is not null,
      'language',p.preferred_language,'timezone',p.preferred_timezone,
      'password_changed_at',(select max(a.created_at) from public.admin_settings_audit a where a.actor_id=u.id and a.action='change_password'))
    into result from auth.users u left join public.profiles p on p.id=u.id where u.id=auth.uid();
  return result;
end$$;
revoke all on function public.admin_my_profile() from public,anon;
grant execute on function public.admin_my_profile() to authenticated;

create or replace function public.admin_my_profile_save(p_name text, p_timezone text default null)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare v_name text := btrim(coalesce(p_name,'')); v_zone text := nullif(btrim(coalesce(p_timezone,'')),'');
begin
  if not public.is_superadmin() then raise exception 'Super admin access required'; end if;
  if char_length(v_name) not between 1 and 120 then raise exception 'Display name must be 1 to 120 characters'; end if;
  if v_zone is not null and not public.admin_valid_timezone(v_zone) then raise exception 'Choose a valid timezone'; end if;
  update public.profiles set full_name=v_name,preferred_timezone=v_zone,updated_at=now() where id=auth.uid();
  if not found then raise exception 'Profile not found'; end if;
  perform public.admin_settings_log('update_profile','My profile','{}'::jsonb);
  return public.admin_my_profile();
end$$;
revoke all on function public.admin_my_profile_save(text,text) from public,anon;
grant execute on function public.admin_my_profile_save(text,text) to authenticated;

/* ---------- security: own sessions and account events ---------- */
create or replace function public.admin_my_sessions()
returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare current_session text := auth.jwt()->>'session_id';
begin
  if not public.is_superadmin() then raise exception 'Super admin access required'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id',s.id,'user_agent',s.user_agent,'ip',host(s.ip),
      'created_at',s.created_at,'last_active_at',coalesce(s.refreshed_at,s.updated_at,s.created_at),'current',s.id::text=current_session)
      order by (s.id::text=current_session) desc,coalesce(s.refreshed_at,s.updated_at,s.created_at) desc)
    from auth.sessions s where s.user_id=auth.uid() and (s.not_after is null or s.not_after>now())),'[]'::jsonb);
end$$;
revoke all on function public.admin_my_sessions() from public,anon;
grant execute on function public.admin_my_sessions() to authenticated;

create or replace function public.admin_revoke_session(p_session uuid)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare agent text;
begin
  if not public.is_superadmin() then raise exception 'Super admin access required'; end if;
  if p_session is null or p_session::text=coalesce(auth.jwt()->>'session_id','') then raise exception 'Use sign out to end the current session'; end if;
  delete from auth.sessions where id=p_session and user_id=auth.uid() returning user_agent into agent;
  if not found then raise exception 'Session not found'; end if;
  perform public.admin_settings_log('revoke_session',coalesce(left(agent,120),'Session'),'{}'::jsonb);
  return public.admin_my_sessions();
end$$;
revoke all on function public.admin_revoke_session(uuid) from public,anon;
grant execute on function public.admin_revoke_session(uuid) to authenticated;

-- Password, email and 2FA changes happen through Supabase Auth in the browser; this records them.
create or replace function public.admin_record_security_event(p_action text)
returns void language plpgsql security definer set search_path=pg_catalog,public as $$
begin
  if not public.is_superadmin() then raise exception 'Super admin access required'; end if;
  if p_action not in('change_password','change_email','enable_2fa','disable_2fa') then raise exception 'Unknown security event'; end if;
  perform public.admin_settings_log(p_action,'My account','{}'::jsonb);
end$$;
revoke all on function public.admin_record_security_event(text) from public,anon;
grant execute on function public.admin_record_security_event(text) to authenticated;

/* ---------- workspace ---------- */
create or replace function public.admin_workspace_settings()
returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare v jsonb;
begin
  if not public.is_superadmin() then raise exception 'Super admin access required'; end if;
  select value into v from public.platform_settings where key='workspace';
  return jsonb_build_object('name',coalesce(v->>'name','Ceriga Operations'),'contactEmail',coalesce(v->>'contactEmail',''),
    'timezone',coalesce(v->>'timezone','Europe/Dublin'),'language',coalesce(v->>'language','en'),'currency',coalesce(v->>'currency','EUR'),
    'updated_at',(select updated_at from public.platform_settings where key='workspace'));
end$$;
revoke all on function public.admin_workspace_settings() from public,anon;
grant execute on function public.admin_workspace_settings() to authenticated;

create or replace function public.admin_workspace_settings_save(p_settings jsonb)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare before jsonb; next jsonb; changed text[] := '{}'; k text;
begin
  if not public.is_superadmin() then raise exception 'Super admin access required'; end if;
  if jsonb_typeof(p_settings) is distinct from 'object' then raise exception 'Invalid workspace settings'; end if;
  next := jsonb_build_object('name',btrim(coalesce(p_settings->>'name','')),'contactEmail',lower(btrim(coalesce(p_settings->>'contactEmail',''))),
    'timezone',btrim(coalesce(p_settings->>'timezone','')),'language',coalesce(p_settings->>'language',''),'currency',upper(coalesce(p_settings->>'currency','')));
  if char_length(next->>'name') not between 1 and 80 then raise exception 'Workspace name must be 1 to 80 characters'; end if;
  if next->>'contactEmail'<>'' and next->>'contactEmail' !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Enter a valid contact email'; end if;
  if not public.admin_valid_timezone(next->>'timezone') then raise exception 'Choose a valid timezone'; end if;
  if next->>'language' not in('en','zh-CN','tr','pt','es','fr') then raise exception 'Choose a supported language'; end if;
  if next->>'currency' not in('EUR','USD','GBP') then raise exception 'Choose a supported currency'; end if;
  before := public.admin_workspace_settings();
  foreach k in array array['name','contactEmail','timezone','language','currency'] loop
    if before->>k is distinct from next->>k then changed := changed||k; end if;
  end loop;
  insert into public.platform_settings(key,value,updated_at) values('workspace',next,now())
    on conflict(key) do update set value=excluded.value,updated_at=now();
  if cardinality(changed)>0 then perform public.admin_settings_log('update_workspace','Workspace',jsonb_build_object('fields',to_jsonb(changed))); end if;
  return public.admin_workspace_settings();
end$$;
revoke all on function public.admin_workspace_settings_save(jsonb) from public,anon;
grant execute on function public.admin_workspace_settings_save(jsonb) to authenticated;

/* ---------- audit log: settings changes plus team & role changes ---------- */
create or replace function public.admin_settings_audit_log(p_search text default '', p_type text default 'all', p_days integer default 30, p_page integer default 1)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare result jsonb;
begin
  if not public.is_superadmin() then raise exception 'Super admin access required'; end if;
  if p_type not in('all','settings','security','team') or p_days not in(7,30,90,365) or p_page not between 1 and 1000 or length(coalesce(p_search,''))>120 then raise exception 'Invalid audit query'; end if;
  with events as (
    select a.id,a.action,a.record,a.created_at,a.actor_id,a.details,
      case when a.action in('change_password','change_email','enable_2fa','disable_2fa','revoke_session') then 'security' else 'settings' end kind
    from public.admin_settings_audit a
    union all
    select w.id,w.action,
      coalesce(nullif(w.details->>'email',''),r.name,nullif(btrim(sp.full_name),''),sp.email,'Team'),
      w.created_at,w.actor_id,w.details,'team'
    from public.platform_worker_audit w
    left join public.platform_worker_roles r on r.id=case when coalesce(w.details->>'role_id','')~'^[0-9a-fA-F-]{36}$' then (w.details->>'role_id')::uuid end
    left join public.profiles sp on sp.id=w.subject_id
    where w.action in('invite','revoke','regenerate','accept_invitation','save_role','delete_role','change_role','suspend','reactivate','remove','rename')
  ), shaped as (
    select e.*,coalesce(nullif(btrim(p.full_name),''),split_part(p.email,'@',1),'Ceriga') actor_name
    from events e left join public.profiles p on p.id=e.actor_id
    where e.created_at>=now()-make_interval(days=>p_days) and (p_type='all' or e.kind=p_type)
      and (coalesce(p_search,'')='' or concat_ws(' ',e.action,e.record,p.full_name,p.email) ilike '%'||replace(replace(p_search,'%','\%'),'_','\_')||'%')
  )
  select jsonb_build_object('total',(select count(*) from shaped),'page',p_page,'pageSize',25,
    'rows',coalesce((select jsonb_agg(jsonb_build_object('id',id,'action',action,'kind',kind,'record',record,'actor_name',actor_name,'created_at',created_at,'details',details) order by created_at desc,id)
      from (select * from shaped order by created_at desc,id offset (p_page-1)*25 limit 25) x),'[]'::jsonb)) into result;
  return result;
end$$;
revoke all on function public.admin_settings_audit_log(text,text,integer,integer) from public,anon;
grant execute on function public.admin_settings_audit_log(text,text,integer,integer) to authenticated;

/* ---------- integrations: email, Alibaba and what is not connected yet ---------- */
create or replace function public.admin_integrations_overview()
returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public as $$
begin
  if not public.is_superadmin() then raise exception 'Super admin access required'; end if;
  return jsonb_build_object(
    'email',(public.admin_integration_status()->>'emailConfigured')::boolean,
    'taskReminders',exists(select 1 from public.platform_settings where key='task_reminders_endpoint'),
    'payments',false,
    'shipping',false);
end$$;
revoke all on function public.admin_integrations_overview() from public,anon;
grant execute on function public.admin_integrations_overview() to authenticated;
