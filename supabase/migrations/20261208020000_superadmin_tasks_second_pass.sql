-- Superadmin tasks, second pass: file attachments, repeating tasks and email reminders.
-- * Attachments live in the private "task-attachments" bucket; only allowlisted super admins can read, add or remove them.
-- * A repeating task creates its next occurrence (dates shifted, assignees and checklist copied, ticks cleared) when it is
--   marked done.
-- * Reminders are queued hourly by pg_cron (admin_task_reminders_dispatch) and delivered by the "task-reminders" Edge
--   Function, which proves itself with a secret kept in Supabase Vault. One email per assignee, task, kind and deadline.
--   For another project, update platform_settings.task_reminders_endpoint to that project's function URL.
-- Additive and repeatable; existing tasks are unchanged (no repeat, no reminders).
begin;

alter table public.admin_tasks add column if not exists repeat_unit text;
alter table public.admin_tasks add column if not exists repeat_every integer not null default 1;
alter table public.admin_tasks add column if not exists next_task_id uuid references public.admin_tasks(id) on delete set null;
alter table public.admin_tasks add column if not exists remind_before_days integer;
alter table public.admin_tasks add column if not exists remind_overdue boolean not null default false;
alter table public.admin_tasks drop constraint if exists admin_tasks_repeat_check;
alter table public.admin_tasks add constraint admin_tasks_repeat_check check((repeat_unit is null or repeat_unit in('day','week','month')) and repeat_every between 1 and 365);
alter table public.admin_tasks drop constraint if exists admin_tasks_reminder_check;
alter table public.admin_tasks add constraint admin_tasks_reminder_check check(remind_before_days is null or remind_before_days between 0 and 30);
create unique index if not exists admin_tasks_next_idx on public.admin_tasks(next_task_id) where next_task_id is not null;

