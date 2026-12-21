-- Superadmin Settings redesign (Figma "redesigned pages" → Settings · SA 01–10).
-- Adds: profile contact details, photo and display preferences; validated workspace-wide settings
-- (company, account defaults, matching rules, rating rules, retention, AI privacy, sensitive actions);
-- two-person approval for large credit changes and account deletion; subscription plans, top-ups
-- and coupons (saved, not charged until payments are connected); customer data requests; and a
-- wider audit log with filters and CSV export.
begin;

/* ---------- profile ---------- */
alter table public.profiles add column if not exists phone text;
alter table public.profiles add column if not exists message_signature text;
alter table public.profiles add column if not exists avatar_path text;
alter table public.profiles add column if not exists display_prefs jsonb not null default '{}'::jsonb;
alter table public.profiles drop constraint if exists profiles_phone_length;
alter table public.profiles add constraint profiles_phone_length check (phone is null or char_length(phone) between 5 and 40);
alter table public.profiles drop constraint if exists profiles_signature_length;
alter table public.profiles add constraint profiles_signature_length check (message_signature is null or char_length(message_signature) <= 300);

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('profile-photos','profile-photos',false,2097152,array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public=false,file_size_limit=excluded.file_size_limit,allowed_mime_types=excluded.allowed_mime_types;
drop policy if exists profile_photos_own_read on storage.objects;
create policy profile_photos_own_read on storage.objects for select to authenticated
  using (bucket_id='profile-photos' and ((storage.foldername(name))[1]=auth.uid()::text or public.is_superadmin()));
drop policy if exists profile_photos_own_write on storage.objects;
create policy profile_photos_own_write on storage.objects for insert to authenticated
  with check (bucket_id='profile-photos' and (storage.foldername(name))[1]=auth.uid()::text);
drop policy if exists profile_photos_own_delete on storage.objects;
create policy profile_photos_own_delete on storage.objects for delete to authenticated
  using (bucket_id='profile-photos' and ((storage.foldername(name))[1]=auth.uid()::text or public.is_superadmin()));

create or replace function public.admin_my_profile()
returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare result jsonb;
begin
  if not public.is_superadmin() then raise exception 'Super admin access required'; end if;
  select jsonb_build_object('name',coalesce(p.full_name,''),'email',u.email,'email_confirmed',u.email_confirmed_at is not null,
      'language',p.preferred_language,'timezone',p.preferred_timezone,
      'password_changed_at',(select max(a.created_at) from public.admin_settings_audit a where a.actor_id=u.id and a.action='change_password'),
      'phone',coalesce(p.phone,''),'signature',coalesce(p.message_signature,''),'avatar_path',p.avatar_path,
      'prefs',jsonb_build_object('startPage',coalesce(p.display_prefs->>'startPage','dashboard'),'density',coalesce(p.display_prefs->>'density','comfortable'),
        'dateFormat',coalesce(p.display_prefs->>'dateFormat','long')),
      'role',coalesce((select r.name from public.platform_workers w join public.platform_worker_roles r on r.id=w.role_id where w.user_id=u.id limit 1),''))
    into result from auth.users u left join public.profiles p on p.id=u.id where u.id=auth.uid();
  return result;
exception when undefined_table or undefined_column then
  select jsonb_build_object('name',coalesce(p.full_name,''),'email',u.email,'email_confirmed',u.email_confirmed_at is not null,
      'language',p.preferred_language,'timezone',p.preferred_timezone,
      'password_changed_at',(select max(a.created_at) from public.admin_settings_audit a where a.actor_id=u.id and a.action='change_password'),
      'phone',coalesce(p.phone,''),'signature',coalesce(p.message_signature,''),'avatar_path',p.avatar_path,
      'prefs',jsonb_build_object('startPage',coalesce(p.display_prefs->>'startPage','dashboard'),'density',coalesce(p.display_prefs->>'density','comfortable'),
        'dateFormat',coalesce(p.display_prefs->>'dateFormat','long')),'role','')
    into result from auth.users u left join public.profiles p on p.id=u.id where u.id=auth.uid();
  return result;
end$$;
revoke all on function public.admin_my_profile() from public,anon;
grant execute on function public.admin_my_profile() to authenticated;

-- Saves only the fields present in p_patch, so each field can save on its own.
create or replace function public.admin_my_profile_update(p_patch jsonb)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare v text; prefs jsonb; changed text[] := '{}';
begin
  if not public.is_superadmin() then raise exception 'Super admin access required'; end if;
  if jsonb_typeof(p_patch) is distinct from 'object' or p_patch='{}'::jsonb then raise exception 'Nothing to save'; end if;
  if exists(select 1 from jsonb_object_keys(p_patch) k where k not in('name','phone','signature','timezone','avatar_path','prefs')) then raise exception 'Unknown profile field'; end if;
  if p_patch ? 'name' then
    v := btrim(coalesce(p_patch->>'name',''));
    if char_length(v) not between 1 and 120 then raise exception 'Full name must be 1 to 120 characters'; end if;
    update public.profiles set full_name=v where id=auth.uid(); changed := changed||'name'::text;
  end if;
  if p_patch ? 'phone' then
    v := nullif(btrim(coalesce(p_patch->>'phone','')),'');
    if v is not null and v !~ '^\+?[0-9 ()-]{5,40}$' then raise exception 'Enter a valid phone number'; end if;
    update public.profiles set phone=v where id=auth.uid(); changed := changed||'phone'::text;
  end if;
  if p_patch ? 'signature' then
    v := nullif(btrim(coalesce(p_patch->>'signature','')),'');
    if char_length(coalesce(v,''))>300 then raise exception 'Signature must be 300 characters or fewer'; end if;
    update public.profiles set message_signature=v where id=auth.uid(); changed := changed||'signature'::text;
  end if;
  if p_patch ? 'timezone' then
    v := nullif(btrim(coalesce(p_patch->>'timezone','')),'');
    if v is not null and not public.admin_valid_timezone(v) then raise exception 'Choose a valid timezone'; end if;
    update public.profiles set preferred_timezone=v where id=auth.uid(); changed := changed||'timezone'::text;
  end if;
  if p_patch ? 'avatar_path' then
    v := nullif(p_patch->>'avatar_path','');
    if v is not null and v !~ ('^'||auth.uid()::text||'/[A-Za-z0-9._-]{1,80}$') then raise exception 'Invalid photo'; end if;
    update public.profiles set avatar_path=v where id=auth.uid(); changed := changed||'photo'::text;
  end if;
  if p_patch ? 'prefs' then
    prefs := p_patch->'prefs';
    if jsonb_typeof(prefs) is distinct from 'object'
      or coalesce(prefs->>'startPage','dashboard') not in('dashboard','orders','tasks')
      or coalesce(prefs->>'density','comfortable') not in('comfortable','compact')
      or coalesce(prefs->>'dateFormat','long') not in('long','dmy','iso')
      or exists(select 1 from jsonb_object_keys(prefs) k where k not in('startPage','density','dateFormat')) then raise exception 'Invalid display preferences'; end if;
    update public.profiles set display_prefs=coalesce(display_prefs,'{}'::jsonb)||prefs where id=auth.uid(); changed := changed||'display'::text;
  end if;
  update public.profiles set updated_at=now() where id=auth.uid();
  if not found then raise exception 'Profile not found'; end if;
  perform public.admin_settings_log('update_profile','My profile',jsonb_build_object('fields',to_jsonb(changed)));
  return public.admin_my_profile();
end$$;
revoke all on function public.admin_my_profile_update(jsonb) from public,anon;
grant execute on function public.admin_my_profile_update(jsonb) to authenticated;

/* ---------- workspace-wide settings: one validated reader and writer ---------- */
create or replace function public.admin_setting_defaults()
returns jsonb language sql immutable set search_path=pg_catalog as $$
  select jsonb_build_object(
    'company',jsonb_build_object('legalName','','companyNumber','','vatNumber','','address','','supportEmail','','workingHours',''),
    'account_defaults',jsonb_build_object('measurements','cm','fabricWeight','gsm','languages',jsonb_build_array('en','pt','tr','zh-CN','es','fr')),
    'sensitive_approvals',jsonb_build_object('credits',false,'creditsOver',1000,'deletion',false),
    'matching_rules',jsonb_build_object('minLevel','ready','unknown','warning','saidNo','exclude','excludePaused',true,
      'ranking',jsonb_build_array('capacity','unknowns','rating','verified','active'),
      'quoteHours',48,'remindHours',12,'capacityStaleDays',30,'askReminderHours',24,'suggestSecond',true),
    'factory_rating_rules',jsonb_build_object('ordersNeeded',3,'windowMonths',12,'recentBoost',1.5,'recentDays',90,'reviewRequestDays',2,'warnBelow',65,'warnMonths',2,
      'brandsSeeStars',true,'brandsSeeScore',false,'factoriesSeeScore',true),
    'plan_rules',jsonb_build_object('trialDays',14,'trialPlan','','rollover',false),
    'audit_retention',jsonb_build_object('years',7),
    'data_retention',jsonb_build_object('closedAccountsDays',90,'orderYears',7,'aiLogMonths',12),
    'ai_privacy',jsonb_build_object('feedbackSharingDefault',false,'noTraining',true));
$$;

create or replace function public.admin_settings_get(p_keys text[])
returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare defaults jsonb := public.admin_setting_defaults(); result jsonb := '{}'::jsonb; k text; stored jsonb;
begin
  if not public.is_superadmin() then raise exception 'Super admin access required'; end if;
  foreach k in array coalesce(p_keys,'{}') loop
    if not defaults ? k then raise exception 'Unknown setting'; end if;
    select value into stored from public.platform_settings where key='ui_'||k;
    result := result||jsonb_build_object(k,(defaults->k)||coalesce(stored,'{}'::jsonb));
  end loop;
  return result;
end$$;
revoke all on function public.admin_settings_get(text[]) from public,anon;
grant execute on function public.admin_settings_get(text[]) to authenticated;

create or replace function public.admin_settings_put(p_key text, p_value jsonb)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare defaults jsonb := public.admin_setting_defaults(); base jsonb; next jsonb; e text; n numeric; changed text[] := '{}'; before jsonb; f text;
begin
  if not public.is_superadmin() then raise exception 'Super admin access required'; end if;
  if not defaults ? p_key then raise exception 'Unknown setting'; end if;
  if jsonb_typeof(p_value) is distinct from 'object' then raise exception 'Invalid settings'; end if;
  base := defaults->p_key;
  if exists(select 1 from jsonb_object_keys(p_value) k where not base ? k) then raise exception 'Unknown setting field'; end if;
  before := public.admin_settings_get(array[p_key])->p_key;
  next := before||p_value;
  -- Every field keeps the type of its default.
  for f in select jsonb_object_keys(next) loop
    if jsonb_typeof(next->f) is distinct from jsonb_typeof(base->f) then raise exception 'Invalid value for %',f; end if;
  end loop;
  case p_key
  when 'company' then
    for f in select jsonb_object_keys(next) loop
      if char_length(next->>f)>(case when f='address' then 300 else 120 end) then raise exception 'Company details are too long'; end if;
    end loop;
    if next->>'supportEmail'<>'' and next->>'supportEmail' !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Enter a valid support email'; end if;
  when 'account_defaults' then
    if next->>'measurements' not in('cm','inches') or next->>'fabricWeight' not in('gsm','oz') then raise exception 'Invalid account defaults'; end if;
    if jsonb_array_length(next->'languages')=0 or not (next->'languages') ? 'en'
      or exists(select 1 from jsonb_array_elements_text(next->'languages') l where l not in('en','zh-CN','tr','pt','es','fr')) then raise exception 'Choose supported languages, including English'; end if;
  when 'sensitive_approvals' then
    n := (next->>'creditsOver')::numeric;
    if n<>trunc(n) or n not between 1 and 100000 then raise exception 'Credit limit must be a whole number from 1 to 100000'; end if;
  when 'matching_rules' then
    if next->>'minLevel' not in('ready','full','verified') or next->>'unknown' not in('warning','exclude') or next->>'saidNo' not in('exclude','warning') then raise exception 'Invalid matching rule'; end if;
    if (select array_agg(x order by x) from jsonb_array_elements_text(next->'ranking') x) is distinct from array['active','capacity','rating','unknowns','verified'] then raise exception 'Ranking must list each factor once'; end if;
    foreach e in array array['quoteHours','remindHours','capacityStaleDays','askReminderHours'] loop
      n := (next->>e)::numeric;
      if n<>trunc(n) or n not between 1 and 720 then raise exception 'Times must be whole numbers from 1 to 720'; end if;
    end loop;
    if (next->>'remindHours')::int>=(next->>'quoteHours')::int then raise exception 'The reminder must come before the quote deadline'; end if;
  when 'factory_rating_rules' then
    if (next->>'ordersNeeded')::numeric not between 1 and 20 or (next->>'windowMonths')::numeric not in(3,6,12,24)
      or (next->>'recentBoost')::numeric not between 1 and 3 or (next->>'recentDays')::numeric not between 7 and 365
      or (next->>'reviewRequestDays')::numeric not between 0 and 30 or (next->>'warnBelow')::numeric not between 1 and 99
      or (next->>'warnMonths')::numeric not between 1 and 12 then raise exception 'Invalid rating rule'; end if;
  when 'plan_rules' then
    if (next->>'trialDays')::numeric not between 0 and 90 or char_length(next->>'trialPlan')>40 then raise exception 'Invalid plan rule'; end if;
  when 'audit_retention' then
    if (next->>'years')::numeric not in(2,7,0) then raise exception 'Invalid retention'; end if;
  when 'data_retention' then
    if (next->>'closedAccountsDays')::numeric not in(30,90,365) or (next->>'orderYears')::numeric not in(7,10)
      or (next->>'aiLogMonths')::numeric not in(6,12,24) then raise exception 'Invalid retention'; end if;
  else null;
  end case;
  for f in select jsonb_object_keys(next) loop
    if next->f is distinct from before->f then changed := changed||f; end if;
  end loop;
  insert into public.platform_settings(key,value,updated_at) values('ui_'||p_key,next,now())
    on conflict(key) do update set value=excluded.value,updated_at=now();
  if cardinality(changed)>0 then
    perform public.admin_settings_log('update_settings',p_key,jsonb_build_object('fields',to_jsonb(changed),
      'from',(select jsonb_object_agg(c,before->c) from unnest(changed) c),'to',(select jsonb_object_agg(c,next->c) from unnest(changed) c)));
  end if;
  return public.admin_settings_get(array[p_key]);
end$$;
revoke all on function public.admin_settings_put(text,jsonb) from public,anon;
grant execute on function public.admin_settings_put(text,jsonb) to authenticated;

/* ---------- two-person approval ---------- */
create table if not exists public.admin_approval_requests(
  id uuid primary key default gen_random_uuid(),
  action text not null check (action in('adjust_credits','delete_account')),
  subject_id uuid not null,
  payload jsonb not null default '{}'::jsonb,
  reason text not null default '',
  requested_by uuid references auth.users(id) on delete set null,
  requested_at timestamptz not null default now(),
  status text not null default 'pending' check (status in('pending','approved','declined','cancelled','done')),
  decided_by uuid references auth.users(id) on delete set null,
  decided_at timestamptz,
  note text not null default '',
  done_at timestamptz
);
create index if not exists admin_approval_requests_status_idx on public.admin_approval_requests(status,requested_at desc);
create unique index if not exists admin_approval_requests_one_open on public.admin_approval_requests(action,subject_id) where status in('pending','approved');
alter table public.admin_approval_requests enable row level security;
revoke all on public.admin_approval_requests from anon;

create or replace function public.admin_needs_approval(p_action text, p_amount integer default 0)
returns boolean language sql stable security definer set search_path=pg_catalog,public as $$
  select case when current_setting('ceriga.approval_id',true) is not null and current_setting('ceriga.approval_id',true)<>'' then false
    when p_action='adjust_credits' then coalesce((s->>'credits')::boolean,false) and abs(p_amount)>coalesce((s->>'creditsOver')::int,1000)
    when p_action='delete_account' then coalesce((s->>'deletion')::boolean,false) else false end
  from (select public.admin_setting_defaults()->'sensitive_approvals'||coalesce((select value from public.platform_settings where key='ui_sensitive_approvals'),'{}'::jsonb) s) x;
$$;
revoke all on function public.admin_needs_approval(text,integer) from public,anon,authenticated;
grant execute on function public.admin_needs_approval(text,integer) to service_role;

create or replace function public.admin_request_approval(p_action text, p_subject uuid, p_payload jsonb, p_reason text)
returns uuid language plpgsql security definer set search_path=pg_catalog,public as $$
declare id uuid;
begin
  if not public.is_superadmin() then raise exception 'Super admin access required'; end if;
  insert into public.admin_approval_requests(action,subject_id,payload,reason,requested_by)
    values(p_action,p_subject,coalesce(p_payload,'{}'::jsonb),left(btrim(coalesce(p_reason,'')),500),auth.uid())
    on conflict (action,subject_id) where status in('pending','approved') do nothing returning admin_approval_requests.id into id;
  if id is null then raise exception 'A request for this account is already waiting for approval'; end if;
  perform public.admin_settings_log('request_approval',p_action,jsonb_build_object('subject',p_subject,'request',id));
  return id;
end$$;
revoke all on function public.admin_request_approval(text,uuid,jsonb,text) from public,anon,authenticated;

-- Credit changes over the limit become a request instead of changing the balance.
create or replace function public.admin_user_adjust_credits(p_user uuid, p_delta integer) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_old integer; v_new integer; request uuid;
begin
  perform public.admin_require_superadmin();
  if p_delta is null or p_delta = 0 then raise exception 'Enter a non-zero amount'; end if;
  if abs(p_delta) > 100000 then raise exception 'Adjust by 100000 or less at a time'; end if;
  select coalesce(message_credits, 0) into v_old from public.profiles where id = p_user and public.admin_is_customer(p_user) for update;
  if not found then raise exception 'Customer account not found'; end if;
  if public.admin_needs_approval('adjust_credits',p_delta) then
    request := public.admin_request_approval('adjust_credits',p_user,jsonb_build_object('delta',p_delta),'');
    return public.admin_user_record(p_user)||jsonb_build_object('approvalPending',request);
  end if;
  v_new := v_old + p_delta;
  if v_new < 0 then raise exception 'Credits cannot go below zero'; end if;
  update public.profiles set message_credits = v_new, updated_at = now() where id = p_user;
  perform public.admin_account_log(p_user, 'adjust_credits', jsonb_build_object('from', v_old, 'to', v_new));
  return public.admin_user_record(p_user);
end $$;

create or replace function public.admin_user_adjust_with_reason(p_user uuid,p_delta integer,p_balance integer,p_reason text)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare prior integer; request uuid; approval text := nullif(current_setting('ceriga.approval_id',true),'');
begin
  if auth.uid() is null or not coalesce(public.is_superadmin(),false) then
    raise exception 'Super admin access required' using errcode='42501';
  end if;
  if p_delta is null or p_delta=0 or p_delta not between -100000 and 100000 then raise exception 'Invalid credit adjustment'; end if;
  if length(btrim(coalesce(p_reason,''))) not between 3 and 500 then raise exception 'Enter a reason'; end if;
  select coalesce(message_credits,0) into prior from public.profiles where id=p_user and public.admin_is_customer(p_user) for update;
  if not found then raise exception 'Customer account not found'; end if;
  if p_balance is distinct from prior then raise exception 'Balance changed. Refresh the profile before trying again.'; end if;
  if prior+p_delta<0 then raise exception 'Credits cannot go below zero'; end if;
  if public.admin_needs_approval('adjust_credits',p_delta) then
    request := public.admin_request_approval('adjust_credits',p_user,jsonb_build_object('delta',p_delta),btrim(p_reason));
    return public.admin_user_record(p_user)||jsonb_build_object('approvalPending',request);
  end if;
  update public.profiles set message_credits=prior+p_delta,updated_at=now() where id=p_user;
  perform public.admin_account_log(p_user,'adjust_credits',jsonb_build_object('from',prior,'to',prior+p_delta,'reason',btrim(p_reason))
    ||case when approval is null then '{}'::jsonb else jsonb_build_object('approval',approval) end);
  return public.admin_user_record(p_user);
end $$;
revoke all on function public.admin_user_adjust_with_reason(uuid,integer,integer,text) from public,anon;
grant execute on function public.admin_user_adjust_with_reason(uuid,integer,integer,text) to authenticated;

create or replace function public.admin_approvals()
returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public as $$
begin
  if not public.is_superadmin() then raise exception 'Super admin access required'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'action',r.action,'subject',r.subject_id,
      'subjectName',coalesce(nullif(btrim(sp.full_name),''),sp.email,'Account'),'payload',r.payload,'reason',r.reason,
      'requestedBy',coalesce(nullif(btrim(rp.full_name),''),split_part(rp.email,'@',1),'Ceriga'),'mine',r.requested_by=auth.uid(),
      'requestedAt',r.requested_at,'status',r.status,'decidedBy',coalesce(nullif(btrim(dp.full_name),''),split_part(dp.email,'@',1)),
      'decidedByMe',r.decided_by=auth.uid(),'decidedAt',r.decided_at) order by (r.status in('pending','approved')) desc,r.requested_at desc)
    from (select * from public.admin_approval_requests where status in('pending','approved') or requested_at>=now()-interval '30 days' order by requested_at desc limit 50) r
    left join public.profiles sp on sp.id=r.subject_id left join public.profiles rp on rp.id=r.requested_by left join public.profiles dp on dp.id=r.decided_by),'[]'::jsonb);
