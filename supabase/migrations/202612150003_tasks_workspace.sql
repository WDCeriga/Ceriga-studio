-- Tasks redesign (Figma "redesigned pages" -> Tasks-v2): table, board, calendar, workload and the task side panel.
-- Adds a Blocked status with a reason, archiving, owners and dates on subtasks, replies, reactions, files and mentions on
-- updates, unread marks, saved views and who is online. Additive and repeatable: no existing record is changed.
-- Everything stays super admin only.
begin;

-- 1. Tables ---------------------------------------------------------------------------------------------
alter table public.admin_tasks add column if not exists blocked_reason text;
alter table public.admin_tasks add column if not exists archived_at timestamptz;
alter table public.admin_tasks add column if not exists archived_by uuid references auth.users(id) on delete set null;
alter table public.admin_tasks drop constraint if exists admin_tasks_status_check;
alter table public.admin_tasks add constraint admin_tasks_status_check check(status in('todo','in_progress','in_review','on_hold','blocked','done','cancelled'));
alter table public.admin_tasks drop constraint if exists admin_tasks_blocked_reason_check;
alter table public.admin_tasks add constraint admin_tasks_blocked_reason_check check(blocked_reason is null or length(btrim(blocked_reason)) between 1 and 200);
create index if not exists admin_tasks_active_idx on public.admin_tasks(due_on) where archived_at is null;

alter table public.admin_task_subtasks add column if not exists assignee_id uuid references auth.users(id) on delete set null;
alter table public.admin_task_subtasks add column if not exists due_on date;
alter table public.admin_task_comments add column if not exists parent_id uuid references public.admin_task_comments(id) on delete cascade;
create index if not exists admin_task_comments_parent_idx on public.admin_task_comments(parent_id) where parent_id is not null;
alter table public.admin_task_attachments add column if not exists comment_id uuid references public.admin_task_comments(id) on delete set null;
create index if not exists admin_task_attachments_comment_idx on public.admin_task_attachments(comment_id) where comment_id is not null;

