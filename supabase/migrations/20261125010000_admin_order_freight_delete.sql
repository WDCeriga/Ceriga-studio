-- Delete order-owned freight records with their order. Preserve existing rows
-- and retain immutable freight history while the parent order still exists.
alter table public.order_freight_quotes drop constraint if exists order_freight_quotes_order_id_fkey;
alter table public.order_freight_quotes add constraint order_freight_quotes_order_id_fkey foreign key(order_id) references public.orders(id) on delete cascade;
alter table public.order_freight_selections drop constraint if exists order_freight_selections_order_id_fkey;
alter table public.order_freight_selections add constraint order_freight_selections_order_id_fkey foreign key(order_id) references public.orders(id) on delete cascade;
alter table public.order_logistics_events drop constraint if exists order_logistics_events_order_id_fkey;
alter table public.order_logistics_events add constraint order_logistics_events_order_id_fkey foreign key(order_id) references public.orders(id) on delete cascade;
alter table public.order_shipping_amendments drop constraint if exists order_shipping_amendments_order_id_fkey;
alter table public.order_shipping_amendments add constraint order_shipping_amendments_order_id_fkey foreign key(order_id) references public.orders(id) on delete cascade;
alter table public.order_freight_selections drop constraint if exists order_freight_selections_quote_id_fkey;
alter table public.order_freight_selections add constraint order_freight_selections_quote_id_fkey foreign key(quote_id) references public.order_freight_quotes(id) on delete cascade;
alter table public.order_shipping_amendments drop constraint if exists order_shipping_amendments_quote_id_fkey;
alter table public.order_shipping_amendments add constraint order_shipping_amendments_quote_id_fkey foreign key(quote_id) references public.order_freight_quotes(id) on delete cascade;

create or replace function public.freight_history_immutable() returns trigger
language plpgsql security definer set search_path=public as $$
begin
  if tg_op='DELETE' and not exists(select 1 from public.orders where id=old.order_id) then return old; end if;
  raise exception 'Freight history is immutable; create a new quotation, amendment or tracking event';
end $$;
revoke all on function public.freight_history_immutable() from public, anon, authenticated;
create or replace function public.admin_delete_order(p_order_id uuid) returns uuid
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_superadmin() then raise exception 'Superadmin authorization required'; end if;
  perform 1 from public.orders where id=p_order_id for update;
  if not found then raise exception 'Order not found'; end if;
  -- Financial evidence is deliberately retained by its existing restrictive FK.
  if exists(select 1 from public.order_verified_payments where order_id=p_order_id) then
    raise exception 'Orders with verified payments cannot be permanently deleted';
  end if;
  delete from public.orders where id=p_order_id;
  return p_order_id;
end $$;
revoke all on function public.admin_delete_order(uuid) from public, anon;
grant execute on function public.admin_delete_order(uuid) to authenticated;
notify pgrst, 'reload schema';
