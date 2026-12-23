-- Messages redesign (Figma "redesigned pages" → Messages · MF 01–03, SA 01–06).
-- Adds team chats (Ceriga team, factory team, Ceriga person ↔ factory person), announcements,
-- per-person read state, pinned messages, admin viewing with an audit log, and message settings.
-- Everything reuses admin_chat_threads / admin_chat_messages so attachments, edits, realtime and
-- order references keep working. Repeatable: every statement can run again safely.

-- ---------- Threads: new channels ----------
alter table public.admin_chat_threads drop constraint if exists admin_chat_threads_channel_check;
alter table public.admin_chat_threads add constraint admin_chat_threads_channel_check
  check (channel in ('ceriga','alibaba','team','announcement'));
alter table public.admin_chat_threads drop constraint if exists admin_chat_threads_participant_type_check;
alter table public.admin_chat_threads add constraint admin_chat_threads_participant_type_check
  check (participant_type in ('brand','manufacturer','alibaba','team','announcement'));
alter table public.admin_chat_threads drop constraint if exists admin_chat_threads_ceriga_participant_chk;
alter table public.admin_chat_threads add constraint admin_chat_threads_ceriga_participant_chk check (
  (channel='ceriga' and participant_user_id is not null and participant_type in ('brand','manufacturer'))
  or (channel='alibaba' and participant_type='alibaba')
  or (channel='team' and participant_type='team')
  or (channel='announcement' and participant_type='announcement'));

alter table public.admin_chat_threads
  add column if not exists team_scope text,
  add column if not exists is_group boolean not null default false,
  add column if not exists title text,
  add column if not exists factory_id uuid references auth.users(id) on delete cascade,
  add column if not exists created_by uuid references auth.users(id) on delete set null;
alter table public.admin_chat_threads drop constraint if exists admin_chat_threads_team_chk;
alter table public.admin_chat_threads add constraint admin_chat_threads_team_chk check (
  (channel<>'team' and team_scope is null)
  or (channel='team' and team_scope in ('ceriga','factory','cross') and (team_scope='ceriga') = (factory_id is null)));
alter table public.admin_chat_threads drop constraint if exists admin_chat_threads_title_len_chk;
alter table public.admin_chat_threads add constraint admin_chat_threads_title_len_chk
  check (title is null or char_length(title) between 1 and 80);
create unique index if not exists admin_chat_threads_one_announcement on public.admin_chat_threads ((true)) where channel='announcement';
create index if not exists admin_chat_threads_factory_idx on public.admin_chat_threads(factory_id) where factory_id is not null;

-- ---------- Messages: language, pins, announcement audience ----------
alter table public.admin_chat_messages
  add column if not exists lang text,
  add column if not exists pinned_at timestamptz,
  add column if not exists pinned_by uuid references auth.users(id) on delete set null,
  add column if not exists audience jsonb;
create index if not exists admin_chat_messages_pinned_idx on public.admin_chat_messages(thread_id) where pinned_at is not null;
create index if not exists admin_chat_messages_thread_time_idx on public.admin_chat_messages(thread_id, created_at desc);

-- ---------- New tables ----------
create table if not exists public.chat_members (
  thread_id uuid not null references public.admin_chat_threads(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  added_by uuid references auth.users(id) on delete set null,
  added_at timestamptz not null default now(),
  primary key (thread_id, user_id));
create index if not exists chat_members_user_idx on public.chat_members(user_id);

create table if not exists public.chat_user_state (
  thread_id uuid not null references public.admin_chat_threads(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  last_read_at timestamptz,
  starred boolean not null default false,
  archived boolean not null default false,
  muted boolean not null default false,
  marked_unread boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (thread_id, user_id));
create index if not exists chat_user_state_user_idx on public.chat_user_state(user_id);

create table if not exists public.chat_view_log (
  id uuid primary key default gen_random_uuid(),
  thread_id uuid not null references public.admin_chat_threads(id) on delete cascade,
  viewer_id uuid references auth.users(id) on delete set null,
  viewed_at timestamptz not null default now());
create index if not exists chat_view_log_thread_idx on public.chat_view_log(thread_id, viewed_at desc);

create table if not exists public.chat_settings (
  id smallint primary key default 1 check (id = 1),
  rules jsonb not null default '{"ceriga_factory":true,"ceriga_team":true,"factory_team":true,"cross":true}'::jsonb,
  superadmin_read_team boolean not null default true,
  factory_admin_read_team boolean not null default true,
  notice text check (notice is null or char_length(notice) between 1 and 500),
  auto_translate boolean not null default true,
  retention_years smallint not null default 3 check (retention_years in (1,3,7)),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null);
insert into public.chat_settings(id) values (1) on conflict (id) do nothing;

create table if not exists public.chat_quick_replies (
  id uuid primary key default gen_random_uuid(),
  body text not null check (char_length(btrim(body)) between 1 and 300),
  sort integer not null default 0,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now());

create table if not exists public.chat_away (
  user_id uuid primary key references auth.users(id) on delete cascade,
  starts_on date not null,
  ends_on date not null,
  cover_user_id uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now(),
  check (ends_on >= starts_on),
  check (cover_user_id is null or cover_user_id <> user_id));

-- ---------- Helpers ----------
create or replace function public.chat_setting_rule(p_rule text) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select (rules->>p_rule)::boolean from public.chat_settings where id=1), true)
$$;