create table if not exists public.admin_task_reactions(
  comment_id uuid not null references public.admin_task_comments(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  emoji text not null check(emoji in('👍','👀','✅','❤️','🎉')),
  created_at timestamptz not null default now(),
  primary key(comment_id,user_id,emoji)
);
create index if not exists admin_task_reactions_user_idx on public.admin_task_reactions(user_id);

-- When a person last opened a task, so the list can show which updates are new to them.
create table if not exists public.admin_task_reads(
  task_id uuid not null references public.admin_tasks(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  seen_at timestamptz not null default now(),
  primary key(task_id,user_id)
);
create index if not exists admin_task_reads_user_idx on public.admin_task_reads(user_id);

create table if not exists public.admin_task_views(
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check(length(btrim(name)) between 1 and 40),
  filters jsonb not null default '{}'::jsonb check(jsonb_typeof(filters)='object' and length(filters::text)<=2000),
  created_at timestamptz not null default now()
);
create unique index if not exists admin_task_views_name_idx on public.admin_task_views(user_id,lower(btrim(name)));

create table if not exists public.admin_task_presence(
  user_id uuid primary key references auth.users(id) on delete cascade,
  seen_at timestamptz not null default now()
);

-- The reason only means something while the task is blocked.
create or replace function public.admin_task_clear_blocked_reason()returns trigger language plpgsql set search_path=pg_catalog,public as $$
begin
  if new.status<>'blocked' then new.blocked_reason:=null; end if;
  return new;
end$$;
revoke all on function public.admin_task_clear_blocked_reason()from public,anon,authenticated;
drop trigger if exists admin_task_clear_blocked_reason on public.admin_tasks;
create trigger admin_task_clear_blocked_reason before insert or update on public.admin_tasks for each row execute function public.admin_task_clear_blocked_reason();

-- 2. Reads ----------------------------------------------------------------------------------------------
-- One read for every view of the page. Open tasks come first, so the 1,000 row limit only ever trims old finished work.
-- Also marks the signed-in person as online (the page reads this again every minute).
create or replace function public.admin_task_workspace()returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare actor uuid:=auth.uid();today date:=(now() at time zone 'utc')::date;
begin
  if actor is null or not coalesce(public.is_superadmin(),false) then raise exception 'Task access denied' using errcode='42501'; end if;
  insert into public.admin_task_presence(user_id,seen_at) values(actor,now()) on conflict(user_id) do update set seen_at=now();
  return (
    with active as materialized(select t.*,t.status not in('done','cancelled') as is_open from public.admin_tasks t where t.archived_at is null)
    select jsonb_build_object(
      'today',today,'me',actor,
      'counts',jsonb_build_object(
        'overdue',(select count(*) from active where is_open and due_on<today),
        'dueSoon',(select count(*) from active where is_open and due_on between today and today+6),
        'open',(select count(*) from active where is_open),
        'completed30',(select count(*) from active where status='done' and completed_at>=now()-interval '30 days'),
        'completed7',(select count(*) from active where status='done' and completed_at>=now()-interval '7 days')),
      'total',(select count(*) from active),
      'online',coalesce((select jsonb_agg(p.user_id order by p.user_id<>actor,p.seen_at desc) from public.admin_task_presence p
        where p.seen_at>now()-interval '3 minutes' and p.user_id in(select public.admin_task_member_ids())),'[]'::jsonb),
      'views',coalesce((select jsonb_agg(jsonb_build_object('id',v.id,'name',v.name,'filters',v.filters) order by v.created_at) from public.admin_task_views v where v.user_id=actor),'[]'::jsonb),
      'rows',coalesce((select jsonb_agg(r) from(
        select jsonb_build_object('id',t.id,'number',t.number,'reference',public.admin_task_reference(t.number),'title',t.title,'status',t.status,'priority',t.priority,
          'startOn',t.start_on,'dueOn',t.due_on,'completedAt',t.completed_at,'updatedAt',t.updated_at,'blockedReason',t.blocked_reason,'repeats',t.repeat_unit is not null,'repeatUnit',t.repeat_unit,'repeatEvery',t.repeat_every,
          'links',public.admin_task_links(saved),
          'waitingOn',coalesce((select jsonb_agg(public.admin_task_reference(p.number) order by p.number) from public.admin_task_dependencies d join public.admin_tasks p on p.id=d.depends_on_id where d.task_id=t.id and p.status not in('done','cancelled')),'[]'::jsonb),
          'assignees',coalesce((select jsonb_agg(jsonb_build_object('id',a.user_id,'name',public.admin_task_person(a.user_id)) order by a.created_at,a.user_id) from public.admin_task_assignees a where a.task_id=t.id),'[]'::jsonb),
          'subtasks',(select jsonb_build_object('done',count(*) filter(where s.done),'total',count(*)) from public.admin_task_subtasks s where s.task_id=t.id),
          'comments',(select count(*) from public.admin_task_comments c where c.task_id=t.id),
          'newComments',(select count(*) from public.admin_task_comments c where c.task_id=t.id and c.author_id is distinct from actor
            and c.created_at>coalesce((select seen_at from public.admin_task_reads r where r.task_id=t.id and r.user_id=actor),'-infinity'))) r
        from active t join public.admin_tasks saved on saved.id=t.id
        order by t.is_open desc,case when t.is_open then t.due_on end nulls last,t.completed_at desc nulls last,
          case t.priority when 'urgent' then 0 when 'high' then 1 when 'medium' then 2 else 3 end,t.number desc
        limit 1000)q),'[]'::jsonb))
  );
end$$;

create or replace function public.admin_task_detail(p_task uuid)returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare t public.admin_tasks;actor uuid:=auth.uid();
begin
  if not coalesce(public.is_superadmin(),false) then raise exception 'Task access denied' using errcode='42501'; end if;
  select * into t from public.admin_tasks where id=p_task;
  if t.id is null then raise exception 'Task not found' using errcode='P0002'; end if;
  return jsonb_build_object('id',t.id,'number',t.number,'reference',public.admin_task_reference(t.number),'title',t.title,'description',t.description,'status',t.status,'priority',t.priority,
    'startOn',t.start_on,'dueOn',t.due_on,'completedAt',t.completed_at,'revision',t.revision,'createdAt',t.created_at,'updatedAt',t.updated_at,
    'blockedReason',t.blocked_reason,'archivedAt',t.archived_at,
    'createdBy',public.admin_task_person(t.created_by),'links',public.admin_task_links(t),'blocked',public.admin_task_blocked(t.id),
    'repeatUnit',t.repeat_unit,'repeatEvery',t.repeat_every,'remindBeforeDays',t.remind_before_days,'remindOverdue',t.remind_overdue,
    'nextTask',(select jsonb_build_object('id',n.id,'reference',public.admin_task_reference(n.number)) from public.admin_tasks n where n.id=t.next_task_id),
    'assignees',coalesce((select jsonb_agg(jsonb_build_object('id',a.user_id,'name',public.admin_task_person(a.user_id)) order by a.created_at,a.user_id) from public.admin_task_assignees a where a.task_id=t.id),'[]'::jsonb),
    'subtasks',coalesce((select jsonb_agg(jsonb_build_object('id',s.id,'title',s.title,'done',s.done,'dueOn',s.due_on,
      'assignee',case when s.assignee_id is not null then jsonb_build_object('id',s.assignee_id,'name',public.admin_task_person(s.assignee_id)) end) order by s.position,s.created_at) from public.admin_task_subtasks s where s.task_id=t.id),'[]'::jsonb),
    'attachments',coalesce((select jsonb_agg(jsonb_build_object('id',f.id,'path',f.storage_path,'name',f.file_name,'mimeType',f.mime_type,'size',f.size_bytes,'uploadedBy',public.admin_task_person(f.uploaded_by),'createdAt',f.created_at,'commentId',f.comment_id) order by f.created_at) from public.admin_task_attachments f where f.task_id=t.id),'[]'::jsonb),
    'reminders',coalesce((select jsonb_agg(x) from(select jsonb_build_object('kind',r.kind,'dueOn',r.due_on,'status',r.status,'recipient',public.admin_task_person(r.user_id),'sentAt',r.sent_at,'error',r.error) x
      from public.admin_task_reminders r where r.task_id=t.id order by r.created_at desc limit 10)q),'[]'::jsonb),
    'comments',coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'author',public.admin_task_person(c.author_id),'authorId',c.author_id,'parentId',c.parent_id,'body',c.body,'createdAt',c.created_at,
      'reactions',coalesce((select jsonb_agg(jsonb_build_object('emoji',g.emoji,'names',g.names,'mine',g.mine) order by g.first_at) from(
        select r.emoji,jsonb_agg(public.admin_task_person(r.user_id) order by r.created_at) names,bool_or(r.user_id is not distinct from actor) mine,min(r.created_at) first_at
        from public.admin_task_reactions r where r.comment_id=c.id group by r.emoji)g),'[]'::jsonb)) order by c.created_at,c.id) from public.admin_task_comments c where c.task_id=t.id),'[]'::jsonb),
    'events',coalesce((select jsonb_agg(jsonb_build_object('id',e.id,'actor',public.admin_task_person(e.actor_id),'action',e.action,'detail',e.detail,'createdAt',e.created_at) order by e.created_at desc,e.id desc) from public.admin_task_events e where e.task_id=t.id),'[]'::jsonb),
    'dependsOn',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'reference',public.admin_task_reference(p.number),'title',p.title,'status',p.status) order by p.number) from public.admin_task_dependencies d join public.admin_tasks p on p.id=d.depends_on_id where d.task_id=t.id),'[]'::jsonb),
    'blocks',coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'reference',public.admin_task_reference(c.number),'title',c.title,'status',c.status) order by c.number) from public.admin_task_dependencies d join public.admin_tasks c on c.id=d.task_id where d.depends_on_id=t.id),'[]'::jsonb));