end$$;
revoke all on function public.admin_approvals() from public,anon;
grant execute on function public.admin_approvals() to authenticated;

create or replace function public.admin_approval_decide(p_id uuid, p_approve boolean, p_note text default '')
returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare r public.admin_approval_requests; balance integer;
begin
  if not public.is_superadmin() then raise exception 'Super admin access required'; end if;
  select * into r from public.admin_approval_requests where id=p_id for update;
  if not found then raise exception 'Request not found'; end if;
  if r.status<>'pending' then raise exception 'This request has already been decided'; end if;
  if r.requested_by=auth.uid() then raise exception 'A second superadmin must approve your own request'; end if;
  update public.admin_approval_requests set status=case when p_approve then 'approved' else 'declined' end,decided_by=auth.uid(),decided_at=now(),note=left(btrim(coalesce(p_note,'')),500) where id=p_id;
  perform public.admin_settings_log(case when p_approve then 'approve_request' else 'decline_request' end,r.action,jsonb_build_object('subject',r.subject_id,'request',r.id));
  if p_approve and r.action='adjust_credits' then
    select coalesce(message_credits,0) into balance from public.profiles where id=r.subject_id;
    perform set_config('ceriga.approval_id',r.id::text,true);
    perform public.admin_user_adjust_with_reason(r.subject_id,(r.payload->>'delta')::int,balance,coalesce(nullif(r.reason,''),'Approved credit adjustment'));
    perform set_config('ceriga.approval_id','',true);
    update public.admin_approval_requests set status='done',done_at=now() where id=p_id;
  end if;
  return public.admin_approvals();
