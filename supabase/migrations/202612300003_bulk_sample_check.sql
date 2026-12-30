-- Bulk is made to match an approved sample.
-- A bulk order placed from a sample order stays in preparation until the customer has approved that sample and the factory
-- has confirmed it has it. Ceriga can let an order through with a reason. Orders without a sample are not affected.
begin;

create table if not exists public.order_sample_checks(
  order_id uuid primary key references public.orders(id) on delete cascade,
  manufacturer_id uuid not null,
  sample_order_id uuid not null,
  by_ceriga boolean not null default false,
  note text not null default '' check(length(note)<=500),
  confirmed_by uuid,
  confirmed_at timestamptz not null default now()
);
alter table public.order_sample_checks enable row level security;
revoke all on public.order_sample_checks from public,anon,authenticated;

/* The sample this order was placed from. A repeat of a finished bulk order has none: that garment has already been made. */
create or replace function public.bulk_sample_source(p_order uuid) returns uuid
language sql stable security definer set search_path=pg_catalog,public as $$
  select s.id from public.orders o join public.order_product_history h on h.order_id=o.id join public.orders s on s.id=h.source_order_id
  where o.id=p_order and o.kind='production' and s.status not in('cancelled','declined')
    and public.order_history_option(s)->>'kind'='sample' and public.order_history_option(o)->>'kind' is distinct from 'sample'
$$;
create or replace function public.bulk_sample_approved_at(p_sample uuid) returns timestamptz
language sql stable security definer set search_path=pg_catalog,public as $$
  select coalesce((select min((x->>'sentAt')::timestamptz) from public.order_sample_reviews r, jsonb_array_elements(r.rounds) x where r.order_id=p_sample and (x->>'approved')::boolean),
    (select approved_at from public.order_product_history where order_id=p_sample))
$$;

/* Null when the order needs no sample. The factory sees only the points that were sent to it, and photos only of a sample it made. */
create or replace function public.bulk_sample(p_order uuid) returns jsonb
language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare o public.orders; s uuid; c public.order_sample_checks; mine boolean; own boolean;
begin
  select * into o from public.orders where id=p_order;
  mine:=o.user_id=auth.uid() or public.is_superadmin();
  if auth.uid() is null or o.id is null or not(coalesce(mine,false) or public.factory_order_visible(p_order)) then raise exception 'Order access denied' using errcode='42501'; end if;
  s:=public.bulk_sample_source(p_order);
  if s is null then return null; end if;
  own:=mine or public.factory_order_visible(s);
  select * into c from public.order_sample_checks where order_id=p_order and manufacturer_id=o.assigned_manufacturer_id and sample_order_id=s;
  return jsonb_build_object('sampleId',case when own then s end,'approvedAt',public.bulk_sample_approved_at(s),
    'confirmedAt',c.confirmed_at,'byCeriga',coalesce(c.by_ceriga,false),'note',coalesce(c.note,''),
    'open',(select count(*) from public.order_sample_reviews r, jsonb_array_elements(r.issues) i where r.order_id=s and not coalesce((i->>'fixed')::boolean,false)),
    'issues',(select coalesce(jsonb_agg(case when own then i else i-'photoId' end order by n),'[]') from public.order_sample_reviews r, jsonb_array_elements(r.issues) with ordinality a(i,n) where r.order_id=s and i ? 'round'),
    'photos',case when own then (select coalesce(jsonb_agg(jsonb_build_object('id',p->>'id','path',p->>'path') order by n),'[]') from public.order_sample_reviews r, jsonb_array_elements(r.photos) with ordinality a(p,n)
      where r.order_id=s and exists(select 1 from jsonb_array_elements(r.issues) i where i ? 'round' and i->>'photoId'=p->>'id')) else '[]'::jsonb end);
end $$;

/* The factory confirms it has the approved sample. Ceriga may let the order through without it, with a reason. */
create or replace function public.bulk_sample_confirm(p_order uuid,p_note text default '') returns jsonb
language plpgsql security definer set search_path=pg_catalog,public as $$
declare o public.orders; s uuid; note text:=btrim(coalesce(p_note,'')); ceriga boolean:=public.is_superadmin(); f uuid:=public.current_factory_id();
begin
  select * into o from public.orders where id=p_order for update;
  if auth.uid() is null or o.id is null or not(ceriga or coalesce(f=o.assigned_manufacturer_id and public.factory_order_visible(p_order) and public.factory_has_permission(f,'production'),false)) then raise exception 'Order access denied' using errcode='42501'; end if;
  s:=public.bulk_sample_source(p_order);
  if s is null then raise exception 'This order was not placed from a sample'; end if;
  if o.assigned_manufacturer_id is null or o.production_released_at is null or o.status<>'processing' then raise exception 'Production has not started for this order'; end if;
  if length(note)>500 then raise exception 'Keep the note under 500 characters'; end if;
  if ceriga then
    if length(note)<3 then raise exception 'Say why bulk can start without the sample check'; end if;
  elsif public.bulk_sample_approved_at(s) is null then raise exception 'The customer has not approved the sample yet';
  end if;
  if not exists(select 1 from public.order_sample_checks where order_id=p_order and manufacturer_id=o.assigned_manufacturer_id and sample_order_id=s) then
    insert into public.order_sample_checks(order_id,manufacturer_id,sample_order_id,by_ceriga,note,confirmed_by) values(p_order,o.assigned_manufacturer_id,s,ceriga,note,auth.uid())
    on conflict(order_id) do update set manufacturer_id=excluded.manufacturer_id,sample_order_id=excluded.sample_order_id,by_ceriga=excluded.by_ceriga,note=excluded.note,confirmed_by=excluded.confirmed_by,confirmed_at=now();
    if ceriga then perform public.notify_manufacturer(o.assigned_manufacturer_id,'order','Bulk can start','Ceriga has cleared the sample check on this order.','/manufacturer/orders/'||p_order||'?tab=production',p_order);
    else perform public.notify_superadmin('order','Sample confirmed for bulk',o.product_name||' · The factory has the approved sample.','/superadmin/orders/'||p_order,p_order); end if;
  end if;
  return public.bulk_sample(p_order);
