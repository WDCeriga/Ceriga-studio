-- Superadmin Statistics v2 (Figma "Statistics · Redesign"): one report for the Overview, Product usage,
-- Orders, Financial, Users and Team tabs. Everything comes from Ceriga's own tables; nothing is estimated
-- from outside services. Manufacturer statistics are separate (admin-only here).

create or replace function public.admin_stats_cents(p jsonb) returns bigint
language sql immutable set search_path=pg_catalog as $$
 select case
  when jsonb_typeof(p)='number' and (p#>>'{}') ~ '^-?[0-9]+(\.0+)?$' then (p#>>'{}')::numeric::bigint
  when jsonb_typeof(p)='string' and (p#>>'{}') ~ '^-?[0-9]+$' then (p#>>'{}')::bigint
 end $$;
revoke all on function public.admin_stats_cents(jsonb) from public, anon, authenticated;

create or replace function public.admin_stats_hours(p_from timestamptz, p_to timestamptz) returns numeric
language sql immutable set search_path=pg_catalog as $$
 select case when p_from is not null and p_to is not null and p_to>=p_from then round((extract(epoch from p_to-p_from)/3600)::numeric,1) end $$;
revoke all on function public.admin_stats_hours(timestamptz,timestamptz) from public, anon, authenticated;

create or replace function public.admin_statistics_v2(p_days integer default 30)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare
 now_at timestamptz:=now(); since_at timestamptz; prev_at timestamptz; window_at timestamptz;
 v_orders jsonb; v_users jsonb; v_factories jsonb; v_usage jsonb; v_team jsonb; v_support jsonb; v_money jsonb; v_qc jsonb;
begin
 if auth.uid() is null or not coalesce(public.is_superadmin(),false) then raise exception 'Superadmin access required' using errcode='42501'; end if;
 if p_days is null or p_days<1 or p_days>366 then raise exception 'Reporting period must be between 1 and 366 days' using errcode='22023'; end if;
 since_at:=now_at-make_interval(days=>p_days);
 prev_at:=since_at-make_interval(days=>p_days);
 window_at:=now_at-make_interval(days=>greatest(2*p_days,400));

 -- One row per order: what the customer pays, where it goes, and how long each stage took.
 with o as (
  select ord.*,(select x from jsonb_array_elements(case when jsonb_typeof(ord.price_options)='array' then ord.price_options else '[]'::jsonb end) x
                where x->>'id'=ord.selected_price_option_id limit 1) opt
  from public.orders ord
  where ord.status<>'admin_draft' and ord.created_at>=window_at
 ), pay as (
  select order_id,min(coalesce(provider_paid_at,verified_at)) first_paid from public.order_verified_payments group by order_id
 ), qc as (
  select order_id,count(*) filter(where submitted_at is not null and result<>'draft') rounds,
   (array_agg(result order by submitted_at desc) filter(where submitted_at is not null and result<>'draft'))[1] last_result,
   min(submitted_at) first_submitted,max(reviewed_at) last_reviewed
  from public.qc_inspections where coalesce(draft_superseded,false)=false group by order_id
 ), tp as (
  select distinct order_id from public.tech_pack_requests where order_id is not null
 ), r as (
  select o.*,pay.first_paid,qc.rounds,qc.last_result,qc.first_submitted,qc.last_reviewed,(tp.order_id is not null) has_techpack,
   o.opt->'currencySnapshot' snap,
   coalesce(public.admin_stats_cents(o.opt->'priceCents'),case when o.total is not null then round(o.total*100)::bigint end) price_cents
  from o left join pay on pay.order_id=o.id left join qc on qc.order_id=o.id left join tp on tp.order_id=o.id
 )
 select coalesce(jsonb_agg(jsonb_build_object(
   'id',r.id,'name',r.product_name,'created',r.created_at,'status',r.status,
   'type',case when r.kind='tech-pack' then 'techpack' when r.has_techpack then 'both' else 'custom' end,
   'garment',nullif(lower(btrim(coalesce(r.garment_type,''))),''),
   'factory',r.assigned_manufacturer_id,'brand',r.user_id,
   'country',nullif(btrim(coalesce(r.delivery_address->>'country','')),''),
   'currency',coalesce(case when r.opt->>'currency' in('EUR','USD','GBP') then r.opt->>'currency' end,
                       case when r.total_currency in('EUR','USD','GBP') then r.total_currency end,
                       case when r.paid_currency in('EUR','USD','GBP') then r.paid_currency end),
   'price',r.price_cents,
   'ship',case when r.kind='tech-pack' then 0 else public.admin_stats_cents(r.snap->'shippingCents') end,
   'fees',case when r.kind='tech-pack' then 0 when r.snap is null then null
               else coalesce(public.admin_stats_cents(r.snap->'feesCents'),0)+coalesce(public.admin_stats_cents(r.snap->'taxCents'),0) end,
   'markup',case when r.kind='tech-pack' then r.price_cents else public.admin_stats_cents(r.snap->'markupCents') end,
   'sample',r.opt->>'kind'='sample',
   'units',public.admin_stats_cents(r.opt->'totalUnits'),
   'paid',coalesce(r.paid_amount_cents,0),
   'paidAt',coalesce(r.payment_verified_at,r.first_paid),
   'offerAt',r.offer_issued_at,'expiresAt',r.quote_expires_at,'dueOn',r.balance_due_on,
   'dispatchedAt',r.fully_dispatched_at,
   'quoteH',public.admin_stats_hours(r.created_at,coalesce(r.offer_issued_at,r.quoted_at)),
   'acceptH',public.admin_stats_hours(r.assigned_at,r.manufacturer_submitted_at),
   'prodH',public.admin_stats_hours(r.production_released_at,coalesce(r.first_submitted,r.fully_dispatched_at)),
   'qcH',public.admin_stats_hours(r.first_submitted,r.last_reviewed),
   'shipH',public.admin_stats_hours(r.fully_dispatched_at,coalesce(r.delivery_confirmed_at,r.completed_at)),
   'leadH',public.admin_stats_hours(r.created_at,r.fully_dispatched_at),
   'onTime',case when r.completion_due_at is null then null
                 when r.fully_dispatched_at is not null then r.fully_dispatched_at<=r.completion_due_at
                 when now_at>r.completion_due_at then false end,
   'qcRounds',coalesce(r.rounds,0),'qcResult',r.last_result
  ) order by r.created_at),'[]'::jsonb) into v_orders from r;

 -- Accounts with their role, onboarding steps and last activity.
 with team as (select lower(email) email from public.superadmin_emails),
 fw as (select distinct user_id from public.manufacturer_team_members where removed_at is null and user_id is not null and user_id<>manufacturer_id),
 seen as (
  select user_id,max(t) t from (
   select user_id,last_seen_at t from public.builder_sessions
   union all select user_id,last_active_at from public.manufacturer_team_members where user_id is not null
   union all select u.id,(to_jsonb(u)->>'last_sign_in_at')::timestamptz from auth.users u
   union all select actor_id,created_at from public.admin_task_events where actor_id is not null and created_at>=now_at-interval '400 days'
   union all select user_id,updated_at from public.projects
  ) x where user_id is not null and t is not null group by user_id
 ), members as (
  select manufacturer_id,count(*) n from public.manufacturer_team_members where removed_at is null and user_id is not null and user_id<>manufacturer_id group by manufacturer_id
 )
 select coalesce(jsonb_agg(jsonb_build_object(
   'id',p.id,'created',p.created_at,'lastActive',seen.t,
   'role',case when lower(p.email) in(select email from team) or exists(select 1 from public.platform_workers w where w.user_id=p.id and w.status='active') then 'team'
               when p.id in(select user_id from fw) then 'factory_worker'
               when p.role='manufacturer' then 'manufacturer' else 'brand' end,
   'name',coalesce(nullif(btrim(ca.brand_name),''),nullif(btrim(uas.brand_name),''),nullif(btrim(mp.factory_name),''),nullif(btrim(p.full_name),''),p.email),
   'country',nullif(initcap(btrim(coalesce(ca.country,mp.country,''))),''),
   'teamSize',1+coalesce(members.n,0),
   'onboarded',coalesce(uas.onboarding_completed_at is not null,false) or coalesce(mp.onboarding_complete,false),
   'steps',case when p.role='manufacturer' then jsonb_build_object(
      'profile',nullif(btrim(coalesce(mp.factory_name,'')),'') is not null,
      'capabilities',coalesce(cardinality(mp.capabilities),0)>0,
      'certificates',exists(select 1 from public.manufacturer_verification_submissions v where v.manufacturer_id=p.id),
      'verified',exists(select 1 from public.manufacturer_verification_submissions v where v.manufacturer_id=p.id and v.status='verified'))
    else jsonb_build_object(
      'company',nullif(btrim(coalesce(ca.brand_name,uas.brand_name,'')),'') is not null,
      'brandProfile',exists(select 1 from public.brands b where b.owner_id=p.id and b.archived_at is null),
      'design',exists(select 1 from public.projects pr where pr.user_id=p.id),
      'quote',exists(select 1 from public.orders od where od.user_id=p.id and od.status<>'admin_draft')) end
  ) order by p.created_at),'[]'::jsonb) into v_users
 from public.profiles p
 left join public.customer_accounts ca on ca.user_id=p.id
 left join public.user_account_settings uas on uas.user_id=p.id
 left join public.manufacturer_profiles mp on mp.user_id=p.id
 left join members on members.manufacturer_id=p.id
 left join seen on seen.user_id=p.id;

 -- Factories: capacity and how quickly they answer quote requests.
 select coalesce(jsonb_agg(jsonb_build_object(
   'id',mp.user_id,'name',coalesce(nullif(btrim(mp.factory_name),''),mp.contact_email,'—'),
   'capacity',mp.monthly_capacity,'moq',mp.moq,'status',mp.status,
   'replyH',(select round((percentile_cont(.5) within group(order by extract(epoch from q.submitted_at-q.requested_at)/3600))::numeric,1)
             from public.order_factory_quotes q where q.factory_id=mp.user_id and q.submitted_at is not null and q.requested_at>=since_at),
   'requests',(select count(*) from public.order_factory_quotes q where q.factory_id=mp.user_id and q.requested_at>=since_at),
   'declined',(select count(*) from public.order_factory_quotes q where q.factory_id=mp.user_id and q.requested_at>=since_at and q.status='declined')
  ) order by mp.factory_name),'[]'::jsonb) into v_factories
 from public.manufacturer_profiles mp;

 -- Refunds, chargebacks and factory payouts.
 select jsonb_build_object(
  'adjustments',coalesce((select jsonb_agg(jsonb_build_object('order',a.order_id,'kind',a.kind,'cents',a.amount_cents,'currency',a.currency,'on',a.occurred_on,'reason',a.reason) order by a.occurred_on)
                 from public.order_payment_adjustments a where a.occurred_on>=(window_at)::date),'[]'::jsonb),
  'payouts',coalesce((select jsonb_agg(jsonb_build_object('currency',x.currency,'cents',x.cents,'status',x.status,'count',x.n))
                 from (select currency,case when received_at is not null then 'received' else 'pending' end status,sum(amount_cents) cents,count(*) n
                       from public.manufacturer_payout_records
                       where (received_at is not null and received_at>=since_at) or (received_at is null and status='pending')
                       group by 1,2) x),'[]'::jsonb)
 ) into v_money;

 -- QC: most common defects this period.
 select jsonb_build_object(
  'defects',coalesce((select jsonb_agg(jsonb_build_object('title',d.title,'count',d.n) order by d.n desc) from (
     select btrim(title) title,count(*) n from public.qc_defects where created_at>=since_at and nullif(btrim(title),'') is not null group by 1 order by 2 desc limit 5) d),'[]'::jsonb),
  'passed',(select count(*) from public.qc_inspections where submitted_at>=since_at and result='passed' and coalesce(draft_superseded,false)=false),
  'failed',(select count(*) from public.qc_inspections where submitted_at>=since_at and result='failed' and coalesce(draft_superseded,false)=false)
 ) into v_qc;

 -- Product usage from builder sessions, saved designs and sign-ups.
 with s as (select * from public.builder_sessions where started_at>=prev_at),
 firsts as (select user_id,min(started_at) f,(min(started_at)>=since_at) cur from s where user_id is not null group by user_id,(started_at>=since_at)),
 back as (select fs.cur,count(*) users,count(*) filter(where exists(select 1 from s s2 where s2.user_id=fs.user_id and s2.started_at>fs.f+interval '12 hours' and s2.started_at<=fs.f+interval '7 days')) returned from firsts fs group by fs.cur),
 signups as (
  select p.id,(p.created_at>=since_at) cur from public.profiles p
  where p.created_at>=prev_at and coalesce(p.role,'brand')<>'manufacturer' and lower(p.email) not in(select lower(email) from public.superadmin_emails)
 ), funnel as (
  select sg.cur,count(*) signed,
   count(*) filter(where exists(select 1 from public.user_account_settings u where u.user_id=sg.id and u.onboarding_completed_at is not null)) onboarded,
   count(*) filter(where exists(select 1 from public.projects pr where pr.user_id=sg.id)) designed,
   count(*) filter(where exists(select 1 from public.orders od where od.user_id=sg.id and od.status<>'admin_draft')) quoted,
   count(*) filter(where exists(select 1 from public.orders od where od.user_id=sg.id and (od.offer_issued_at is not null or od.status in('awaiting_payment','priced','paid','processing','shipping','completed','ready')))) checkout,
   count(*) filter(where exists(select 1 from public.orders od where od.user_id=sg.id and (od.payment_verified_at is not null or coalesce(od.paid_amount_cents,0)>0))) paid
  from signups sg group by sg.cur
 ), cols as (
  select upper(pr.state->'colors'->0->>'hex') c1,
   upper(coalesce(pr.state->'colors'->1->>'hex',
     (select v.value from jsonb_each_text(case when jsonb_typeof(pr.state->'partColors')='object' then pr.state->'partColors' else '{}'::jsonb end) v
      where v.value ~ '^#[0-9A-Fa-f]{6}$' and upper(v.value)<>upper(pr.state->'colors'->0->>'hex') order by v.key limit 1))) c2
  from public.projects pr
  where pr.updated_at>=since_at and jsonb_typeof(pr.state->'colors')='array' and coalesce(pr.state->'colors'->0->>'hex','') ~ '^#[0-9A-Fa-f]{6}$'
 ), cohort_users as (
  select p.id,date_trunc('week',p.created_at) wk from public.profiles p
  where p.created_at>=date_trunc('week',now_at)-interval '6 weeks' and coalesce(p.role,'brand')<>'manufacturer'
   and lower(p.email) not in(select lower(email) from public.superadmin_emails)
 ), activity as (
  select user_id,date_trunc('week',started_at) wk from public.builder_sessions where started_at>=date_trunc('week',now_at)-interval '6 weeks'
  union select user_id,date_trunc('week',updated_at) from public.projects where updated_at>=date_trunc('week',now_at)-interval '6 weeks'
  union select user_id,date_trunc('week',created_at) from public.orders where created_at>=date_trunc('week',now_at)-interval '6 weeks'
 ), weeks as (
  select wk,count(*) people from cohort_users group by wk
 )
 select jsonb_build_object(
  'cur',(select jsonb_build_object('users',count(distinct user_id),'sessions',count(*),'median',round((percentile_cont(.5) within group(order by active_seconds))::numeric)) from s where started_at>=since_at),
  'prev',(select jsonb_build_object('users',count(distinct user_id),'sessions',count(*),'median',round((percentile_cont(.5) within group(order by active_seconds))::numeric)) from s where started_at<since_at),
  'back',jsonb_build_object('cur',(select jsonb_build_object('users',users,'returned',returned) from back where cur),'prev',(select jsonb_build_object('users',users,'returned',returned) from back where not cur)),
  'funnel',jsonb_build_object(
    'cur',(select to_jsonb(f)-'cur' from funnel f where f.cur),
    'prev',(select to_jsonb(f)-'cur' from funnel f where not f.cur)),
  'devices',coalesce((select jsonb_agg(jsonb_build_object('device',d.device,'sessions',d.n,'median',d.m) order by d.n desc) from (
     select coalesce(device,'other') device,count(*) n,round((percentile_cont(.5) within group(order by active_seconds))::numeric) m from s where started_at>=since_at group by 1) d),'[]'::jsonb),
  'hours',(select jsonb_agg(coalesce(x.c,0) order by h.h) from generate_series(0,23) h(h)
           left join (select extract(hour from started_at at time zone 'UTC')::int hr,count(*) c from s where started_at>=since_at group by 1) x on x.hr=h.h),
  'combos',coalesce((select jsonb_agg(jsonb_build_object('main',c.c1,'second',c.c2,'designs',c.n) order by c.n desc,c.c1) from (
     select c1,c2,count(*) n from cols where c2 is not null group by 1,2 order by 3 desc,1 limit 6) c),'[]'::jsonb),
  'singles',coalesce((select jsonb_agg(jsonb_build_object('colour',c.c1,'designs',c.n) order by c.n desc,c.c1) from (
     select c1,count(*) n from cols group by 1 order by 2 desc,1 limit 1) c),'[]'::jsonb),
  'designs',(select count(*) from cols),
  'cohorts',coalesce((select jsonb_agg(jsonb_build_object('week',w.wk,'people',w.people,'retained',
     (select jsonb_agg(case when k=0 then 100 else round(100.0*(select count(distinct a.user_id) from activity a join cohort_users cu on cu.id=a.user_id and cu.wk=w.wk where a.wk=w.wk+make_interval(weeks=>k))/w.people) end order by k)
      from generate_series(0,6) k where w.wk+make_interval(weeks=>k)<=date_trunc('week',now_at))) order by w.wk) from weeks w),'[]'::jsonb),
  'failures',jsonb_build_object(
    'artwork',(select count(*) from public.builder_session_events e where e.occurred_at>=since_at and e.event_type='artwork_upload_failed'),
    'techpack',(select count(*) from public.builder_session_events e where e.occurred_at>=since_at and e.event_type='techpack_export_failed'))
 ) into v_usage;

 -- Support chats and how quickly the team answers them.
 with m as (
  select msg.thread_id,msg.sender,msg.created_at,t.participant_type,t.topic from public.admin_chat_messages msg join public.admin_chat_threads t on t.id=msg.thread_id
  where msg.deleted_at is null and msg.created_at>=prev_at-interval '30 days'
 ), replies as (
  select q.thread_id,q.participant_type,q.created_at asked,(q.created_at>=since_at) cur,
   (select min(a.created_at) from m a where a.thread_id=q.thread_id and a.sender='admin' and a.created_at>q.created_at) answered
  from m q where q.sender='participant' and q.created_at>=prev_at
   and not exists(select 1 from m e where e.thread_id=q.thread_id and e.sender='participant' and e.created_at<q.created_at and e.created_at>q.created_at-interval '10 minutes')
 ), threads as (
  select thread_id,min(created_at) first_ask from m where sender='participant' and created_at>=since_at group by thread_id
 ), first_reply as (
  select th.thread_id,
   (select min(a.created_at) from m a where a.thread_id=th.thread_id and a.sender='admin' and a.created_at>th.first_ask) replied,
   th.first_ask from threads th
 )
 select jsonb_build_object(
  'chats',(select count(*) from threads),
  'firstReplyMin',(select round((percentile_cont(.5) within group(order by extract(epoch from replied-first_ask)/60))::numeric) from first_reply where replied is not null),
  'solvedFirst',(select count(*) from first_reply f where f.replied is not null
     and (select count(*) from m a where a.thread_id=f.thread_id and a.sender='admin' and a.created_at>=f.first_ask)=1
     and not exists(select 1 from m b where b.thread_id=f.thread_id and b.sender='participant' and b.created_at>f.replied)),
  'topics',coalesce((select jsonb_agg(jsonb_build_object('topic',x.topic,'count',x.n) order by x.n desc) from (
     select coalesce(nullif(btrim(t.topic),''),'general') topic,count(*) n from threads th join public.admin_chat_threads t on t.id=th.thread_id group by 1 order by 2 desc limit 4) x),'[]'::jsonb),
  'response',coalesce((select jsonb_agg(jsonb_build_object('channel',x.ch,'medianMin',x.med,'slowMin',x.slow,'count',x.n)) from (
     select participant_type ch,count(*) n,round((percentile_cont(.5) within group(order by extract(epoch from answered-asked)/60))::numeric) med,
      round((percentile_cont(.9) within group(order by extract(epoch from answered-asked)/60))::numeric) slow
     from replies where cur and answered is not null group by 1) x),'[]'::jsonb)
 ) into v_support;

 -- Ceriga team: tasks, reviews waiting and response times for quotes and QC.
 with tk as (
  select t.*,array(select a.user_id from public.admin_task_assignees a where a.task_id=t.id) people
  from public.admin_tasks t where t.status<>'cancelled'
 ), open_tk as (select * from tk where status<>'done' and archived_at is null),
 done_tk as (select * from tk where status='done' and completed_at is not null),
 person_rows as (
  select u.user_id,
   (select count(*) from open_tk o where u.user_id=any(o.people)) open_n,
   (select count(*) from done_tk d where u.user_id=any(d.people) and d.completed_at>=since_at) done_n,
   (select count(*) from open_tk o where u.user_id=any(o.people) and o.due_on<now_at::date) overdue_n,
   (select round(avg(extract(epoch from d.completed_at-d.created_at)/86400)::numeric,1) from done_tk d where u.user_id=any(d.people) and d.completed_at>=since_at) avg_close
  from (select distinct unnest(people) user_id from tk) u
 ), quotes as (
  select public.admin_stats_hours(manufacturer_submitted_at,offer_issued_at) h from public.orders
  where manufacturer_submitted_at>=since_at and offer_issued_at is not null
 ), qcs as (
  select public.admin_stats_hours(submitted_at,reviewed_at) h from public.qc_inspections
  where submitted_at>=since_at and reviewed_at is not null and coalesce(draft_superseded,false)=false
 )
 select jsonb_build_object(
  'cur',jsonb_build_object('done',(select count(*) from done_tk where completed_at>=since_at),
     'avgCloseDays',(select round(avg(extract(epoch from completed_at-created_at)/86400)::numeric,1) from done_tk where completed_at>=since_at)),
  'prev',jsonb_build_object('done',(select count(*) from done_tk where completed_at>=prev_at and completed_at<since_at),
     'avgCloseDays',(select round(avg(extract(epoch from completed_at-created_at)/86400)::numeric,1) from done_tk where completed_at>=prev_at and completed_at<since_at)),
  'overdue',(select count(*) from open_tk where due_on<now_at::date),
  'open',(select count(*) from open_tk),
  'people',coalesce((select jsonb_agg(jsonb_build_object('id',pr.user_id,
      'name',coalesce(nullif(btrim(w.member_name),''),nullif(btrim(p.full_name),''),p.email,'—'),
      'open',pr.open_n,'done',pr.done_n,'overdue',pr.overdue_n,'avgClose',pr.avg_close) order by pr.open_n desc,pr.done_n desc)
     from person_rows pr left join public.profiles p on p.id=pr.user_id left join public.platform_workers w on w.user_id=pr.user_id),'[]'::jsonb),
  'weeks',(select jsonb_agg(jsonb_build_object('week',wk,'done',(select count(*) from done_tk d where d.completed_at>=wk and d.completed_at<wk+interval '1 week')) order by wk)
     from generate_series(date_trunc('week',now_at)-interval '7 weeks',date_trunc('week',now_at),interval '1 week') wk),
  'kinds',(select jsonb_build_object(
      'orders',count(*) filter(where order_id is not null),
      'factories',count(*) filter(where order_id is null and manufacturer_id is not null),
      'support',count(*) filter(where order_id is null and manufacturer_id is null and customer_id is not null),
      'admin',count(*) filter(where order_id is null and manufacturer_id is null and customer_id is null)) from done_tk where completed_at>=since_at),
  'repeating',(select count(*) from open_tk where repeat_unit is not null),
  'blocked',(select count(*) from open_tk where status='blocked' or nullif(btrim(coalesce(blocked_reason,'')),'') is not null),
  'weekdays',(select jsonb_agg(coalesce(x.n,0) order by d.d) from generate_series(1,7) d(d)
     left join (select extract(isodow from completed_at)::int dow,count(*) n from done_tk where completed_at>=since_at group by 1) x on x.dow=d.d),
  'quoteReview',(select jsonb_build_object('medianH',round((percentile_cont(.5) within group(order by h))::numeric,1),'slowH',round((percentile_cont(.9) within group(order by h))::numeric,1),'count',count(*)) from quotes where h is not null),
  'qcReview',(select jsonb_build_object('medianH',round((percentile_cont(.5) within group(order by h))::numeric,1),'slowH',round((percentile_cont(.9) within group(order by h))::numeric,1),'count',count(*)) from qcs where h is not null),
  'waiting',jsonb_build_object(
    'quotes',(select jsonb_build_object('count',count(*),'oldest',min(manufacturer_submitted_at)) from public.orders where manufacturer_submitted_at is not null and offer_issued_at is null and status in('submitted','customer_confirmation')),
    'qc',(select jsonb_build_object('count',count(*),'oldest',min(submitted_at)) from public.qc_inspections where submitted_at is not null and reviewed_at is null and result<>'draft' and coalesce(draft_superseded,false)=false),
    'factories',(select jsonb_build_object('count',count(*),'oldest',min(submitted_at)) from public.manufacturer_verification_submissions where status='pending_review'),
    'changes',(select jsonb_build_object('count',count(*),'oldest',min(created_at)) from public.order_communication_requests where status='pending_review'))
 ) into v_team;

 return jsonb_build_object(
  'days',p_days,'generatedAt',now_at,'since',since_at,'previousSince',prev_at,
  'orders',v_orders,'users',v_users,'factories',v_factories,'money',v_money,'qc',v_qc,
  'usage',v_usage,'support',v_support,'team',v_team);
end $$;
revoke all on function public.admin_statistics_v2(integer) from public, anon;
grant execute on function public.admin_statistics_v2(integer) to authenticated;
