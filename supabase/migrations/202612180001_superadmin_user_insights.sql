-- Super Admin profile. Only return aggregates and the fields displayed in the record.
begin;
create index if not exists ai_traces_owner_created_idx on public.ai_traces(owner_id, created_at desc);

create or replace function public.admin_user_insights(p_user uuid, p_days integer default 30)
returns jsonb language plpgsql stable security definer set search_path = pg_catalog, public as $$
declare
  since_at timestamptz;
  result jsonb;
begin
  if auth.uid() is null or not coalesce(public.is_superadmin(),false) then
    raise exception 'Super admin access required' using errcode='42501';
  end if;
  if not public.admin_is_customer(p_user) then raise exception 'Customer account not found'; end if;
  if p_days is null or p_days not in (7,30,90) then raise exception 'Invalid period'; end if;
  since_at := (date_trunc('day',now() at time zone 'UTC') - make_interval(days=>p_days-1)) at time zone 'UTC';

  with work as (
    select o.id, o.product_name title, o.kind, o.status, o.status_label, o.updated_at, o.created_at,
      f.factory_name factory, o.quoted_at, o.offer_issued_at, o.selected_price_option_id,
      public.order_history_run_kind(o) run, v.amount_cents cents, v.currency, v.provider_paid_at paid,
      o.status not in ('admin_draft','draft','cancelled','declined','completed','ready') as is_open,
      case when o.status='submitted' and o.quoted_at is null then o.due_quote_by
           when o.status='priced' then o.quote_expires_at::date end as due
    from public.orders o left join public.manufacturer_profiles f on f.user_id=o.assigned_manufacturer_id
    left join public.order_verified_payments v on v.order_id=o.id
    where o.user_id=p_user
  ), designs as (
    select created_at, updated_at, progress from public.projects where user_id=p_user
  ), sessions as (
    select started_at, active_seconds, last_seen_at, exported from public.builder_sessions
    where user_id=p_user and started_at>=since_at
  ), traces as (
    select created_at, coalesce(nullif(left(trace->>'area',50),''),'—') as feature,
      left(trace->>'status',40) as result_code
    from public.ai_traces where owner_id=p_user and created_at>=since_at
  )
  select jsonb_build_object(
    'days', p_days, 'since',since_at, 'timezone',p.preferred_timezone,
    'providers', coalesce(to_jsonb(u)->'raw_app_meta_data'->'providers','[]'::jsonb),
    'mfa', exists(select 1 from auth.mfa_factors where user_id=p_user and status='verified'),
    'signIns', coalesce((select jsonb_agg(created_at order by created_at desc) from
      (select created_at from auth.sessions where user_id=p_user and created_at >= now()-interval '30 days' order by created_at desc limit 10) s),'[]'),
    'adminActions', (select count(*) from public.account_activity where user_id=p_user and actor_id<>p_user),
    'drafts', (select count(*) from designs where progress<100),
    'stale', (select count(*) from designs where progress<100 and updated_at<now()-interval '30 days'),
    'firstDesign',(select min(created_at) from designs),
    'firstOrder',(select min(created_at) from work where status not in ('draft','admin_draft')),
    'techPacks',(select count(*) from work where kind='tech-pack' and status not in ('draft','admin_draft')),
    'quotes',(select count(*) from work where kind='production' and (offer_issued_at is not null or status='priced')),
    'samples',(select count(*) from work where kind='production' and run='sample' and status not in ('draft','admin_draft')),
    'delivered',(select count(*) from work where kind='production' and status='completed'),
    'open',(select count(*) from work where is_open),
    'overdue',(select count(*) from work where is_open and due<current_date),
    'orders',coalesce((select jsonb_agg(to_jsonb(item) order by item.updated_at desc) from
      (select id,title,status,status_label,updated_at,factory,cents,currency,due<current_date overdue
       from work where is_open order by updated_at desc limit 5) item),'[]'),
    'payments',coalesce((select jsonb_agg(to_jsonb(item) order by item.paid desc) from
      (select id,title,paid,cents,currency from work where paid is not null order by paid desc limit 10) item),'[]'),
    'totals',coalesce((select jsonb_agg(to_jsonb(item) order by item.currency) from
      (select currency,sum(cents) cents,count(*) orders from work where paid is not null group by currency) item),'[]'),
    'credits',coalesce((select jsonb_agg(to_jsonb(item) order by item.created_at desc) from
      (select id,created_at,details,public.admin_customer_name(actor_id) actor from public.account_activity
       where user_id=p_user and action='adjust_credits' order by created_at desc limit 50) item),'[]'),
    'notes',coalesce((select jsonb_agg(to_jsonb(item) order by item.created_at desc) from
      (select id,created_at,reason,public.admin_customer_name(actor_id) actor from public.admin_record_activity
       where entity='customer' and record_id=p_user and action='support' order by created_at desc limit 10) item),'[]'),
    'feedback',(select count(*) from public.tester_feedback where user_id=p_user),
    'unread',(select coalesce(sum(unread_admin),0) from public.admin_chat_threads where participant_user_id=p_user and channel='ceriga'),
    'sessions',(select count(*) from sessions),
    'seconds',(select coalesce(sum(active_seconds),0) from sessions),
    'exports',(select count(*) from sessions where exported),
    'lastActive',greatest(u.last_sign_in_at,(select max(last_seen_at) from sessions),(select max(updated_at) from designs)),
    'daily',coalesce((select jsonb_agg(to_jsonb(item) order by item.day) from
      (select (created_at at time zone 'UTC')::date as day,feature,count(*) calls from traces group by 1,2) item),'[]'),
    'calls',coalesce((select jsonb_agg(to_jsonb(item) order by item.created_at desc) from
      (select * from traces order by created_at desc limit 100) item),'[]')
  ) into result from public.profiles p join auth.users u on u.id=p.id where p.id=p_user;
  return result;
end $$;

-- Keep the existing two-argument API for older clients. Record the reason atomically
-- and reject stale confirmations when the balance has changed in another session.
create or replace function public.admin_user_adjust_with_reason(p_user uuid,p_delta integer,p_balance integer,p_reason text)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare prior integer;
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
  update public.profiles set message_credits=prior+p_delta,updated_at=now() where id=p_user;
  perform public.admin_account_log(p_user,'adjust_credits',jsonb_build_object('from',prior,'to',prior+p_delta,'reason',btrim(p_reason)));
  return public.admin_user_record(p_user);
end $$;

revoke all on function public.admin_user_insights(uuid,integer),public.admin_user_adjust_with_reason(uuid,integer,integer,text) from public,anon;
grant execute on function public.admin_user_insights(uuid,integer),public.admin_user_adjust_with_reason(uuid,integer,integer,text) to authenticated;
notify pgrst,'reload schema';
commit;