end $$;

/* The customer approves the sample from the bulk order, without going back to it. Open points still have to be dealt with there. */
create or replace function public.bulk_sample_approve(p_order uuid) returns jsonb
language plpgsql security definer set search_path=pg_catalog,public as $$
declare o public.orders; s uuid; r public.order_sample_reviews;
begin
  select * into o from public.orders where id=p_order and user_id=auth.uid();
  if auth.uid() is null or o.id is null then raise exception 'Order access denied' using errcode='42501'; end if;
  s:=public.bulk_sample_source(p_order);
  if s is null or not exists(select 1 from public.orders where id=s and user_id=auth.uid()) then raise exception 'This order was not placed from a sample'; end if;
  if public.bulk_sample_approved_at(s) is not null then return public.bulk_sample(p_order); end if;
  if not exists(select 1 from public.orders where id=s and status in('shipping','completed')) then raise exception 'The sample has not been sent to you yet'; end if;
  insert into public.order_sample_reviews(order_id) values(s) on conflict do nothing;
  select * into r from public.order_sample_reviews where order_id=s for update;
  if exists(select 1 from jsonb_array_elements(r.issues) i where not coalesce((i->>'fixed')::boolean,false)) then raise exception 'Your sample still has open changes. Open the sample to finish them'; end if;
  update public.order_sample_reviews set updated_at=now(),rounds=r.rounds||jsonb_build_array(jsonb_build_object('n',jsonb_array_length(r.rounds)+1,'sentAt',now(),'approved',true)) where order_id=s;
  begin perform public.customer_approve_history_sample(s); exception when raise_exception then null; end;
  if o.assigned_manufacturer_id is not null and o.production_released_at is not null then
    perform public.notify_manufacturer(o.assigned_manufacturer_id,'order','Sample approved','The customer approved the sample. Confirm you have it and bulk can start.','/manufacturer/orders/'||p_order||'?tab=production',p_order);
  end if;
  perform public.notify_superadmin('order','Sample approved',o.product_name||' · The customer approved the sample.','/superadmin/orders/'||p_order,p_order);
  return public.bulk_sample(p_order);
end $$;

/* Every way of moving an order out of preparation passes here. */
create or replace function public.guard_bulk_sample() returns trigger
language plpgsql security definer set search_path=pg_catalog,public as $$
declare prior text; s uuid;
begin
  select stage into prior from public.order_production_updates where order_id=new.order_id and manufacturer_id=new.manufacturer_id order by version desc limit 1;
  if public.production_stage_key(coalesce(prior,'preparation'))<>'preparation' or public.production_stage_key(new.stage)='preparation' then return new; end if;
  s:=public.bulk_sample_source(new.order_id);
  if s is not null and not exists(select 1 from public.order_sample_checks where order_id=new.order_id and manufacturer_id=new.manufacturer_id and sample_order_id=s) then
    if public.bulk_sample_approved_at(s) is null then raise exception 'The customer has not approved the sample yet'; end if;
    raise exception 'Confirm you have the approved sample before cutting';
  end if;
  return new;
end $$;
drop trigger if exists bulk_sample_guard on public.order_production_updates;
create trigger bulk_sample_guard before insert on public.order_production_updates for each row execute function public.guard_bulk_sample();

/* When bulk is released and the sample is still not approved, the customer is asked, because the factory is waiting for it. */
create or replace function public.bulk_sample_ask() returns trigger
language plpgsql security definer set search_path=pg_catalog,public as $$
declare s uuid;
begin
  if old.production_released_at is null and new.production_released_at is not null then
    s:=public.bulk_sample_source(new.id);
    if s is not null and public.bulk_sample_approved_at(s) is null then
      perform public.notify_brand(new.user_id,'order','Approve your sample','Your bulk order is ready to start. The factory needs you to approve the sample first.','/orders/'||new.id);
    end if;
  end if;
  return null;
end $$;
drop trigger if exists bulk_sample_ask on public.orders;
create trigger bulk_sample_ask after update of production_released_at on public.orders for each row execute function public.bulk_sample_ask();

revoke all on function public.bulk_sample_source(uuid),public.bulk_sample_approved_at(uuid),public.guard_bulk_sample(),public.bulk_sample_ask() from public,anon,authenticated;
revoke all on function public.bulk_sample(uuid),public.bulk_sample_confirm(uuid,text),public.bulk_sample_approve(uuid) from public,anon;
grant execute on function public.bulk_sample(uuid),public.bulk_sample_confirm(uuid,text),public.bulk_sample_approve(uuid) to authenticated;
notify pgrst,'reload schema';
commit;