end$$;
revoke all on function public.admin_approval_decide(uuid,boolean,text) from public,anon;
grant execute on function public.admin_approval_decide(uuid,boolean,text) to authenticated;

create or replace function public.admin_approval_cancel(p_id uuid)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
begin
  if not public.is_superadmin() then raise exception 'Super admin access required'; end if;
  update public.admin_approval_requests set status='cancelled',decided_at=now() where id=p_id and requested_by=auth.uid() and status in('pending','approved');
  if not found then raise exception 'Only an open request you made can be cancelled'; end if;
  return public.admin_approvals();
end$$;
revoke all on function public.admin_approval_cancel(uuid) from public,anon;
grant execute on function public.admin_approval_cancel(uuid) to authenticated;

-- The account deletion Edge Function (service role) calls these two.
create or replace function public.admin_deletion_gate(p_actor uuid, p_user uuid, p_approval uuid)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare r public.admin_approval_requests; id uuid; s jsonb;
begin
  s := public.admin_setting_defaults()->'sensitive_approvals'||coalesce((select value from public.platform_settings where key='ui_sensitive_approvals'),'{}'::jsonb);
  if not coalesce((s->>'deletion')::boolean,false) then return jsonb_build_object('allowed',true); end if;
  if p_approval is null then
    insert into public.admin_approval_requests(action,subject_id,requested_by) values('delete_account',p_user,p_actor)
      on conflict (action,subject_id) where status in('pending','approved') do nothing returning admin_approval_requests.id into id;
    if id is null then select x.id into id from public.admin_approval_requests x where x.action='delete_account' and x.subject_id=p_user and x.status in('pending','approved'); end if;
    insert into public.admin_settings_audit(actor_id,action,record,details) values(p_actor,'request_approval','delete_account',jsonb_build_object('subject',p_user,'request',id));
    return jsonb_build_object('allowed',false,'approvalId',id);
  end if;
  select * into r from public.admin_approval_requests where admin_approval_requests.id=p_approval and action='delete_account' and subject_id=p_user;
  if not found or r.status<>'approved' then raise exception 'This deletion has not been approved'; end if;
  if r.decided_by is distinct from p_actor then raise exception 'Only the superadmin who approved can finish this deletion'; end if;
  return jsonb_build_object('allowed',true);
