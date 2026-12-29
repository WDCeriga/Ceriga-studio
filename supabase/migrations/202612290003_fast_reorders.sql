-- Fast reorders: a repeat goes straight back to the factory that made it, with last time's quotation filled in.
-- The factory still confirms its price and Ceriga still approves what the customer pays. Works in manual and automatic
-- assignment; when that factory can't take it, the order is assigned the usual way. Additive and repeatable.
begin;

create or replace function public.assign_reorder(p_order uuid,p_source uuid) returns boolean
language plpgsql security definer set search_path='' as $$
declare
  previous uuid; due date := current_date+3;
  routing text := current_setting('app.routing_write',true); workflow text := current_setting('app.workflow_write',true); action text := current_setting('app.routing_action',true);
begin
  select assigned_manufacturer_id into previous from public.orders
    where id=p_source and kind='production' and production_released_at is not null and status in('paid','processing','shipping','completed','ready');
  if previous is null or not exists(select 1 from public.orders where id=p_order and kind='production' and status='submitted' and assigned_manufacturer_id is null for update) then return false; end if;
  perform public.check_factory_assignment(p_order,previous,due);
  perform set_config('app.auto_assignment_write',p_order::text,true);
  perform set_config('app.routing_write',p_order::text,true);
  perform set_config('app.workflow_write',p_order::text,true);
  perform set_config('app.routing_action','assigned',true);
  update public.orders set assigned_manufacturer_id=previous,assigned_at=now(),due_quote_by=due,factory_status='new',factory_reject_reason=null,status_label='Assigned to manufacturer'
    where id=p_order and assigned_manufacturer_id is null and status='submitted';
  update public.order_routing_events set details=details||'{"assignmentMode":"reorder"}'::jsonb
    where order_id=p_order and manufacturer_id=previous and event_type='assigned' and created_at=now();
  perform set_config('app.auto_assignment_write','',true);
  perform set_config('app.routing_write',coalesce(routing,''),true);
  perform set_config('app.workflow_write',coalesce(workflow,''),true);
  perform set_config('app.routing_action',coalesce(action,''),true);
  return true;
exception when others then
  -- The factory is paused, full or gone: the order stays intact and is assigned the usual way.
  raise warning 'Reorder % not sent back to its factory (SQLSTATE %)',p_order,sqlstate;
  return false;
end $$;

create or replace function public.auto_assign_new_order() returns trigger
language plpgsql security definer set search_path='' as $$
declare mode text;
begin
  if new.kind<>'production' or new.status<>'submitted' or new.assigned_manufacturer_id is not null then return new; end if;
  -- customer_create_linked_order decides for a reorder, once it is linked to the last run.
  if coalesce(current_setting('app.reorder_pending',true),'')='on' then return new; end if;
  select value #>> '{}' into mode from public.platform_settings where key='manufacturer_assignment_mode' for share;
  if mode='automatic' then perform public.try_auto_assign_order(new.id); end if;
  return new;
end $$;

do $link$
declare d text; f regprocedure:='public.customer_create_linked_order(jsonb,uuid,boolean)'::regprocedure;
begin
  d:=pg_get_functiondef(f);
  if position('assign_reorder' in d)=0 then
    d:=replace(d,'created := public.create_customer_order(p_input);','perform set_config(''app.reorder_pending'',''on'',true);
  created := public.create_customer_order(p_input);
  perform set_config(''app.reorder_pending'','''',true);');
    d:=regexp_replace(d,'return created;','if not public.assign_reorder((created->>''id'')::uuid,p_source) and (select value#>>''{}'' from public.platform_settings where key=''manufacturer_assignment_mode'')=''automatic'' then
    perform public.try_auto_assign_order((created->>''id'')::uuid);
  end if;
  return created;');
    if position('assign_reorder' in d)=0 or position('app.reorder_pending' in d)=0 then raise exception 'Could not update reorders'; end if;
    execute d;
  end if;
end $link$;

/* What this factory quoted for the run being repeated, so it only has to confirm. Never what the customer paid. */
create or replace function public.factory_last_quote(p_order uuid) returns jsonb
language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare f uuid:=public.current_factory_id(); source public.orders;
begin
  if f is null or not public.factory_has_permission(f,'quote') or not public.factory_order_visible(p_order)
    or not exists(select 1 from public.orders where id=p_order and assigned_manufacturer_id=f) then raise exception 'Quotation access denied' using errcode='42501'; end if;
  select s.* into source from public.order_product_history h join public.orders s on s.id=h.source_order_id where h.order_id=p_order and s.assigned_manufacturer_id=f;
  if source.id is null or jsonb_typeof(source.manufacturer_quote) is distinct from 'array' then return null; end if;
  return jsonb_build_object('orderId',source.id,'at',source.quoted_at,'made',source.selected_price_option_id,'tiers',(
    select coalesce(jsonb_agg(jsonb_build_object('id',t->>'id','kind',t->>'kind','units',t->'totalUnits','unitPriceCents',t->'unitPriceCents','currency',t->>'currency','leadTimeDays',t->'leadTimeDays',
      'method',t#>>'{shipping,method}','shippingCents',t#>'{shipping,priceCents}','shippingCurrency',t#>>'{shipping,currency}')),'[]') from jsonb_array_elements(source.manufacturer_quote) t));
end $$;

revoke all on function public.assign_reorder(uuid,uuid),public.auto_assign_new_order(),public.factory_last_quote(uuid) from public,anon,authenticated;
grant execute on function public.factory_last_quote(uuid) to authenticated;
notify pgrst,'reload schema';
commit;