create or replace function public.chat_ceriga_staff() returns setof uuid
language sql stable security definer set search_path = public as $$
  select u.id from auth.users u join public.superadmin_emails s on lower(s.email)=lower(u.email)
$$;

/** People of a factory who may use Messages. */
create or replace function public.chat_factory_people(p_factory uuid) returns setof uuid
language sql stable security definer set search_path = public as $$
  select m.user_id from public.manufacturer_team_members m
  where m.manufacturer_id=p_factory and m.removed_at is null
    and 'messages' = any(case when m.role='owner' then public.factory_role_permissions('owner')
                              else coalesce(m.permissions, public.factory_role_permissions(m.role)) end)
$$;

create or replace function public.chat_is_factory_admin(p_factory uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists(select 1 from public.manufacturer_team_members m
    where m.manufacturer_id=p_factory and m.user_id=auth.uid() and m.removed_at is null and m.role in ('owner','admin'))
$$;

create or replace function public.chat_person_name(p_user uuid) returns text
language sql stable security definer set search_path = public as $$
  select coalesce(
    (select nullif(btrim(m.member_name),'') from public.manufacturer_team_members m where m.user_id=p_user and m.removed_at is null order by m.joined_at limit 1),
    (select nullif(btrim(p.full_name),'') from public.profiles p where p.id=p_user),
    (select split_part(u.email,'@',1) from auth.users u where u.id=p_user),
    'Someone')
$$;

/** Read access. Superadmins keep full access (AGENTS.md); the app shows them only what the design lists. */
create or replace function public.can_access_chat(p_thread uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and exists(select 1 from public.admin_chat_threads t where t.id=p_thread and (
    public.is_superadmin()
    or (t.channel='ceriga' and t.recipient_user_id is null and t.participant_user_id in (select public.chat_factory_ids()))
    or (t.channel='announcement' and exists(select 1 from public.chat_factory_ids()))
    or (t.channel='team' and t.team_scope in ('factory','cross') and t.factory_id in (select public.chat_factory_ids()) and (
         exists(select 1 from public.chat_members m where m.thread_id=t.id and m.user_id=auth.uid())
         or (t.team_scope='factory' and public.chat_is_factory_admin(t.factory_id)
             and (select factory_admin_read_team from public.chat_settings where id=1))))))
$$;

/** Write access: members only for team chats, superadmins only for announcements. */
create or replace function public.can_post_chat(p_thread uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and exists(select 1 from public.admin_chat_threads t where t.id=p_thread and (
    (t.channel='alibaba' and public.is_superadmin())
    or (t.channel='announcement' and public.is_superadmin())
    or (t.channel='ceriga' and public.can_access_chat(t.id) and (public.is_superadmin() or public.chat_setting_rule('ceriga_factory')))
    or (t.channel='team'
        and exists(select 1 from public.chat_members m where m.thread_id=t.id and m.user_id=auth.uid())
        and public.chat_setting_rule(case t.team_scope when 'ceriga' then 'ceriga_team' when 'factory' then 'factory_team' else 'cross' end)
        and (case t.team_scope when 'ceriga' then public.is_superadmin()
                               when 'factory' then t.factory_id in (select public.chat_factory_ids())
                               else public.is_superadmin() or t.factory_id in (select public.chat_factory_ids()) end))))
$$;

create or replace function public.chat_audience_ok(p_audience jsonb) returns boolean
language sql stable security definer set search_path = public as $$
  select p_audience is null or public.is_superadmin()
    or exists(select 1 from public.chat_factory_ids() f
              where p_audience->'factory_ids' ? f::text)
$$;

revoke all on function public.chat_setting_rule(text), public.chat_ceriga_staff(), public.chat_factory_people(uuid),
  public.chat_is_factory_admin(uuid), public.chat_person_name(uuid), public.can_access_chat(uuid), public.can_post_chat(uuid),
  public.chat_audience_ok(jsonb) from public, anon;
grant execute on function public.can_access_chat(uuid), public.can_post_chat(uuid), public.chat_audience_ok(jsonb),
  public.chat_is_factory_admin(uuid) to authenticated;

-- ---------- Policies ----------
drop policy if exists admin_chat_messages_participant on public.admin_chat_messages;
create policy admin_chat_messages_participant on public.admin_chat_messages for select to authenticated
  using (public.can_access_chat(thread_id) and public.chat_audience_ok(audience));
drop policy if exists admin_chat_messages_reply on public.admin_chat_messages;
create policy admin_chat_messages_reply on public.admin_chat_messages for insert to authenticated
  with check (public.can_post_chat(thread_id) and sender_user_id=auth.uid()
    and sender=case when public.is_superadmin() then 'admin' else 'participant' end);

alter table public.chat_members enable row level security;
alter table public.chat_user_state enable row level security;
alter table public.chat_view_log enable row level security;
alter table public.chat_settings enable row level security;
alter table public.chat_quick_replies enable row level security;
alter table public.chat_away enable row level security;
drop policy if exists chat_members_read on public.chat_members;
create policy chat_members_read on public.chat_members for select to authenticated using (public.can_access_chat(thread_id));
drop policy if exists chat_user_state_own on public.chat_user_state;
create policy chat_user_state_own on public.chat_user_state for select to authenticated using (user_id=auth.uid());
drop policy if exists chat_view_log_read on public.chat_view_log;
create policy chat_view_log_read on public.chat_view_log for select to authenticated using (public.can_access_chat(thread_id));
drop policy if exists chat_settings_read on public.chat_settings;
create policy chat_settings_read on public.chat_settings for select to authenticated using (true);

-- ---------- Triggers ----------
create or replace function public.stamp_chat_sender() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null then
    if not public.can_post_chat(new.thread_id) or exists(select 1 from public.admin_chat_threads t
      where t.id=new.thread_id and t.channel='ceriga' and (t.recipient_user_id is not null or not exists(
        select 1 from public.manufacturer_profiles m where m.user_id=t.participant_user_id))) then
      raise exception 'Conversation access denied' using errcode='42501';
    end if;
    new.sender_user_id := auth.uid();
    new.sender := case when public.is_superadmin() then 'admin' else 'participant' end;
    new.lang := coalesce(nullif(btrim((select p.preferred_language from public.profiles p where p.id=auth.uid())),''), 'en');
    new.pinned_at := null; new.pinned_by := null;
    if (select channel from public.admin_chat_threads where id=new.thread_id) <> 'announcement' then new.audience := null; end if;
  end if;
  return new;
end $$;

create or replace function public.guard_chat_message_changes() returns trigger
language plpgsql security definer set search_path = pg_catalog, public as $$
declare t public.admin_chat_threads%rowtype; action text;
begin
  select * into t from public.admin_chat_threads where id=new.thread_id;
  if t.channel is null or t.channel not in ('ceriga','team','announcement') then return new; end if;
  if tg_op='INSERT' then
    if new.edited_at is not null or new.deleted_at is not null then raise exception 'Invalid message state'; end if;
    if new.order_id is not null then
      if t.channel<>'ceriga' or not public.chat_order_allowed(new.thread_id,new.order_id) then
        raise exception 'This order is not available in this conversation' using errcode='42501';
      end if;
      select case when production_released_at is null then 'quotation' else 'production' end into new.order_phase from public.orders where id=new.order_id;
    else new.order_phase := null; end if;
    return new;
  end if;
  -- Pinning is checked by chat_pin_message; nothing else may change with it.
  if (to_jsonb(new)-'pinned_at'-'pinned_by') = (to_jsonb(old)-'pinned_at'-'pinned_by') then return new; end if;
  if old.order_id is not null and new.order_id is null and not exists(select 1 from public.orders where id=old.order_id)
     and (to_jsonb(new)-'order_id')=(to_jsonb(old)-'order_id') then return new; end if;
  if auth.uid() is null then raise exception 'Sign in to change messages' using errcode='42501'; end if;
  if not public.can_access_chat(old.thread_id) or (not public.is_superadmin() and old.sender_user_id is distinct from auth.uid()) then
    raise exception 'You can only change your own messages' using errcode='42501';
  end if;
  if not public.is_superadmin() and (new.thread_id is distinct from old.thread_id or new.sender_user_id is distinct from old.sender_user_id
     or new.sender is distinct from old.sender or new.created_at is distinct from old.created_at or new.order_id is distinct from old.order_id
     or new.audience is distinct from old.audience or new.lang is distinct from old.lang
     or (new.attachments is distinct from old.attachments and new.deleted_at is null)) then
    raise exception 'Message metadata cannot be changed';
  end if;
  if old.deleted_at is not null and not public.is_superadmin() then raise exception 'This message has already been deleted'; end if;
  action := case when new.deleted_at is not null then 'delete' else 'edit' end;
  insert into public.admin_chat_message_revisions(message_id,actor_id,action,previous) values (old.id,auth.uid(),action,to_jsonb(old));
  if action='delete' then new.body:=''; new.attachments:='[]'; new.deleted_at:=clock_timestamp(); new.pinned_at:=null; new.pinned_by:=null;
  else new.edited_at:=clock_timestamp(); end if;
  return new;
end $$;

create or replace function public.change_chat_message(p_message uuid, p_action text, p_body text default null, p_expected timestamptz default null)
returns uuid language plpgsql security definer set search_path = pg_catalog, public as $$
declare m public.admin_chat_messages%rowtype;
begin
  select * into m from public.admin_chat_messages where id=p_message for update;
  if auth.uid() is null or m.id is null or not public.can_access_chat(m.thread_id) or m.sender_user_id is distinct from auth.uid()
     or not exists(select 1 from public.admin_chat_threads t where t.id=m.thread_id and t.channel in ('ceriga','team','announcement')) then
    raise exception 'You can only change your own messages' using errcode='42501';
  end if;
  if p_action is null or p_action not in ('edit','delete') then raise exception 'Invalid message action'; end if;
  if m.deleted_at is not null then if p_action='delete' then return m.id; else raise exception 'This message has already been deleted'; end if; end if;
  if p_expected is null or p_expected is distinct from coalesce(m.edited_at,m.created_at) then
    raise exception 'This message changed. Reload the conversation and try again.' using errcode='40001';
  end if;
  if p_action='edit' then
    if p_body is null or length(p_body)>20000 or (length(btrim(p_body))=0 and m.attachments='[]' and m.order_id is null) then
      raise exception 'Enter a message up to 20000 characters';
    end if;
    update public.admin_chat_messages set body=btrim(p_body) where id=m.id;
  else update public.admin_chat_messages set deleted_at=clock_timestamp() where id=m.id; end if;
  return m.id;
end $$;

-- ---------- Reading the inbox ----------
create or replace function public.chat_list() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public as $$
declare me uuid := auth.uid(); super boolean := public.is_superadmin(); factory uuid; result jsonb;
begin
  if me is null then raise exception 'Sign in to read messages' using errcode='42501'; end if;
  select id into factory from public.chat_factory_ids() id limit 1;
  if not super and factory is null then raise exception 'Messaging is not available for this account' using errcode='42501'; end if;
  with base as (
    select t.*, exists(select 1 from public.chat_members m where m.thread_id=t.id and m.user_id=me) member
    from public.admin_chat_threads t
    where (super and t.channel in ('ceriga','alibaba','announcement','team'))
       or (t.channel='announcement')
       or (t.channel='ceriga' and t.participant_user_id=factory)
       or (t.channel='team' and t.factory_id=factory)
  ), listed as (
    select b.*, case
      when b.channel='announcement' then 'announcements'
      when b.channel='alibaba' then case when super then 'alibaba' end
      when b.channel='ceriga' then case when b.recipient_user_id is not null or b.participant_type<>'manufacturer' then null
        when super then 'factories' when b.participant_user_id=factory then 'ceriga' end
      when b.team_scope='ceriga' then case when not super then null when b.member then 'ceriga_team'
        when not b.is_group and (select superadmin_read_team from public.chat_settings where id=1) then 'view' end
      when b.team_scope='cross' then case when not b.member then null when super then 'direct' when b.factory_id=factory then 'ceriga' end
      when b.team_scope='factory' then case when b.factory_id is distinct from factory then null when b.member then 'team'
        when not b.is_group and public.chat_is_factory_admin(b.factory_id) and (select factory_admin_read_team from public.chat_settings where id=1) then 'view' end
    end section from base b
  ), visible as (
    select l.*, s.last_read_at, coalesce(s.starred,false) starred, coalesce(s.archived,false) archived,
      coalesce(s.muted,false) muted, coalesce(s.marked_unread,false) marked_unread,
      (select x from public.admin_chat_messages x where x.thread_id=l.id and public.chat_audience_ok(x.audience)
         order by x.created_at desc, x.id desc limit 1) last
    from listed l left join public.chat_user_state s on s.thread_id=l.id and s.user_id=me
    where l.section is not null
  )
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', v.id, 'channel', v.channel, 'scope', v.team_scope, 'is_group', v.is_group, 'section', v.section,
      'title', case
        when v.channel='announcement' then null
        when v.channel='alibaba' then coalesce(v.external_peer_name, v.subject)
        when v.channel='ceriga' then (select coalesce(nullif(btrim(mp.factory_name),''), public.chat_person_name(v.participant_user_id)) from public.manufacturer_profiles mp where mp.user_id=v.participant_user_id)
        when v.is_group then v.title
        when v.section='view' then (select string_agg(public.chat_person_name(m.user_id), ' ↔ ' order by m.added_at) from public.chat_members m where m.thread_id=v.id)
        else (select public.chat_person_name(m.user_id) from public.chat_members m where m.thread_id=v.id and m.user_id<>me order by m.added_at limit 1) end,
      'other_id', case when v.channel='team' and not v.is_group and v.section<>'view'
        then (select m.user_id from public.chat_members m where m.thread_id=v.id and m.user_id<>me order by m.added_at limit 1) end,
      'factory_id', coalesce(v.factory_id, case when v.channel='ceriga' then v.participant_user_id end),
      'factory_name', (select nullif(btrim(mp.factory_name),'') from public.manufacturer_profiles mp where mp.user_id=coalesce(v.factory_id, case when v.channel='ceriga' then v.participant_user_id end)),
      'member_count', (select count(*) from public.chat_members m where m.thread_id=v.id),
      'last_message', case when (v.last).deleted_at is not null then '[Message deleted]'
        else coalesce(nullif(left((v.last).body,200),''), case when (v.last).id is null then null when (v.last).order_id is not null then 'Order reference' else 'Attachment' end) end,
      'last_message_at', coalesce((v.last).created_at, v.created_at),
      'last_sender', case when (v.last).sender_user_id is null then null when (v.last).sender_user_id=me then 'you' else public.chat_person_name((v.last).sender_user_id) end,
      'unread', greatest(case when v.marked_unread then 1 else 0 end, (select count(*) from public.admin_chat_messages x
          where x.thread_id=v.id and x.deleted_at is null and x.sender_user_id is distinct from me
            and (v.last_read_at is null or x.created_at > v.last_read_at) and public.chat_audience_ok(x.audience))),
      'starred', v.starred, 'archived', v.archived, 'muted', v.muted,
      'view_only', v.section='view' or (v.channel='announcement' and not super),
      'assigned_to', v.assigned_to, 'topic', v.topic, 'linked_order_id', v.linked_order_id
    ) order by coalesce((v.last).created_at, v.created_at) desc), '[]'::jsonb) into result
  from visible v;
  return jsonb_build_object('threads', result, 'factory_id', factory, 'is_superadmin', super,
    'is_factory_admin', factory is not null and public.chat_is_factory_admin(factory),
    'settings', (select jsonb_build_object('auto_translate', s.auto_translate, 'rules', s.rules, 'notice', s.notice,
       'superadmin_read_team', s.superadmin_read_team, 'factory_admin_read_team', s.factory_admin_read_team) from public.chat_settings s where s.id=1));