end$$;

-- 3. Changes --------------------------------------------------------------------------------------------
-- Change only the given fields of one or many tasks: inline editing, drag and drop and the bulk bar. All tasks change or none do.
create or replace function public.admin_task_update(p_tasks uuid[],p_changes jsonb)returns integer language plpgsql security definer set search_path=pg_catalog,public as $$
declare actor uuid:=auth.uid();old public.admin_tasks;t public.admin_tasks;ids uuid[];people uuid[];before_people uuid[];after_people uuid[];key text;
begin
  if actor is null or not coalesce(public.is_superadmin(),false) then raise exception 'Task access denied' using errcode='42501'; end if;
  select coalesce(array_agg(distinct x),'{}') into ids from unnest(p_tasks) x where x is not null;
  if cardinality(ids) not between 1 and 200 then raise exception 'Choose between 1 and 200 tasks' using errcode='22023'; end if;
  if p_changes is null or jsonb_typeof(p_changes)<>'object' or p_changes='{}'::jsonb then raise exception 'Invalid task' using errcode='22023'; end if;
  for key in select jsonb_object_keys(p_changes) loop
    if key not in('title','description','status','blockedReason','priority','startOn','dueOn','assignees','addAssignees','archived') then raise exception 'Invalid task' using errcode='22023'; end if;
  end loop;
  if p_changes?'status' and coalesce(p_changes->>'status','') not in('todo','in_progress','in_review','on_hold','blocked','done','cancelled') then raise exception 'Invalid status' using errcode='22023'; end if;
  if p_changes?'priority' and coalesce(p_changes->>'priority','') not in('low','medium','high','urgent') then raise exception 'Invalid task' using errcode='22023'; end if;
  if p_changes?'title' and length(btrim(coalesce(p_changes->>'title',''))) not between 1 and 200 then raise exception 'Enter a title for the task.' using errcode='22023'; end if;
  if p_changes?'archived' and jsonb_typeof(p_changes->'archived')<>'boolean' then raise exception 'Invalid task' using errcode='22023'; end if;
  if p_changes?'assignees' or p_changes?'addAssignees' then
    select coalesce(array_agg(distinct x::uuid),'{}') into people from jsonb_array_elements_text(coalesce(p_changes->'assignees',p_changes->'addAssignees')) x;
    if exists(select 1 from unnest(people) a where a not in(select public.admin_task_member_ids())) then raise exception 'Assignees must be Ceriga super admin team members' using errcode='22023'; end if;
  end if;
  if (select count(*) from public.admin_tasks where id=any(ids))<>cardinality(ids) then raise exception 'Task not found' using errcode='P0002'; end if;

  for old in select * from public.admin_tasks where id=any(ids) order by id for update loop
    t:=old;
    if p_changes?'title' then t.title:=btrim(p_changes->>'title'); end if;
    if p_changes?'description' then t.description:=coalesce(p_changes->>'description',''); end if;
    if p_changes?'status' then t.status:=p_changes->>'status'; end if;
    if p_changes?'blockedReason' then t.blocked_reason:=nullif(btrim(coalesce(p_changes->>'blockedReason','')),''); end if;
    if t.status<>'blocked' then t.blocked_reason:=null; end if;
    if p_changes?'priority' then t.priority:=p_changes->>'priority'; end if;
    if p_changes?'startOn' then t.start_on:=nullif(p_changes->>'startOn','')::date; end if;
    if p_changes?'dueOn' then t.due_on:=nullif(p_changes->>'dueOn','')::date; end if;
    if p_changes?'archived' then
      t.archived_at:=case when (p_changes->>'archived')::boolean then coalesce(old.archived_at,now()) end;
      t.archived_by:=case when (p_changes->>'archived')::boolean then coalesce(old.archived_by,actor) end;
    end if;
    if t.due_on<t.start_on then raise exception 'The deadline must be on or after the start date.' using errcode='22023'; end if;
    if t.due_on is null and t.repeat_unit is not null then raise exception 'Set a deadline for a repeating task' using errcode='22023'; end if;
    if t.due_on is null and(t.remind_before_days is not null or t.remind_overdue) then raise exception 'Set a deadline to send reminders' using errcode='22023'; end if;
    if t is distinct from old then
      update public.admin_tasks set title=t.title,description=t.description,status=t.status,blocked_reason=t.blocked_reason,priority=t.priority,start_on=t.start_on,due_on=t.due_on,
        archived_at=t.archived_at,archived_by=t.archived_by,completed_at=case when t.status='done' then coalesce(old.completed_at,now()) end,revision=old.revision+1,updated_at=now() where id=old.id;
      if old.status<>t.status then insert into public.admin_task_events(task_id,actor_id,action,detail) values(t.id,actor,'status_changed',jsonb_build_object('from',old.status,'to',t.status)); end if;
      if old.priority<>t.priority then insert into public.admin_task_events(task_id,actor_id,action,detail) values(t.id,actor,'priority_changed',jsonb_build_object('from',old.priority,'to',t.priority)); end if;
      if old.due_on is distinct from t.due_on then insert into public.admin_task_events(task_id,actor_id,action,detail) values(t.id,actor,'due_changed',jsonb_build_object('from',old.due_on,'to',t.due_on)); end if;
      if (old.archived_at is null)<>(t.archived_at is null) then insert into public.admin_task_events(task_id,actor_id,action) values(t.id,actor,case when t.archived_at is null then 'restored' else 'archived' end); end if;
      if old.title<>t.title or old.description<>t.description or old.start_on is distinct from t.start_on or(old.status=t.status and old.blocked_reason is distinct from t.blocked_reason) then
        insert into public.admin_task_events(task_id,actor_id,action) values(t.id,actor,'updated');
      end if;
    end if;
    if people is not null then
      select coalesce(array_agg(user_id order by user_id),'{}') into before_people from public.admin_task_assignees where task_id=old.id;
      if p_changes?'assignees' then delete from public.admin_task_assignees where task_id=old.id and not(user_id=any(people)); end if;
      insert into public.admin_task_assignees(task_id,user_id) select old.id,a from unnest(people) a on conflict do nothing;
      select coalesce(array_agg(user_id order by user_id),'{}') into after_people from public.admin_task_assignees where task_id=old.id;
      if before_people<>after_people then
        insert into public.admin_task_events(task_id,actor_id,action,detail) values(old.id,actor,case when cardinality(after_people)=0 then 'unassigned' else 'assigned' end,
          jsonb_build_object('names',(select jsonb_agg(public.admin_task_person(a)) from unnest(after_people) a)));
        -- An open edit form must notice that the owners changed under it.
        update public.admin_tasks set updated_at=now(),revision=revision+1 where id=old.id;
      end if;
    end if;
  end loop;

  -- After every task changed, so finishing a task together with the one it waits on works.
  if p_changes->>'status'='done' then
    if exists(select 1 from unnest(ids) x where public.admin_task_blocked(x)) then raise exception 'Complete the prerequisite tasks before marking this task done' using errcode='22023'; end if;
    perform public.admin_task_spawn_next(x,actor) from unnest(ids) x;
  end if;
  return cardinality(ids);
