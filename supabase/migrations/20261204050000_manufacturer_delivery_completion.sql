begin;
alter table public.orders drop constraint if exists orders_completion_method_check;
alter table public.orders add constraint orders_completion_method_check check(completion_method in('admin_delivery','automatic','manufacturer_delivery'));
-- Keep the existing dispatch/QC validation, notifications and immutable completion history.
do $patch$ declare d text;begin
select pg_get_functiondef('public.finish_order_completion(uuid,boolean,text)'::regprocedure) into d;
d:=replace(d,$old$method:=case when p_automatic then 'automatic'else 'admin_delivery'end;$old$,$new$method:=case when p_automatic then 'automatic'when public.is_superadmin() then 'admin_delivery'else 'manufacturer_delivery'end;$new$);
d:=replace(d,$old$else ' — delivery confirmed by Ceriga.'end$old$,$new$when method='manufacturer_delivery' then ' — delivery confirmed by the manufacturer.'else ' — delivery confirmed by Ceriga.'end$new$);
execute d;
end$patch$;
create or replace function public.factory_confirm_order_delivery(p_order_id uuid,p_note text default '')returns uuid language plpgsql security definer set search_path=pg_catalog,public as $$
declare o public.orders;f uuid:=public.current_factory_id();already_completed boolean;
begin
 select * into o from public.orders where id=p_order_id for update;
 if auth.uid() is null or f is null or o.id is null or o.assigned_manufacturer_id is distinct from f or not public.factory_has_permission(f,'shipping') or not public.factory_order_visible(p_order_id) then raise exception 'Assigned factory shipping permission required' using errcode='42501';end if;
 if o.completion_on_hold then raise exception 'Ceriga has paused completion. Contact Ceriga before closing this order';end if;
 if o.status not in('shipping','completed') or not public.order_dispatch_is_complete(p_order_id) then raise exception 'QC approval and dispatch of every approved unit are required before completion';end if;
 if length(btrim(coalesce(p_note,'')))<3 or length(p_note)>6000 then raise exception 'Record how delivery was confirmed';end if;
 already_completed:=o.status='completed';
 perform public.finish_order_completion(p_order_id,false,p_note);
 if not already_completed then perform public.notify_superadmin('order','Manufacturer confirmed delivery',o.product_name,'/superadmin/orders/'||p_order_id,p_order_id);end if;
 return p_order_id;
end$$;
revoke all on function public.factory_confirm_order_delivery(uuid,text)from public,anon;
grant execute on function public.factory_confirm_order_delivery(uuid,text)to authenticated;
notify pgrst,'reload schema';
commit;