end $$;

/** Who is in a conversation, what the viewer can do there, and the side-panel facts. */
create or replace function public.chat_info(p_thread uuid) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public as $$
declare t public.admin_chat_threads%rowtype; me uuid := auth.uid(); super boolean := public.is_superadmin(); factory uuid;
  people jsonb; away public.chat_away%rowtype; handover jsonb;
begin
  if me is null or not public.can_access_chat(p_thread) then raise exception 'Conversation access denied' using errcode='42501'; end if;
  select * into t from public.admin_chat_threads where id=p_thread;
  factory := coalesce(t.factory_id, case when t.channel='ceriga' then t.participant_user_id end);
  if t.channel='team' then
    select coalesce(jsonb_agg(jsonb_build_object('id', m.user_id, 'name', public.chat_person_name(m.user_id),
        'group', case when m.user_id in (select public.chat_ceriga_staff()) then 'ceriga' else 'factory' end,
        'role', (select tm.role from public.manufacturer_team_members tm where tm.user_id=m.user_id and tm.manufacturer_id=t.factory_id and tm.removed_at is null limit 1),
        'lang', (select p.preferred_language from public.profiles p where p.id=m.user_id), 'is_you', m.user_id=me) order by m.added_at), '[]')
      into people from public.chat_members m where m.thread_id=t.id;
  elsif t.channel='ceriga' then
    select coalesce(jsonb_agg(x.person order by x.sort, x.person->>'name'), '[]') into people from (
      select distinct on (u.id) jsonb_build_object('id', u.id, 'name', public.chat_person_name(u.id), 'group', 'ceriga',
          'role', case when u.id=t.assigned_to then 'account_manager' else 'ceriga' end,
          'lang', (select p.preferred_language from public.profiles p where p.id=u.id), 'is_you', u.id=me) person,
        case when u.id=t.assigned_to then 0 else 1 end sort
      from public.chat_ceriga_staff() u(id)
      where u.id=t.assigned_to or exists(select 1 from public.admin_chat_messages x where x.thread_id=t.id and x.sender_user_id=u.id)
         or u.id=(select a.cover_user_id from public.chat_away a where a.user_id=t.assigned_to and current_date between a.starts_on and a.ends_on)
      union all
      select jsonb_build_object('id', f.id, 'name', public.chat_person_name(f.id), 'group', 'factory',
          'role', (select tm.role from public.manufacturer_team_members tm where tm.user_id=f.id and tm.manufacturer_id=factory and tm.removed_at is null limit 1),
          'lang', (select p.preferred_language from public.profiles p where p.id=f.id), 'is_you', f.id=me), 2
      from public.chat_factory_people(factory) f(id)) x;
  else people := '[]'::jsonb; end if;
  if t.channel='ceriga' and t.assigned_to is not null then
    select * into away from public.chat_away a where a.user_id=t.assigned_to and current_date <= a.ends_on and a.starts_on <= current_date + 14;
    if found then handover := jsonb_build_object('name', public.chat_person_name(away.user_id), 'starts_on', away.starts_on, 'ends_on', away.ends_on,
      'cover', case when away.cover_user_id is null then null else public.chat_person_name(away.cover_user_id) end); end if;
  end if;
  return jsonb_build_object(
    'can_post', public.can_post_chat(p_thread),
    'is_member', exists(select 1 from public.chat_members m where m.thread_id=t.id and m.user_id=me),
    'channel', t.channel, 'scope', t.team_scope, 'is_group', t.is_group, 'title', t.title, 'factory_id', factory,
    'factory_name', (select nullif(btrim(mp.factory_name),'') from public.manufacturer_profiles mp where mp.user_id=factory),
    'people', people, 'handover', handover,
    'authors', coalesce((select jsonb_object_agg(a.sender_user_id, public.chat_person_name(a.sender_user_id)) from (select distinct x.sender_user_id from public.admin_chat_messages x
       where x.thread_id=t.id and x.sender_user_id is not null and public.chat_audience_ok(x.audience)) a), '{}'),
    'reads', coalesce((select jsonb_agg(jsonb_build_object('id', s.user_id, 'name', public.chat_person_name(s.user_id), 'at', s.last_read_at))
       from public.chat_user_state s where s.thread_id=t.id and s.user_id<>me and s.last_read_at is not null
         and (t.channel in ('team','alibaba') or (t.channel='announcement' and super)
           or (t.channel='ceriga' and (s.user_id in (select public.chat_ceriga_staff()) or s.user_id in (select public.chat_factory_people(factory)))))), '[]'),
    'audit', case when t.channel='team' then coalesce((select jsonb_agg(jsonb_build_object('name', public.chat_person_name(l.viewer_id), 'at', l.viewed_at) order by l.viewed_at desc)
       from (select * from public.chat_view_log l where l.thread_id=t.id order by l.viewed_at desc limit 5) l), '[]') end,
    'notice', (select s.notice from public.chat_settings s where s.id=1),
    'admins_can_read', case when t.team_scope='ceriga' then (select superadmin_read_team from public.chat_settings where id=1)
                            when t.team_scope='factory' then (select factory_admin_read_team from public.chat_settings where id=1) else false end,
    'auto_translate', (select auto_translate from public.chat_settings where id=1));