create table if not exists public.admin_task_attachments(
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.admin_tasks(id) on delete cascade,
  storage_path text not null unique,
  file_name text not null check(length(btrim(file_name)) between 1 and 255),
  mime_type text not null default 'application/octet-stream',
  size_bytes bigint not null default 0 check(size_bytes between 0 and 10485760),
  uploaded_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists admin_task_attachments_task_idx on public.admin_task_attachments(task_id,created_at);

create table if not exists public.admin_task_reminders(
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.admin_tasks(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  email text not null,
  kind text not null check(kind in('due_soon','overdue')),
  due_on date not null,
  status text not null default 'pending' check(status in('pending','sending','sent','failed')),
  attempts integer not null default 0,
  error text,
  sent_at timestamptz,
  created_at timestamptz not null default now(),
  unique(task_id,user_id,kind,due_on)
);
create index if not exists admin_task_reminders_status_idx on public.admin_task_reminders(status,created_at);

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('task-attachments','task-attachments',false,10485760,array['image/jpeg','image/png','image/webp','image/gif','application/pdf','text/plain','text/csv',
  'application/zip','application/msword','application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'])
on conflict(id) do update set public=false,file_size_limit=excluded.file_size_limit,allowed_mime_types=excluded.allowed_mime_types;
drop policy if exists task_attachments_superadmin on storage.objects;
create policy task_attachments_superadmin on storage.objects for all to authenticated
  using(bucket_id='task-attachments' and public.is_superadmin()) with check(bucket_id='task-attachments' and public.is_superadmin());

insert into public.platform_settings(key,value) values('task_reminders_endpoint',to_jsonb('https://yzpahvwywvalegsztnif.supabase.co/functions/v1/task-reminders'::text))
on conflict(key) do nothing;

-- Shared secret between pg_cron and the Edge Function, kept in Vault (created once; never stored in code).
do $vault$
begin
  if to_regclass('vault.secrets') is not null and to_regproc('vault.create_secret') is not null then
    if not exists(select 1 from vault.secrets where name='task_reminders_secret') then
      perform vault.create_secret(replace(gen_random_uuid()::text||gen_random_uuid()::text,'-',''),'task_reminders_secret','Authorises pg_cron to trigger the task-reminders Edge Function');
    end if;
  end if;
end$vault$;

create or replace function public.admin_task_reminder_secret_ok(p_secret text)returns boolean language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare expected text;
begin
  if to_regclass('vault.decrypted_secrets') is null then return false; end if;
  execute 'select decrypted_secret from vault.decrypted_secrets where name=$1 limit 1' into expected using 'task_reminders_secret';
  return expected is not null and p_secret is not null and length(p_secret)>=32 and p_secret=expected;
end$$;
revoke all on function public.admin_task_reminder_secret_ok(text)from public,anon,authenticated;

-- Create the next occurrence of a completed repeating task (once).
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
  insert into public.admin_task_subtasks(task_id,title,position) select nt.id,s.title,s.position from public.admin_task_subtasks s where s.task_id=t.id;
  update public.admin_tasks set next_task_id=nt.id where id=t.id;
  insert into public.admin_task_events(task_id,actor_id,action,detail) values
    (nt.id,p_actor,'created',jsonb_build_object('repeatOf',public.admin_task_reference(t.number))),
    (t.id,p_actor,'repeated',jsonb_build_object('next',public.admin_task_reference(nt.number)));
  return nt.id;
end$$;
revoke all on function public.admin_task_spawn_next(uuid,uuid)from public,anon,authenticated;

create or replace function public.admin_task_detail(p_task uuid)returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare t public.admin_tasks;
begin
  if not coalesce(public.is_superadmin(),false) then raise exception 'Task access denied' using errcode='42501'; end if;
  select * into t from public.admin_tasks where id=p_task;
  if t.id is null then raise exception 'Task not found' using errcode='P0002'; end if;
  return jsonb_build_object('id',t.id,'number',t.number,'reference',public.admin_task_reference(t.number),'title',t.title,'description',t.description,'status',t.status,'priority',t.priority,
    'startOn',t.start_on,'dueOn',t.due_on,'completedAt',t.completed_at,'revision',t.revision,'createdAt',t.created_at,'updatedAt',t.updated_at,
    'createdBy',public.admin_task_person(t.created_by),'links',public.admin_task_links(t),'blocked',public.admin_task_blocked(t.id),
    'repeatUnit',t.repeat_unit,'repeatEvery',t.repeat_every,'remindBeforeDays',t.remind_before_days,'remindOverdue',t.remind_overdue,
    'nextTask',(select jsonb_build_object('id',n.id,'reference',public.admin_task_reference(n.number)) from public.admin_tasks n where n.id=t.next_task_id),
    'assignees',coalesce((select jsonb_agg(jsonb_build_object('id',a.user_id,'name',public.admin_task_person(a.user_id)) order by a.created_at) from public.admin_task_assignees a where a.task_id=t.id),'[]'::jsonb),
    'subtasks',coalesce((select jsonb_agg(jsonb_build_object('id',s.id,'title',s.title,'done',s.done) order by s.position,s.created_at) from public.admin_task_subtasks s where s.task_id=t.id),'[]'::jsonb),
    'attachments',coalesce((select jsonb_agg(jsonb_build_object('id',f.id,'path',f.storage_path,'name',f.file_name,'mimeType',f.mime_type,'size',f.size_bytes,'uploadedBy',public.admin_task_person(f.uploaded_by),'createdAt',f.created_at) order by f.created_at) from public.admin_task_attachments f where f.task_id=t.id),'[]'::jsonb),
    'reminders',coalesce((select jsonb_agg(x) from(select jsonb_build_object('kind',r.kind,'dueOn',r.due_on,'status',r.status,'recipient',public.admin_task_person(r.user_id),'sentAt',r.sent_at,'error',r.error) x
      from public.admin_task_reminders r where r.task_id=t.id order by r.created_at desc limit 10)q),'[]'::jsonb),
    'comments',coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'author',public.admin_task_person(c.author_id),'body',c.body,'createdAt',c.created_at) order by c.created_at) from public.admin_task_comments c where c.task_id=t.id),'[]'::jsonb),
    'events',coalesce((select jsonb_agg(jsonb_build_object('id',e.id,'actor',public.admin_task_person(e.actor_id),'action',e.action,'detail',e.detail,'createdAt',e.created_at) order by e.created_at desc,e.id desc) from public.admin_task_events e where e.task_id=t.id),'[]'::jsonb),
    'dependsOn',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'reference',public.admin_task_reference(p.number),'title',p.title,'status',p.status) order by p.number) from public.admin_task_dependencies d join public.admin_tasks p on p.id=d.depends_on_id where d.task_id=t.id),'[]'::jsonb),
    'blocks',coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'reference',public.admin_task_reference(c.number),'title',c.title,'status',c.status) order by c.number) from public.admin_task_dependencies d join public.admin_tasks c on c.id=d.task_id where d.depends_on_id=t.id),'[]'::jsonb));
