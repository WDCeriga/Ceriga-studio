-- Messages redesign: conversation topic, linked order, assignee and "mark unread" for the
-- super admin inbox, plus a details panel. No new tables; columns are added to
-- admin_chat_threads. All three functions are super admin only.

alter table public.admin_chat_threads add column if not exists topic text;
alter table public.admin_chat_threads add column if not exists linked_order_id uuid references public.orders(id) on delete set null;
alter table public.admin_chat_threads add column if not exists assigned_to uuid references auth.users(id) on delete set null;
alter table public.admin_chat_threads add column if not exists assigned_at timestamptz;
do $$ begin
  if not exists(select 1 from pg_constraint where conname='admin_chat_threads_topic_len_chk') then
    alter table public.admin_chat_threads add constraint admin_chat_threads_topic_len_chk check (topic is null or char_length(topic) between 1 and 120);
  end if;
end $$;
create index if not exists admin_chat_threads_assigned_idx on public.admin_chat_threads(assigned_to, last_message_at desc) where assigned_to is not null;
create index if not exists admin_chat_threads_linked_order_idx on public.admin_chat_threads(linked_order_id) where linked_order_id is not null;

-- People a conversation can be assigned to: allowlisted super admins and active Ceriga team members.
create or replace function public.admin_chat_assignees()
returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public as $$
begin
  if not public.is_superadmin() then raise exception 'Super admin access required'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('user_id',x.id,'name',x.name,'kind',x.kind,'is_you',x.id=auth.uid()) order by (x.id=auth.uid()) desc,lower(x.name))
    from (
      select u.id,coalesce(nullif(btrim(p.full_name),''),split_part(u.email,'@',1)) name,'owner' kind
      from auth.users u join public.superadmin_emails s on lower(s.email)=lower(u.email)
      left join public.profiles p on p.id=u.id
      union
      select w.user_id,coalesce(nullif(btrim(p.full_name),''),split_part(p.email,'@',1),'Team member'),'member'
      from public.platform_workers w join public.profiles p on p.id=w.user_id
      where w.status='active'
        and not exists(select 1 from public.superadmin_emails s where lower(s.email)=lower(p.email))
    ) x),'[]'::jsonb);
end$$;
revoke all on function public.admin_chat_assignees() from public,anon;
grant execute on function public.admin_chat_assignees() to authenticated;

create or replace function public.admin_chat_inbox_details(p_thread uuid)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare t public.admin_chat_threads%rowtype; result jsonb;
begin
  if not public.is_superadmin() then raise exception 'Super admin access required'; end if;
  select * into t from public.admin_chat_threads where id=p_thread;
  if not found then raise exception 'Conversation not found'; end if;
  select jsonb_build_object(
    'thread_id',t.id,
    'channel',t.channel,
    'topic',t.topic,
    'contact',case when t.channel='alibaba' then jsonb_build_object('name',coalesce(t.external_peer_name,t.subject),'company',null,'email',null,'phone',null)
      else (select jsonb_build_object(
        'name',coalesce(nullif(btrim(m.contact_name),''),nullif(btrim(p.full_name),''),m.factory_name,p.email),
        'company',coalesce(nullif(btrim(m.factory_name),''),nullif(btrim(p.full_name),'')),
        'email',coalesce(nullif(btrim(m.contact_email),''),p.email),
        'phone',nullif(btrim(m.contact_phone),''))
        from public.profiles p left join public.manufacturer_profiles m on m.user_id=p.id where p.id=t.participant_user_id) end,
    'linked_order',(select jsonb_build_object('id',o.id,
        'title',coalesce(nullif(btrim(o.product_name),''),nullif(btrim(o.garment_type),''),'Order'),
        'status',coalesce(nullif(btrim(o.status_label),''),o.status),
        'phase',case when o.production_released_at is null then 'quotation' else 'production' end)
      from public.orders o where o.id=t.linked_order_id),
    'assignee',(select jsonb_build_object('user_id',u.id,'name',coalesce(nullif(btrim(p.full_name),''),split_part(u.email,'@',1)))
      from auth.users u left join public.profiles p on p.id=u.id where u.id=t.assigned_to),
    'assigned_at',t.assigned_at,
    'attachments',coalesce((select jsonb_agg(a.file order by a.created_at desc) from (
        select f.value||jsonb_build_object('created_at',msg.created_at) file,msg.created_at
        from public.admin_chat_messages msg cross join lateral jsonb_array_elements(case when jsonb_typeof(msg.attachments)='array' then msg.attachments else '[]'::jsonb end) f(value)
        where msg.thread_id=t.id and msg.deleted_at is null
        order by msg.created_at desc limit 20) a),'[]'::jsonb)
  ) into result;
  return result;
end$$;
revoke all on function public.admin_chat_inbox_details(uuid) from public,anon;
grant execute on function public.admin_chat_inbox_details(uuid) to authenticated;

create or replace function public.admin_chat_update_thread(p_thread uuid, p_action text, p_value text default null)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare t public.admin_chat_threads%rowtype; v text := nullif(btrim(coalesce(p_value,'')),''); target uuid;
begin
  if not public.is_superadmin() then raise exception 'Super admin access required'; end if;
  select * into t from public.admin_chat_threads where id=p_thread for update;
  if not found then raise exception 'Conversation not found'; end if;
  if p_action='mark_unread' then
    update public.admin_chat_threads set unread_admin=greatest(unread_admin,1) where id=p_thread;
  elsif p_action='topic' then
    if char_length(coalesce(v,'')) > 120 then raise exception 'Subject must be 120 characters or fewer'; end if;
    update public.admin_chat_threads set topic=v,updated_at=now() where id=p_thread;
  elsif p_action='link_order' then
    if v is null then
      update public.admin_chat_threads set linked_order_id=null,updated_at=now() where id=p_thread;
    else
      if v !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' or t.channel<>'ceriga' or not public.chat_order_allowed(p_thread,v::uuid) then
        raise exception 'Choose an order linked to this manufacturer';
      end if;
      update public.admin_chat_threads set linked_order_id=v::uuid,updated_at=now() where id=p_thread;
    end if;
  elsif p_action='assign' then
    if v is null then
      update public.admin_chat_threads set assigned_to=null,assigned_at=null,updated_at=now() where id=p_thread;
    else
      if v !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        or not exists(select 1 from jsonb_array_elements(public.admin_chat_assignees()) a where a->>'user_id'=v) then
        raise exception 'Choose an active Ceriga team member';
      end if;
      target := v::uuid;
      update public.admin_chat_threads set assigned_to=target,assigned_at=case when assigned_to is distinct from target then now() else assigned_at end,updated_at=now() where id=p_thread;
    end if;
  else
    raise exception 'Unknown conversation action';
  end if;
  return public.admin_chat_inbox_details(p_thread);
end$$;
revoke all on function public.admin_chat_update_thread(uuid,text,text) from public,anon;
grant execute on function public.admin_chat_update_thread(uuid,text,text) to authenticated;