end$$;
revoke all on function public.admin_deletion_gate(uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function public.admin_deletion_gate(uuid,uuid,uuid) to service_role;

create or replace function public.admin_deletion_done(p_approval uuid)
returns void language sql security definer set search_path=pg_catalog,public as $$
  update public.admin_approval_requests set status='done',done_at=now() where id=p_approval and status='approved';
$$;
revoke all on function public.admin_deletion_done(uuid) from public,anon,authenticated;
grant execute on function public.admin_deletion_done(uuid) to service_role;

/* ---------- plans, top-ups, coupons and credit costs ---------- */
create table if not exists public.subscription_plans(
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 40),
  price_cents integer not null default 0 check (price_cents between 0 and 10000000),
  currency text not null default 'GBP' check (currency in('GBP','EUR','USD')),
  ai_credits integer not null default 0 check (ai_credits between 0 and 10000000),
  tech_packs integer check (tech_packs is null or tech_packs between 0 and 100000),
  seats integer not null default 1 check (seats between 1 and 1000),
  storage_gb integer not null default 1 check (storage_gb between 0 and 100000),
  sort integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists subscription_plans_name_idx on public.subscription_plans(lower(name));
create table if not exists public.credit_topups(
  id uuid primary key default gen_random_uuid(),
  credits integer not null unique check (credits between 1 and 10000000),
  price_cents integer not null check (price_cents between 0 and 10000000),
  currency text not null default 'GBP' check (currency in('GBP','EUR','USD')),
  created_at timestamptz not null default now()
);
create table if not exists public.subscription_coupons(
  id uuid primary key default gen_random_uuid(),
  code text not null check (code ~ '^[A-Z0-9_-]{3,24}$'),
  kind text not null check (kind in('percent','free_months')),
  amount integer not null check (amount between 1 and 100),
  months integer not null default 1 check (months between 1 and 36),
  plan_id uuid references public.subscription_plans(id) on delete set null,
  ends_on date,
  used integer not null default 0 check (used>=0),
  created_at timestamptz not null default now()
);
create unique index if not exists subscription_coupons_code_idx on public.subscription_coupons(code);
alter table public.subscription_plans enable row level security;
alter table public.credit_topups enable row level security;
alter table public.subscription_coupons enable row level security;
revoke all on public.subscription_plans,public.credit_topups,public.subscription_coupons from anon;

create or replace function public.admin_plans_overview()
returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public as $$
begin
  if not public.is_superadmin() then raise exception 'Super admin access required'; end if;
  return jsonb_build_object(
    'plans',coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',name,'priceCents',price_cents,'currency',currency,'credits',ai_credits,
      'techPacks',tech_packs,'seats',seats,'storageGb',storage_gb) order by sort,price_cents,name) from public.subscription_plans),'[]'::jsonb),
    'topups',coalesce((select jsonb_agg(jsonb_build_object('id',id,'credits',credits,'priceCents',price_cents,'currency',currency) order by credits) from public.credit_topups),'[]'::jsonb),
    'coupons',coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'code',c.code,'kind',c.kind,'amount',c.amount,'months',c.months,
      'plan',p.name,'planId',c.plan_id,'endsOn',c.ends_on,'used',c.used) order by c.created_at desc) from public.subscription_coupons c left join public.subscription_plans p on p.id=c.plan_id),'[]'::jsonb),
    'costs',coalesce((select jsonb_agg(jsonb_build_object('action',a.action,'credits',a.credits,'chargeable',a.chargeable,
      'uses',(select count(*) from public.ai_credit_reservations r where r.action=a.action and r.created_at>=now()-interval '90 days'),
      'avgCostUsd',(select round(avg(r.budget_spent_usd),4) from public.ai_credit_reservations r where r.action=a.action and r.budget_spent_usd>0 and r.created_at>=now()-interval '90 days'))
      order by a.action) from public.ai_credit_policies a),'[]'::jsonb),
    'paymentsLive',false,
    'rules',public.admin_settings_get(array['plan_rules'])->'plan_rules');
