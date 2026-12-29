-- One due date everywhere: the day the factory promised (release + the lead time it quoted), as the Schedule already shows.
-- Orders, the job card and the superadmin board used the estimate made from default stage lengths instead, and so did
-- the date a customer was given. Estimates still move the customer's date, by as much as the estimate itself moved.
-- Repeatable: each edit is skipped when it is already there and stops when the text it expects is missing.
begin;

create or replace function public.order_promised_on(o public.orders) returns date
language sql stable security definer set search_path=pg_catalog,public as $$
  select public.schedule_due(o,coalesce((select m.calendar_timezone from public.manufacturer_profiles m where m.user_id=o.assigned_manufacturer_id),'UTC'))
$$;
revoke all on function public.order_promised_on(public.orders) from public,anon,authenticated;

create or replace function public.order_ready_on(o public.orders) returns date
language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare t public.order_production_timelines; l public.factory_schedule_log; reported timestamptz; zone text; ready date; promised date;
begin
  select * into t from public.order_production_timelines where order_id=o.id and manufacturer_id=o.assigned_manufacturer_id;
  select * into l from public.factory_schedule_log where order_id=o.id and manufacturer_id=o.assigned_manufacturer_id and kind='finish' and after_on is not null order by created_at desc limit 1;
  select max(created_at) into reported from public.production_timeline_events where order_id=o.id and manufacturer_id=o.assigned_manufacturer_id
    and actor_id is not null and (kind in('block','resume','rules') or explanation like 'Completion estimate overridden%');
  if l.id is not null and l.created_at>=coalesce(reported,'-infinity') then return l.after_on; end if;
  zone:=coalesce(t.config->>'timezone','UTC'); ready:=(t.expected_completion at time zone zone)::date; promised:=public.order_promised_on(o);
  -- A date the factory gave itself stands. Otherwise the promise does, moved by however much the work has slipped.
  if ready is null or promised is null or t.override_completion is not null or t.original_completion is null then return ready; end if;
  return promised+(ready-(t.original_completion at time zone zone)::date);
end $$;

do $edit$
declare step record; body text;
begin
  for step in select * from (values
    ('public.factory_history_rows(uuid)',
      $a$coalesce(plan.expected_completion::date, progress.expected_completion, case when$a$,
      $b$coalesce(public.order_promised_on(s.source_order), plan.expected_completion::date, progress.expected_completion, case when$b$),
    ('public.factory_history_rows(uuid)',
      $a$or coalesce(plan.expected_completion::date,progress.expected_completion) < current_date$a$,
      $b$or coalesce(public.order_promised_on(s.source_order),plan.expected_completion::date,progress.expected_completion) < current_date$b$),
    ('public.admin_orders_board()',
      $a$then coalesce(plan.override_completion::date, plan.expected_completion::date, progress.expected_completion)$a$,
      $b$then coalesce(public.order_promised_on((select x from orders x where x.id = o.id)), plan.override_completion::date, plan.expected_completion::date, progress.expected_completion)$b$),
    ('public.admin_orders_board()',
      $a$'progressAt', progress.created_at,$a$,
      $b$'progressAt', progress.created_at, 'expected', progress.expected_completion,$b$),
    ('public.factory_on_time_record(uuid)',
      $a$coalesce(t.original_completion::date,$a$,
      $b$coalesce(public.order_promised_on((select x from orders x where x.id = o.id)), t.original_completion::date,$b$),
    ('public.customer_order_dates(uuid)',
      $a$and first order by id limit 1),(t.original_completion$a$,
      $b$and first order by id limit 1),public.order_promised_on(o),(t.original_completion$b$),
    ('public.order_date_record(uuid,text,text)',
      $a$select p_order,o.assigned_manufacturer_id,coalesce((select$a$,
      $b$select p_order,o.assigned_manufacturer_id,coalesce(public.order_promised_on(o),(select$b$)
  ) as edits(target,was,becomes) loop
    body:=pg_get_functiondef(step.target::regprocedure);
    if position(step.becomes in body)>0 then continue; end if;
    if position(step.was in body)=0 then raise exception 'one_due_date: % is not as expected',step.target; end if;
    execute replace(body,step.was,step.becomes);
  end loop;
end $edit$;

commit;
