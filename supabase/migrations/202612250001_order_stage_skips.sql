-- Superadmins can move an order past a step that happened outside the website: the customer's confirmation, a payment made
-- straight to Ceriga's account, a start without payment, or the quality check. Every skip is recorded with who did it and why.
-- Dispatch and delivery already have their own superadmin actions, so they are not repeated here.
begin;

-- Money received directly is a verified payment like any other, so statistics, factory costs and release checks all count it.
alter table public.order_verified_payments add column if not exists method text;
alter table public.order_verified_payments add column if not exists reference text;
alter table public.order_verified_payments add column if not exists recorded_by uuid references auth.users(id) on delete set null;
alter table public.order_verified_payments drop constraint if exists order_verified_payments_method_check;
alter table public.order_verified_payments add constraint order_verified_payments_method_check
  check (method is null or method in ('bank_transfer','cash','card','other'));
create index if not exists order_verified_payments_recorded_by_idx on public.order_verified_payments(recorded_by) where recorded_by is not null;

-- A skipped check is stored as skipped, never as a report the factory confirmed.
alter table public.qc_inspections add column if not exists quality_skipped boolean not null default false;
alter table public.qc_inspections drop constraint if exists qc_report_shape;
alter table public.qc_inspections add constraint qc_report_shape check(workflow_version=1 or
  (workflow_version=2 and report_version is not null and qc_status is not null and order_snapshot is not null and report_version>0
   and qc_status in('not_submitted','pending_review','changes_required','approved') and jsonb_typeof(produced_lines)='array'
   and jsonb_typeof(photo_ids)='array' and jsonb_typeof(supporting_ids)='array'
   and (qc_status='not_submitted' or quality_skipped or (manufacturer_confirmed and confirmed_at is not null and submitted_at is not null
    and length(btrim(production_summary))>0 and jsonb_array_length(photo_ids)>0 and has_issues is not null
    and (not has_issues or length(btrim(issue_description))>0)))));

-- A superadmin may start production without payment; a selected manufacturer quotation is still required.
create or replace function public.guard_factory_comparison()
returns trigger language plpgsql security definer set search_path='' as $$
declare winner public.order_factory_quotes;
begin
  if not exists(select 1 from public.order_factory_quotes where order_id=new.id) then return new; end if;
  if (new.assigned_manufacturer_id,new.manufacturer_quote,new.order_quantities,new.specifications)
     is distinct from (old.assigned_manufacturer_id,old.manufacturer_quote,old.order_quantities,old.specifications)
     and current_setting('app.comparison_write',true) is distinct from new.id::text then
    raise exception 'Use the manufacturer comparison to change this order';
  end if;
  if new.offer_issued_at is distinct from old.offer_issued_at and new.offer_issued_at is not null then
    select * into winner from public.order_factory_quotes where order_id=new.id and status='selected';
    if not found or winner.factory_id is distinct from new.assigned_manufacturer_id or winner.valid_until<=now()
      or new.manufacturer_quote is distinct from winner.tiers then raise exception 'Select a complete, valid manufacturer quotation'; end if;
    perform public.notify_manufacturer(q.factory_id,'order','Quotation request closed',
      'Thank you for your time. Ceriga did not select your quotation for this order.','/manufacturer/orders',null)
      from public.order_factory_quotes q where q.order_id=new.id and q.status in ('pending','submitted');
    update public.order_factory_quotes set status='not_selected' where order_id=new.id and status in ('pending','submitted');
  end if;
  if new.production_released_at is not null and new.production_released_at is distinct from old.production_released_at then
    if (current_setting('app.stage_skip',true) is distinct from new.id::text and (new.payment_verified_at is null or not exists (
      select 1 from public.order_verified_payments p where p.order_id=new.id
        and p.option_id=new.selected_price_option_id and p.amount_cents=new.paid_amount_cents
    ))) or not exists(select 1 from public.order_factory_quotes where order_id=new.id and status='selected'
      and factory_id=new.assigned_manufacturer_id) then
      raise exception 'Verified payment is required before the selected manufacturer can begin production';
    end if;
  end if;
  return new;
end;
$$;

