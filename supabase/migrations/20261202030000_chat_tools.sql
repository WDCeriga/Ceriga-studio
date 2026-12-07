begin;
alter table public.admin_chat_messages add column if not exists order_id uuid references public.orders(id) on delete set null;
alter table public.admin_chat_messages add column if not exists order_phase text check(order_phase in ('quotation','production'));
alter table public.admin_chat_messages add column if not exists edited_at timestamptz;
alter table public.admin_chat_messages add column if not exists deleted_at timestamptz;
create index if not exists chat_messages_order_reference_idx on public.admin_chat_messages(order_id) where order_id is not null;
create table if not exists public.admin_chat_message_revisions(
 id uuid primary key default gen_random_uuid(),
 message_id uuid not null references public.admin_chat_messages(id) on delete cascade,
 actor_id uuid references auth.users(id) on delete set null,
 action text not null check(action in('edit','delete')),
 previous jsonb not null,
 created_at timestamptz not null default now()
);
create index if not exists chat_message_revisions_message_idx on public.admin_chat_message_revisions(message_id,created_at);
alter table public.admin_chat_message_revisions enable row level security;
do $registry$declare d text;begin
 d:=pg_get_functiondef('public.apply_superadmin_access()'::regprocedure);
 if position('admin_chat_message_revisions' in d)=0 and position('tablename from pg_tables' in d)=0 then
  d:=replace(d,'''admin_chat_messages''','''admin_chat_messages'',''admin_chat_message_revisions''');
  if position('admin_chat_message_revisions' in d)=0 then raise exception 'Unexpected admin access registry';end if;
  execute d;
 end if;
 perform public.apply_superadmin_access();
end;$registry$;
revoke all on function public.apply_superadmin_access()from public,anon,authenticated;

create or replace function public.chat_order_allowed(p_thread uuid,p_order uuid)returns boolean
language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare t public.admin_chat_threads%rowtype;
begin
 if auth.uid()is null or not public.can_access_chat(p_thread)then return false;end if;
 select *into t from public.admin_chat_threads where id=p_thread;
 if t.channel<>'ceriga'or t.recipient_user_id is not null or t.participant_type<>'manufacturer'then return false;end if;
 if public.is_superadmin()then
  return exists(select 1 from public.orders o where o.id=p_order and o.kind='production'and
    (o.assigned_manufacturer_id=t.participant_user_id or exists(select 1 from public.order_factory_quotes q where q.order_id=o.id and q.factory_id=t.participant_user_id and q.status in('pending','submitted','selected')and(q.status<>'pending'or q.due_on>=current_date))));
 end if;
 if public.current_factory_id()is distinct from t.participant_user_id then return false;end if;
 return exists(select 1 from jsonb_array_elements(public.factory_message_order_lookup(p_order::text,1)->'rows')r where r->>'id'=p_order::text);
end;$$;
revoke all on function public.chat_order_allowed(uuid,uuid)from public,anon;
grant execute on function public.chat_order_allowed(uuid,uuid)to authenticated;

create or replace function public.chat_order_lookup(p_thread uuid,p_search text default '',p_page integer default 1)returns jsonb
language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare result jsonb;
begin
 if auth.uid()is null or not public.can_access_chat(p_thread)then raise exception 'Conversation access denied'using errcode='42501';end if;
 if p_search is null or length(p_search)>150 or p_page is null or p_page not between 1 and 10000 then raise exception 'Invalid order search';end if;
 if not public.is_superadmin()then
  if not exists(select 1 from public.admin_chat_threads t where t.id=p_thread and t.channel='ceriga'and t.recipient_user_id is null and t.participant_user_id=public.current_factory_id())then raise exception 'Order messaging access denied'using errcode='42501';end if;
  return public.factory_message_order_lookup(p_search,p_page);
 end if;
 with eligible as materialized(
  select o.id,public.factory_safe_order_title(o.product_name,o.garment_type,o.user_id,o.contact_name,o.contact_email) title,
   public.factory_safe_order_title(o.garment_type,'Garment',o.user_id,o.contact_name,o.contact_email) garment,
   case when o.production_released_at is null then 'quotation'else 'production'end phase,o.created_at
  from public.orders o where public.chat_order_allowed(p_thread,o.id)
 ),filtered as(select *from eligible where strpos(lower(concat_ws(' ',id,'ORD-'||left(id::text,8),title,garment)),lower(btrim(p_search)))>0),
 page_rows as(select *from filtered order by created_at desc,id offset(p_page-1)*20 limit 20)
 select jsonb_build_object('rows',coalesce((select jsonb_agg(jsonb_build_object('id',id,'title',title,'garment',garment,'phase',phase)order by created_at desc,id)from page_rows),'[]'),'total',(select count(*)from filtered),'page',p_page,'pageSize',20)into result;
 return result;
end;$$;
revoke all on function public.chat_order_lookup(uuid,text,integer)from public,anon;
grant execute on function public.chat_order_lookup(uuid,text,integer)to authenticated;