end$$;
revoke all on function public.admin_plans_overview() from public,anon;
grant execute on function public.admin_plans_overview() to authenticated;

create or replace function public.admin_plan_save(p_plan jsonb)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare v_id uuid := nullif(p_plan->>'id','')::uuid; v_name text := btrim(coalesce(p_plan->>'name',''));
begin
  if not public.is_superadmin() then raise exception 'Super admin access required'; end if;
  if char_length(v_name) not between 1 and 40 then raise exception 'Plan name must be 1 to 40 characters'; end if;
  if v_id is null then
    insert into public.subscription_plans(name,price_cents,currency,ai_credits,tech_packs,seats,storage_gb,sort)
    values(v_name,(p_plan->>'priceCents')::int,coalesce(p_plan->>'currency','GBP'),(p_plan->>'credits')::int,nullif(p_plan->>'techPacks','')::int,
      (p_plan->>'seats')::int,(p_plan->>'storageGb')::int,coalesce((select max(sort)+1 from public.subscription_plans),0)) returning id into v_id;
  else
    update public.subscription_plans set name=v_name,price_cents=(p_plan->>'priceCents')::int,currency=coalesce(p_plan->>'currency','GBP'),
      ai_credits=(p_plan->>'credits')::int,tech_packs=nullif(p_plan->>'techPacks','')::int,seats=(p_plan->>'seats')::int,storage_gb=(p_plan->>'storageGb')::int,updated_at=now() where id=v_id;
    if not found then raise exception 'Plan not found'; end if;
  end if;
  perform public.admin_settings_log('save_plan',v_name,'{}'::jsonb);
  return public.admin_plans_overview();
