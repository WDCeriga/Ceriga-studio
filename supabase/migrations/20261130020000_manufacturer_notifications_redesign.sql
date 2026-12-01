begin;
-- Manufacturer-only projection. Existing customer and Super Admin inboxes remain unchanged.
create index if not exists portal_notifications_factory_order_idx on public.portal_notifications(user_id,order_id,created_at desc)where audience='manufacturer';
create or replace function public.factory_notification_order_allowed(p_order uuid)returns boolean
language sql stable security definer set search_path=pg_catalog,public as $$
 select public.factory_order_visible(p_order)or exists(
 select 1 from public.order_factory_quotes q join public.orders o on o.id=q.order_id
 join public.manufacturer_team_members m on m.manufacturer_id=q.factory_id and m.user_id=public.team_actor()and m.removed_at is null
 where q.order_id=p_order and q.factory_id=public.current_factory_id()and public.factory_has_permission(q.factory_id,'quote')
 and o.offer_issued_at is null and o.production_released_at is null and q.status in('pending','submitted','selected')
 and(q.status<>'pending'or q.due_on>=current_date)
 and(m.role<>'staff'or exists(select 1 from public.manufacturer_team_order_assignments a where a.manufacturer_id=q.factory_id and a.order_id=p_order and a.user_id=public.team_actor())))
$$;
create or replace function public.factory_notification_group(n public.portal_notifications)returns text
language sql immutable set search_path=pg_catalog,public as $$
 select case when n.order_id is not null and n.title in('Quotation reminder','Production reminder')then md5(concat_ws('|',n.user_id,n.order_id,n.title,n.href))else n.id::text end
$$;
create or replace function public.factory_notification_text(p_text text,o public.orders)returns text
language sql stable security definer set search_path=pg_catalog,public as $$
 -- ISO dates are operational details, not telephone numbers. Keep the existing identity checks.
 select case when public.factory_safe_order_title(regexp_replace(p_text,'\m[0-9]{4}-[0-9]{2}-[0-9]{2}\M','[date]','g'),'',o.user_id,o.contact_name,o.contact_email)=regexp_replace(p_text,'\m[0-9]{4}-[0-9]{2}-[0-9]{2}\M','[date]','g')then p_text else 'Order update'end
$$;
revoke all on function public.factory_notification_text(text,public.orders)from public,anon,authenticated;

create or replace function public.factory_notification_task(p_order uuid)returns text
language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare f uuid:=public.current_factory_id();o public.orders;u public.order_production_updates;t public.order_production_timelines;stage text;zone text;today date;
begin
 if p_order is null or not public.factory_notification_order_allowed(p_order)then return null;end if;
 select *into o from public.orders where id=p_order;
 if o.status in('cancelled','declined','completed')then return null;end if;
 if public.factory_has_permission(f,'messages')and exists(select 1 from public.order_communication_requests r where r.order_id=o.id and r.factory_id=f and r.status='clarification_requested'and public.order_communication_factory_active(o.id,f))then return 'reply';end if;
 if public.factory_has_permission(f,'quote')and o.status in('submitted','awaiting_payment')and o.offer_issued_at is null and(
 (public.factory_order_visible(o.id)and coalesce(o.factory_status,'new')in('new','reviewing','clarifying'))or exists(select 1 from public.order_factory_quotes q where q.order_id=o.id and q.factory_id=f and q.status='pending'and q.due_on>=current_date))then
 return case when o.factory_status='clarifying'and o.assigned_manufacturer_id=f then 'revise_quote'else 'quote'end;end if;
 if o.assigned_manufacturer_id is distinct from f then return null;end if;
 select *into u from public.order_production_updates where order_id=o.id and manufacturer_id=f order by version desc limit 1;
 select *into t from public.order_production_timelines where order_id=o.id and manufacturer_id=f;
 stage:=public.factory_fulfilment_stage(o,u.stage);
 if stage='quality'and public.factory_has_permission(f,'qc')then
 if o.qc_status='changes_required'then return 'revise_qc';elsif o.qc_status='not_submitted'then return 'submit_qc';end if;
 elsif stage='dispatch'and public.factory_has_permission(f,'shipping')then return 'dispatch';
 elsif stage='production'and public.factory_has_permission(f,'production')then
 select coalesce(calendar_timezone,'UTC')into zone from public.manufacturer_profiles where user_id=f;today:=(now()at time zone coalesce(zone,'UTC'))::date;
 if u.id is null or nullif(btrim(u.delay_reason),'')is not null or nullif(btrim(t.legacy_delay),'')is not null or t.needs_review is not null or coalesce((t.override_completion at time zone zone)::date,u.expected_completion)<today then return 'production_update';end if;
 end if;
 return null;
end$$;
revoke all on function public.factory_notification_order_allowed(uuid),public.factory_notification_group(public.portal_notifications),public.factory_notification_task(uuid)from public,anon,authenticated;

