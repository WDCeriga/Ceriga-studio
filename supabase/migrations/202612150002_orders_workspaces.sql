-- Orders workspaces: the superadmin and manufacturer Orders pages.
-- Adds stars / recently viewed marks, default and locked Orders views, and one board read per role.
-- Additive and repeatable: no existing record is changed.

-- 1. Tables ---------------------------------------------------------------------------------------------

-- A person's star and last visit on an order. manufacturer_id is null in the Ceriga workspace.
create table if not exists public.order_marks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  manufacturer_id uuid references public.manufacturer_profiles(user_id) on delete cascade,
  order_id uuid not null references public.orders(id) on delete cascade,
  starred boolean not null default false,
  viewed_at timestamptz,
  constraint order_marks_person_order unique nulls not distinct (user_id, manufacturer_id, order_id)
);
create index if not exists order_marks_order_idx on public.order_marks(order_id);
create index if not exists order_marks_factory_idx on public.order_marks(manufacturer_id) where manufacturer_id is not null;

-- The view a person gets when they open Orders, and whether they may change it.
create table if not exists public.order_workspace_views (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  manufacturer_id uuid references public.manufacturer_profiles(user_id) on delete cascade,
  default_view text not null default 'needs'
    check (default_view in ('my','needs','everything','quotes','production','quality','shipping')),
  can_switch boolean not null default true,
  set_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now(),
  constraint order_workspace_views_person unique nulls not distinct (user_id, manufacturer_id)
);
create index if not exists order_workspace_views_factory_idx on public.order_workspace_views(manufacturer_id) where manufacturer_id is not null;
create index if not exists order_workspace_views_set_by_idx on public.order_workspace_views(set_by) where set_by is not null;

alter table public.order_marks enable row level security;
alter table public.order_workspace_views enable row level security;
-- People read their own rows. Writes go only through the functions below, which check order and team access.
drop policy if exists order_marks_own_read on public.order_marks;
create policy order_marks_own_read on public.order_marks for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists order_workspace_views_own_read on public.order_workspace_views;
create policy order_workspace_views_own_read on public.order_workspace_views for select to authenticated using (user_id = (select auth.uid()));

-- 2. Internal helpers (not callable by browser clients) --------------------------------------------------

-- Finished orders of a factory that had a promised date, and how many left on or before it.
create or replace function public.factory_on_time_record(p_factory uuid)
returns jsonb language sql stable security definer set search_path = 'public' as $$
  select jsonb_build_object('measured', count(*), 'onTime', count(*) filter (where finished.done <= finished.promised))
  from (
    select coalesce(o.fully_dispatched_at, o.completed_at)::date as done,
      coalesce(t.original_completion::date, (select u.expected_completion from order_production_updates u
        where u.order_id = o.id and u.manufacturer_id = p_factory and u.expected_completion is not null order by u.version limit 1)) as promised
    from orders o
    left join order_production_timelines t on t.order_id = o.id and t.manufacturer_id = p_factory
    where o.assigned_manufacturer_id = p_factory and o.kind = 'production' and o.status in ('shipping','completed','ready')
      and coalesce(o.fully_dispatched_at, o.completed_at) >= now() - interval '180 days'
  ) finished where finished.promised is not null
$$;
revoke all on function public.factory_on_time_record(uuid) from public, anon, authenticated;

-- A locked member's Orders view; null when the person may switch views. Owners and admins are never locked.
create or replace function public.factory_locked_orders_view(p_factory uuid, p_user uuid)
returns text language sql stable security definer set search_path = 'public' as $$
  select v.default_view from order_workspace_views v
  join manufacturer_team_members m on m.manufacturer_id = v.manufacturer_id and m.user_id = v.user_id and m.removed_at is null
  where v.manufacturer_id = p_factory and v.user_id = p_user and not v.can_switch and m.role not in ('owner','admin')
    and v.default_view in ('quotes','production','quality','shipping','everything')
$$;
revoke all on function public.factory_locked_orders_view(uuid, uuid) from public, anon, authenticated;

create or replace function public.order_group_in_view(p_group text, p_view text)
returns boolean language sql immutable set search_path = 'public' as $$
  select case p_view
    when 'quotes' then p_group in ('quotation','declined')
    when 'production' then p_group = 'production'
    when 'quality' then p_group = 'quality'
    when 'shipping' then p_group = 'delivery'
    else true end