exception when unique_violation then raise exception 'A plan with this name already exists';
  when invalid_text_representation or numeric_value_out_of_range or check_violation or not_null_violation then raise exception 'Check the plan figures';
end$$;
revoke all on function public.admin_plan_save(jsonb) from public,anon;
grant execute on function public.admin_plan_save(jsonb) to authenticated;

create or replace function public.admin_topup_save(p_credits integer, p_price_cents integer, p_currency text default 'GBP')
returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
begin
  if not public.is_superadmin() then raise exception 'Super admin access required'; end if;
  insert into public.credit_topups(credits,price_cents,currency) values(p_credits,p_price_cents,coalesce(p_currency,'GBP'))
    on conflict (credits) do update set price_cents=excluded.price_cents,currency=excluded.currency;
  perform public.admin_settings_log('save_topup',p_credits||' credits','{}'::jsonb);
  return public.admin_plans_overview();
exception when check_violation or not_null_violation then raise exception 'Check the top-up figures';
end$$;
revoke all on function public.admin_topup_save(integer,integer,text) from public,anon;
grant execute on function public.admin_topup_save(integer,integer,text) to authenticated;

create or replace function public.admin_coupon_save(p_coupon jsonb)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare v_code text := upper(btrim(coalesce(p_coupon->>'code','')));
begin
  if not public.is_superadmin() then raise exception 'Super admin access required'; end if;
  if v_code !~ '^[A-Z0-9_-]{3,24}$' then raise exception 'Codes use 3 to 24 letters, numbers, - or _'; end if;
  insert into public.subscription_coupons(code,kind,amount,months,plan_id,ends_on)
    values(v_code,p_coupon->>'kind',(p_coupon->>'amount')::int,coalesce((p_coupon->>'months')::int,1),nullif(p_coupon->>'planId','')::uuid,nullif(p_coupon->>'endsOn','')::date);
  perform public.admin_settings_log('save_coupon',v_code,'{}'::jsonb);
  return public.admin_plans_overview();
exception when unique_violation then raise exception 'This coupon code already exists';
  when invalid_text_representation or invalid_datetime_format or datetime_field_overflow or check_violation or not_null_violation then raise exception 'Check the coupon details';
end$$;
revoke all on function public.admin_coupon_save(jsonb) from public,anon;
grant execute on function public.admin_coupon_save(jsonb) to authenticated;

create or replace function public.admin_plan_item_delete(p_kind text, p_id uuid)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
begin
  if not public.is_superadmin() then raise exception 'Super admin access required'; end if;
  if p_kind='plan' then delete from public.subscription_plans where id=p_id;
  elsif p_kind='topup' then delete from public.credit_topups where id=p_id;
  elsif p_kind='coupon' then delete from public.subscription_coupons where id=p_id;
  else raise exception 'Unknown item'; end if;
  if not found then raise exception 'Item not found'; end if;
  perform public.admin_settings_log('delete_'||p_kind,p_kind,jsonb_build_object('id',p_id));
  return public.admin_plans_overview();
end$$;
revoke all on function public.admin_plan_item_delete(text,uuid) from public,anon;
grant execute on function public.admin_plan_item_delete(text,uuid) to authenticated;

-- Credit cost per AI action: the same policy table the AI functions charge from.
create or replace function public.admin_credit_cost_save(p_action text, p_credits integer)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare prior integer;
begin
  if not public.is_superadmin() then raise exception 'Super admin access required'; end if;
  if p_credits is null or p_credits not between 0 and 1000 then raise exception 'Credits must be from 0 to 1000'; end if;
  select credits into prior from public.ai_credit_policies where action=p_action for update;
  if not found then raise exception 'Unknown AI action'; end if;
  update public.ai_credit_policies set credits=p_credits where action=p_action;
  if prior<>p_credits then perform public.admin_settings_log('update_credit_cost',p_action,jsonb_build_object('from',prior,'to',p_credits)); end if;
  return public.admin_plans_overview();
end$$;
revoke all on function public.admin_credit_cost_save(text,integer) from public,anon;
grant execute on function public.admin_credit_cost_save(text,integer) to authenticated;

/* ---------- customer data requests ---------- */
create table if not exists public.privacy_requests(
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete set null,
  user_label text not null default '',
  kind text not null check (kind in('export','delete')),
  note text not null default '' check (char_length(note)<=500),
  requested_at timestamptz not null default now(),
  due_on date not null default (current_date+30),
  status text not null default 'open' check (status in('open','in_progress','done','declined')),
  handled_by uuid references auth.users(id) on delete set null,
  handled_at timestamptz
);
create index if not exists privacy_requests_open_idx on public.privacy_requests(status,due_on);
alter table public.privacy_requests enable row level security;
revoke all on public.privacy_requests from anon;
drop policy if exists privacy_requests_own_read on public.privacy_requests;
create policy privacy_requests_own_read on public.privacy_requests for select to authenticated using (user_id=auth.uid());

