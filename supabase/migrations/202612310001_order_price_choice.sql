-- The customer accepts one of the prices on an order.
-- Nothing is charged and nothing starts: Ceriga is told, sends payment details, and records the payment as before.
-- A new quote clears the choice, because it was made for the old price. Additive and repeatable.
begin;
create table if not exists public.order_price_choices(
  order_id uuid primary key references public.orders(id) on delete cascade,
  option_id text not null,
  price_cents bigint not null,
  currency text not null,
  offer text not null, -- fingerprint of the exact offer, so a re-sent quote needs a new answer
  chosen_at timestamptz not null default now()
);
alter table public.order_price_choices enable row level security;
revoke all on public.order_price_choices from public,anon,authenticated;

/* Null until the customer has accepted a price that is still on the order. */
create or replace function public.order_price_choice(p_order uuid) returns jsonb
language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare o public.orders;
begin
  select * into o from public.orders where id=p_order;
  if auth.uid() is null or o.id is null or not coalesce(o.user_id=auth.uid() or public.is_superadmin(),false) then raise exception 'Order access denied' using errcode='42501'; end if;
  return (select jsonb_build_object('option',c.option_id,'label',x->>'label','cents',c.price_cents,'currency',c.currency,'at',c.chosen_at)
    from public.order_price_choices c, jsonb_array_elements(case when jsonb_typeof(o.price_options)='array' then o.price_options else '[]'::jsonb end) x
    where c.order_id=p_order and o.status='priced' and x->>'id'=c.option_id and x->>'priceCents'=c.price_cents::text and x->>'currency'=c.currency
      and c.offer=md5(x::text) limit 1);
end $$;

create or replace function public.customer_choose_price(p_order uuid,p_option text) returns jsonb
language plpgsql security definer set search_path=pg_catalog,public as $$
declare o public.orders; x jsonb; before jsonb;
begin
  select * into o from public.orders where id=p_order and user_id=auth.uid() for update;
  if auth.uid() is null or o.id is null then raise exception 'Order access denied' using errcode='42501'; end if;
  if o.kind<>'production' or o.status<>'priced' then raise exception 'This order is not waiting for a price choice'; end if;
  if o.quote_expires_at is null or o.quote_expires_at<=now() then raise exception 'These prices have expired. Message us for a new quote'; end if;
  select v into x from jsonb_array_elements(case when jsonb_typeof(o.price_options)='array' then o.price_options else '[]'::jsonb end) v
    where v->>'id'=p_option and v->>'priceCents' ~ '^[1-9][0-9]{0,14}$' and v->>'currency' in('EUR','USD','GBP') limit 1;
  if x is null then raise exception 'Choose one of the prices on this order'; end if;
  before:=public.order_price_choice(p_order);
  if before->>'option'=p_option then return before; end if;
  insert into public.order_price_choices(order_id,option_id,price_cents,currency,offer) values(p_order,p_option,(x->>'priceCents')::bigint,x->>'currency',md5(x::text))
    on conflict(order_id) do update set option_id=excluded.option_id,price_cents=excluded.price_cents,currency=excluded.currency,offer=excluded.offer,chosen_at=now();
  perform public.notify_superadmin('order',case when before is null then 'Price accepted' else 'Customer changed their choice' end,
    o.product_name||' · '||coalesce(x->>'label',p_option)||'. Send payment details, then record the payment.','/superadmin/orders/'||p_order,p_order);
  return public.order_price_choice(p_order);
end $$;
revoke all on function public.order_price_choice(uuid),public.customer_choose_price(uuid,text) from public,anon;
grant execute on function public.order_price_choice(uuid),public.customer_choose_price(uuid,text) to authenticated;
notify pgrst,'reload schema';
commit;