-- The steps a superadmin may skip on an order right now.
create or replace function public.order_skippable_steps(o public.orders) returns text[]
language sql stable security definer set search_path = pg_catalog, public as $$
  select case when o.kind <> 'production' then '{}'::text[] else array_remove(array[
    case when o.status = 'customer_confirmation' then 'confirm' end,
    case when o.payment_verified_at is null and priced.ok
      and not exists (select 1 from public.order_verified_payments p where p.order_id = o.id)
      and ((o.status = 'priced' and o.assigned_manufacturer_id is not null)
        or (o.status in ('paid','processing') and (o.production_released_at is not null or o.assigned_manufacturer_id is not null))
        or o.status in ('shipping','completed')) then 'payment' end,
    case when o.production_released_at is null and o.assigned_manufacturer_id is not null and priced.ok
      and o.status in ('priced','paid','processing') then 'release' end,
    case when o.status = 'processing' and o.production_released_at is not null and o.qc_status is distinct from 'approved' then 'quality' end
  ], null) end
  from (select exists (select 1 from jsonb_array_elements(case when jsonb_typeof(o.price_options) = 'array' then o.price_options else '[]'::jsonb end) x
    where x->>'priceCents' ~ '^[1-9][0-9]{0,14}$' and x->>'currency' in ('EUR','USD','GBP')
      and (o.production_released_at is null or x->>'id' = o.selected_price_option_id)) as ok) priced
$$;
revoke all on function public.order_skippable_steps(public.orders) from public, anon, authenticated;

create or replace function public.admin_order_stage_options(p_order uuid) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public as $$
declare o public.orders;
begin
  perform public.admin_require_superadmin();
  select * into o from public.orders where id = p_order;
  if not found then raise exception 'Order not found'; end if;
  return jsonb_build_object(
    'orderId', o.id, 'status', o.status, 'qcStatus', o.qc_status, 'released', o.production_released_at is not null,
    'steps', to_jsonb(public.order_skippable_steps(o)),
    'selected', o.selected_price_option_id,
    'quoteExpired', coalesce(o.status = 'priced' and o.quote_expires_at <= now(), false),
    'options', coalesce((select jsonb_agg(jsonb_build_object('id', x->>'id', 'label', x->>'label', 'units', x->'totalUnits',
        'cents', (x->>'priceCents')::bigint, 'currency', x->>'currency') order by position)
      from jsonb_array_elements(case when jsonb_typeof(o.price_options) = 'array' then o.price_options else '[]'::jsonb end) with ordinality as listed(x, position)
      where x->>'priceCents' ~ '^[1-9][0-9]{0,14}$' and x->>'currency' in ('EUR','USD','GBP')
        and (o.production_released_at is null or x->>'id' = o.selected_price_option_id)), '[]'::jsonb));
end $$;

