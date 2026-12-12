-- Figma Super Admin notification workspace; preserves existing notification records.
begin;
create table if not exists public.admin_notification_preferences(
 user_id uuid primary key references auth.users(id) on delete cascade,
 channels jsonb not null default '{}'::jsonb check(jsonb_typeof(channels)='object'),
 updated_at timestamptz not null default now()
);
alter table public.admin_notification_preferences enable row level security;
select public.apply_superadmin_access();
create or replace function public.admin_notification_preferences_save(p_channels jsonb)returns jsonb
language plpgsql security definer set search_path=pg_catalog,public as $$
declare k text; v jsonb;
begin
 if auth.uid() is null or not public.is_superadmin() then raise exception 'Superadmin access required' using errcode='42501';end if;
 if jsonb_typeof(p_channels)<>'object' or (select count(*) from jsonb_object_keys(p_channels))<>6 then raise exception 'Invalid notification preferences';end if;
 foreach k in array array['orders','production','shipping','payments','messages','tasks']loop
 v:=p_channels->k;
 if v is null or jsonb_typeof(v)<>'object' or jsonb_typeof(v->'inApp')is distinct from 'boolean' or jsonb_typeof(v->'email')is distinct from 'boolean' or (select count(*)from jsonb_object_keys(v))<>2 then raise exception 'Invalid notification preferences';end if;
 -- Category email dispatch is not configured. Do not promise delivery or accept an ineffective enabled control.
 if (v->>'email')::boolean then raise exception 'Category email delivery is not configured';end if;
 end loop;
 insert into public.admin_notification_preferences(user_id,channels)values(auth.uid(),p_channels)
 on conflict(user_id)do update set channels=excluded.channels,updated_at=now();
 return p_channels;
end $$;
create or replace function public.admin_notification_workspace_filtered(p_limit integer default 50,p_sort text default 'newest',p_view text default 'all',p_category text default 'all',p_search text default '')returns jsonb
language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare prefs jsonb; result jsonb;
begin
 if auth.uid() is null or not public.is_superadmin()then raise exception 'Superadmin access required' using errcode='42501';end if;
 if p_limit not between 1 and 1000 or p_sort not in('newest','oldest') or p_view not in('all','unread','action') or p_category not in('all','orders','production','shipping','payments','messages','tasks') or length(p_search)>200 then raise exception 'Invalid notification query';end if;
 select channels into prefs from public.admin_notification_preferences where user_id=auth.uid();
 select jsonb_object_agg(k,coalesce(prefs->k,jsonb_build_object('inApp',true,'email',false)))into prefs
 from unnest(array['orders','production','shipping','payments','messages','tasks'])k;
 with source as(
 select n.*,coalesce(n.order_id,substring(n.href from '/orders/([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})')::uuid)oid,
 substring(n.href from '/tasks/([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})')::uuid tid,
 case when n.href like '/superadmin/tasks%'then 'tasks'when n.category='shipping'then 'shipping'when n.category='message'then 'messages'
 when n.title ~* '(payment|deposit)'then 'payments'when n.title ~* '(QC|quality|Production schedule|released to production)'then 'production'else 'orders'end category_key
 from public.portal_notifications n where n.audience='superadmin'and(n.user_id is null or n.user_id=auth.uid())
 ), enriched as(
 select s.*,o.product_name,o.status order_status,
 case when t.id is not null and t.status not in('done','cancelled')then 'openTask'
 when o.id is not null and s.category_key='messages'and exists(select 1 from public.order_communication_requests r where r.order_id=o.id and r.status in('pending_review','customer_responded')and public.order_communication_factory_active(r.order_id,r.factory_id))then 'viewRequest'
 when o.id is not null and s.category_key='production'and o.qc_status='pending_review'then 'reviewQc'
 when o.id is not null and s.category='pricing'and o.factory_status='quoted'and o.offer_issued_at is null and o.status in('submitted','awaiting_payment')then 'reviewQuote'
 when o.id is not null and s.category_key='orders'and o.status='submitted'and o.assigned_manufacturer_id is null then 'reviewOrder'else null end action_key
 from source s left join public.orders o on o.id=s.oid left join public.admin_tasks t on t.id=s.tid
 ), visible as(select * from enriched where coalesce((prefs->category_key->>'inApp')::boolean,true)), filtered as(select * from visible where(p_view<>'unread'or not read)and(p_view<>'action'or action_key is not null)and(p_category='all'or category_key=p_category)and(concat(title,' ',body) ilike '%'||p_search||'%')), limited as(
 select * from filtered order by case when p_sort='newest'then created_at end desc,case when p_sort='oldest'then created_at end asc,id desc limit p_limit
 )
 select jsonb_build_object('preferences',prefs,'emailAvailable',false,'unread',(select count(*)from visible where not read),'actionCount',(select count(*)from visible where action_key is not null),'total',(select count(*)from filtered),
 'items',coalesce((select jsonb_agg(jsonb_build_object('id',id,'title',title,'body',body,'at',created_at,'read',read,'category',category_key,'action',action_key,
 'orderId',oid,'orderName',product_name,'orderStatus',order_status,
 'href',case when action_key='viewRequest'then '/superadmin/orders/communication?order='||oid
 when action_key in('reviewQc','reviewQuote','reviewOrder')then '/superadmin/orders/'||oid||'#current-work'
 when tid is not null then '/superadmin/tasks/'||tid
 when oid is not null then '/superadmin/orders/'||oid||case when category_key='messages'then '#customer-communication'else '#current-work'end
 when href ~ '^/superadmin(/|$)'and href not like '%\%'then href else null end)
 order by case when p_sort='newest'then created_at end desc,case when p_sort='oldest'then created_at end asc,id desc)from limited),'[]'::jsonb))into result;
 return result;
end $$;
create or replace function public.admin_notification_workspace(p_limit integer default 50,p_sort text default 'newest')returns jsonb language sql stable security definer set search_path=pg_catalog,public as $$select public.admin_notification_workspace_filtered(p_limit,p_sort,'all','all','')$$;
revoke all on function public.admin_notification_workspace_filtered(integer,text,text,text,text)from public,anon,authenticated;
grant execute on function public.admin_notification_workspace_filtered(integer,text,text,text,text)to authenticated;
revoke all on function public.admin_notification_preferences_save(jsonb),public.admin_notification_workspace(integer,text)from public,anon,authenticated;
grant execute on function public.admin_notification_preferences_save(jsonb),public.admin_notification_workspace(integer,text)to authenticated;
commit;
