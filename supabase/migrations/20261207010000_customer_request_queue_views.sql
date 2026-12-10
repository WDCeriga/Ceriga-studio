-- Customer requests queue: tabs, search, request type and sort for the superadmin "Customer requests" page.
-- Replaces order_communication_queue(integer) with a version whose extra parameters all have defaults, so existing
-- calls such as order_communication_queue() and order_communication_queue(p_offset => 25) keep working.
-- Read-only; no records are changed. Repeatable.
begin;

drop function if exists public.order_communication_queue(integer);
drop function if exists public.order_communication_queue(integer,text,text,text,text);

create or replace function public.order_communication_queue(
  p_offset integer default 0,
  p_view text default 'needs_review',
  p_search text default '',
  p_category text default 'all',
  p_sort text default 'priority'
)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare
  term text:=btrim(coalesce(p_search,''));
begin
  if not coalesce(public.is_superadmin(),false) then raise exception 'Communication access denied' using errcode='42501'; end if;
  if p_view is null or p_view not in ('needs_review','awaiting_brand','resolved','all')
     or p_sort is null or p_sort not in ('priority','oldest','newest')
     or p_category is null or p_category not in ('all','general','design','fabric','colour','moq','timeline','quotation','other','production_issue')
     or length(term)>100 or p_offset is null or p_offset<0 then
    raise exception 'Invalid customer request filter' using errcode='22023';
  end if;
  return (
    with scoped as materialized (
      select r.*,o.product_name,o.garment_type,
        coalesce(f.factory_name,'Assigned manufacturer') factory_name,
        case when r.status in ('pending_review','customer_responded') then 'needs_review'
             when r.status in ('approved','sent','awaiting_customer') then 'awaiting_brand'
             when r.status in ('resolved','rejected') then 'resolved'
             else 'other' end as queue_view,
        case when o.status in ('completed','ready') then 'completed'
             when o.status='shipping' then 'shipping'
             when o.status='processing' then 'production'
             when o.status='priced' or o.offer_issued_at is not null then 'awaiting_customer'
             when o.assigned_manufacturer_id is not null then 'quotation'
             else 'assignment' end as order_stage
      from public.order_communication_requests r
      join public.orders o on o.id=r.order_id
      left join public.manufacturer_profiles f on f.user_id=r.factory_id
      where r.status<>'draft' and public.order_communication_factory_active(r.order_id,r.factory_id)
    ),
    filtered as (
      select * from scoped s
      where (p_view='all' or s.queue_view=p_view)
        and (p_category='all' or s.category=p_category)
        and (term='' or concat_ws(' ',s.id::text,s.order_id::text,s.product_name,s.garment_type,s.category,s.factory_name) ilike '%'||term||'%')
    )
    select jsonb_build_object(
      'pending',(select count(*) from scoped where queue_view='needs_review'),
      'counts',jsonb_build_object(
        'needs_review',(select count(*) from scoped where queue_view='needs_review'),
        'awaiting_brand',(select count(*) from scoped where queue_view='awaiting_brand'),
        'resolved',(select count(*) from scoped where queue_view='resolved'),
        'all',(select count(*) from scoped)),
      'total',(select count(*) from filtered),
      'rows',coalesce((select jsonb_agg(to_jsonb(q)) from (
        select f.id,f.order_id,f.category,f.status,f.updated_at,f.created_at,f.impact,f.factory_name,
          f.product_name,f.garment_type,f.order_stage,f.proposal,f.decision,
          (f.decision='accepted' and (select e.action from public.order_communication_events e where e.request_id=f.id order by e.version desc limit 1)='share_reply') amendment,
          (select coalesce(nullif(p.full_name,''),'Ceriga') from public.order_internal_work w left join public.profiles p on p.id=w.owner_id where w.request_id=f.id order by w.updated_at desc limit 1) owner_name
        from filtered f
        order by
          case when p_sort='priority' then (f.impact='blocking') end desc nulls last,
          case when p_sort='newest' then f.updated_at end desc,
          case when p_sort<>'newest' then f.updated_at end asc,
          f.id
        limit 25 offset p_offset
      ) q),'[]'::jsonb)
    )
  );
end$$;

revoke all on function public.order_communication_queue(integer,text,text,text,text) from public,anon,authenticated;
grant execute on function public.order_communication_queue(integer,text,text,text,text) to authenticated;

notify pgrst,'reload schema';
commit;