create or replace function public.admin_skip_order_stage(p_order uuid, p_step text, p_data jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = pg_catalog, public as $$
declare
  o public.orders; chosen jsonb; latest public.qc_inspections; produced_rows jsonb; units integer; remaining integer; inspection uuid;
  v_reason text := nullif(btrim(coalesce(p_data->>'reason', '')), '');
  v_method text := p_data->>'method';
  v_reference text := nullif(btrim(coalesce(p_data->>'reference', '')), '');
  v_paid_on date; v_paid_at timestamptz; v_action text; v_details jsonb := '{}';
begin
  perform public.admin_require_superadmin();
  if p_step is null or p_step not in ('confirm','payment','release','quality') then raise exception 'Choose a step to skip'; end if;
  select * into o from public.orders where id = p_order for update;
  if not found then raise exception 'Order not found'; end if;
  if not p_step = any(public.order_skippable_steps(o)) then
    raise exception 'This order has already moved on, or this step cannot be skipped. Refresh and try again';
  end if;
  if p_step <> 'payment' and length(coalesce(v_reason, '')) < 3 then raise exception 'Give a reason for skipping this step'; end if;
  if length(coalesce(v_reason, '')) > 500 then raise exception 'Reason is too long'; end if;

  if p_step in ('payment','release') then
    select x into chosen from jsonb_array_elements(o.price_options) x
      where x->>'id' = coalesce(case when o.production_released_at is not null then o.selected_price_option_id end, p_data->>'option')
        and x->>'priceCents' ~ '^[1-9][0-9]{0,14}$' and x->>'currency' in ('EUR','USD','GBP');
    if chosen is null then raise exception 'Choose which option the customer agreed to'; end if;
    if o.production_released_at is null and not exists (select 1 from public.manufacturer_profiles m where m.user_id = o.assigned_manufacturer_id
        and m.onboarding_complete and m.status is distinct from 'paused') then
      raise exception 'The manufacturer is unavailable. Choose another manufacturer first';
    end if;
    v_details := jsonb_build_object('option', chosen->>'label', 'optionId', chosen->>'id');
  end if;

  perform set_config('app.routing_write', p_order::text, true);
  perform set_config('app.workflow_write', p_order::text, true);

  if p_step = 'confirm' then
    v_action := 'customer_confirmation_skipped';
    perform set_config('app.routing_action', 'admin_skipped_confirmation', true);
    update public.orders set status = 'submitted', status_label = 'Awaiting review' where id = p_order;
    if (select value #>> '{}' from public.platform_settings where key = 'manufacturer_assignment_mode') = 'automatic' then
      perform public.try_auto_assign_order(p_order);
    end if;

  elsif p_step = 'payment' then
    v_action := 'payment_received_directly';
    if v_method is null or v_method not in ('bank_transfer','cash','card','other') then raise exception 'Choose how the money was paid'; end if;
    if length(coalesce(v_reference, '')) > 200 then raise exception 'Reference is too long'; end if;
    if coalesce(p_data->>'paidOn', '') !~ '^\d{4}-\d{2}-\d{2}$' then raise exception 'Enter the date the money arrived'; end if;
    v_paid_on := (p_data->>'paidOn')::date;
    if v_paid_on > current_date then raise exception 'The date cannot be in the future'; end if;
    if v_paid_on < current_date - 1825 then raise exception 'The date is too long ago'; end if;
    -- The amount comes from the screen so a price that changed meanwhile is never confirmed by mistake.
    if (p_data->>'cents') is distinct from (chosen->>'priceCents') or (p_data->>'currency') is distinct from (chosen->>'currency') then
      raise exception 'The price has changed. Refresh and check the amount again';
    end if;
    v_paid_at := least(v_paid_on + interval '12 hours', now());
    insert into public.order_verified_payments(order_id, provider_event_id, option_id, amount_cents, currency, provider_paid_at, method, reference, recorded_by)
      values (p_order, 'direct:' || p_order, chosen->>'id', (chosen->>'priceCents')::bigint, chosen->>'currency', v_paid_at, v_method, v_reference, auth.uid());
    if o.production_released_at is null then
      perform set_config('app.routing_action', 'production_released', true);
      update public.orders set status = 'processing', status_label = 'Payment verified — in production', factory_status = 'in_production',
        selected_price_option_id = chosen->>'id', paid_amount_cents = (chosen->>'priceCents')::integer, paid_currency = chosen->>'currency',
        payment_verified_at = now(), production_released_at = now() where id = p_order;
    else
      update public.orders set paid_amount_cents = (chosen->>'priceCents')::integer, paid_currency = chosen->>'currency', payment_verified_at = now() where id = p_order;
      perform public.notify_brand(o.user_id, 'payment', 'Payment received', o.product_name || ' — payment verified.', '/orders/' || p_order);
    end if;
    v_details := v_details || jsonb_build_object('cents', (chosen->>'priceCents')::bigint, 'currency', chosen->>'currency',
      'method', v_method, 'reference', v_reference, 'paidOn', v_paid_on);

  elsif p_step = 'release' then
    v_action := 'started_without_payment';
    -- Same record as a customer who submits without paying: production is open and nothing is marked as paid.
    perform set_config('app.manufacturer_submission_write', p_order::text, true);
    perform set_config('app.stage_skip', p_order::text, true);
    perform set_config('app.routing_action', 'admin_released_without_payment', true);
    update public.orders set status = 'processing', status_label = 'Submitted to manufacturer', factory_status = 'in_production',
      selected_price_option_id = chosen->>'id', manufacturer_submitted_at = coalesce(manufacturer_submitted_at, now()), production_released_at = now() where id = p_order;
    perform set_config('app.stage_skip', '', true);
    perform set_config('app.manufacturer_submission_write', '', true);

  else
    v_action := 'quality_check_skipped';
    perform set_config('app.qc_write', p_order::text, true);
    select * into latest from public.qc_inspections where order_id = p_order and workflow_version = 2 order by report_version desc limit 1;
    select jsonb_agg(line || jsonb_build_object('produced', (line->>'ordered')::integer)), sum((line->>'ordered')::integer)::integer
      into produced_rows, units from jsonb_array_elements(public.qc_order_lines(p_order)) line;
    select units - coalesce(sum(quantity), 0)::integer into remaining from public.qc_shipment_releases where order_id = p_order and dispatched_at is not null;
    if remaining is null or remaining <= 0 then raise exception 'There are no remaining produced units to dispatch'; end if;
    if latest.id is not null and latest.qc_status = 'not_submitted' then
      update public.qc_inspections set draft_superseded = true where id = latest.id;
    end if;
    -- Never submitted or reviewed, so it does not count towards the factory's quality record.
    insert into public.qc_inspections(order_id, stage, batch, manufacturer_id, produced, inspected, workflow_version, report_version, qc_status,
        produced_lines, order_snapshot, quality_skipped)
      values (p_order, 'final', 'Quality check skipped', o.assigned_manufacturer_id, units, units, 2, coalesce(latest.report_version, 0) + 1, 'approved',
        produced_rows, public.qc_order_snapshot(p_order), true) returning id into inspection;
    update public.qc_shipment_releases set revoked_at = now() where order_id = p_order and revoked_at is null and dispatched_at is null;
    insert into public.qc_shipment_releases(order_id, inspection_id, quantity, reason, approved_by)
      values (p_order, inspection, remaining, 'Quality check skipped by Ceriga', auth.uid());
    update public.orders set qc_status = 'approved', status_label = 'Ready for dispatch' where id = p_order;
    insert into public.qc_audit_events(order_id, actor_id, action, details)
      values (p_order, auth.uid(), 'quality_check_skipped', jsonb_build_object('record_id', inspection, 'manufacturer_id', o.assigned_manufacturer_id));
    perform public.notify_manufacturer(o.assigned_manufacturer_id, 'order', 'Quality check not needed — ready for dispatch',
      o.product_name || ' — Ceriga has cleared this order for shipping.', '/manufacturer/orders/' || p_order, p_order);
    perform set_config('app.qc_write', '', true);
  end if;

  perform set_config('app.routing_write', '', true);
  perform set_config('app.workflow_write', '', true);
  perform set_config('app.routing_action', '', true);
  insert into public.admin_record_activity(entity, record_id, actor_id, action, previous, updated, reason)
    values ('order', p_order, auth.uid(), v_action, jsonb_build_object('status', o.status, 'qcStatus', o.qc_status), jsonb_strip_nulls(v_details), v_reason);
  return public.admin_order_stage_options(p_order);
end $$;
revoke all on function public.admin_order_stage_options(uuid), public.admin_skip_order_stage(uuid, text, jsonb) from public, anon;
grant execute on function public.admin_order_stage_options(uuid), public.admin_skip_order_stage(uuid, text, jsonb) to authenticated;

-- The payments card also shows how money received directly was paid.
create or replace function public.admin_order_payments(p_order uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare o public.orders; opt jsonb;
begin
  perform public.admin_require_superadmin();
  select * into o from public.orders where id = p_order;
  if not found then raise exception 'Order not found'; end if;
  select x into opt from jsonb_array_elements(case when jsonb_typeof(o.price_options)='array' then o.price_options else '[]'::jsonb end) x
    where x->>'id' = o.selected_price_option_id limit 1;
  return jsonb_build_object(
    'orderId', o.id,
    'balanceDueOn', o.balance_due_on,
    'priceCents', case when (opt->>'priceCents') ~ '^[0-9]+$' then (opt->>'priceCents')::bigint end,
    'priceCurrency', opt->>'currency',
    'paidCents', coalesce(o.paid_amount_cents, 0),
    'paidCurrency', coalesce(o.paid_currency, opt->>'currency'),
    'payments', coalesce((select jsonb_agg(jsonb_build_object('cents', v.amount_cents, 'currency', v.currency, 'paidAt', v.provider_paid_at, 'method', v.method, 'reference', v.reference) order by v.provider_paid_at)
      from public.order_verified_payments v where v.order_id = o.id), '[]'::jsonb),
    'adjustments', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'kind', a.kind, 'cents', a.amount_cents, 'currency', a.currency,
      'occurredOn', a.occurred_on, 'reason', a.reason, 'createdAt', a.created_at) order by a.occurred_on desc, a.created_at desc)
      from public.order_payment_adjustments a where a.order_id = o.id), '[]'::jsonb));
end $$;
notify pgrst, 'reload schema';
commit;
