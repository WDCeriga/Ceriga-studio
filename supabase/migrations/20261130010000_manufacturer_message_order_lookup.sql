begin;
-- A minimal, paginated projection for Messages → Find an order. No customer details, specifications or prices.
create or replace function public.factory_message_order_lookup(p_search text default '',p_page integer default 1)returns jsonb
language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare f uuid:=public.current_factory_id();result jsonb;
begin
 if auth.uid()is null or f is null or not public.factory_has_permission(f,'messages')or not public.factory_has_permission(f,'view_orders')then raise exception 'Order messaging access denied'using errcode='42501';end if;
 if p_search is null or length(p_search)>150 or p_page is null or p_page not between 1 and 10000 then raise exception 'Invalid order search';end if;
 with eligible as materialized(
 select o.id order_id,public.factory_safe_order_title(o.product_name,o.garment_type,o.user_id,o.contact_name,o.contact_email)title,
 public.factory_safe_order_title(o.garment_type,'Garment',o.user_id,o.contact_name,o.contact_email)garment,
 case when o.production_released_at is null then 'quotation'else 'production'end phase,o.created_at
 from public.orders o where o.kind='production'and public.order_communication_access(o.id,'manufacturer')
 and(public.factory_order_visible(o.id)or(o.offer_issued_at is null and o.production_released_at is null and public.factory_has_permission(f,'quote')
 and exists(select 1 from public.order_factory_quotes q where q.order_id=o.id and q.factory_id=f and q.status in('pending','submitted','selected')and(q.status<>'pending'or q.due_on>=current_date))
 and exists(select 1 from public.manufacturer_team_members m where m.manufacturer_id=f and m.user_id=public.team_actor()and m.removed_at is null and(m.role<>'staff'or exists(select 1 from public.manufacturer_team_order_assignments a where a.manufacturer_id=f and a.user_id=public.team_actor()and a.order_id=o.id)))))
 ),filtered as(select *from eligible r where not exists(select 1 from regexp_split_to_table(lower(btrim(p_search)),'[[:space:]]+')terms(term)where strpos(lower(concat_ws(' ',r.order_id,'ORD-'||left(r.order_id::text,8),r.title,r.garment)),terms.term)=0)),
 page_rows as(select *from filtered order by created_at desc,order_id offset(p_page-1)*20 limit 20)
 select jsonb_build_object('rows',coalesce((select jsonb_agg(jsonb_build_object('id',r.order_id,'title',r.title,'garment',r.garment,'phase',r.phase)order by created_at desc,order_id)from page_rows r),'[]'),'total',(select count(*)from filtered),'page',p_page,'pageSize',20)into result;
 return result;
end$$;
revoke all on function public.factory_message_order_lookup(text,integer)from public,anon;
grant execute on function public.factory_message_order_lookup(text,integer)to authenticated;
notify pgrst,'reload schema';
commit;