-- Any signed-in person can ask for their data or for deletion.
create or replace function public.request_my_data(p_kind text, p_note text default '')
returns uuid language plpgsql security definer set search_path=pg_catalog,public as $$
declare id uuid;
begin
  if auth.uid() is null then raise exception 'Sign in first' using errcode='42501'; end if;
  if p_kind not in('export','delete') then raise exception 'Unknown request'; end if;
  if exists(select 1 from public.privacy_requests where user_id=auth.uid() and kind=p_kind and status in('open','in_progress')) then raise exception 'You already have an open request'; end if;
  insert into public.privacy_requests(user_id,user_label,kind,note) values(auth.uid(),'',p_kind,left(btrim(coalesce(p_note,'')),500)) returning privacy_requests.id into id;
  return id;
end$$;
revoke all on function public.request_my_data(text,text) from public,anon;
grant execute on function public.request_my_data(text,text) to authenticated;

create or replace function public.admin_privacy_requests()
returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public as $$
begin
  if not public.is_superadmin() then raise exception 'Super admin access required'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'userId',r.user_id,
      'who',case when r.user_id is null then coalesce(nullif(r.user_label,''),'Former user') else concat_ws(' · ','U-'||c.account_number,coalesce(nullif(btrim(p.full_name),''),p.email)) end,
      'kind',r.kind,'note',r.note,'requestedAt',r.requested_at,'dueOn',r.due_on,'status',r.status,'handledAt',r.handled_at)
      order by (r.status in('open','in_progress')) desc,r.requested_at desc)
    from (select * from public.privacy_requests where status in('open','in_progress') or requested_at>=now()-interval '180 days' order by requested_at desc limit 100) r
    left join public.profiles p on p.id=r.user_id left join public.customer_accounts c on c.user_id=r.user_id),'[]'::jsonb);
end$$;
revoke all on function public.admin_privacy_requests() from public,anon;
grant execute on function public.admin_privacy_requests() to authenticated;

create or replace function public.admin_privacy_request_log(p_user uuid, p_kind text, p_note text default '')
returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
begin
  if not public.is_superadmin() then raise exception 'Super admin access required'; end if;
  if p_kind not in('export','delete') then raise exception 'Unknown request'; end if;
  if not exists(select 1 from auth.users where id=p_user) then raise exception 'Account not found'; end if;
  insert into public.privacy_requests(user_id,kind,note) values(p_user,p_kind,left(btrim(coalesce(p_note,'')),500));
  perform public.admin_settings_log('log_data_request',p_kind,jsonb_build_object('user',p_user));
  return public.admin_privacy_requests();
end$$;
revoke all on function public.admin_privacy_request_log(uuid,text,text) from public,anon;
grant execute on function public.admin_privacy_request_log(uuid,text,text) to authenticated;

create or replace function public.admin_privacy_request_set(p_id uuid, p_status text)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare r public.privacy_requests;
begin
  if not public.is_superadmin() then raise exception 'Super admin access required'; end if;
  if p_status not in('open','in_progress','done','declined') then raise exception 'Unknown status'; end if;
  update public.privacy_requests set status=p_status,handled_by=auth.uid(),handled_at=case when p_status in('done','declined') then now() end,
    user_label=case when user_id is not null then coalesce((select 'U-'||account_number from public.customer_accounts where user_id=privacy_requests.user_id),user_label) else user_label end
    where id=p_id returning * into r;
  if not found then raise exception 'Request not found'; end if;
  perform public.admin_settings_log('update_data_request',r.kind,jsonb_build_object('request',p_id,'status',p_status));
  return public.admin_privacy_requests();
end$$;
revoke all on function public.admin_privacy_request_set(uuid,text) from public,anon;
grant execute on function public.admin_privacy_request_set(uuid,text) to authenticated;

-- Export: the person's own records, as one JSON document.
create or replace function public.admin_privacy_export(p_id uuid)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare r public.privacy_requests; result jsonb;
begin
  if not public.is_superadmin() then raise exception 'Super admin access required'; end if;
  select * into r from public.privacy_requests where id=p_id;
  if not found or r.kind<>'export' then raise exception 'Export request not found'; end if;
  if r.user_id is null then raise exception 'This account no longer exists'; end if;
  select jsonb_build_object('generatedAt',now(),
    'account',(select jsonb_build_object('email',u.email,'createdAt',u.created_at,'lastSignIn',u.last_sign_in_at) from auth.users u where u.id=r.user_id),
    'profile',(select to_jsonb(p)-'display_prefs' from public.profiles p where p.id=r.user_id),
    'customerAccount',(select to_jsonb(c) from public.customer_accounts c where c.user_id=r.user_id),
    'orders',coalesce((select jsonb_agg(to_jsonb(o) order by o.created_at) from public.orders o where o.user_id=r.user_id),'[]'::jsonb),
    'activity',coalesce((select jsonb_agg(jsonb_build_object('action',a.action,'at',a.created_at,'details',a.details) order by a.created_at) from public.account_activity a where a.user_id=r.user_id),'[]'::jsonb))
    into result;
  update public.privacy_requests set status=case when status='open' then 'in_progress' else status end,handled_by=auth.uid() where id=p_id;
  perform public.admin_settings_log('export_data',coalesce(nullif(r.user_label,''),'Account'),jsonb_build_object('request',p_id));
  return result;
end$$;
revoke all on function public.admin_privacy_export(uuid) from public,anon;
grant execute on function public.admin_privacy_export(uuid) to authenticated;