end $$;

create or replace function public.chat_mark_read(p_thread uuid) returns void
language plpgsql security definer set search_path = pg_catalog, public as $$
begin
  if auth.uid() is null or not public.can_access_chat(p_thread) then raise exception 'Conversation access denied' using errcode='42501'; end if;
  insert into public.chat_user_state(thread_id, user_id, last_read_at) values (p_thread, auth.uid(), clock_timestamp())
  on conflict (thread_id, user_id) do update set last_read_at=excluded.last_read_at, marked_unread=false, updated_at=now();
  if public.is_superadmin() then update public.admin_chat_threads set unread_admin=0 where id=p_thread and unread_admin<>0; end if;
end $$;

/** Opening someone else's chat as an admin is logged (once per half hour), and members can see it. */
create or replace function public.chat_log_view(p_thread uuid) returns void
language plpgsql security definer set search_path = pg_catalog, public as $$
begin
  if auth.uid() is null or not public.can_access_chat(p_thread) then raise exception 'Conversation access denied' using errcode='42501'; end if;
  if exists(select 1 from public.admin_chat_threads t where t.id=p_thread and t.channel='team')
     and not exists(select 1 from public.chat_members m where m.thread_id=p_thread and m.user_id=auth.uid())
     and not exists(select 1 from public.chat_view_log l where l.thread_id=p_thread and l.viewer_id=auth.uid() and l.viewed_at > now() - interval '30 minutes') then
    insert into public.chat_view_log(thread_id, viewer_id) values (p_thread, auth.uid());
  end if;