$$;
revoke all on function public.order_group_in_view(text, text) from public, anon, authenticated;

-- 3. Superadmin board ------------------------------------------------------------------------------------

create or replace function public.admin_orders_board()
returns jsonb language plpgsql stable security definer set search_path = 'public' as $$
declare me uuid := auth.uid(); result jsonb;
begin
  if not coalesce(public.is_superadmin(), false) then
    raise exception 'Superadmin authorization required' using errcode = '42501';
  end if;
  with picked as materialized (
    select o.* from orders o
    order by (o.status in ('completed','ready')) asc, o.updated_at desc, o.id limit 1000
  ), facts as (
    select o.id, o.status in ('completed','ready') as finished, o.updated_at, jsonb_build_object(
      'id', o.id, 'kind', o.kind, 'title', o.product_name, 'garment', o.garment_type,
      'colour', coalesce(o.specifications->>'colorName', o.specifications->>'color'),
      'units', coalesce(option.value->>'totalUnits', quantity.units), 'run', public.order_history_run_kind((select x from orders x where x.id = o.id)),
      'brand', coalesce(nullif(p.full_name,''), nullif(split_part(p.email,'@',1),''), 'Brand'), 'brandId', o.user_id, 'brandEmail', coalesce(p.email, o.contact_email),
      'factory', f.factory_name, 'factoryId', o.assigned_manufacturer_id,
      'status', o.status, 'factoryStatus', o.factory_status, 'qcStatus', o.qc_status,
      'released', o.production_released_at is not null,
      'paid', o.paid_amount_cents is not null or o.payment_verified_at is not null, 'paymentVerified', o.payment_verified_at is not null,
      'stage', public.production_stage_key(progress.stage), 'progressAt', progress.created_at,
      'delayed', coalesce(nullif(btrim(progress.delay_reason),''), '') <> '',
      'due', case
        when o.status in ('submitted','awaiting_payment') and o.kind = 'production' then coalesce(o.due_quote_by, asked.due_on)
        when o.status = 'priced' then o.quote_expires_at::date
        when o.status in ('paid','processing') then coalesce(plan.override_completion::date, plan.expected_completion::date, progress.expected_completion)
        when o.status = 'shipping' then o.completion_due_at::date end,
      'valueCents', coalesce(o.paid_amount_cents, case when option.value->>'priceCents' ~ '^[0-9]{1,15}$' then (option.value->>'priceCents')::bigint end),
      'currency', coalesce(o.paid_currency, option.value->>'currency'),
      'createdAt', o.created_at, 'updatedAt', greatest(o.updated_at, progress.created_at),
      'completedAt', case when o.status in ('completed','ready') then coalesce(o.completed_at, o.updated_at) end,
      'quotesAsked', coalesce(asked.total, 0), 'quotesIn', coalesce(asked.received, 0),
      'starred', coalesce(mark.starred, false), 'viewedAt', mark.viewed_at,
      'mine', o.admin_created_by is not distinct from me or exists (select 1 from order_internal_work w
        where w.order_id = o.id and w.owner_id = me and w.state in ('draft','review')),
      'lastAction', acted.action, 'lastActionAt', acted.at
    ) as fact
    from picked o
    left join profiles p on p.id = o.user_id
    left join manufacturer_profiles f on f.user_id = o.assigned_manufacturer_id
    left join order_marks mark on mark.order_id = o.id and mark.user_id = me and mark.manufacturer_id is null
    left join order_production_timelines plan on plan.order_id = o.id and plan.manufacturer_id = o.assigned_manufacturer_id
    left join lateral (select u.stage, u.expected_completion, u.delay_reason, u.created_at from order_production_updates u
      where u.order_id = o.id and u.manufacturer_id = o.assigned_manufacturer_id order by u.version desc limit 1) progress on true
    left join lateral (select value from jsonb_array_elements(case when jsonb_typeof(o.price_options) = 'array' then o.price_options else '[]' end)
      where value->>'id' = o.selected_price_option_id limit 1) option on true
    left join lateral (select coalesce(
      case when jsonb_typeof(o.order_quantities->'bulkRuns') = 'array' then o.order_quantities->'bulkRuns'->0->>'targetTotal' end,
      o.order_quantities->'sample'->>'targetTotal',
      case when o.quote_request->>'quantity' ~ '^[0-9]{1,12}$' then o.quote_request->>'quantity' end) as units) quantity on true
    left join lateral (select count(*) as total, count(*) filter (where q.status in ('submitted','selected')) as received, min(q.due_on) as due_on
      from order_factory_quotes q where q.order_id = o.id and o.offer_issued_at is null) asked on true
    left join lateral (select a.action, a.at from (
        (select e.event_type as action, e.created_at as at from order_routing_events e where e.order_id = o.id and e.actor_id = me order by e.created_at desc limit 1)
        union all (select e.action, e.created_at from qc_audit_events e where e.order_id = o.id and e.actor_id = me order by e.created_at desc limit 1)
        union all (select e.action, e.created_at from admin_record_activity e where e.entity = 'order' and e.record_id = o.id and e.actor_id = me order by e.created_at desc limit 1)
      ) a order by a.at desc limit 1) acted on true
  )
  select jsonb_build_object(
    'orders', coalesce((select jsonb_agg(fact order by finished, updated_at desc, id) from facts), '[]'),
    'total', (select count(*) from orders),
    'delivered30', (select count(*) from orders where status in ('completed','ready') and coalesce(completed_at, updated_at) >= now() - interval '30 days'),
    'onTime', coalesce((select jsonb_object_agg(m.user_id, public.factory_on_time_record(m.user_id)) from manufacturer_profiles m
      where exists (select 1 from order_factory_quotes q join picked o on o.id = q.order_id where q.factory_id = m.user_id)
        or exists (select 1 from picked o where o.assigned_manufacturer_id = m.user_id and o.factory_status = 'quoted')), '{}'),
    'view', coalesce((select jsonb_build_object('defaultView', v.default_view, 'canSwitch', true) from order_workspace_views v
      where v.user_id = me and v.manufacturer_id is null), jsonb_build_object('defaultView', null, 'canSwitch', true))
  ) into result;
  return result;