end$$;

-- Copies start as To do with the same owners, links, dates and checklist. Repeating and email reminders are not copied,
-- so a copy never starts a second series or sends mail by surprise.
create or replace function public.admin_task_duplicate(p_tasks uuid[],p_suffix text default '')returns integer language plpgsql security definer set search_path=pg_catalog,public as $$
declare actor uuid:=auth.uid();ids uuid[];t public.admin_tasks;copy_id uuid;suffix text:=left(coalesce(p_suffix,''),40);
begin
  if actor is null or not coalesce(public.is_superadmin(),false) then raise exception 'Task access denied' using errcode='42501'; end if;
  select coalesce(array_agg(distinct x),'{}') into ids from unnest(p_tasks) x where x is not null;
  if cardinality(ids) not between 1 and 200 then raise exception 'Choose between 1 and 200 tasks' using errcode='22023'; end if;
  if (select count(*) from public.admin_tasks where id=any(ids))<>cardinality(ids) then raise exception 'Task not found' using errcode='P0002'; end if;
  for t in select * from public.admin_tasks where id=any(ids) order by number loop
    insert into public.admin_tasks(title,description,priority,start_on,due_on,order_id,manufacturer_id,customer_id,created_by)
    values(left(t.title,200-length(suffix))||suffix,t.description,t.priority,t.start_on,t.due_on,t.order_id,t.manufacturer_id,t.customer_id,actor) returning id into copy_id;
    insert into public.admin_task_assignees(task_id,user_id) select copy_id,user_id from public.admin_task_assignees where task_id=t.id and user_id in(select public.admin_task_member_ids());
    insert into public.admin_task_subtasks(task_id,title,position,assignee_id,due_on) select copy_id,title,position,assignee_id,due_on from public.admin_task_subtasks where task_id=t.id;
    insert into public.admin_task_events(task_id,actor_id,action,detail) values(copy_id,actor,'created',jsonb_build_object('copyOf',public.admin_task_reference(t.number)));
  end loop;
  return cardinality(ids);
