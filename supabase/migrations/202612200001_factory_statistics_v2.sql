-- Manufacturer Statistics redesign: one factory-scoped report, plus a corrected on-time rule shared with the superadmin report.
begin;
-- The promised dispatch date is production release plus the quoted lead time.
-- orders.completion_due_at is NOT a delivery deadline: it is set to dispatch + 14 days for automatic completion.
create or replace function public.production_promised_at(p_released timestamptz,p_option jsonb) returns timestamptz
language sql immutable set search_path=pg_catalog,public as $$
 select case when p_released is not null and p_option->>'leadTimeDays' ~ '^[1-9][0-9]{0,3}$' then p_released+make_interval(days=>(p_option->>'leadTimeDays')::int) end
$$;
revoke all on function public.production_promised_at(timestamptz,jsonb) from public,anon,authenticated;
do $patch$declare d text;begin
 select pg_get_functiondef('public.admin_statistics_v2(integer)'::regprocedure) into d;
 if position('r.completion_due_at' in d)>0 then execute replace(d,'r.completion_due_at','public.production_promised_at(r.production_released_at,r.opt)'); end if;
end$patch$;

create or replace function public.factory_statistics_v2(p_days integer default 30,p_factory uuid default null) returns jsonb
language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare
 f uuid:=coalesce(p_factory,public.current_factory_id()); root boolean:=coalesce(public.is_superadmin(),false);
 now_at timestamptz:=now(); since_at timestamptz; prev_at timestamptz;
 financial boolean; can_team boolean; can_clients boolean;
 v_orders jsonb; v_reports jsonb; v_stages jsonb; v_problems jsonb; v_replies jsonb; v_payouts jsonb; v_team jsonb; v_factory jsonb;