end
$$;
revoke all on function public.admin_orders_board() from public, anon;
grant execute on function public.admin_orders_board() to authenticated;

-- 4. Factory board ---------------------------------------------------------------------------------------

create or replace function public.factory_orders_board()
returns jsonb language plpgsql stable security definer set search_path = 'public' as $$
declare f uuid := public.current_factory_id(); me uuid := auth.uid(); locked text; money boolean; analytics boolean; result jsonb;
begin
  if f is null or not public.factory_has_permission(f, 'view_orders') then
    raise exception 'Order access denied' using errcode = '42501';
  end if;
  locked := public.factory_locked_orders_view(f, me);
  money := public.factory_has_permission(f, 'view_financial');
  analytics := public.factory_has_permission(f, 'analytics');
  with history as materialized (
    select h.* from public.factory_history_rows(f) h
    where locked is null or public.order_group_in_view(h.order_group, locked)
  ), picked as materialized (
    select * from history h order by (h.order_group in ('completed','declined')) asc, h.created_at desc, h.order_id limit 1000
  ), facts as (
    select h.order_id as id, h.created_at, h.order_group in ('completed','declined') as finished, jsonb_build_object(
      'id', h.order_id, 'kind', 'production', 'title', h.title, 'garment', h.garment, 'colour', h.colour,
      'ref', nullif(btrim(coalesce(h.nickname,'')),''), 'client', h.customer_code, 'productRef', h.product_reference, 'returning', h.is_returning,
      'units', h.units, 'run', case when h.run_type = 'sample_revision' then 'sample' when h.run_type in ('repeat_bulk','modified_repeat') then 'bulk' else h.run_type end,
      'status', h.status, 'factoryStatus', h.factory_status, 'qcStatus', h.qc_status, 'released', h.released,
      'stage', h.stage, 'progressAt', progress.created_at, 'progressVersion', coalesce(progress.version, 0), 'expected', progress.expected_completion,
      'delayed', coalesce(nullif(btrim(progress.delay_reason),''), '') <> '', 'due', h.due_date,
      'reason', case when h.factory_status = 'clarifying' then o.factory_reject_reason end,
      'quotedAt', o.quoted_at, 'drafting', draft.updated_at is not null,
      'priceCents', case when money then (tier.value->>'manufacturerQuoteCents')::bigint end,
      'currency', case when money then tier.value->>'currency' end,
      'createdAt', coalesce(h.assigned_at, h.created_at), 'updatedAt', greatest(o.updated_at, progress.created_at),
      'completedAt', case when h.order_group = 'completed' then coalesce(o.completed_at, o.updated_at) end,
      'starred', coalesce(mark.starred, false), 'viewedAt', mark.viewed_at,
      'mine', exists (select 1 from manufacturer_team_order_assignments a where a.manufacturer_id = f and a.user_id = me and a.order_id = h.order_id),
      'lastAction', acted.action, 'lastActionAt', acted.at, 'comparison', false
    ) as fact
    from picked h join orders o on o.id = h.order_id
    left join order_marks mark on mark.order_id = h.order_id and mark.user_id = me and mark.manufacturer_id = f
    left join factory_quote_drafts draft on draft.order_id = h.order_id and draft.factory_id = f and draft.actor_id = me
    left join lateral (select u.version, u.created_at, u.expected_completion, u.delay_reason from order_production_updates u
      where u.order_id = h.order_id and u.manufacturer_id = f order by u.version desc limit 1) progress on true
    left join lateral (select value from jsonb_array_elements(case when jsonb_typeof(o.manufacturer_quote) = 'array' then o.manufacturer_quote else '[]' end)
      where value->>'manufacturerQuoteCents' ~ '^[0-9]{1,15}$' order by (value->>'id' = o.selected_price_option_id) desc nulls last limit 1) tier on true
    left join lateral (select a.action, a.at from (
        (select 'update_order_production' as action, u.created_at as at from order_production_updates u where u.order_id = h.order_id and u.manufacturer_id = f and u.submitted_by = me order by u.created_at desc limit 1)
        union all (select t.action, t.created_at from manufacturer_team_audit t where t.manufacturer_id = f and t.subject_id = h.order_id and t.actor_id = me and t.action not like 'read\_%' order by t.created_at desc limit 1)
      ) a order by a.at desc limit 1) acted on true
  ), requests as materialized (
    -- Quotation requests sent to several factories. The existing function returns only this factory's own.
    select r.value as item from jsonb_array_elements(case when locked is null or locked in ('quotes','everything') then public.factory_comparison_requests() else '[]'::jsonb end) r
    where not exists (select 1 from history h where h.order_id = (r.value->>'id')::uuid)
  ), request_facts as (
    select jsonb_build_object(
      'id', r.item->>'id', 'kind', 'production', 'title', r.item->>'product_name', 'garment', r.item->>'garment_type',
      'colour', r.item->'specifications'->>'colorName', 'ref', null, 'client', null, 'returning', false,
      'units', coalesce(r.item->'order_quantities'->'bulkRuns'->0->>'targetTotal', r.item->'order_quantities'->'sample'->>'targetTotal', r.item->'quote_request'->>'quantity'),
      'run', 'options', 'status', 'submitted', 'factoryStatus', r.item->>'factory_status', 'qcStatus', null, 'released', false,
      'stage', null, 'progressAt', null, 'progressVersion', 0, 'expected', null, 'delayed', false, 'due', r.item->>'due_quote_by',
      'reason', null, 'quotedAt', r.item->>'quoted_at', 'drafting', draft.updated_at is not null,
      'priceCents', case when money and r.item->'manufacturer_quote'->0->>'manufacturerQuoteCents' ~ '^[0-9]{1,15}$' then (r.item->'manufacturer_quote'->0->>'manufacturerQuoteCents')::bigint end,
      'currency', case when money then r.item->'manufacturer_quote'->0->>'currency' end,
      'createdAt', r.item->>'created_at', 'updatedAt', coalesce(r.item->>'quoted_at', r.item->>'created_at'), 'completedAt', null,
      'starred', coalesce(mark.starred, false), 'viewedAt', mark.viewed_at, 'mine', false, 'lastAction', null, 'lastActionAt', null, 'comparison', true
    ) as fact
    from requests r
    left join order_marks mark on mark.order_id = (r.item->>'id')::uuid and mark.user_id = me and mark.manufacturer_id = f
    left join factory_quote_drafts draft on draft.order_id = (r.item->>'id')::uuid and draft.factory_id = f and draft.actor_id = me
  ), decided as (
    select count(*) filter (where won) as won, count(*) filter (where not won) as lost from (
      select true as won from history h join orders o on o.id = h.order_id
        where o.quoted_at is not null and h.status in ('paid','processing','shipping','completed','ready')
          and coalesce(o.customer_confirmed_at, o.payment_verified_at, o.production_released_at, o.updated_at) >= now() - interval '30 days'
      union all
      select false from order_factory_quotes q join orders o on o.id = q.order_id
        where q.factory_id = f and q.status = 'not_selected' and o.updated_at >= now() - interval '30 days'
    ) outcomes
  )
  select jsonb_build_object(
    'orders', coalesce((select jsonb_agg(fact order by finished, created_at desc, id) from facts), '[]') || coalesce((select jsonb_agg(fact) from request_facts), '[]'),
    'total', (select count(*) from history) + (select count(*) from requests),
    'delivered30', (select count(*) from history h join orders o on o.id = h.order_id where h.order_group = 'completed' and coalesce(o.completed_at, o.updated_at) >= now() - interval '30 days'),
    'decided', case when money then (select jsonb_build_object('won', won, 'lost', lost) from decided) end,
    'performance', case when analytics then jsonb_build_object(
      'capacity', (select m.monthly_capacity from manufacturer_profiles m where m.user_id = f),
      'bookedUnits', (select coalesce(sum(case when h.units ~ '^[0-9]{1,9}$' then h.units::bigint else 0 end), 0) from history h where h.order_group in ('production','quality')),
      'onTime', public.factory_on_time_record(f),
      'replyHours', (select round((extract(epoch from avg(o.quoted_at - o.assigned_at)) / 3600)::numeric, 1) from orders o
        where o.assigned_manufacturer_id = f and o.quoted_at > o.assigned_at and o.quoted_at >= now() - interval '90 days')) end,
    'setup', (select jsonb_build_object('onboarded', m.onboarding_complete, 'status', m.status, 'capacity', coalesce(m.monthly_capacity, 0) > 0) from manufacturer_profiles m where m.user_id = f),
    'view', coalesce((select jsonb_build_object('defaultView', v.default_view, 'canSwitch', locked is null,
        'setBy', case when v.set_by is distinct from me then (select coalesce(nullif(m.member_name,''), nullif(p.full_name,'')) from manufacturer_team_members m
          join profiles p on p.id = m.user_id where m.manufacturer_id = f and m.user_id = v.set_by and m.removed_at is null) end)
      from order_workspace_views v where v.user_id = me and v.manufacturer_id = f), jsonb_build_object('defaultView', null, 'canSwitch', true))
  ) into result;
  return result;