end$$;

-- A repeating task keeps the subtask owners and moves the subtask dates along with it.
create or replace function public.admin_task_spawn_next(p_task uuid,p_actor uuid)returns uuid language plpgsql security definer set search_path=pg_catalog,public as $$
declare t public.admin_tasks;nt public.admin_tasks;step interval;
begin
  select * into t from public.admin_tasks where id=p_task for update;
  if t.id is null or t.status<>'done' or t.repeat_unit is null or t.due_on is null or t.next_task_id is not null then return null; end if;
  step:=case t.repeat_unit when 'day' then make_interval(days=>t.repeat_every) when 'week' then make_interval(weeks=>t.repeat_every) else make_interval(months=>t.repeat_every) end;
  insert into public.admin_tasks(title,description,status,priority,start_on,due_on,order_id,manufacturer_id,customer_id,created_by,repeat_unit,repeat_every,remind_before_days,remind_overdue)
  values(t.title,t.description,'todo',t.priority,(t.start_on+step)::date,(t.due_on+step)::date,t.order_id,t.manufacturer_id,t.customer_id,p_actor,t.repeat_unit,t.repeat_every,t.remind_before_days,t.remind_overdue)
  returning * into nt;
  insert into public.admin_task_assignees(task_id,user_id) select nt.id,a.user_id from public.admin_task_assignees a where a.task_id=t.id;
  insert into public.admin_task_subtasks(task_id,title,position,assignee_id,due_on) select nt.id,s.title,s.position,s.assignee_id,(s.due_on+step)::date from public.admin_task_subtasks s where s.task_id=t.id;
  update public.admin_tasks set next_task_id=nt.id where id=t.id;
  insert into public.admin_task_events(task_id,actor_id,action,detail) values
    (nt.id,p_actor,'created',jsonb_build_object('repeatOf',public.admin_task_reference(t.number))),
    (t.id,p_actor,'repeated',jsonb_build_object('next',public.admin_task_reference(nt.number)));
  return nt.id;