end $$;

create or replace function public.chat_set_state(p_thread uuid, p_field text, p_value boolean) returns void
language plpgsql security definer set search_path = pg_catalog, public as $$
begin
  if auth.uid() is null or not public.can_access_chat(p_thread) then raise exception 'Conversation access denied' using errcode='42501'; end if;
  if p_field not in ('starred','archived','muted','marked_unread') or p_value is null then raise exception 'Invalid conversation setting'; end if;
  insert into public.chat_user_state(thread_id, user_id) values (p_thread, auth.uid()) on conflict do nothing;
  execute format('update public.chat_user_state set %I=$1, updated_at=now() where thread_id=$2 and user_id=$3', p_field) using p_value, p_thread, auth.uid();
end $$;

-- ---------- Starting chats ----------
/** People the current person may start a chat with. */
create or replace function public.chat_people() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public as $$
declare me uuid := auth.uid(); super boolean := public.is_superadmin(); factory uuid;
begin
  if me is null then raise exception 'Sign in to start a chat' using errcode='42501'; end if;
  select id into factory from public.chat_factory_ids() id limit 1;
  if super then
    return jsonb_build_object(
      'ceriga', case when public.chat_setting_rule('ceriga_team') then coalesce((select jsonb_agg(jsonb_build_object('id', u, 'name', public.chat_person_name(u)) order by public.chat_person_name(u))
          from public.chat_ceriga_staff() u where u<>me), '[]') else '[]' end,
      'factories', coalesce((select jsonb_agg(jsonb_build_object('id', mp.user_id, 'name', coalesce(nullif(btrim(mp.factory_name),''), public.chat_person_name(mp.user_id)), 'country', mp.country) order by mp.factory_name)
          from public.manufacturer_profiles mp), '[]'),
      'factory_people', case when public.chat_setting_rule('cross') then coalesce((select jsonb_agg(jsonb_build_object('id', p.uid, 'name', public.chat_person_name(p.uid), 'factory_id', mp.user_id,
            'factory_name', coalesce(nullif(btrim(mp.factory_name),''), public.chat_person_name(mp.user_id))) order by mp.factory_name, public.chat_person_name(p.uid))
          from public.manufacturer_profiles mp cross join lateral public.chat_factory_people(mp.user_id) p(uid)), '[]') else '[]' end);
  end if;
  if factory is null then raise exception 'Messaging is not available for this account' using errcode='42501'; end if;
  return jsonb_build_object(
    'team', case when public.chat_setting_rule('factory_team') then coalesce((select jsonb_agg(jsonb_build_object('id', p, 'name', public.chat_person_name(p)) order by public.chat_person_name(p))
        from public.chat_factory_people(factory) p where p<>me), '[]') else '[]' end,
    'ceriga', case when public.chat_setting_rule('cross') and public.chat_is_factory_admin(factory) then coalesce((select jsonb_agg(jsonb_build_object('id', u, 'name', public.chat_person_name(u)) order by public.chat_person_name(u))
        from public.chat_ceriga_staff() u), '[]') else '[]' end);