create or replace function public.factory_notifications_inbox(p_view text default 'all',p_category text default 'all',p_search text default '',p_limit integer default 50)returns jsonb
language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare f uuid:=public.current_factory_id();result jsonb;
begin
 if auth.uid()is null or f is null or not public.factory_has_permission(f,'view_orders')then raise exception 'Notification access denied'using errcode='42501';end if;
 if p_view is null or p_view not in('all','unread','action')or p_category is null or p_category not in('all','order','pricing','message','shipping','capacity','team','system','production')or p_search is null or length(p_search)>150 or p_limit is null or p_limit<1 then raise exception 'Invalid notification filters';end if;
 with scoped as materialized(
 select n.id,n.user_id,n.order_id,n.href,n.category,n.read,n.created_at,
 case when o.id is null then n.title else public.factory_notification_text(n.title,o)end title,
 case when o.id is null then n.body else public.factory_notification_text(n.body,o)end body,public.factory_notification_group(n)group_key from public.portal_notifications n left join public.orders o on o.id=n.order_id where n.audience='manufacturer'and n.user_id=f and(n.order_id is null or public.factory_notification_order_allowed(n.order_id))
 ),order_work as materialized(
 select o.id,public.factory_notification_task(o.id)task,public.factory_safe_order_title(o.product_name,o.garment_type,o.user_id,o.contact_name,o.contact_email)product from public.orders o where o.id in(select order_id from scoped)
 ),grouped as(
 select s.group_key,max(s.created_at)at,bool_and(s.read)read,count(*)::integer repeats,
 (array_agg(s.id order by s.created_at desc,s.id))[1]id,(array_agg(s.title order by s.created_at desc,s.id))[1]title,
 (array_agg(s.body order by s.created_at desc,s.id))[1]body,(array_agg(s.href order by s.created_at desc,s.id))[1]href,
 (array_agg(s.category order by s.created_at desc,s.id))[1]category,(array_agg(s.order_id order by s.created_at desc,s.id))[1]order_id
 from scoped s group by s.group_key
 ),enriched as materialized(
 select g.*,w.task,w.product,case when w.task='production_update'then 'production'when w.task='dispatch'then 'shipping'when w.task='reply'then 'message'else g.category end display_category,
 case when w.task in('quote','revise_quote')then '/manufacturer/quotations/'||g.order_id when w.task='reply'then case when o.production_released_at is null then '/manufacturer/quotations/'else '/manufacturer/orders/'end||g.order_id||'?section=requests'when w.task is not null then '/manufacturer/fulfilment/'||g.order_id when g.order_id is not null then '/manufacturer/orders/'||g.order_id else g.href end destination
 from grouped g left join order_work w on w.id=g.order_id left join public.orders o on o.id=g.order_id
 ),filtered as(
 select *from enriched e where(p_view='all'or p_view='unread'and not e.read or p_view='action'and e.task is not null)
 and(p_category='all'or p_category=e.display_category)
 and not exists(select 1 from regexp_split_to_table(lower(btrim(p_search)),'[[:space:]]+')words(word)where strpos(lower(concat_ws(' ',e.title,e.body,e.product,e.display_category,e.order_id,'ORD-'||left(e.order_id::text,8))),words.word)=0)
 ),rows as(select *from filtered order by(task is not null)desc,at desc,id limit p_limit)
 select jsonb_build_object('rows',coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'groupKey',r.group_key,'title',r.title,'body',r.body,'href',r.destination,'category',r.display_category,'orderId',r.order_id,'product',r.product,'read',r.read,'at',r.at,'repeats',r.repeats,'task',r.task)order by(r.task is not null)desc,r.at desc,r.id)from rows r),'[]'),
 'total',(select count(*)from filtered),'unread',(select count(*)from scoped where not read),'generatedAt',statement_timestamp())into result;
 return result;
end$$;
create or replace function public.factory_notifications_update(p_action text,p_group text default null,p_before timestamptz default null)returns integer
language plpgsql security definer set search_path=pg_catalog,public as $$
declare f uuid:=public.current_factory_id();n integer;
begin
 if auth.uid()is null or f is null or not public.factory_has_permission(f,'view_orders')then raise exception 'Notification access denied'using errcode='42501';end if;
 if p_action is null or p_action not in('read','read_all','dismiss','clear')or(p_action in('read','dismiss')and(p_group is null or length(p_group)>64))or p_before is null or p_before>statement_timestamp()+interval '1 minute'then raise exception 'Invalid notification change';end if;
 if p_action in('read','read_all')then
 update public.portal_notifications s set read=true where s.audience='manufacturer'and s.user_id=f and s.created_at<=p_before and(s.order_id is null or public.factory_notification_order_allowed(s.order_id))and not s.read and(p_action='read_all'or public.factory_notification_group(s)=p_group);
 else
 delete from public.portal_notifications s where s.audience='manufacturer'and s.user_id=f and s.created_at<=p_before and(s.order_id is null or public.factory_notification_order_allowed(s.order_id))and(p_action='clear'or public.factory_notification_group(s)=p_group);
 end if;
 get diagnostics n=row_count;return n;
end$$;
revoke all on function public.factory_notifications_inbox(text,text,text,integer),public.factory_notifications_update(text,text,timestamptz)from public,anon;
grant execute on function public.factory_notifications_inbox(text,text,text,integer),public.factory_notifications_update(text,text,timestamptz)to authenticated;
notify pgrst,'reload schema';
commit;