end$$;
revoke all on function public.admin_task_spawn_next(uuid,uuid)from public,anon,authenticated;

-- Actions on one task. New: seen, react, update_subtask; replies, files and mentions on a comment.
create or replace function public.admin_task_action(p_task uuid,p_action text,p_payload jsonb default '{}'::jsonb)returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare actor uuid:=auth.uid();t public.admin_tasks;s public.admin_task_subtasks;f public.admin_task_attachments;object_size bigint;object_type text;comment uuid;parent uuid;person uuid;
begin
  if not coalesce(public.is_superadmin(),false) then raise exception 'Task access denied' using errcode='42501'; end if;
  select * into t from public.admin_tasks where id=p_task for update;
  if t.id is null then raise exception 'Task not found' using errcode='P0002'; end if;
  if p_action='seen' then
    insert into public.admin_task_reads(task_id,user_id,seen_at) values(t.id,actor,now()) on conflict(task_id,user_id) do update set seen_at=now();
    return public.admin_task_detail(t.id);
  elsif p_action='react' then
    if coalesce(p_payload->>'emoji','') not in('👍','👀','✅','❤️','🎉') then raise exception 'Invalid task action' using errcode='22023'; end if;
    select id into comment from public.admin_task_comments where id=(p_payload->>'id')::uuid and task_id=t.id;
    if comment is null then raise exception 'Update not found' using errcode='P0002'; end if;
    delete from public.admin_task_reactions where comment_id=comment and user_id=actor and emoji=p_payload->>'emoji';
    if not found then insert into public.admin_task_reactions(comment_id,user_id,emoji) values(comment,actor,p_payload->>'emoji'); end if;
    return public.admin_task_detail(t.id);
  elsif p_action='comment' then
    if length(btrim(coalesce(p_payload->>'body','')))=0 then raise exception 'Write a comment first' using errcode='22023'; end if;
    if nullif(p_payload->>'parentId','') is not null then
      -- Replies stay one level deep: answering a reply joins the same thread.
      select coalesce(parent_id,id) into parent from public.admin_task_comments where id=(p_payload->>'parentId')::uuid and task_id=t.id;
      if parent is null then raise exception 'Update not found' using errcode='P0002'; end if;
    end if;
    insert into public.admin_task_comments(task_id,author_id,body,parent_id) values(t.id,actor,btrim(p_payload->>'body'),parent) returning id into comment;
    update public.admin_task_attachments set comment_id=comment where task_id=t.id and uploaded_by=actor and comment_id is null
      and id in(select x::uuid from jsonb_array_elements_text(coalesce(p_payload->'files','[]'::jsonb)) x);
    for person in select distinct x::uuid from jsonb_array_elements_text(coalesce(p_payload->'mentions','[]'::jsonb)) x loop
      if person<>actor and person in(select public.admin_task_member_ids()) then
        insert into public.portal_notifications(audience,user_id,category,title,body,href)
        values('superadmin',person,'system','You were mentioned in a task',public.admin_task_reference(t.number)||' · '||t.title,'/superadmin/tasks/'||t.id::text);
      end if;
    end loop;
    insert into public.admin_task_reads(task_id,user_id,seen_at) values(t.id,actor,now()) on conflict(task_id,user_id) do update set seen_at=now();
  elsif p_action='add_subtask' then
    insert into public.admin_task_subtasks(task_id,title,position) values(t.id,btrim(coalesce(p_payload->>'title','')),(select coalesce(max(position)+1,0) from public.admin_task_subtasks where task_id=t.id));
    insert into public.admin_task_events(task_id,actor_id,action,detail) values(t.id,actor,'subtask_added',jsonb_build_object('title',btrim(p_payload->>'title')));
  elsif p_action='update_subtask' then
    if nullif(p_payload->>'assigneeId','') is not null and (p_payload->>'assigneeId')::uuid not in(select public.admin_task_member_ids()) then raise exception 'Assignees must be Ceriga super admin team members' using errcode='22023'; end if;
    update public.admin_task_subtasks set
      assignee_id=case when p_payload?'assigneeId' then nullif(p_payload->>'assigneeId','')::uuid else assignee_id end,
      due_on=case when p_payload?'dueOn' then nullif(p_payload->>'dueOn','')::date else due_on end
    where id=(p_payload->>'id')::uuid and task_id=t.id returning * into s;
    if s.id is null then raise exception 'Subtask not found' using errcode='P0002'; end if;
  elsif p_action='toggle_subtask' then
    update public.admin_task_subtasks set done=coalesce((p_payload->>'done')::boolean,not done),completed_at=case when coalesce((p_payload->>'done')::boolean,not done) then now() end
    where id=(p_payload->>'id')::uuid and task_id=t.id returning * into s;
    if s.id is null then raise exception 'Subtask not found' using errcode='P0002'; end if;
    insert into public.admin_task_events(task_id,actor_id,action,detail) values(t.id,actor,case when s.done then 'subtask_completed' else 'subtask_reopened' end,jsonb_build_object('title',s.title));
  elsif p_action='remove_subtask' then
    delete from public.admin_task_subtasks where id=(p_payload->>'id')::uuid and task_id=t.id returning * into s;
    if s.id is null then raise exception 'Subtask not found' using errcode='P0002'; end if;
    insert into public.admin_task_events(task_id,actor_id,action,detail) values(t.id,actor,'subtask_removed',jsonb_build_object('title',s.title));
  elsif p_action='add_attachment' then
    if coalesce(p_payload->>'path','') not like t.id::text||'/%' or position('..' in p_payload->>'path')>0 then raise exception 'Invalid attachment path' using errcode='22023'; end if;
    select coalesce((o.metadata->>'size')::bigint,0),coalesce(o.metadata->>'mimetype','application/octet-stream') into object_size,object_type
      from storage.objects o where o.bucket_id='task-attachments' and o.name=p_payload->>'path';
    if not found then raise exception 'Upload the file before attaching it' using errcode='22023'; end if;
    insert into public.admin_task_attachments(task_id,storage_path,file_name,mime_type,size_bytes,uploaded_by)
    values(t.id,p_payload->>'path',left(btrim(coalesce(nullif(p_payload->>'name',''),split_part(p_payload->>'path','/',2))),255),object_type,object_size,actor)
    on conflict(storage_path) do nothing;
    insert into public.admin_task_events(task_id,actor_id,action,detail) values(t.id,actor,'attachment_added',jsonb_build_object('title',left(coalesce(p_payload->>'name',''),255)));
  elsif p_action='remove_attachment' then
    delete from public.admin_task_attachments where id=(p_payload->>'id')::uuid and task_id=t.id returning * into f;
    if f.id is null then raise exception 'Attachment not found' using errcode='P0002'; end if;
    insert into public.admin_task_events(task_id,actor_id,action,detail) values(t.id,actor,'attachment_removed',jsonb_build_object('title',f.file_name));
  elsif p_action='set_status' then
    perform public.admin_task_update(array[t.id],jsonb_build_object('status',p_payload->>'status'));
  else
    raise exception 'Invalid task action' using errcode='22023';
  end if;
  update public.admin_tasks set updated_at=now() where id=t.id and p_action<>'set_status';
  return public.admin_task_detail(t.id);
