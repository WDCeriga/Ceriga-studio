-- A wrong tracking number can be put right after the parcel has left, and the customer is told the new one.
begin;
create or replace function public.order_tracking_set(p_order uuid,p_tracking text) returns text
language plpgsql security definer set search_path=pg_catalog,public as $$
declare o public.orders; line text:=btrim(regexp_replace(coalesce(p_tracking,''),'[[:cntrl:][:space:]]+',' ','g')); f uuid:=public.current_factory_id();
begin
  select * into o from public.orders where id=p_order for update;
  if auth.uid() is null or o.id is null or not(public.is_superadmin() or(f is not null and o.assigned_manufacturer_id=f and public.factory_order_visible(p_order) and public.factory_has_permission(f,'shipping'))) then raise exception 'Order access denied' using errcode='42501'; end if;
  if o.kind<>'production' or o.status<>'shipping' then raise exception 'Tracking can be changed while the order is on its way'; end if;
  if length(line) not between 2 and 140 or line~'[<>]' or line~*'https?:' then raise exception 'Enter the courier and tracking number'; end if;
  if line=coalesce(o.tracking,'') then return line; end if;
  perform set_config('app.qc_write',p_order::text,true);perform set_config('app.delivery_write',p_order::text,true);perform set_config('app.workflow_write',p_order::text,true);perform set_config('app.routing_write',p_order::text,true);
  update public.qc_shipment_releases set tracking=line where id=(select id from public.qc_shipment_releases where order_id=p_order and dispatched_at is not null and revoked_at is null order by dispatched_at desc limit 1);
  update public.orders set tracking=line where id=p_order;
  insert into public.qc_audit_events(order_id,actor_id,action,details) values(p_order,auth.uid(),'tracking_changed',jsonb_build_object('before',o.tracking,'after',line));
  perform public.notify_brand(o.user_id,'shipping','New tracking number','Tracking: '||line,'/orders/'||p_order);
  return line;
end $$;
revoke all on function public.order_tracking_set(uuid,text) from public,anon;
grant execute on function public.order_tracking_set(uuid,text) to authenticated;
notify pgrst,'reload schema';
commit;