/* ---------- audit log v2: settings, team, account and record changes ---------- */
create or replace function public.admin_audit_v2(p_person uuid default null, p_kind text default 'all', p_search text default '', p_days integer default 30, p_page integer default 1, p_page_size integer default 25)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare result jsonb;
begin
  if not public.is_superadmin() then raise exception 'Super admin access required'; end if;
  if p_kind not in('all','settings','security','team','accounts','records') or p_days not in(1,7,30,90,365,3650) or p_page not between 1 and 1000
    or p_page_size not in(25,5000) or length(coalesce(p_search,''))>120 then raise exception 'Invalid audit query'; end if;
  with events as (
    select a.id,a.action,a.record,a.created_at,a.actor_id,a.details,
      case when a.action in('change_password','change_email','enable_2fa','disable_2fa','revoke_session','sign_out_others','unlink_google','request_approval','approve_request','decline_request') then 'security' else 'settings' end kind
    from public.admin_settings_audit a
    union all
    select w.id,w.action,coalesce(nullif(w.details->>'email',''),r.name,nullif(btrim(sp.full_name),''),sp.email,'Team'),w.created_at,w.actor_id,w.details,'team'
    from public.platform_worker_audit w
    left join public.platform_worker_roles r on r.id=case when coalesce(w.details->>'role_id','')~'^[0-9a-fA-F-]{36}$' then (w.details->>'role_id')::uuid end
    left join public.profiles sp on sp.id=w.subject_id
    where w.action in('invite','revoke','regenerate','accept_invitation','save_role','delete_role','change_role','suspend','reactivate','remove','rename')
    union all
    select c.id,c.action,coalesce(case when ca.account_number is not null then 'U-'||ca.account_number||' ' end,'')||coalesce(nullif(btrim(cp.full_name),''),cp.email,'Account'),c.created_at,c.actor_id,c.details,'accounts'
    from public.account_activity c left join public.profiles cp on cp.id=c.user_id left join public.customer_accounts ca on ca.user_id=c.user_id
    where c.actor_id is not null and c.actor_id<>c.user_id
    union all
    select x.id,x.action,coalesce(case when x.entity='order' then (select coalesce(nullif(o.product_name,''),'Order') from public.orders o where o.id=x.record_id)
        else (select coalesce(nullif(btrim(mp.full_name),''),mp.email) from public.profiles mp where mp.id=x.record_id) end,initcap(x.entity)),
      x.created_at,x.actor_id,jsonb_strip_nulls(jsonb_build_object('reason',x.reason,'from',x.previous,'to',x.updated)),'records'
    from public.admin_record_activity x
  ), shaped as (
    select e.*,coalesce(nullif(btrim(p.full_name),''),split_part(p.email,'@',1),'System') actor_name
    from events e left join public.profiles p on p.id=e.actor_id
    where e.created_at>=now()-make_interval(days=>p_days) and (p_kind='all' or e.kind=p_kind) and (p_person is null or e.actor_id=p_person)
      and (coalesce(p_search,'')='' or concat_ws(' ',e.action,e.record,p.full_name,p.email) ilike '%'||replace(replace(p_search,'%','\%'),'_','\_')||'%')
  )
  select jsonb_build_object('total',(select count(*) from shaped),'page',p_page,'pageSize',p_page_size,
    'people',coalesce((select jsonb_agg(distinct jsonb_build_object('id',e.actor_id,'name',coalesce(nullif(btrim(p.full_name),''),split_part(p.email,'@',1))))
      from events e join public.profiles p on p.id=e.actor_id where e.created_at>=now()-make_interval(days=>p_days)),'[]'::jsonb),
    'rows',coalesce((select jsonb_agg(jsonb_build_object('id',id,'action',action,'kind',kind,'record',record,'actor_name',actor_name,'created_at',created_at,'details',details) order by created_at desc,id)
      from (select * from shaped order by created_at desc,id offset (p_page-1)*p_page_size limit p_page_size) x),'[]'::jsonb)) into result;
  return result;
end$$;
revoke all on function public.admin_audit_v2(uuid,text,text,integer,integer,integer) from public,anon;
grant execute on function public.admin_audit_v2(uuid,text,text,integer,integer,integer) to authenticated;

-- Security events recorded from the browser (Auth calls) now include Google and "sign out everywhere else".
create or replace function public.admin_record_security_event(p_action text)
returns void language plpgsql security definer set search_path=pg_catalog,public as $$
begin
  if not public.is_superadmin() then raise exception 'Super admin access required'; end if;
  if p_action not in('change_password','change_email','enable_2fa','disable_2fa','sign_out_others','unlink_google') then raise exception 'Unknown security event'; end if;
  perform public.admin_settings_log(p_action,'My account','{}'::jsonb);
end$$;
revoke all on function public.admin_record_security_event(text) from public,anon;
grant execute on function public.admin_record_security_event(text) to authenticated;

/* ---------- integrations: AI provider use this month ---------- */
create or replace function public.admin_integrations_overview()
returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public as $$
begin
  if not public.is_superadmin() then raise exception 'Super admin access required'; end if;
  return jsonb_build_object(
    'email',(public.admin_integration_status()->>'emailConfigured')::boolean,
    'taskReminders',exists(select 1 from public.platform_settings where key='task_reminders_endpoint'),
    'payments',false,
    'shipping',false,
    'ai',exists(select 1 from public.ai_credit_reservations where provider_attempted and status='settled' and created_at>=now()-interval '30 days'),
    'aiSpendUsd',coalesce((select round(sum(budget_spent_usd),2) from public.ai_credit_reservations where created_at>=date_trunc('month',now())),0),
    'aiRequests',(select count(*) from public.ai_credit_reservations where created_at>=date_trunc('month',now())),
    'slack',false,
    'whatsapp',false);
end$$;
revoke all on function public.admin_integrations_overview() from public,anon;
grant execute on function public.admin_integrations_overview() to authenticated;

/* ---------- currencies in use ---------- */
create or replace function public.admin_currency_overview()
returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public as $$
begin
  if not public.is_superadmin() then raise exception 'Super admin access required'; end if;
  return (select jsonb_build_object('rates',c.rates,'rateDate',c.rate_date,'provider',c.provider,'error',c.last_error) from public.currency_rate_cache c limit 1);
end$$;
revoke all on function public.admin_currency_overview() from public,anon;
grant execute on function public.admin_currency_overview() to authenticated;

select public.apply_superadmin_access();
notify pgrst,'reload schema';
commit;
