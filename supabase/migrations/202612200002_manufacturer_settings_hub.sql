begin;
-- Account preferences are per member and factory. Billing is a single factory record.
create table if not exists public.factory_workspace_preferences (
  factory_id uuid not null references public.manufacturer_profiles(user_id) on delete cascade,
  member_id uuid not null references auth.users(id) on delete cascade,
  section text not null check(section in ('billing','alerts','units')),
  preferences jsonb not null check(jsonb_typeof(preferences)='object'),
  revision integer not null default 1,
  updated_at timestamptz not null default now(),
  primary key(factory_id,member_id,section),
  check(section <> 'billing' or member_id=factory_id)
);
create index if not exists factory_workspace_member_idx on public.factory_workspace_preferences(member_id);
alter table public.factory_workspace_preferences enable row level security;
revoke all on public.factory_workspace_preferences from public,anon,authenticated;
-- Dynamic helper includes every application table. Members use only scoped functions.
select public.apply_superadmin_access();
revoke all on function public.apply_superadmin_access() from public,anon,authenticated;

create or replace function public.factory_settings_hub(p_factory uuid,p_section text,p_data jsonb default null,p_expected integer default null)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare
 f uuid:=public.current_factory_id(); actor uuid:=auth.uid(); m public.manufacturer_profiles;
 v jsonb; rev integer; result jsonb; allowed text[]; logo text;