end
$$;
revoke all on function public.factory_orders_board() from public, anon;
grant execute on function public.factory_orders_board() to authenticated;

-- 5. Stars, recently viewed and own default view ---------------------------------------------------------

-- p_starred null records a visit; true or false sets the star.
create or replace function public.mark_order(p_order uuid, p_factory boolean, p_starred boolean default null)
returns boolean language plpgsql security definer set search_path = 'public' as $$
declare me uuid := auth.uid(); f uuid; result boolean;
begin
  if me is null then raise exception 'Sign in required' using errcode = '42501'; end if;
  if p_factory is null or p_factory then
    f := public.current_factory_id();
    if f is null or not (public.factory_order_visible(p_order)
      or jsonb_array_length(public.factory_comparison_requests(p_order)) > 0) then
      raise exception 'Order access denied' using errcode = '42501';
    end if;
  elsif not coalesce(public.is_superadmin(), false) then
    raise exception 'Superadmin authorization required' using errcode = '42501';
  end if;
  insert into order_marks as mark (user_id, manufacturer_id, order_id, starred, viewed_at)
    values (me, f, p_order, coalesce(p_starred, false), case when p_starred is null then now() end)
  on conflict on constraint order_marks_person_order do update set
    starred = coalesce(p_starred, mark.starred),
    viewed_at = case when p_starred is null then now() else mark.viewed_at end
  returning mark.starred into result;
  return result;