end$$;

-- Same contract as before, plus repeatUnit / repeatEvery / remindBeforeDays / remindOverdue.
create or replace function public.admin_task_save(p_task uuid,p_revision integer,p_fields jsonb)returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare actor uuid:=auth.uid();t public.admin_tasks;old public.admin_tasks;item jsonb;position_value integer:=0;
  assignees uuid[];prerequisites uuid[];next_status text;old_assignees uuid[];repeat_value text;repeat_count integer;remind_days integer;remind_late boolean;
begin
  if not coalesce(public.is_superadmin(),false) then raise exception 'Task access denied' using errcode='42501'; end if;
  if p_fields is null or jsonb_typeof(p_fields)<>'object' then raise exception 'Invalid task' using errcode='22023'; end if;
  select coalesce(array_agg(distinct x::uuid),'{}') into assignees from jsonb_array_elements_text(coalesce(p_fields->'assignees','[]'::jsonb)) x;
  select coalesce(array_agg(distinct x::uuid),'{}') into prerequisites from jsonb_array_elements_text(coalesce(p_fields->'dependsOn','[]'::jsonb)) x;
  if exists(select 1 from unnest(assignees) a where a not in(select public.admin_task_member_ids())) then raise exception 'Assignees must be Ceriga super admin team members' using errcode='22023'; end if;
  if nullif(p_fields->>'orderId','') is not null and not exists(select 1 from public.orders where id=(p_fields->>'orderId')::uuid) then raise exception 'Linked order not found' using errcode='22023'; end if;
  if nullif(p_fields->>'manufacturerId','') is not null and not exists(select 1 from public.manufacturer_profiles where user_id=(p_fields->>'manufacturerId')::uuid) then raise exception 'Linked manufacturer not found' using errcode='22023'; end if;
  if nullif(p_fields->>'customerId','') is not null and not exists(select 1 from public.profiles where id=(p_fields->>'customerId')::uuid) then raise exception 'Linked customer not found' using errcode='22023'; end if;
  next_status:=coalesce(nullif(p_fields->>'status',''),'todo');
  repeat_value:=nullif(p_fields->>'repeatUnit','');
  repeat_count:=coalesce(nullif(p_fields->>'repeatEvery','')::integer,1);
  remind_days:=nullif(p_fields->>'remindBeforeDays','')::integer;
  remind_late:=coalesce((p_fields->>'remindOverdue')::boolean,false);
  if repeat_value is not null and nullif(p_fields->>'dueOn','') is null then raise exception 'Set a deadline for a repeating task' using errcode='22023'; end if;
  if (remind_days is not null or remind_late) and nullif(p_fields->>'dueOn','') is null then raise exception 'Set a deadline to send reminders' using errcode='22023'; end if;

  if p_task is null then
    insert into public.admin_tasks(title,description,status,priority,start_on,due_on,order_id,manufacturer_id,customer_id,created_by,completed_at,repeat_unit,repeat_every,remind_before_days,remind_overdue)
    values(btrim(p_fields->>'title'),coalesce(p_fields->>'description',''),next_status,coalesce(nullif(p_fields->>'priority',''),'medium'),
      nullif(p_fields->>'startOn','')::date,nullif(p_fields->>'dueOn','')::date,nullif(p_fields->>'orderId','')::uuid,nullif(p_fields->>'manufacturerId','')::uuid,
      nullif(p_fields->>'customerId','')::uuid,actor,case when next_status='done' then now() end,repeat_value,repeat_count,remind_days,remind_late)
    returning * into t;
    insert into public.admin_task_events(task_id,actor_id,action) values(t.id,actor,'created');
    for item in select * from jsonb_array_elements(coalesce(p_fields->'subtasks','[]'::jsonb)) loop
      if length(btrim(item#>>'{}'))>0 then insert into public.admin_task_subtasks(task_id,title,position) values(t.id,btrim(item#>>'{}'),position_value); position_value:=position_value+1; end if;
    end loop;
  else
    select * into old from public.admin_tasks where id=p_task for update;
    if old.id is null then raise exception 'Task not found' using errcode='P0002'; end if;
    if p_revision is distinct from old.revision then raise exception 'This task was changed by someone else. Reload it and try again.' using errcode='40001'; end if;
    update public.admin_tasks set title=btrim(p_fields->>'title'),description=coalesce(p_fields->>'description',''),status=next_status,
      priority=coalesce(nullif(p_fields->>'priority',''),'medium'),start_on=nullif(p_fields->>'startOn','')::date,due_on=nullif(p_fields->>'dueOn','')::date,
      order_id=nullif(p_fields->>'orderId','')::uuid,manufacturer_id=nullif(p_fields->>'manufacturerId','')::uuid,customer_id=nullif(p_fields->>'customerId','')::uuid,
      completed_at=case when next_status='done' then coalesce(old.completed_at,now()) end,revision=old.revision+1,updated_at=now(),
      repeat_unit=repeat_value,repeat_every=repeat_count,remind_before_days=remind_days,remind_overdue=remind_late
    where id=p_task returning * into t;
    if old.status<>t.status then insert into public.admin_task_events(task_id,actor_id,action,detail) values(t.id,actor,'status_changed',jsonb_build_object('from',old.status,'to',t.status)); end if;
    if old.title<>t.title or old.description<>t.description or old.priority<>t.priority or old.start_on is distinct from t.start_on or old.due_on is distinct from t.due_on
       or old.order_id is distinct from t.order_id or old.manufacturer_id is distinct from t.manufacturer_id or old.customer_id is distinct from t.customer_id
       or old.repeat_unit is distinct from t.repeat_unit or old.repeat_every<>t.repeat_every or old.remind_before_days is distinct from t.remind_before_days or old.remind_overdue<>t.remind_overdue then
      insert into public.admin_task_events(task_id,actor_id,action) values(t.id,actor,'updated');
    end if;
  end if;

  select coalesce(array_agg(user_id order by user_id),'{}') into old_assignees from public.admin_task_assignees where task_id=t.id;
  delete from public.admin_task_assignees where task_id=t.id and not(user_id=any(assignees));
  insert into public.admin_task_assignees(task_id,user_id) select t.id,a from unnest(assignees) a on conflict do nothing;
  if old_assignees is distinct from (select coalesce(array_agg(a order by a),'{}') from unnest(assignees) a) and cardinality(assignees)>0 then
    insert into public.admin_task_events(task_id,actor_id,action,detail) values(t.id,actor,'assigned',jsonb_build_object('names',(select jsonb_agg(public.admin_task_person(a)) from unnest(assignees) a)));
  end if;

  if t.id=any(prerequisites) then raise exception 'A task cannot wait on itself' using errcode='22023'; end if;
  if exists(select 1 from unnest(prerequisites) p where not exists(select 1 from public.admin_tasks where id=p)) then raise exception 'Prerequisite task not found' using errcode='22023'; end if;
  if exists(with recursive chain(id) as(select unnest(prerequisites) union select d.depends_on_id from public.admin_task_dependencies d join chain c on d.task_id=c.id where d.task_id<>t.id) select 1 from chain where id=t.id) then
    raise exception 'These prerequisites would create a circular dependency' using errcode='22023';
  end if;
  delete from public.admin_task_dependencies where task_id=t.id and not(depends_on_id=any(prerequisites));
  insert into public.admin_task_dependencies(task_id,depends_on_id) select t.id,p from unnest(prerequisites) p on conflict do nothing;
  if t.status='done' and public.admin_task_blocked(t.id) then raise exception 'Complete the prerequisite tasks before marking this task done' using errcode='22023'; end if;
  perform public.admin_task_spawn_next(t.id,actor);

  return jsonb_build_object('id',t.id,'revision',(select revision from public.admin_tasks where id=t.id),'reference',public.admin_task_reference(t.number));
end$$;

-- Quick actions, plus add_attachment / remove_attachment.
create or replace function public.admin_task_action(p_task uuid,p_action text,p_payload jsonb default '{}'::jsonb)returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare actor uuid:=auth.uid();t public.admin_tasks;s public.admin_task_subtasks;f public.admin_task_attachments;next_status text;object_size bigint;object_type text;
begin
  if not coalesce(public.is_superadmin(),false) then raise exception 'Task access denied' using errcode='42501'; end if;
  select * into t from public.admin_tasks where id=p_task for update;
  if t.id is null then raise exception 'Task not found' using errcode='P0002'; end if;
  if p_action='comment' then
    if length(btrim(coalesce(p_payload->>'body','')))=0 then raise exception 'Write a comment first' using errcode='22023'; end if;
    insert into public.admin_task_comments(task_id,author_id,body) values(t.id,actor,btrim(p_payload->>'body'));
  elsif p_action='add_subtask' then
    insert into public.admin_task_subtasks(task_id,title,position) values(t.id,btrim(coalesce(p_payload->>'title','')),(select coalesce(max(position)+1,0) from public.admin_task_subtasks where task_id=t.id));
    insert into public.admin_task_events(task_id,actor_id,action,detail) values(t.id,actor,'subtask_added',jsonb_build_object('title',btrim(p_payload->>'title')));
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
    next_status:=p_payload->>'status';
    if next_status is null or next_status not in('todo','in_progress','in_review','on_hold','done','cancelled') then raise exception 'Invalid status' using errcode='22023'; end if;
    if next_status='done' and public.admin_task_blocked(t.id) then raise exception 'Complete the prerequisite tasks before marking this task done' using errcode='22023'; end if;
    if next_status<>t.status then
      update public.admin_tasks set status=next_status,completed_at=case when next_status='done' then now() end,revision=revision+1,updated_at=now() where id=t.id;
      insert into public.admin_task_events(task_id,actor_id,action,detail) values(t.id,actor,'status_changed',jsonb_build_object('from',t.status,'to',next_status));
      perform public.admin_task_spawn_next(t.id,actor);
    end if;
  else
    raise exception 'Invalid task action' using errcode='22023';
  end if;
  update public.admin_tasks set updated_at=now() where id=t.id and p_action<>'set_status';
  return public.admin_task_detail(t.id);
end$$;

-- Queue one reminder per assignee, task, kind and deadline (UTC dates).
create or replace function public.admin_task_queue_reminders()returns integer language plpgsql security definer set search_path=pg_catalog,public as $$
declare today date:=(now() at time zone 'utc')::date;added integer;
begin
  insert into public.admin_task_reminders(task_id,user_id,email,kind,due_on)
  select t.id,a.user_id,u.email,k.kind,t.due_on
  from public.admin_tasks t
  join public.admin_task_assignees a on a.task_id=t.id
  join auth.users u on u.id=a.user_id and u.email is not null
  cross join lateral(values('due_soon'),('overdue')) k(kind)
  where t.status not in('done','cancelled') and t.due_on is not null and a.user_id in(select public.admin_task_member_ids())
    and ((k.kind='due_soon' and t.remind_before_days is not null and t.due_on-t.remind_before_days<=today and t.due_on>=today)
      or (k.kind='overdue' and t.remind_overdue and t.due_on<today))
  on conflict do nothing;
  get diagnostics added=row_count;
  return added;
end$$;
revoke all on function public.admin_task_queue_reminders()from public,anon,authenticated;
grant execute on function public.admin_task_queue_reminders()to service_role;

-- Called by the Edge Function (service role): claim up to 50 reminders to send. Failed sends retry up to 3 attempts.
create or replace function public.admin_task_reminders_claim(p_secret text)returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare result jsonb;
begin
  if not public.admin_task_reminder_secret_ok(p_secret) then raise exception 'Reminder access denied' using errcode='42501'; end if;
  perform public.admin_task_queue_reminders();
  update public.admin_task_reminders set status='failed',error=coalesce(error,'Delivery was interrupted') where status='sending' and created_at<now()-interval '1 hour';
  with picked as(
      select id from public.admin_task_reminders where status='pending' or (status='failed' and attempts<3) order by created_at limit 50 for update skip locked),
    claimed as(
      update public.admin_task_reminders r set status='sending',attempts=r.attempts+1 from picked where r.id=picked.id returning r.*)
  select coalesce(jsonb_agg(jsonb_build_object('id',c.id,'email',c.email,'name',public.admin_task_person(c.user_id),'kind',c.kind,'dueOn',c.due_on,
      'taskId',c.task_id,'reference',public.admin_task_reference(t.number),'title',t.title,'priority',t.priority)),'[]'::jsonb) into result
    from claimed c join public.admin_tasks t on t.id=c.task_id;
  return result;
end$$;

create or replace function public.admin_task_reminders_complete(p_secret text,p_results jsonb)returns integer language plpgsql security definer set search_path=pg_catalog,public as $$
declare done_count integer;
begin
  if not public.admin_task_reminder_secret_ok(p_secret) then raise exception 'Reminder access denied' using errcode='42501'; end if;
  if p_results is null or jsonb_typeof(p_results)<>'array' then raise exception 'Invalid reminder results' using errcode='22023'; end if;
  with results as(select (x->>'id')::uuid id,coalesce((x->>'sent')::boolean,false) sent,left(x->>'error',500) error from jsonb_array_elements(p_results) x),
    updated as(update public.admin_task_reminders r set status=case when s.sent then 'sent' else 'failed' end,error=case when s.sent then null else coalesce(s.error,'Email was not sent') end,
      sent_at=case when s.sent then now() end from results s where r.id=s.id and r.status='sending' returning r.*),
    logged as(insert into public.admin_task_events(task_id,action,detail)
      select task_id,'reminder_sent',jsonb_build_object('kind',kind,'count',count(*)) from updated where status='sent' group by task_id,kind returning 1)
  select count(*) into done_count from updated;
  return done_count;
end$$;
revoke all on function public.admin_task_reminders_claim(text),public.admin_task_reminders_complete(text,jsonb) from public,anon,authenticated;
grant execute on function public.admin_task_reminders_claim(text),public.admin_task_reminders_complete(text,jsonb) to service_role;

-- pg_cron entry point: queue due reminders and, if any are waiting, call the Edge Function with the Vault secret.
create or replace function public.admin_task_reminders_dispatch()returns bigint language plpgsql security definer set search_path=pg_catalog,public as $$
declare endpoint text;secret text;request_id bigint;
begin
  perform public.admin_task_queue_reminders();
  if not exists(select 1 from public.admin_task_reminders where status='pending' or (status='failed' and attempts<3)) then return null; end if;
  select value#>>'{}' into endpoint from public.platform_settings where key='task_reminders_endpoint';
  if endpoint is null or to_regclass('vault.decrypted_secrets') is null then return null; end if;
  execute 'select decrypted_secret from vault.decrypted_secrets where name=$1 limit 1' into secret using 'task_reminders_secret';
  if secret is null then return null; end if;
  execute 'select net.http_post(url:=$1,headers:=$2,body:=$3,timeout_milliseconds:=15000)' into request_id
    using endpoint,jsonb_build_object('Content-Type','application/json','x-reminder-secret',secret),'{}'::jsonb;
  return request_id;
end$$;
revoke all on function public.admin_task_reminders_dispatch()from public,anon,authenticated;

do $cron$
begin
  if to_regprocedure('cron.schedule(text,text,text)') is not null then
    perform cron.schedule('ceriga-task-reminders','5 * * * *','select public.admin_task_reminders_dispatch();');
  end if;
end$cron$;

select public.apply_superadmin_access();
revoke all on function public.apply_superadmin_access()from public,anon,authenticated;

notify pgrst,'reload schema';
commit;