begin
 if actor is null or f is null or f is distinct from p_factory or not coalesce(public.factory_password_ready(actor),false)
   or not exists(select 1 from public.manufacturer_team_members where manufacturer_id=f and user_id=actor and removed_at is null)
 then raise exception 'Factory access denied' using errcode='42501';end if;
 if p_section in ('identity','setup') then
   if not coalesce(public.factory_has_permission(f,'settings'),false) then raise exception 'Factory settings access denied' using errcode='42501';end if;
   select * into strict m from public.manufacturer_profiles where user_id=f for update;
   if p_section='setup' then
     if p_data is not null then raise exception 'Use the section editor';end if;
     return jsonb_build_object('garments',m.garments,'methods',m.capabilities,'regions',m.shipping_regions,'moq',m.moq,
       'capacity',m.monthly_capacity,'complete',m.onboarding_complete,'updated',m.updated_at,
       'dates',(select jsonb_object_agg(k,x->'updatedAt') from jsonb_each(m.settings_workspace) e(k,x)),
       'accepting',coalesce((select settings->'acceptingNewOrders' from public.manufacturer_customisation_settings where user_id=f),m.profile_details->'acceptingNewOrders'),
       'certificates',jsonb_array_length(coalesce(m.settings_workspace#>'{certificates,data,items}','[]')),
       'verification',(select status from public.manufacturer_verification_submissions where manufacturer_id=f order by version desc limit 1));
   end if;
   if p_data is not null then
     if length(coalesce(p_data->>'companyDescription',''))>2000 or
       (coalesce(p_data->>'yearsInOperation','')<>'' and (p_data->>'yearsInOperation')!~'^[0-9]{1,3}$')
       then raise exception 'Check description and years in business';end if;
     logo:=nullif(p_data->>'logo','');
     if logo is distinct from nullif(m.profile_details->>'settingsLogo','') and
       (not coalesce(public.factory_has_permission(f,'portfolio'),false) or (logo is not null and
       (split_part(logo,'/',1)<>f::text or not exists(select 1 from storage.objects where bucket_id='manufacturer-assets'
         and name=logo and metadata->>'mimetype' in ('image/jpeg','image/webp','image/png'))))) then raise exception 'Invalid factory logo';end if;
   end if;
   result:=public.factory_settings_section('identity',p_expected,p_data-array['companyDescription','yearsInOperation','logo','garments','methods','verified']);
   if p_data is not null then
     update public.manufacturer_profiles set profile_details=coalesce(profile_details,'{}')||jsonb_build_object(
       'companyDescription',coalesce(p_data->>'companyDescription',''),'yearsInOperation',nullif(p_data->>'yearsInOperation','')::integer,
       'settingsLogo',logo) where user_id=f returning * into m;
   end if;
   return jsonb_set(result,'{data}',(result->'data')||jsonb_build_object(
     'companyDescription',m.profile_details->>'companyDescription','yearsInOperation',m.profile_details->>'yearsInOperation',
     'logo',m.profile_details->>'settingsLogo','garments',m.garments,'methods',m.capabilities,
     'verified',coalesce((select status='verified' from public.manufacturer_verification_submissions where manufacturer_id=f order by version desc limit 1),false)));
 end if;
 if p_section='billing' then
   if not coalesce(public.factory_has_permission(f,'analytics') and public.factory_has_permission(f,'view_financial'),false)
      or (p_data is not null and not coalesce(public.factory_has_permission(f,'settings'),false))
      then raise exception 'Financial access denied' using errcode='42501';end if;
   actor:=f; allowed:=array['currency','schedule','legalName','taxId','address','email'];
   if p_data is not null and (coalesce(p_data->>'currency','') not in ('','EUR','USD','GBP')
     or coalesce(p_data->>'schedule','') not in ('','afterDelivery','fortnightly')
     or (coalesce(p_data->>'email','')<>'' and p_data->>'email' !~ '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$'))
   then raise exception 'Check invoice settings';end if;
 elsif p_section='units' then
   allowed:=array['length','weight'];
   if coalesce(p_data->>'length','cm') not in ('cm','in') or coalesce(p_data->>'weight','gsm') not in ('gsm','oz') then raise exception 'Unsupported unit';end if;
 elsif p_section='alerts' then
   allowed:=array['order','pricing','message','shipping','capacity','team','system','quiet','start','end','zone',
     'email_order','email_pricing','email_message','email_shipping','email_capacity','email_team','email_system'];
   if p_data is not null and (exists(select 1 from jsonb_each_text(p_data-array['start','end','zone']) where value not in('on','off'))
     or coalesce(p_data->>'start','') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
     or coalesce(p_data->>'end','') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
     or (p_data->>'quiet'='on' and p_data->>'start'=p_data->>'end')
     or not exists(select 1 from pg_timezone_names where name=p_data->>'zone')) then raise exception 'Check notification settings';end if;
 else raise exception 'Unknown settings section';end if;
 if p_data is not null then
   if jsonb_typeof(p_data)<>'object' or exists(select 1 from jsonb_each(p_data) where not(key=any(allowed)) or jsonb_typeof(value)<>'string' or length(value#>>'{}')>500)
     then raise exception 'Invalid preference';end if;
   if p_expected=0 then
     insert into public.factory_workspace_preferences(factory_id,member_id,section,preferences)
       values(f,actor,p_section,p_data) on conflict do nothing;
   else
     update public.factory_workspace_preferences set preferences=p_data,revision=revision+1,updated_at=now()
      where factory_id=f and member_id=actor and section=p_section and revision=p_expected;
   end if;
   if not found then raise exception 'Settings changed. Reload this section before saving.' using errcode='40001';end if;
 end if;
 select preferences,revision into v,rev from public.factory_workspace_preferences where factory_id=f and member_id=actor and section=p_section;
 return jsonb_build_object('revision',coalesce(rev,0),'data',coalesce(v,'{}'));
end $$;

-- Mute only the personal badge. Keep the shared inbox, read state and reminders intact.
create or replace function public.factory_alert_badge() returns integer
language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare f uuid:=public.current_factory_id(); prefs jsonb; clock_time text;
begin
 if auth.uid() is null or f is null or not coalesce(public.factory_has_permission(f,'view_orders'),false) then return 0;end if;
 select preferences into prefs from public.factory_workspace_preferences where factory_id=f and member_id=auth.uid() and section='alerts';
 if prefs->>'quiet'='on' then
   clock_time:=to_char(now() at time zone (prefs->>'zone'),'HH24:MI');
   if (case when prefs->>'start'<prefs->>'end' then clock_time>=prefs->>'start' and clock_time<prefs->>'end'
     else clock_time>=prefs->>'start' or clock_time<prefs->>'end' end) then return 0;end if;
 end if;
 return (select count(*)::int from public.portal_notifications n where n.audience='manufacturer' and n.user_id=f and not n.read
   and coalesce(prefs->>(n.category::text),'on')<>'off' and (n.order_id is null or public.factory_notification_order_allowed(n.order_id)));
end $$;
revoke all on function public.factory_settings_hub(uuid,text,jsonb,integer),public.factory_alert_badge() from public,anon;
grant execute on function public.factory_settings_hub(uuid,text,jsonb,integer),public.factory_alert_badge() to authenticated;
create or replace function public.factory_statement_rows(p_factory uuid)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public as $$
begin
 if auth.uid() is null or p_factory is null or p_factory is distinct from public.current_factory_id()
   or not coalesce(public.factory_has_permission(p_factory,'analytics') and public.factory_has_permission(p_factory,'view_financial'),false)
 then raise exception 'Financial access denied' using errcode='42501';end if;
 return (with ledger as (
   select distinct on (order_id,provider,transfer_reference) * from public.manufacturer_payout_records
   where manufacturer_id=p_factory order by order_id,provider,transfer_reference,occurred_at desc,recorded_at desc,id desc
 ) select coalesce(jsonb_agg(jsonb_build_object('order',order_id,'currency',currency,'amount',amount_cents::text,
   'date',case when status='received' then (received_at at time zone 'UTC')::date else expected_on end,
   'status',status) order by received_at desc nulls last),'[]'::jsonb) from ledger where status in ('received','pending'));
end $$;
revoke all on function public.factory_statement_rows(uuid) from public,anon;
grant execute on function public.factory_statement_rows(uuid) to authenticated;
notify pgrst,'reload schema';
commit;