end
$$;
revoke all on function public.mark_order(uuid, boolean, boolean) from public, anon;
grant execute on function public.mark_order(uuid, boolean, boolean) to authenticated;

create or replace function public.save_orders_view(p_factory boolean, p_view text)
returns text language plpgsql security definer set search_path = 'public' as $$
declare me uuid := auth.uid(); f uuid;
begin
  if me is null then raise exception 'Sign in required' using errcode = '42501'; end if;
  if p_view is null or p_view not in ('my','needs','everything','quotes','production','quality','shipping') then raise exception 'Choose a valid view'; end if;
  if p_factory is null or p_factory then
    f := public.current_factory_id();
    if f is null or not public.factory_has_permission(f, 'view_orders') then raise exception 'Order access denied' using errcode = '42501'; end if;
    if public.factory_locked_orders_view(f, me) is not null then raise exception 'Your view is set by your factory admin'; end if;
  elsif not coalesce(public.is_superadmin(), false) then
    raise exception 'Superadmin authorization required' using errcode = '42501';
  end if;
  insert into order_workspace_views(user_id, manufacturer_id, default_view, set_by) values (me, f, p_view, me)
  on conflict on constraint order_workspace_views_person do update set default_view = excluded.default_view, set_by = me, updated_at = now();
  return p_view;
