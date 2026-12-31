-- Link a tester feedback item to the superadmin task created from it, and create that task atomically.
-- One feedback item has at most one active task: repeating the action returns the existing task instead of duplicating it.
alter table public.tester_feedback
  add column if not exists task_id uuid references public.admin_tasks(id) on delete set null;
create index if not exists tester_feedback_task_idx on public.tester_feedback (task_id) where task_id is not null;

create or replace function public.admin_feedback_create_task(p_feedback uuid, p_fields jsonb)
returns jsonb language plpgsql security definer set search_path = pg_catalog, public as $$
declare existing_id uuid; created jsonb;
begin
  if not coalesce(public.is_superadmin(), false) then raise exception 'Task access denied' using errcode = '42501'; end if;
  if p_fields is null or jsonb_typeof(p_fields) <> 'object' then raise exception 'Invalid task' using errcode = '22023'; end if;
  select f.task_id into existing_id from public.tester_feedback f where f.id = p_feedback for update;
  if not found then raise exception 'Feedback not found' using errcode = 'P0002'; end if;
  if existing_id is not null and exists (select 1 from public.admin_tasks where id = existing_id and archived_at is null) then
    return jsonb_build_object('id', existing_id, 'reused', true,
      'revision', (select revision from public.admin_tasks where id = existing_id),
      'reference', (select public.admin_task_reference(number) from public.admin_tasks where id = existing_id));
  end if;
  created := public.admin_task_save(null, null, p_fields);
  update public.tester_feedback
    set task_id = (created->>'id')::uuid,
        status = case when status = 'new' then 'seen' else status end
    where id = p_feedback;
  return created || jsonb_build_object('reused', false);
end $$;

revoke all on function public.admin_feedback_create_task(uuid, jsonb) from public, anon;
grant execute on function public.admin_feedback_create_task(uuid, jsonb) to authenticated;