end $$;

create or replace function public.chat_start(p_members uuid[], p_title text default null, p_group boolean default false) returns uuid
language plpgsql security definer set search_path = pg_catalog, public as $$
declare me uuid := auth.uid(); super boolean := public.is_superadmin(); factory uuid; scope text; scope_factory uuid;
  others uuid[]; existing uuid; thread uuid; title text := nullif(btrim(coalesce(p_title,'')),''); person uuid;
begin
  if me is null then raise exception 'Sign in to start a chat' using errcode='42501'; end if;
  select array_agg(distinct x) into others from unnest(coalesce(p_members,'{}')) x where x is not null and x<>me;
  if others is null or array_length(others,1)=0 then raise exception 'Choose who to message'; end if;
  if not p_group and array_length(others,1)<>1 then raise exception 'A direct message is between two people'; end if;
  if p_group and (title is null or char_length(title)>80) then raise exception 'Give the group a name up to 80 characters'; end if;
  select id into factory from public.chat_factory_ids() id limit 1;
  if super then
    if others <@ array(select public.chat_ceriga_staff()) then scope := 'ceriga';
    elsif not p_group then
      select mp.user_id into scope_factory from public.manufacturer_profiles mp where others[1] in (select public.chat_factory_people(mp.user_id)) limit 1;
      if scope_factory is null then raise exception 'Choose someone at Ceriga or at a factory'; end if;
      scope := 'cross';
    else raise exception 'Ceriga groups can only include Ceriga staff'; end if;
  elsif factory is not null then
    if others <@ array(select public.chat_factory_people(factory)) then scope := 'factory'; scope_factory := factory;
    elsif not p_group and others[1] in (select public.chat_ceriga_staff()) then
      if not public.chat_is_factory_admin(factory) then raise exception 'Only factory admins can message Ceriga staff directly' using errcode='42501'; end if;
      scope := 'cross'; scope_factory := factory;
    else raise exception 'Choose people from your factory'; end if;
  else raise exception 'Messaging is not available for this account' using errcode='42501'; end if;
  if not public.chat_setting_rule(case scope when 'ceriga' then 'ceriga_team' when 'factory' then 'factory_team' else 'cross' end) then
    raise exception 'This kind of chat is turned off in Message settings' using errcode='42501';
  end if;
  if not p_group then
    perform pg_advisory_xact_lock(hashtextextended('chat-direct:'||least(me,others[1])::text||greatest(me,others[1])::text,0));
    select t.id into existing from public.admin_chat_threads t
    where t.channel='team' and not t.is_group and t.team_scope=scope
      and exists(select 1 from public.chat_members m where m.thread_id=t.id and m.user_id=me)
      and exists(select 1 from public.chat_members m where m.thread_id=t.id and m.user_id=others[1])
      and (select count(*) from public.chat_members m where m.thread_id=t.id)=2 limit 1;
    if existing is not null then return existing; end if;
  end if;
  insert into public.admin_chat_threads(channel, participant_type, subject, team_scope, is_group, title, factory_id, created_by)
  values ('team', 'team', coalesce(title, 'Direct message'), scope, p_group, case when p_group then title end, scope_factory, me) returning id into thread;
  insert into public.chat_members(thread_id, user_id, added_by) values (thread, me, me);
  foreach person in array others loop insert into public.chat_members(thread_id, user_id, added_by) values (thread, person, me); end loop;
  return thread;
