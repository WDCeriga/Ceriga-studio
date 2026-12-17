-- Superadmin Statistics (Figma "Superadmin · Refined" → Statistics-*): figures built only from Ceriga's own records.
-- * Orders get a "balance due by" date, and super admins record refunds and chargebacks per order, so Financial can
--   show outstanding balances as not yet due / overdue and net collections after refunds.
-- * Customer payments are grouped as deposits, final balances or paid in full from each order's payment history.
-- * Builder feature adoption counts tech pack exports as a feature.
begin;

alter table public.orders add column if not exists balance_due_on date;

create table if not exists public.order_payment_adjustments (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  kind text not null check (kind in ('refund','chargeback')),
  amount_cents bigint not null check (amount_cents > 0 and amount_cents <= 100000000000),
  currency text not null check (currency in ('EUR','USD','GBP')),
  occurred_on date not null default current_date,
  reason text check (reason is null or length(reason) between 1 and 500),
  recorded_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists order_payment_adjustments_order_idx on public.order_payment_adjustments(order_id, occurred_on desc);
create index if not exists order_payment_adjustments_occurred_idx on public.order_payment_adjustments(occurred_on desc);
alter table public.order_payment_adjustments enable row level security;
revoke all on public.order_payment_adjustments from anon, authenticated;
select public.apply_superadmin_access();

-- Payment record for the superadmin order page: what was paid, when the balance is due, and recorded refunds.
create or replace function public.admin_order_payments(p_order uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare o public.orders; opt jsonb;
begin
  perform public.admin_require_superadmin();
  select * into o from public.orders where id = p_order;
  if not found then raise exception 'Order not found'; end if;
  select x into opt from jsonb_array_elements(case when jsonb_typeof(o.price_options)='array' then o.price_options else '[]'::jsonb end) x
    where x->>'id' = o.selected_price_option_id limit 1;
  return jsonb_build_object(
    'orderId', o.id,
    'balanceDueOn', o.balance_due_on,
    'priceCents', case when (opt->>'priceCents') ~ '^[0-9]+$' then (opt->>'priceCents')::bigint end,
    'priceCurrency', opt->>'currency',
    'paidCents', coalesce(o.paid_amount_cents, 0),
    'paidCurrency', coalesce(o.paid_currency, opt->>'currency'),
    'payments', coalesce((select jsonb_agg(jsonb_build_object('cents', v.amount_cents, 'currency', v.currency, 'paidAt', v.provider_paid_at) order by v.provider_paid_at)
      from public.order_verified_payments v where v.order_id = o.id), '[]'::jsonb),
    'adjustments', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'kind', a.kind, 'cents', a.amount_cents, 'currency', a.currency,
      'occurredOn', a.occurred_on, 'reason', a.reason, 'createdAt', a.created_at) order by a.occurred_on desc, a.created_at desc)
      from public.order_payment_adjustments a where a.order_id = o.id), '[]'::jsonb));
end $$;

create or replace function public.admin_set_order_balance_due(p_order uuid, p_due date) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  perform public.admin_require_superadmin();
  if p_due is not null and (p_due < date '2000-01-01' or p_due > current_date + 3650) then raise exception 'Choose a realistic due date'; end if;
  update public.orders set balance_due_on = p_due where id = p_order;
  if not found then raise exception 'Order not found'; end if;
  return public.admin_order_payments(p_order);
end $$;