end
$$;
revoke all on function public.save_orders_view(boolean, text) from public, anon;
grant execute on function public.save_orders_view(boolean, text) to authenticated;

-- 6. Team control of Orders views ------------------------------------------------------------------------

create or replace function public.factory_team_orders_views()
returns jsonb language plpgsql stable security definer set search_path = 'public' as $$
declare f uuid := public.current_factory_id();
begin
  if f is null or not public.factory_has_permission(f, 'team') then raise exception 'Manage team permission required' using errcode = '42501'; end if;
  return coalesce((
    with groups as materialized (
      select h.order_id, h.order_group from public.factory_history_rows(f) h where h.order_group not in ('completed','declined')
    )
    select jsonb_agg(jsonb_build_object(
      'userId', m.user_id, 'name', coalesce(nullif(m.member_name,''), nullif(p.full_name,''), p.email), 'role', m.role, 'lastActiveAt', m.last_active_at,
      'defaultView', coalesce(v.default_view, 'needs'), 'canSwitch', m.role in ('owner','admin') or coalesce(v.can_switch, true),
      'counts', (select jsonb_object_agg(views.name, (select count(*) from groups g where public.order_group_in_view(g.order_group, views.name)
          and (m.role <> 'staff' or exists (select 1 from manufacturer_team_order_assignments a where a.manufacturer_id = f and a.user_id = m.user_id and a.order_id = g.order_id))))
        from unnest(array['everything','quotes','production','quality','shipping']) as views(name))
    ) order by m.role in ('owner','admin') desc, m.joined_at)
    from manufacturer_team_members m join profiles p on p.id = m.user_id
    left join order_workspace_views v on v.user_id = m.user_id and v.manufacturer_id = f
    where m.manufacturer_id = f and m.removed_at is null), '[]');
end
$$;
revoke all on function public.factory_team_orders_views() from public, anon;
grant execute on function public.factory_team_orders_views() to authenticated;

create or replace function public.factory_set_orders_view(p_user uuid, p_view text, p_can_switch boolean)
returns uuid language plpgsql security definer set search_path = 'public' as $$
declare f uuid := public.current_factory_id(); target text;
begin
  if f is null or not public.factory_has_permission(f, 'team') then raise exception 'Manage team permission required' using errcode = '42501'; end if;
  select role into target from manufacturer_team_members where manufacturer_id = f and user_id = p_user and removed_at is null;
  if not found then raise exception 'Team member not found'; end if;
  if p_view is null or p_view not in ('everything','quotes','production','quality','shipping') then raise exception 'Choose a valid view'; end if;
  if not coalesce(p_can_switch, true) and target in ('owner','admin') then raise exception 'Owners and admins can always switch views'; end if;
  if target = 'owner' and p_user is distinct from auth.uid() and not exists (select 1 from manufacturer_team_members
      where manufacturer_id = f and user_id = auth.uid() and role = 'owner' and removed_at is null) then
    raise exception 'Only owners can change owner access';
  end if;
  if public.factory_locked_orders_view(f, auth.uid()) is not null then raise exception 'Your view is set by your factory admin'; end if;
  insert into order_workspace_views(user_id, manufacturer_id, default_view, can_switch, set_by) values (p_user, f, p_view, coalesce(p_can_switch, true), auth.uid())
  on conflict on constraint order_workspace_views_person do update set default_view = excluded.default_view, can_switch = excluded.can_switch, set_by = excluded.set_by, updated_at = now();
  insert into manufacturer_team_audit(manufacturer_id, actor_id, action, subject_id, details)
    values (f, auth.uid(), 'orders_view', p_user, jsonb_build_object('view', p_view, 'canSwitch', coalesce(p_can_switch, true)));
  return p_user;
end
$$;
revoke all on function public.factory_set_orders_view(uuid, text, boolean) from public, anon;
grant execute on function public.factory_set_orders_view(uuid, text, boolean) to authenticated;