end $$;

create or replace function public.chat_add_member(p_thread uuid, p_user uuid) returns void
language plpgsql security definer set search_path = pg_catalog, public as $$
declare t public.admin_chat_threads%rowtype;
begin
  select * into t from public.admin_chat_threads where id=p_thread;
  if not found or t.channel<>'team' or not t.is_group or not public.can_post_chat(p_thread) then
    raise exception 'Only members can add people to a group' using errcode='42501';
  end if;
  if (t.team_scope='ceriga' and p_user not in (select public.chat_ceriga_staff()))
     or (t.team_scope='factory' and p_user not in (select public.chat_factory_people(t.factory_id))) then
    raise exception 'This person cannot join this group';
  end if;
  insert into public.chat_members(thread_id, user_id, added_by) values (p_thread, p_user, auth.uid()) on conflict do nothing;
end $$;

create or replace function public.chat_pin_message(p_message uuid, p_pinned boolean) returns void
language plpgsql security definer set search_path = pg_catalog, public as $$
declare m public.admin_chat_messages%rowtype;
begin
  select * into m from public.admin_chat_messages where id=p_message;
  if not found or m.deleted_at is not null or not public.can_post_chat(m.thread_id) or not public.chat_audience_ok(m.audience) then
    raise exception 'You cannot pin messages in this chat' using errcode='42501';
  end if;
  update public.admin_chat_messages set pinned_at=case when p_pinned then clock_timestamp() end, pinned_by=case when p_pinned then auth.uid() end where id=p_message;
end $$;

-- ---------- Announcements ----------
create or replace function public.chat_announcement_thread() returns uuid
language plpgsql security definer set search_path = pg_catalog, public as $$
declare thread uuid;
begin
  if not public.is_superadmin() then raise exception 'Super admin access required' using errcode='42501'; end if;
  select id into thread from public.admin_chat_threads where channel='announcement';
  if thread is null then
    insert into public.admin_chat_threads(channel, participant_type, subject) values ('announcement','announcement','All factories')
    on conflict do nothing returning id into thread;
    if thread is null then select id into thread from public.admin_chat_threads where channel='announcement'; end if;
  end if;
  return thread;
end $$;

/** p_audience: {"type":"all"} | {"type":"country","country":"Portugal"} | {"type":"factories","ids":[...]} */
create or replace function public.chat_post_announcement(p_body text, p_attachments jsonb default '[]'::jsonb, p_audience jsonb default '{"type":"all"}'::jsonb)
returns uuid language plpgsql security definer set search_path = pg_catalog, public as $$
declare thread uuid := public.chat_announcement_thread(); kind text := coalesce(p_audience->>'type','all'); ids jsonb; id uuid;
begin
  if char_length(btrim(coalesce(p_body,'')))=0 and jsonb_array_length(coalesce(p_attachments,'[]'))=0 then raise exception 'Write an announcement'; end if;
  if char_length(coalesce(p_body,''))>20000 then raise exception 'Enter a message up to 20000 characters'; end if;
  if kind='all' then select jsonb_agg(user_id) into ids from public.manufacturer_profiles;
  elsif kind='country' then select jsonb_agg(user_id) into ids from public.manufacturer_profiles where lower(btrim(country))=lower(btrim(p_audience->>'country'));
  elsif kind='factories' then select jsonb_agg(mp.user_id) into ids from public.manufacturer_profiles mp where p_audience->'ids' ? mp.user_id::text;
  else raise exception 'Choose who should receive this announcement'; end if;
  if ids is null then raise exception 'No factories match this audience'; end if;
  insert into public.admin_chat_messages(thread_id, sender, sender_user_id, body, attachments, audience)
  values (thread, 'admin', auth.uid(), btrim(coalesce(p_body,'')), coalesce(p_attachments,'[]'),
    jsonb_build_object('type', kind, 'country', p_audience->>'country', 'factory_ids', ids)) returning admin_chat_messages.id into id;
  return id;
