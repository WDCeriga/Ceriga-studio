-- What Ceriga owes and has paid the factory for each order. A record only: nothing here moves money.
-- Uses manufacturer_payout_records, an append-only list where the latest row for a transfer counts, so a planned
-- payment becomes paid (or is taken back) by adding a row. The factory's dashboard and statistics already read it.
begin;
alter table public.manufacturer_payout_records add column if not exists note text;

-- The agreed price of the option the customer chose, in the factory's own currency. Never the customer's price.
create or replace function public.factory_payment_summary(p_order uuid) returns jsonb
language sql stable security definer set search_path=pg_catalog,public as $$
  select jsonb_build_object('orderId',o.id,'factoryId',o.assigned_manufacturer_id,'factory',m.factory_name,'currency',coalesce(q.t->>'currency','EUR'),
    'productionCents',case when q.t->>'manufacturerQuoteCents' ~ '^[0-9]+$' then (q.t->>'manufacturerQuoteCents')::bigint end,
    'shippingCents',case when q.t#>>'{shipping,priceCents}' ~ '^[0-9]+$' and coalesce(q.t#>>'{shipping,currency}',q.t->>'currency') is not distinct from q.t->>'currency' then (q.t#>>'{shipping,priceCents}')::bigint end,
    'payments',coalesce((select jsonb_agg(jsonb_build_object('id',p.transfer_reference,'cents',p.amount_cents,'currency',p.currency,'status',p.status,'expectedOn',p.expected_on,'paidOn',(p.received_at at time zone 'UTC')::date,'note',p.note)
        order by coalesce(p.received_at,p.expected_on::timestamptz) desc nulls first,p.recorded_at desc)
      from (select distinct on(provider,transfer_reference) * from public.manufacturer_payout_records where order_id=o.id and manufacturer_id=o.assigned_manufacturer_id
        order by provider,transfer_reference,occurred_at desc,recorded_at desc,id) p where p.status<>'cancelled'),'[]'))
  from public.orders o join public.manufacturer_profiles m on m.user_id=o.assigned_manufacturer_id
  left join lateral(select t from jsonb_array_elements(case when jsonb_typeof(o.manufacturer_quote)='array' then o.manufacturer_quote else '[]' end) t where t->>'id'=o.selected_price_option_id limit 1) q on true
  where o.id=p_order
$$;

create or replace function public.admin_factory_payments(p_order uuid) returns jsonb
language plpgsql stable security definer set search_path=pg_catalog,public as $$
begin perform public.admin_require_superadmin(); return public.factory_payment_summary(p_order); end $$;

create or replace function public.factory_order_payments(p_order uuid) returns jsonb
language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare f uuid:=public.current_factory_id();
begin
  if f is null or not public.factory_has_permission(f,'view_financial') or not public.factory_order_visible(p_order)
    or not exists(select 1 from public.orders where id=p_order and assigned_manufacturer_id=f) then raise exception 'Financial access denied' using errcode='42501'; end if;
  return public.factory_payment_summary(p_order);
end $$;

-- p_id null adds a payment; otherwise the same payment is changed. p_status: pending (planned), received (paid) or cancelled (removed).
create or replace function public.admin_save_factory_payment(p_order uuid,p_id text,p_status text,p_cents bigint,p_currency text,p_on date,p_note text default null) returns jsonb
language plpgsql security definer set search_path=pg_catalog,public as $$
declare o public.orders; old public.manufacturer_payout_records; ref text;
begin
  perform public.admin_require_superadmin();
  select * into o from public.orders where id=p_order for update;
  if o.id is null or o.assigned_manufacturer_id is null then raise exception 'This order has no factory yet'; end if;
  if p_status is null or p_status not in('pending','received','cancelled') then raise exception 'Choose paid or planned'; end if;
  if p_id is not null then
    select * into old from public.manufacturer_payout_records where provider='Ceriga' and transfer_reference=p_id and order_id=p_order and manufacturer_id=o.assigned_manufacturer_id
      order by occurred_at desc,recorded_at desc limit 1;
    if old.id is null or old.status='cancelled' then raise exception 'Payment not found'; end if;
  end if;
  p_cents:=coalesce(p_cents,old.amount_cents); p_currency:=coalesce(p_currency,old.currency);
  if p_cents is null or p_cents<=0 then raise exception 'Enter an amount above zero'; end if;
  if p_cents>100000000000 then raise exception 'Amount is too large'; end if;
  if p_currency is null or p_currency not in('EUR','USD','GBP') then raise exception 'Choose EUR, USD or GBP'; end if;
  if p_status='received' and (p_on is null or p_on>current_date) then raise exception 'The date cannot be in the future'; end if;
  ref:=coalesce(p_id,'P-'||replace(gen_random_uuid()::text,'-',''));
  insert into public.manufacturer_payout_records(order_id,manufacturer_id,provider,provider_event_id,transfer_reference,amount_cents,currency,status,expected_on,received_at,occurred_at,note)
    values(p_order,o.assigned_manufacturer_id,'Ceriga',gen_random_uuid()::text,ref,p_cents,p_currency,p_status,case when p_status='pending' then p_on else old.expected_on end,
      case when p_status='received' then p_on::timestamp at time zone 'UTC' end,clock_timestamp(),left(coalesce(nullif(btrim(p_note),''),old.note),300));
  if p_status='received' and old.status is distinct from 'received' then
    insert into public.portal_notifications(audience,user_id,category,title,body,href,order_id)
      values('manufacturer',o.assigned_manufacturer_id,'order','Payment sent','Ceriga recorded a payment for '||coalesce(o.product_name,'your order')||'.','/manufacturer/orders/'||p_order,p_order);
  end if;
  return public.factory_payment_summary(p_order);
end $$;

revoke all on function public.factory_payment_summary(uuid),public.admin_factory_payments(uuid),public.factory_order_payments(uuid),public.admin_save_factory_payment(uuid,text,text,bigint,text,date,text) from public,anon,authenticated;
grant execute on function public.admin_factory_payments(uuid),public.factory_order_payments(uuid),public.admin_save_factory_payment(uuid,text,text,bigint,text,date,text) to authenticated;
notify pgrst,'reload schema';
commit;