begin
 if auth.uid() is null or f is null or not exists(select 1 from public.manufacturer_profiles where user_id=f)
  or (p_factory is not null and not root and p_factory is distinct from public.current_factory_id())
  or not (root or public.factory_has_permission(f,'analytics')) then raise exception 'Statistics access denied' using errcode='42501'; end if;
 if p_days is null or p_days<1 or p_days>366 then raise exception 'Reporting period must be between 1 and 366 days' using errcode='22023'; end if;
 since_at:=now_at-make_interval(days=>p_days); prev_at:=since_at-make_interval(days=>p_days);
 financial:=root or public.factory_has_permission(f,'view_financial');
 can_team:=root or public.factory_has_permission(f,'team');
 can_clients:=financial or public.factory_has_permission(f,'customers');

 with base as materialized(
  select o.*,public.order_history_run_kind(o) run_kind,h.product_id lineage,
   (select x from jsonb_array_elements(case when jsonb_typeof(o.price_options)='array' then o.price_options else '[]'::jsonb end) x where x->>'id'=o.selected_price_option_id limit 1) opt
  from public.orders o left join public.order_product_history h on h.order_id=o.id
  where o.assigned_manufacturer_id=f and o.kind='production' and o.status<>'admin_draft'
   and o.created_at>=now_at-interval '1100 days' and (root or public.single_factory_order_visible(o.id))
 ), r as(
  select b.*,own.factory_id own_factory,own.status own_status,
   (select min(v.provider_paid_at) from public.order_verified_payments v where v.order_id=b.id and v.option_id=b.selected_price_option_id
     and v.amount_cents=b.paid_amount_cents and v.currency=b.paid_currency and b.payment_verified_at is not null) confirmed_at,
   (select x from jsonb_array_elements(case when own.factory_id is not null then own.tiers when jsonb_typeof(b.manufacturer_quote)='array' then b.manufacturer_quote else '[]'::jsonb end) x
     where x->>'id'=b.selected_price_option_id limit 1) tier,
   (select min(i.submitted_at) from public.qc_inspections i where i.order_id=b.id and i.manufacturer_id=f and i.workflow_version=2 and i.submitted_at is not null) first_report
  from base b left join public.order_factory_quotes own on own.order_id=b.id and own.factory_id=f
 )
 select coalesce(jsonb_agg(jsonb_build_object(
   'id',r.id,'name',public.factory_safe_order_title(r.product_name,r.garment_type,r.user_id,r.contact_name,r.contact_email),
   'garment',nullif(lower(btrim(coalesce(r.garment_type,''))),''),
   'kind',case when r.run_kind in('bulk','repeat_bulk','modified_repeat') then 'bulk' else 'sample' end,
   'client',case when can_clients then (select c.code from public.factory_customer_references c where c.manufacturer_id=f and c.customer_id=r.user_id) end,
   'created',r.created_at,'status',r.status,'confirmedAt',r.confirmed_at,'releasedAt',r.production_released_at,
   'dueAt',public.production_promised_at(r.production_released_at,r.opt),'dispatchedAt',r.fully_dispatched_at,
   'units',public.admin_stats_cents(coalesce(r.opt->'totalUnits',r.tier->'totalUnits')),
   'tracked',nullif(btrim(coalesce(r.tracking,'')),'') is not null,
   'qcStatus',r.qc_status,
   'resample',r.run_kind='sample' and r.lineage is not null and exists(select 1 from base e where e.id<>r.id and e.run_kind='sample' and e.lineage=r.lineage and e.user_id=r.user_id and e.created_at<r.created_at),
   'fabric',nullif(btrim(coalesce(r.specifications->>'fabricType','')),''),
   'decorations',coalesce((select jsonb_agg(distinct m.v) from (select nullif(btrim(coalesce(x->>'printMethod',x->>'method','')),'') v
      from jsonb_array_elements(case when jsonb_typeof(r.specifications->'decoration')='array' then r.specifications->'decoration' else '[]'::jsonb end) x) m where m.v is not null),'[]'::jsonb),
   -- Reasons the factory recorded on the production timeline when work was blocked.
   'delays',coalesce((select jsonb_agg(distinct case when b->>'category' in('materials','approval','equipment','staff') then b->>'category' else 'other' end)
      from public.order_production_timelines t cross join lateral jsonb_array_elements(t.blocks) b where t.order_id=r.id and t.manufacturer_id=f and b->>'start' is not null),'[]'::jsonb),
   -- One entry per full week in production: was at least one production update posted in it?
   'updates',coalesce((select jsonb_agg(jsonb_build_object('at',r.production_released_at+make_interval(weeks=>k),'ok',exists(select 1 from public.order_production_updates u
        where u.order_id=r.id and u.manufacturer_id=f and u.created_at>r.production_released_at+make_interval(weeks=>k-1) and u.created_at<=r.production_released_at+make_interval(weeks=>k))) order by k)
      from generate_series(1,least(80,greatest(0,floor(extract(epoch from coalesce(r.first_report,r.fully_dispatched_at,now_at)-r.production_released_at)/604800)::int))) k),'[]'::jsonb),
   'startedAt',(select min(u.created_at) from public.order_production_updates u where u.order_id=r.id and u.manufacturer_id=f),
   'updatedThisWeek',r.production_released_at is not null and exists(select 1 from public.order_production_updates u where u.order_id=r.id and u.manufacturer_id=f
        and u.created_at>r.production_released_at+make_interval(weeks=>floor(extract(epoch from now_at-r.production_released_at)/604800)::int)),
   'currency',case when financial and r.tier->>'currency' in('EUR','USD','GBP') then r.tier->>'currency' end,
   'value',case when financial and (r.own_factory is null or r.own_status='selected') then public.admin_stats_cents(r.tier->'manufacturerQuoteCents') end,
   'cost',case when financial then (select c.production_cents+c.fee_cents from public.manufacturer_order_costs c where c.order_id=r.id and c.manufacturer_id=f and c.complete and c.currency=r.tier->>'currency') end
  ) order by r.created_at),'[]'::jsonb) into v_orders from r;

 -- Quality reports sent to Ceriga, with the reason when one was sent back.
 select coalesce(jsonb_agg(jsonb_build_object('order',i.order_id,'version',i.report_version,'submitted',i.submitted_at,'reviewed',i.reviewed_at,'status',i.qc_status,'issues',coalesce(i.has_issues,false),
   'reason',case when i.qc_status='changes_required' then left(nullif(btrim(public.factory_safe_order_title(i.review_note,'',o.user_id,o.contact_name,o.contact_email)),''),160) end,
   'fixedD',case when i.qc_status='changes_required' then (select round((extract(epoch from min(n.submitted_at)-i.reviewed_at)/86400)::numeric,1) from public.qc_inspections n
      where n.order_id=i.order_id and n.manufacturer_id=f and n.workflow_version=2 and n.report_version>i.report_version and n.submitted_at>=i.reviewed_at) end) order by i.submitted_at),'[]'::jsonb) into v_reports
 from public.qc_inspections i join public.orders o on o.id=i.order_id
 where i.manufacturer_id=f and i.workflow_version=2 and i.submitted_at>=now_at-interval '800 days' and o.assigned_manufacturer_id=f and o.kind='production'
  and (root or public.single_factory_order_visible(o.id));

 -- Planned and actual working days for each finished production stage (undone steps excluded).
 select coalesce(jsonb_agg(jsonb_build_object('order',s.order_id,'stage',s.stage,'at',s.at,'planned',round(s.planned/s.day_h,1),'actual',round(s.actual/s.day_h,1)) order by s.at),'[]'::jsonb) into v_stages from(
  select e.order_id,e.created_at at,public.production_stage_key(coalesce(e.details#>>'{before,stage}','preparation')) stage,
   extract(epoch from (e.details#>>'{before,statisticsTiming,config,workEnd}')::time-(e.details#>>'{before,statisticsTiming,config,workStart}')::time)/3600 day_h,
   public.factory_statistics_work_hours(f,e.details#>'{before,statisticsTiming,config}',(e.details#>>'{before,started}')::timestamptz,e.created_at,'[]') actual,
   public.factory_statistics_work_hours(f,e.details#>'{before,statisticsTiming,config}',(e.details#>>'{before,statisticsTiming,plannedStart}')::timestamptz,(e.details#>>'{before,statisticsTiming,plannedEnd}')::timestamptz,'[]') planned
  from public.production_timeline_events e join public.orders o on o.id=e.order_id join public.order_production_updates u on u.order_id=e.order_id and u.manufacturer_id=f and u.version=(e.details->>'afterVersion')::integer
  where e.manufacturer_id=f and o.assigned_manufacturer_id=f and (root or public.single_factory_order_visible(o.id)) and e.created_at>=prev_at and e.kind in('manual','automatic')
   and e.details#>>'{before,statisticsTiming,plannedEnd}' is not null and (e.details->>'afterVersion')::int>(e.details#>>'{before,version}')::int
   and array_position(public.production_stages(),public.production_stage_key(u.stage))>array_position(public.production_stages(),public.production_stage_key(coalesce(e.details#>>'{before,stage}','preparation')))
   and not exists(select 1 from public.production_timeline_events undo where undo.order_id=e.order_id and undo.manufacturer_id=f and undo.kind='undo' and undo.details#>>'{data,event}'=e.id::text)
 ) s where s.actual is not null and s.planned is not null and s.day_h>0;

 select coalesce(jsonb_agg(jsonb_build_object('order',x.order_id,'at',x.created_at,'resolved',x.resolved) order by x.created_at desc),'[]'::jsonb) into v_problems from(
  select e.order_id,e.created_at,exists(select 1 from public.order_logistics_events n where n.order_id=e.order_id and n.created_at>e.created_at and n.status<>'exception') resolved
  from public.order_logistics_events e join public.orders o on o.id=e.order_id
  where e.status='exception' and e.created_at>=prev_at and o.assigned_manufacturer_id=f and (root or public.single_factory_order_visible(o.id))) x;

 -- How long Ceriga waited for an answer: first unanswered Ceriga message to the factory's next message.
 with m as(
  select msg.id,msg.thread_id,msg.sender,msg.sender_user_id,msg.created_at,lag(msg.sender) over(partition by msg.thread_id order by msg.created_at,msg.id) before
  from public.admin_chat_messages msg join public.admin_chat_threads t on t.id=msg.thread_id
  where t.participant_user_id=f and t.participant_type='manufacturer' and msg.deleted_at is null and msg.created_at>=prev_at-interval '30 days'
 )
 select coalesce(jsonb_agg(jsonb_build_object('at',a.created_at,'min',round((extract(epoch from a.created_at-q.created_at)/60)::numeric),'by',case when can_team then a.sender_user_id end) order by a.created_at),'[]'::jsonb) into v_replies
 from m q cross join lateral(select n.created_at,n.sender_user_id from m n where n.thread_id=q.thread_id and n.sender='participant' and n.created_at>q.created_at order by n.created_at limit 1) a
 where q.sender='admin' and q.before is distinct from 'admin' and a.created_at>=prev_at;

 if financial then
  select coalesce(jsonb_agg(jsonb_build_object('order',p.order_id,'currency',p.currency,'cents',p.amount_cents,'status',p.status,'expectedOn',p.expected_on,'receivedAt',p.received_at)
    order by coalesce(p.received_at,p.expected_on::timestamptz) desc nulls first),'[]'::jsonb) into v_payouts from(
   select distinct on(p.provider,p.transfer_reference) p.* from public.manufacturer_payout_records p join public.orders o on o.id=p.order_id
   where p.manufacturer_id=f and (root or public.single_factory_order_visible(o.id)) order by p.provider,p.transfer_reference,p.occurred_at desc,p.recorded_at desc,p.id) p
  where p.status='pending' or (p.status='received' and p.received_at>=now_at-interval '800 days');
 end if;
 if can_team then
  select coalesce(jsonb_agg(jsonb_build_object('id',m.user_id,'name',coalesce(nullif(btrim(p.full_name),''),p.email,'—'),'role',m.role,'roleName',tr.name,
    'orders',coalesce((select jsonb_agg(a.order_id) from public.manufacturer_team_order_assignments a where a.manufacturer_id=f and a.user_id=m.user_id),'[]'::jsonb),
    'updates',(select count(*) from public.order_production_updates u where u.manufacturer_id=f and u.submitted_by=m.user_id and u.created_at>=since_at)) order by m.joined_at),'[]'::jsonb) into v_team
  from public.manufacturer_team_members m join public.profiles p on p.id=m.user_id left join public.manufacturer_team_roles tr on tr.id=m.role and tr.manufacturer_id=f
  where m.manufacturer_id=f and m.removed_at is null;
 end if;
 select jsonb_build_object('name',mp.factory_name,'capacity',nullif(mp.monthly_capacity,0),'moq',mp.moq) into v_factory from public.manufacturer_profiles mp where mp.user_id=f;

 return jsonb_build_object('days',p_days,'generatedAt',now_at,'since',since_at,'previousSince',prev_at,'factory',v_factory,'financial',financial,
  'orders',v_orders,'reports',v_reports,'stages',v_stages,'problems',v_problems,'replies',v_replies,'payouts',v_payouts,'team',v_team);
end $$;
revoke all on function public.factory_statistics_v2(integer,uuid) from public,anon;
grant execute on function public.factory_statistics_v2(integer,uuid) to authenticated;
notify pgrst,'reload schema';
commit;