create or replace function public.guard_chat_message_changes()returns trigger
language plpgsql security definer set search_path=pg_catalog,public as $$
declare t public.admin_chat_threads%rowtype; action text;
begin
 select *into t from public.admin_chat_threads where id=new.thread_id;
 if t.channel is distinct from 'ceriga'then return new;end if;
 if tg_op='INSERT'then
  if new.edited_at is not null or new.deleted_at is not null then raise exception 'Invalid message state';end if;
  if new.order_id is not null then
   if not public.chat_order_allowed(new.thread_id,new.order_id)then raise exception 'This order is not available in this conversation'using errcode='42501';end if;
   select case when production_released_at is null then 'quotation'else 'production'end into new.order_phase from public.orders where id=new.order_id;
  else new.order_phase:=null;end if;
  return new;
 end if;
 if old.order_id is not null and new.order_id is null and not exists(select 1 from public.orders where id=old.order_id) and (to_jsonb(new)-'order_id')=(to_jsonb(old)-'order_id') then return new;end if;
 if auth.uid()is null then raise exception 'Sign in to change messages'using errcode='42501';end if;
 if not public.can_access_chat(old.thread_id)or(not public.is_superadmin()and old.sender_user_id is distinct from auth.uid())then raise exception 'You can only change your own messages'using errcode='42501';end if;
 if not public.is_superadmin()and(new.thread_id is distinct from old.thread_id or new.sender_user_id is distinct from old.sender_user_id or new.sender is distinct from old.sender or new.created_at is distinct from old.created_at or new.order_id is distinct from old.order_id or (new.attachments is distinct from old.attachments and new.deleted_at is null))then raise exception 'Message metadata cannot be changed';end if;
 if old.deleted_at is not null and not public.is_superadmin()then raise exception 'This message has already been deleted';end if;
 action:=case when new.deleted_at is not null then 'delete'else 'edit'end;
 insert into public.admin_chat_message_revisions(message_id,actor_id,action,previous)values(old.id,auth.uid(),action,to_jsonb(old));
 if action='delete'then new.body:='';new.attachments:='[]';new.deleted_at:=clock_timestamp();
 else new.edited_at:=clock_timestamp();end if;
 return new;
end;$$;
revoke all on function public.guard_chat_message_changes()from public,anon,authenticated;
drop trigger if exists chat_change_guard on public.admin_chat_messages;
create trigger chat_change_guard before insert or update on public.admin_chat_messages for each row execute function public.guard_chat_message_changes();

create or replace function public.change_chat_message(p_message uuid,p_action text,p_body text default null,p_expected timestamptz default null)returns uuid
language plpgsql security definer set search_path=pg_catalog,public as $$
declare m public.admin_chat_messages%rowtype;
begin
 select *into m from public.admin_chat_messages where id=p_message for update;
 if auth.uid()is null or m.id is null or not public.can_access_chat(m.thread_id)or m.sender_user_id is distinct from auth.uid()or not exists(select 1 from public.admin_chat_threads t where t.id=m.thread_id and t.channel='ceriga')then raise exception 'You can only change your own messages'using errcode='42501';end if;
 if p_action is null or p_action not in('edit','delete')then raise exception 'Invalid message action';end if;
 if m.deleted_at is not null then if p_action='delete'then return m.id;else raise exception 'This message has already been deleted';end if;end if;
 if p_expected is null or p_expected is distinct from coalesce(m.edited_at,m.created_at)then raise exception 'This message changed. Reload the conversation and try again.'using errcode='40001';end if;
 if p_action='edit'then
  if p_body is null or length(p_body)>20000 or(length(btrim(p_body))=0 and m.attachments='[]'and m.order_id is null)then raise exception 'Enter a message up to 20000 characters';end if;
  update public.admin_chat_messages set body=btrim(p_body)where id=m.id;
 else update public.admin_chat_messages set deleted_at=clock_timestamp()where id=m.id;end if;
 return m.id;
end;$$;
revoke all on function public.change_chat_message(uuid,text,text,timestamptz)from public,anon;
grant execute on function public.change_chat_message(uuid,text,text,timestamptz)to authenticated;

create or replace function public.refresh_changed_chat_summary()returns trigger
language plpgsql security definer set search_path=pg_catalog,public as $$
begin
 if not exists(select 1 from public.admin_chat_messages x where x.thread_id=new.thread_id and(x.created_at,x.id)>(new.created_at,new.id))then
 update public.admin_chat_threads set last_message=case when new.deleted_at is not null then '[Message deleted]'else coalesce(nullif(left(new.body,200),''),case when new.order_id is not null then 'Order reference'else 'Attachment'end)end,updated_at=clock_timestamp()where id=new.thread_id;
 end if;
 return new;
end;$$;
revoke all on function public.refresh_changed_chat_summary()from public,anon,authenticated;
drop trigger if exists chat_changed_summary on public.admin_chat_messages;
create trigger chat_changed_summary after update on public.admin_chat_messages for each row execute function public.refresh_changed_chat_summary();
notify pgrst,'reload schema';
commit;
