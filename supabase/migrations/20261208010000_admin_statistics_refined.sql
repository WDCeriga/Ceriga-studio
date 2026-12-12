-- Read-only reporting for the refined superadmin Statistics page (builder, users and financial tabs).
-- Uses saved designs (projects), submitted orders, the verified payment ledger and manufacturer payout records.
-- Session-level builder activity (time in builder, first edit, feature use) is not recorded and is not estimated here.
begin;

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
 ), payments as (
  select v.*,coalesce((select opt->>'kind' from jsonb_array_elements(case when jsonb_typeof(ord.price_options)='array' then ord.price_options else '[]'::jsonb end) opt where opt->>'id'=v.option_id limit 1),'other') option_kind
  from public.order_verified_payments v join public.orders ord on ord.id=v.order_id
  where v.provider_paid_at>=since_at
 ), selected as (
  select ord.id,ord.priced_at,coalesce(ord.paid_amount_cents,0) paid,
   (select opt from jsonb_array_elements(case when jsonb_typeof(ord.price_options)='array' then ord.price_options else '[]'::jsonb end) opt where opt->>'id'=ord.selected_price_option_id limit 1) opt
  from public.orders ord
  where ord.kind='production' and ord.status not in ('draft','admin_draft','cancelled','completed') and ord.selected_price_option_id is not null
 ), balances as (
  select case when priced_at is null or priced_at>=now()-interval '30 days' then 'recent' when priced_at>=now()-interval '60 days' then 'aged_31_60' else 'aged_61_plus' end bucket,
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
   'payoutsPending',coalesce((select jsonb_agg(jsonb_build_object('currency',currency,'count',n,'cents',cents)) from (select currency,count(*) n,sum(amount_cents) cents from public.manufacturer_payout_records where status='pending' group by 1) x),'[]'))
 ) into result;
 return result;
end$$;
revoke all on function public.admin_statistics_refined(integer) from public,anon,authenticated;
grant execute on function public.admin_statistics_refined(integer) to authenticated;

-- One row per customer who saved or edited a design in the period, for the user drill-down.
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
 ), per_user as (
  select p.user_id,count(*) designs,max(p.updated_at) last_active,max(p.progress) max_progress,
   (array_agg(p.current_step order by p.updated_at desc))[1] last_step,
   (array_agg(p.garment_type order by p.updated_at desc))[1] last_garment
  from p group by p.user_id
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
  'rows',coalesce((select jsonb_agg(jsonb_build_object('userId',user_id,'name',full_name,'email',email,'designs',designs,'orders',orders,'lastActive',last_active,'lastStep',last_step,'lastGarment',last_garment,'outcome',outcome) order by last_active desc)
   from (select * from filtered order by last_active desc,user_id limit p_limit offset p_offset) page),'[]'))
 into result;
 return result;
end$$;
revoke all on function public.admin_statistics_builder_users(integer,text,text,integer,integer) from public,anon,authenticated;
grant execute on function public.admin_statistics_builder_users(integer,text,text,integer,integer) to authenticated;

notify pgrst,'reload schema';
commit;