end$$;

-- Saved views are personal. Saving under a name you already use replaces that view.
create or replace function public.admin_task_view_save(p_name text,p_filters jsonb)returns uuid language plpgsql security definer set search_path=pg_catalog,public as $$
declare actor uuid:=auth.uid();result uuid;
begin
  if actor is null or not coalesce(public.is_superadmin(),false) then raise exception 'Task access denied' using errcode='42501'; end if;
  if length(btrim(coalesce(p_name,''))) not between 1 and 40 then raise exception 'Name the view with 1 to 40 characters' using errcode='22023'; end if;
  if (select count(*) from public.admin_task_views where user_id=actor and lower(btrim(name))<>lower(btrim(p_name)))>=20 then raise exception 'You can keep up to 20 saved views' using errcode='22023'; end if;
  insert into public.admin_task_views(user_id,name,filters) values(actor,btrim(p_name),p_filters)
  on conflict(user_id,lower(btrim(name))) do update set name=excluded.name,filters=excluded.filters returning id into result;
  return result;
end$$;

create or replace function public.admin_task_view_delete(p_view uuid)returns uuid language plpgsql security definer set search_path=pg_catalog,public as $$
declare result uuid;
begin
  if not coalesce(public.is_superadmin(),false) then raise exception 'Task access denied' using errcode='42501'; end if;
  delete from public.admin_task_views where id=p_view and user_id=auth.uid() returning id into result;
  if result is null then raise exception 'Saved view not found' using errcode='P0002'; end if;
  return result;