-- A locked member asks the factory's admins to open more views. At most one request a day.
create or replace function public.factory_request_orders_view()
returns boolean language plpgsql security definer set search_path = 'public' as $$
declare f uuid := public.current_factory_id(); person text;
begin
  if f is null or not public.factory_has_permission(f, 'view_orders') then raise exception 'Order access denied' using errcode = '42501'; end if;
  if public.factory_locked_orders_view(f, auth.uid()) is null then raise exception 'Your view is not locked'; end if;
  if exists (select 1 from manufacturer_team_audit where manufacturer_id = f and actor_id = auth.uid() and action = 'orders_view_request'
      and created_at > now() - interval '24 hours') then return false; end if;
  select coalesce(nullif(m.member_name,''), nullif(p.full_name,''), 'A team member') into person
    from manufacturer_team_members m join profiles p on p.id = m.user_id where m.manufacturer_id = f and m.user_id = auth.uid() and m.removed_at is null;
  perform public.notify_manufacturer(f, 'team', 'Orders access requested', person || ' asked to see more order views.', '/manufacturer/team?view=orders');
  insert into manufacturer_team_audit(manufacturer_id, actor_id, action, subject_id) values (f, auth.uid(), 'orders_view_request', auth.uid());
  return true;
end
$$;
revoke all on function public.factory_request_orders_view() from public, anon;
grant execute on function public.factory_request_orders_view() to authenticated;

-- 7. Reminders to factories ------------------------------------------------------------------------------

-- Reminds the factory that holds the next step. Orders where the factory has nothing to do, and orders
-- reminded in the last 24 hours, are skipped; the result says how many reminders were sent.
create or replace function public.admin_nudge_orders(p_orders uuid[])
returns jsonb language plpgsql security definer set search_path = 'public' as $$
declare target record; sent integer := 0; wanted integer;
begin
  if not coalesce(public.is_superadmin(), false) then raise exception 'Superadmin authorization required' using errcode = '42501'; end if;
  select count(distinct id) into wanted from unnest(p_orders) as ids(id);
  if wanted not between 1 and 100 then raise exception 'Choose between 1 and 100 orders'; end if;
  for target in
    select o.id, o.status, o.assigned_manufacturer_id as factory from orders o
    where o.id = any(p_orders) and o.kind = 'production' and o.assigned_manufacturer_id is not null
      and not exists (select 1 from order_factory_quotes q where q.order_id = o.id and o.offer_issued_at is null)
      and ((o.status in ('submitted','awaiting_payment') and coalesce(o.factory_status,'new') in ('new','reviewing','clarifying'))
        or (o.status = 'processing' and o.production_released_at is not null and coalesce(o.qc_status,'') <> 'pending_review'))
    union
    select o.id, o.status, q.factory_id from order_factory_quotes q join orders o on o.id = q.order_id
    where o.id = any(p_orders) and o.offer_issued_at is null and o.status in ('submitted','awaiting_payment') and q.status = 'pending' and q.due_on >= current_date
  loop
    perform pg_advisory_xact_lock(hashtextextended('nudge:' || target.id || target.factory, 0));
    continue when exists (select 1 from portal_notifications n where n.audience = 'manufacturer' and n.user_id = target.factory
      and n.order_id = target.id and n.title = 'Ceriga is waiting for your update' and n.created_at > now() - interval '24 hours');
    perform public.notify_manufacturer(target.factory, 'order', 'Ceriga is waiting for your update',
      case when target.status = 'processing' then 'Please post a production update for ORD-' else 'Please send your quotation for ORD-' end || upper(left(target.id::text, 8)) || '.',
      case when target.status = 'processing' then '/manufacturer/orders/' else '/manufacturer/quotations/' end || target.id, target.id);
    insert into order_routing_events(order_id, actor_id, event_type, manufacturer_id, details) values (target.id, auth.uid(), 'factory_reminded', target.factory, '{}');
    sent := sent + 1;
  end loop;
  return jsonb_build_object('sent', sent, 'requested', wanted);
end
$$;
revoke all on function public.admin_nudge_orders(uuid[]) from public, anon;
grant execute on function public.admin_nudge_orders(uuid[]) to authenticated;

-- Super admin access and RLS for the two new tables.
select public.apply_superadmin_access();
revoke all on public.order_marks, public.order_workspace_views from anon;