end $$;

/** Seen counts per announcement, and the factories that have not read the latest one. */
create or replace function public.chat_announcement_stats() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public as $$
declare thread uuid; result jsonb; latest public.admin_chat_messages%rowtype;
begin
  if not public.is_superadmin() then raise exception 'Super admin access required' using errcode='42501'; end if;
  select id into thread from public.admin_chat_threads where channel='announcement';
  if thread is null then return jsonb_build_object('messages','[]'::jsonb,'unread_factories','[]'::jsonb); end if;
  select * into latest from public.admin_chat_messages where thread_id=thread and deleted_at is null order by created_at desc limit 1;
  with msgs as (select m.id, m.created_at, m.audience from public.admin_chat_messages m where m.thread_id=thread and m.deleted_at is null),
  reach as (select m.id, f.value::uuid factory, p.uid person,
      exists(select 1 from public.chat_user_state s where s.thread_id=thread and s.user_id=p.uid and s.last_read_at>=m.created_at) seen
    from msgs m cross join lateral jsonb_array_elements_text(m.audience->'factory_ids') f(value)
    cross join lateral public.chat_factory_people(f.value::uuid) p(uid))
  select jsonb_build_object(
    'messages', coalesce((select jsonb_agg(jsonb_build_object('id', m.id,
        'people', (select count(*) from reach r where r.id=m.id), 'seen', (select count(*) from reach r where r.id=m.id and r.seen),
        'factories', jsonb_array_length(coalesce(m.audience->'factory_ids','[]')),
        'factories_seen', (select count(distinct r.factory) from reach r where r.id=m.id and r.seen))) from msgs m), '[]'),
    'unread_factories', coalesce((select jsonb_agg(jsonb_build_object('id', x.factory, 'name', coalesce(nullif(btrim(mp.factory_name),''), public.chat_person_name(x.factory)), 'seen', x.seen, 'people', x.people) order by x.seen, mp.factory_name)
        from (select r.factory, count(*) filter (where r.seen) seen, count(*) people from reach r where r.id=latest.id group by r.factory having count(*) filter (where r.seen) < count(*)) x
        join public.manufacturer_profiles mp on mp.user_id=x.factory), '[]'),
    'latest_id', latest.id, 'latest_at', latest.created_at) into result;
  return result;
end $$;

create or replace function public.chat_nudge_factories(p_factories uuid[]) returns integer
language plpgsql security definer set search_path = pg_catalog, public as $$
declare f uuid; sent integer := 0;
begin
  if not public.is_superadmin() then raise exception 'Super admin access required' using errcode='42501'; end if;
  foreach f in array coalesce(p_factories,'{}') loop
    if exists(select 1 from public.manufacturer_profiles where user_id=f) then
      perform public.notify_manufacturer(f, 'message', 'Please read the latest Ceriga announcement', 'Ceriga posted an announcement your team has not read yet.', '/manufacturer/messages?chat=announcements');
      sent := sent + 1;
    end if;
  end loop;
  return sent;
end $$;

-- ---------- History retention ----------
create or replace function public.chat_purge_history() returns integer
language plpgsql security definer set search_path = pg_catalog, public as $$
declare years integer := coalesce((select retention_years from public.chat_settings where id=1), 3); removed integer;
begin
  delete from public.admin_chat_messages m using public.admin_chat_threads t
  where t.id=m.thread_id and t.channel in ('ceriga','team','announcement') and m.created_at < now() - make_interval(years => years);
  get diagnostics removed = row_count;
  return removed;
end $$;

revoke all on function public.chat_list(), public.chat_info(uuid), public.chat_mark_read(uuid),
  public.chat_log_view(uuid), public.chat_set_state(uuid, text, boolean), public.chat_people(), public.chat_start(uuid[], text, boolean),
  public.chat_add_member(uuid, uuid), public.chat_pin_message(uuid, boolean), public.chat_announcement_thread(),
  public.chat_post_announcement(text, jsonb, jsonb), public.chat_announcement_stats(), public.chat_nudge_factories(uuid[]),
  public.chat_purge_history() from public, anon;
grant execute on function public.chat_list(), public.chat_info(uuid), public.chat_mark_read(uuid), public.chat_log_view(uuid),
  public.chat_set_state(uuid, text, boolean), public.chat_people(), public.chat_start(uuid[], text, boolean), public.chat_add_member(uuid, uuid),
  public.chat_pin_message(uuid, boolean), public.chat_announcement_thread(), public.chat_post_announcement(text, jsonb, jsonb),
  public.chat_announcement_stats(), public.chat_nudge_factories(uuid[]) to authenticated;

-- Scheduling under the same name replaces the earlier job.
select cron.schedule('ceriga-chat-retention', '17 3 * * *', 'select public.chat_purge_history();');

do $pub$ begin
  if exists(select 1 from pg_publication where pubname='supabase_realtime')
     and not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and tablename='chat_user_state') then
    alter publication supabase_realtime add table public.chat_user_state;
  end if;
end $pub$;

select public.apply_superadmin_access();
