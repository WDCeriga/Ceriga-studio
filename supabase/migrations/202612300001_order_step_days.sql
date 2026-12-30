-- Where the days go: how long each order spent on each step, read from the moments the site already records.
-- price (request to offer), approval (offer to paid and released), the factory's stages, collection (checked, waiting to leave), transit.
begin;

create or replace function public.order_step_times(o public.orders) returns table(step text,started timestamptz,ended timestamptz,sure boolean)
language sql stable security definer set search_path=pg_catalog,public as $$
 with moves as (select min(created_at) filter(where n>=2) cutting,min(created_at) filter(where n>=3) finishing,min(created_at) filter(where n>=4) quality
   from (select u.created_at,array_position(public.production_stages(),public.production_stage_key(u.stage)) n from public.order_production_updates u where u.order_id=o.id and u.manufacturer_id=o.assigned_manufacturer_id) x),
 release as (select min(approved_at) approved,min(dispatched_at) dispatched from public.qc_shipment_releases where order_id=o.id and revoked_at is null),
 checked as (select min(created_at) first,max(submitted_at) filter(where result='passed') passed from public.qc_inspections where order_id=o.id and stage in('final','reinspection')),
 carried as (select min(created_at) filter(where status in('collected','in_transit','customs_clearance','out_for_delivery')) collected,min(created_at) filter(where status='delivered') delivered from public.order_logistics_events where order_id=o.id),
 marks as (
  select v.* from moves,release,checked,carried,lateral(values
   (1,'price',o.created_at),(2,'approval',o.offer_issued_at),(3,'preparation',o.production_released_at),
   (4,'cutting_sewing',moves.cutting),(5,'finishing',moves.finishing),(6,'quality',coalesce(moves.quality,checked.first)),
   (7,'collection',case when o.qc_status='approved' then coalesce(release.approved,checked.passed) end),
   (8,'transit',coalesce(release.dispatched,o.fully_dispatched_at,carried.collected)),
   (9,'done',coalesce(carried.delivered,o.delivery_confirmed_at,case when o.status='completed' then coalesce(o.completed_at,o.updated_at) end))) v(n,step,at)
  where v.at is not null),
 -- A step entered late in the records never starts before the one ahead of it.
 ordered as (select n,step,max(at) over(order by n) at from marks),
 spans as (select n,step,at,lead(at) over(order by n) until from ordered)
 -- An order that closed itself after two weeks was never confirmed as delivered, so its time on the road is not known.
 select step,at,until,not(step='transit' and until is not null and o.delivery_confirmed_at is null and not exists(select 1 from carried where delivered is not null))
 from spans where step<>'done' and until is distinct from at order by n
$$;

create or replace function public.order_step_usual(p_sample boolean,p_factory uuid default null) returns table(step text,days numeric,slow numeric,orders integer)
language sql stable security definer set search_path=pg_catalog,public as $$
 select t.step,round((percentile_cont(.5) within group(order by t.d))::numeric,1),round((percentile_cont(.9) within group(order by t.d))::numeric,1),count(*)::int
 from (select s.step,extract(epoch from s.ended-s.started)/86400 d from public.orders o cross join lateral public.order_step_times(o) s
  where o.kind='production' and o.status not in('admin_draft','customer_confirmation') and o.created_at>now()-interval '365 days'
   and (p_factory is null or o.assigned_manufacturer_id=p_factory) and (coalesce(public.schedule_option(o)->>'kind','')='sample')=p_sample
   and s.ended is not null and s.sure) t group by t.step
$$;

-- One order. The factory sees its own part of it, from release onwards, against its own usual times.
create or replace function public.order_step_days(p_order uuid) returns jsonb
language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare o public.orders; boss boolean:=public.is_superadmin();
begin
  select * into o from public.orders where id=p_order;
  if auth.uid() is null or o.id is null or not(boss or(o.assigned_manufacturer_id=public.current_factory_id() and public.factory_order_visible(p_order))) then raise exception 'Order access denied' using errcode='42501'; end if;
  if o.kind<>'production' or o.status in('admin_draft','customer_confirmation') then return '[]'; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('step',s.step,'from',s.started,'to',s.ended,'sure',s.sure,'usual',case when u.orders>=3 then u.days end) order by s.started,array_position(array['price','approval','preparation','cutting_sewing','finishing','quality','collection','transit'],s.step)),'[]')
    from public.order_step_times(o) s left join public.order_step_usual(coalesce(public.schedule_option(o)->>'kind','')='sample',case when boss then null else o.assigned_manufacturer_id end) u on u.step=s.step
    where boss or s.step not in('price','approval'));
end $$;

-- All orders of the last year, and the ones that have waited longest where they are now.
create or replace function public.admin_step_days() returns jsonb
language plpgsql stable security definer set search_path=pg_catalog,public as $$
begin
  perform public.admin_require_superadmin();
  return jsonb_build_object(
   'bulk',(select coalesce(jsonb_agg(to_jsonb(u)),'[]') from public.order_step_usual(false) u),
   'sample',(select coalesce(jsonb_agg(to_jsonb(u)),'[]') from public.order_step_usual(true) u),
   'now',(select coalesce(jsonb_agg(to_jsonb(w) order by w.since),'[]') from (
     select o.id,o.product_name title,s.step,s.started since from public.orders o cross join lateral public.order_step_times(o) s
     where o.kind='production' and o.status not in('admin_draft','customer_confirmation','completed') and s.ended is null order by s.started limit 5) w));
end $$;

revoke all on function public.order_step_times(public.orders),public.order_step_usual(boolean,uuid) from public,anon,authenticated;
revoke all on function public.order_step_days(uuid),public.admin_step_days() from public,anon;
grant execute on function public.order_step_days(uuid),public.admin_step_days() to authenticated;
notify pgrst,'reload schema';
commit;