end$$;

-- Archived tasks stop sending reminders.
create or replace function public.admin_task_queue_reminders()returns integer language plpgsql security definer set search_path=pg_catalog,public as $$
declare today date:=(now() at time zone 'utc')::date;added integer;
begin
  insert into public.admin_task_reminders(task_id,user_id,email,kind,due_on)
  select t.id,a.user_id,u.email,k.kind,t.due_on
  from public.admin_tasks t
  join public.admin_task_assignees a on a.task_id=t.id
  join auth.users u on u.id=a.user_id and u.email is not null
  cross join lateral(values('due_soon'),('overdue')) k(kind)
  where t.status not in('done','cancelled') and t.archived_at is null and t.due_on is not null and a.user_id in(select public.admin_task_member_ids())
    and ((k.kind='due_soon' and t.remind_before_days is not null and t.due_on-t.remind_before_days<=today and t.due_on>=today)
      or (k.kind='overdue' and t.remind_overdue and t.due_on<today))
  on conflict do nothing;
  get diagnostics added=row_count;
  return added;
end$$;
revoke all on function public.admin_task_queue_reminders()from public,anon,authenticated;
grant execute on function public.admin_task_queue_reminders()to service_role;

revoke all on function public.admin_task_workspace(),public.admin_task_detail(uuid),public.admin_task_update(uuid[],jsonb),public.admin_task_duplicate(uuid[],text),
  public.admin_task_action(uuid,text,jsonb),public.admin_task_view_save(text,jsonb),public.admin_task_view_delete(uuid) from public,anon;
grant execute on function public.admin_task_workspace(),public.admin_task_detail(uuid),public.admin_task_update(uuid[],jsonb),public.admin_task_duplicate(uuid[],text),
  public.admin_task_action(uuid,text,jsonb),public.admin_task_view_save(text,jsonb),public.admin_task_view_delete(uuid) to authenticated;

-- Row level security and the superadmin_full_access policy for the new tables.
select public.apply_superadmin_access();
revoke all on function public.apply_superadmin_access()from public,anon,authenticated;
revoke all on public.admin_task_reactions,public.admin_task_reads,public.admin_task_views,public.admin_task_presence from anon;

notify pgrst,'reload schema';
commit;