create or replace function public.admin_record_payment_adjustment(
  p_order uuid, p_kind text, p_amount_cents bigint, p_currency text, p_occurred_on date default current_date, p_reason text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
begin
  perform public.admin_require_superadmin();
  if not exists (select 1 from public.orders where id = p_order) then raise exception 'Order not found'; end if;
  if p_kind is null or p_kind not in ('refund','chargeback') then raise exception 'Choose refund or chargeback'; end if;
  if p_amount_cents is null or p_amount_cents <= 0 then raise exception 'Enter an amount above zero'; end if;
  if p_amount_cents > 100000000000 then raise exception 'Amount is too large'; end if;
  if p_currency is null or p_currency not in ('EUR','USD','GBP') then raise exception 'Choose EUR, USD or GBP'; end if;
  if p_occurred_on is null or p_occurred_on > current_date then raise exception 'The date cannot be in the future'; end if;
  if length(coalesce(v_reason, '')) > 500 then raise exception 'Reason is too long'; end if;
  insert into public.order_payment_adjustments(order_id, kind, amount_cents, currency, occurred_on, reason, recorded_by)
    values (p_order, p_kind, p_amount_cents, p_currency, p_occurred_on, v_reason, auth.uid());
  return public.admin_order_payments(p_order);
end $$;

create or replace function public.admin_delete_payment_adjustment(p_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_order uuid;
begin
  perform public.admin_require_superadmin();
  delete from public.order_payment_adjustments where id = p_id returning order_id into v_order;
  if v_order is null then raise exception 'Refund or chargeback not found'; end if;
  return public.admin_order_payments(v_order);
end $$;

revoke all on function public.admin_order_payments(uuid) from public, anon;
revoke all on function public.admin_set_order_balance_due(uuid, date) from public, anon;
revoke all on function public.admin_record_payment_adjustment(uuid, text, bigint, text, date, text) from public, anon;
revoke all on function public.admin_delete_payment_adjustment(uuid) from public, anon;
grant execute on function public.admin_order_payments(uuid) to authenticated;
grant execute on function public.admin_set_order_balance_due(uuid, date) to authenticated;
grant execute on function public.admin_record_payment_adjustment(uuid, text, bigint, text, date, text) to authenticated;
grant execute on function public.admin_delete_payment_adjustment(uuid) to authenticated;

create or replace function public.admin_statistics_refined(p_days integer default 30)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare since_at timestamptz; result jsonb;
begin
 if auth.uid() is null or not coalesce(public.is_superadmin(),false) then
  raise exception 'Superadmin access required' using errcode='42501';
 end if;
 if p_days is null or p_days<1 or p_days>3660 then
  raise exception 'Reporting period must be between 1 and 3660 days' using errcode='22023';
 end if;
 since_at:=now()-make_interval(days=>p_days);
 with p as (
  select * from public.projects where created_at>=since_at or updated_at>=since_at
 ), builders as (
  select distinct user_id from p
 ), o as (
  select * from public.orders
  where kind='production' and status not in ('draft','admin_draft','cancelled') and created_at>=since_at
 ), ordering as (
  select user_id,min(created_at) first_order from o group by user_id
 ), built_ordering as (
  select ordering.* from ordering join builders using(user_id)
 ), user_progress as (
  select user_id,max(current_step) max_step,max(progress) max_progress,min(created_at) first_design from public.projects
  where user_id in(select user_id from builders) group by user_id
 ), stops as (
  select p.current_step step,count(*) drafts,
   round((percentile_cont(.5) within group(order by extract(epoch from now()-p.updated_at)/86400))::numeric,1) median_days_idle
  from p where p.progress<100 and p.user_id not in(select user_id from ordering)
  group by p.current_step
 ), garments as (
  select garment_type garment,count(distinct user_id) users,count(*) designs,count(*) filter(where progress>=100) completed
  from p group by garment_type
 ), created as (
  select * from public.projects where created_at>=since_at
 ), all_payments as (
  -- Every verified payment with its place in the order's payment history and the price of the option it paid for.
  select v.*,row_number() over(partition by v.order_id order by v.provider_paid_at,v.verified_at,v.id) seq,
   (select opt from jsonb_array_elements(case when jsonb_typeof(ord.price_options)='array' then ord.price_options else '[]'::jsonb end) opt where opt->>'id'=v.option_id limit 1) opt
  from public.order_verified_payments v join public.orders ord on ord.id=v.order_id
 ), payments as (
  -- Paid in full: the first payment covers the price. Deposit: the first payment covers part of it. Final balance: any later payment.
  select a.*,case when a.seq>1 then 'final_balance'
   when a.opt->>'currency'=a.currency and (a.opt->>'priceCents') ~ '^[0-9]+$' and a.amount_cents<(a.opt->>'priceCents')::bigint then 'deposit'
   else 'paid_in_full' end option_kind
  from all_payments a where a.provider_paid_at>=since_at
 ), adjustments as (
  select kind,currency,count(*) n,sum(amount_cents) cents from public.order_payment_adjustments where occurred_on>=since_at::date group by 1,2
 ), selected as (
  select ord.id,ord.balance_due_on,coalesce(ord.paid_amount_cents,0) paid,
   (select opt from jsonb_array_elements(case when jsonb_typeof(ord.price_options)='array' then ord.price_options else '[]'::jsonb end) opt where opt->>'id'=ord.selected_price_option_id limit 1) opt
  from public.orders ord
  where ord.kind='production' and ord.status not in ('draft','admin_draft','cancelled','completed') and ord.selected_price_option_id is not null
 ), balances as (
  select case when balance_due_on is null then 'no_due_date' when balance_due_on>=current_date then 'not_due'
   when balance_due_on>=current_date-30 then 'overdue_1_30' else 'overdue_31_plus' end bucket,
   opt->>'currency' currency,((opt->>'priceCents')::bigint-paid) cents
  from selected where opt ? 'priceCents' and opt->>'currency' in('EUR','USD','GBP') and (opt->>'priceCents') ~ '^[0-9]+$' and (opt->>'priceCents')::bigint>paid
 )
 select jsonb_build_object(
  'days',p_days,'since',since_at,'generatedAt',now(),
  'builder',jsonb_build_object(
   'users',(select count(*) from builders),
   'designsSaved',(select count(*) from created),
   'ordersSubmitted',(select count(*) from o),
   'orderingUsers',(select count(*) from ordering),
   'funnel',jsonb_build_object(
    'saved',(select count(*) from builders),
    'progressed',(select count(*) from user_progress where max_step>1),
    'completed',(select count(*) from user_progress where max_progress>=100),
    'ordered',(select count(*) from built_ordering)),
   'returnedDesigns',(select count(*) from created where updated_at>=created_at+interval '30 minutes'),
   'medianHoursToOrder',(select round((percentile_cont(.5) within group(order by extract(epoch from b.first_order-u.first_design)/3600))::numeric,1)
     from built_ordering b join user_progress u using(user_id) where b.first_order>u.first_design),
   'stops',coalesce((select jsonb_agg(to_jsonb(stops) order by drafts desc,step) from stops),'[]'),
   'garments',coalesce((select jsonb_agg(to_jsonb(garments) order by users desc,designs desc) from garments),'[]')),
  'financial',jsonb_build_object(
   'payments',coalesce((select jsonb_agg(jsonb_build_object('kind',option_kind,'currency',currency,'count',n,'cents',cents)) from (select option_kind,currency,count(*) n,sum(amount_cents) cents from payments group by 1,2) x),'[]'),
   'balances',coalesce((select jsonb_agg(jsonb_build_object('bucket',bucket,'currency',currency,'count',n,'cents',cents)) from (select bucket,currency,count(*) n,sum(cents) cents from balances group by 1,2) x),'[]'),
   'payoutsReceived',coalesce((select jsonb_agg(jsonb_build_object('currency',currency,'count',n,'cents',cents)) from (select currency,count(*) n,sum(amount_cents) cents from public.manufacturer_payout_records where status='received' and coalesce(received_at,occurred_at)>=since_at group by 1) x),'[]'),
   'payoutsPending',coalesce((select jsonb_agg(jsonb_build_object('currency',currency,'count',n,'cents',cents)) from (select currency,count(*) n,sum(amount_cents) cents from public.manufacturer_payout_records where status='pending' group by 1) x),'[]'),
   'adjustments',coalesce((select jsonb_agg(jsonb_build_object('kind',kind,'currency',currency,'count',n,'cents',cents)) from adjustments),'[]'))
 ) into result;
 return result;
end$$;
revoke all on function public.admin_statistics_refined(integer) from public,anon,authenticated;
grant execute on function public.admin_statistics_refined(integer) to authenticated;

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
 feature_users as (select feature,user_id,count(distinct session_id) session_count,sum(quantity) uses from (
   select feature,user_id,session_id,quantity from ev where event_type='feature_used' and feature is not null
   union all select 'techpack',user_id,session_id,quantity from ev where event_type='techpack_exported') used group by feature,user_id),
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

commit;
