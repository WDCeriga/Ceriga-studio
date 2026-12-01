begin;
-- Factory-entered costs are estimates until the factory confirms that both costs and fees are complete.
-- Money uses the same 100-billion-minor-unit per-order limit as existing manufacturing quotations.
create table if not exists public.manufacturer_order_costs(
 order_id uuid not null references public.orders(id)on delete restrict,
 manufacturer_id uuid not null references public.manufacturer_profiles(user_id)on delete restrict,
 currency text not null check(currency in('EUR','USD','GBP')),
 production_cents bigint not null check(production_cents between 0 and 100000000000),
 fee_cents bigint not null check(fee_cents between 0 and 100000000000),
 complete boolean not null default false,revision integer not null default 1 check(revision>0),
 updated_by uuid references auth.users(id)on delete set null,updated_at timestamptz not null default now(),primary key(order_id,manufacturer_id));
create table if not exists public.manufacturer_order_cost_history(
 id uuid primary key default gen_random_uuid(),order_id uuid not null,manufacturer_id uuid not null,
 actor_id uuid references auth.users(id)on delete set null,previous_value jsonb,updated_value jsonb not null,created_at timestamptz not null default now(),
 foreign key(order_id,manufacturer_id)references public.manufacturer_order_costs(order_id,manufacturer_id)on delete restrict);
-- Incoming records only. This ledger never initiates a payment or manufactures a successful provider event.
-- A provider integration is intentionally NOT configured by this migration.
create table if not exists public.manufacturer_payout_records(
 id uuid primary key default gen_random_uuid(),order_id uuid not null references public.orders(id)on delete restrict,
 manufacturer_id uuid not null references public.manufacturer_profiles(user_id)on delete restrict,
 provider text not null check(length(btrim(provider))between 2 and 100),provider_event_id text not null check(length(btrim(provider_event_id))between 3 and 300),
 transfer_reference text not null check(length(btrim(transfer_reference))between 3 and 300),
 amount_cents bigint not null check(amount_cents between 1 and 100000000000),currency text not null check(currency in('EUR','USD','GBP')),
 status text not null check(status in('pending','received','cancelled')),expected_on date,received_at timestamptz,
 occurred_at timestamptz not null,recorded_at timestamptz not null default now(),
 check((status='received')=(received_at is not null)),unique(provider,provider_event_id));
create index if not exists manufacturer_cost_history_factory_idx on public.manufacturer_order_cost_history(manufacturer_id,order_id,created_at desc);
create index if not exists manufacturer_costs_factory_idx on public.manufacturer_order_costs(manufacturer_id,order_id);
create index if not exists manufacturer_payout_factory_idx on public.manufacturer_payout_records(manufacturer_id,order_id,provider,transfer_reference,occurred_at desc,recorded_at desc);
alter table public.manufacturer_order_costs enable row level security;
alter table public.manufacturer_order_cost_history enable row level security;
alter table public.manufacturer_payout_records enable row level security;
-- The migration-only helper already discovers all public application tables, including the three above.
select public.apply_superadmin_access();revoke all on function public.apply_superadmin_access()from public,anon,authenticated;
do $$declare t text;begin foreach t in array array['manufacturer_order_costs','manufacturer_order_cost_history','manufacturer_payout_records']loop
 execute format('drop policy if exists factory_financial_read on public.%I',t);
 execute format('create policy factory_financial_read on public.%I for select to authenticated using(manufacturer_id=public.current_factory_id()and public.factory_has_permission(manufacturer_id,''view_financial'')and public.factory_order_visible(order_id))',t);
end loop;end$$;
grant select,insert,update,delete on public.manufacturer_order_costs,public.manufacturer_order_cost_history,public.manufacturer_payout_records to service_role;
create or replace function public.factory_record_order_costs(p_order uuid,p_currency text,p_production bigint,p_fees bigint,p_complete boolean,p_revision integer default 0)returns jsonb
language plpgsql security definer set search_path=pg_catalog,public as $$
declare f uuid:=public.current_factory_id();o public.orders;previous public.manufacturer_order_costs;updated public.manufacturer_order_costs;quoted_currency text;
begin
 if auth.uid()is null or f is null or not public.factory_has_permission(f,'view_financial')or not public.single_factory_order_visible(p_order)then raise exception 'Financial access denied'using errcode='42501';end if;
 select *into o from public.orders where id=p_order and assigned_manufacturer_id=f for update;
 if o.id is null or not exists(select 1 from public.order_verified_payments v where v.order_id=o.id and v.option_id=o.selected_price_option_id and v.amount_cents=o.paid_amount_cents and v.currency=o.paid_currency and o.payment_verified_at is not null)then raise exception 'Only verified confirmed orders can have manufacturing costs';end if;
 select v->>'currency'into quoted_currency from jsonb_array_elements(coalesce((select q.tiers from public.order_factory_quotes q where q.order_id=o.id and q.factory_id=f and q.status='selected'),o.manufacturer_quote,'[]'))v where v->>'id'=o.selected_price_option_id limit 1;
 if p_currency is null or p_currency is distinct from quoted_currency or p_production is null or p_production not between 0 and 100000000000 or p_fees is null or p_fees not between 0 and 100000000000 or p_complete is null or p_revision is null then raise exception 'Record costs and fees in the manufacturing quotation currency';end if;
 select *into previous from public.manufacturer_order_costs where order_id=p_order and manufacturer_id=f for update;
 if coalesce(previous.revision,0)<>p_revision then raise exception 'Costs changed on another device; refresh before saving'using errcode='40001';end if;
 insert into public.manufacturer_order_costs(order_id,manufacturer_id,currency,production_cents,fee_cents,complete,revision,updated_by)
 values(p_order,f,p_currency,p_production,p_fees,p_complete,p_revision+1,auth.uid())on conflict(order_id,manufacturer_id)do update set currency=excluded.currency,production_cents=excluded.production_cents,fee_cents=excluded.fee_cents,complete=excluded.complete,revision=excluded.revision,updated_by=excluded.updated_by,updated_at=now()returning *into updated;
 insert into public.manufacturer_order_cost_history(order_id,manufacturer_id,actor_id,previous_value,updated_value)values(p_order,f,auth.uid(),case when previous.order_id is not null then to_jsonb(previous)end,to_jsonb(updated));
 return to_jsonb(updated);
end$$;
revoke all on function public.factory_record_order_costs(uuid,text,bigint,bigint,boolean,integer)from public,anon;
grant execute on function public.factory_record_order_costs(uuid,text,bigint,bigint,boolean,integer)to authenticated;
create or replace function public.factory_finance_report(p_days integer default 90,p_garment text default 'all',p_type text default 'all',p_factory uuid default null)returns jsonb
language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare f uuid:=coalesce(p_factory,public.current_factory_id());root boolean:=coalesce(public.is_superadmin(),false);since_at timestamptz;zone text;preferred text;result jsonb;month_start timestamp;previous_end timestamp;
begin
 if auth.uid()is null or f is null or not exists(select 1 from public.manufacturer_profiles where user_id=f)or(p_factory is not null and not root and p_factory is distinct from public.current_factory_id())or not(root or(public.factory_has_permission(f,'analytics')and public.factory_has_permission(f,'view_financial')))then raise exception 'Financial access denied'using errcode='42501';end if;
 if p_days is null or p_days not between 1 and 3650 or p_garment is null or length(p_garment)>80 or p_type is null or p_type not in('all','sample','bulk','sample_bulk')then raise exception 'Invalid financial filters';end if;
 since_at:=now()-make_interval(days=>p_days);select coalesce(calendar_timezone,'UTC')into zone from public.manufacturer_profiles where user_id=f;select preferred_currency into preferred from public.profiles where id=f;preferred:=case when preferred in('EUR','USD','GBP')then preferred else 'EUR'end;
 month_start:=date_trunc('month',now()at time zone zone);previous_end:=least(month_start,month_start-interval '1 month'+((now()at time zone zone)-month_start));
 with paid as materialized(
 select o.id,o.user_id,o.garment_type,o.status,o.selected_price_option_id,o.manufacturer_quote,o.order_quantities,o.price_options,v.provider_paid_at confirmed_at,h.product_id,
 coalesce((select x->>'kind'from jsonb_array_elements(coalesce(o.price_options,'[]'))x where x->>'id'=o.selected_price_option_id limit 1),'unknown')paid_kind,
 public.order_history_run_kind(o)request_kind
 from public.orders o join public.order_verified_payments v on v.order_id=o.id and v.option_id=o.selected_price_option_id and v.amount_cents=o.paid_amount_cents and v.currency=o.paid_currency
 left join public.order_product_history h on h.order_id=o.id
 where o.assigned_manufacturer_id=f and o.kind='production'and o.payment_verified_at is not null and o.status not in('cancelled','declined')and(root or public.single_factory_order_visible(o.id))
 ),valued as materialized(select p.*,
 case when tier->>'currency'in('EUR','USD','GBP')then tier->>'currency'end currency,
 case when tier->>'manufacturerQuoteCents'~'^[0-9]{1,15}$'then(tier->>'manufacturerQuoteCents')::bigint end cents,
 case when p.paid_kind='bulk'and p.product_id is not null and exists(select 1 from paid prior where prior.id<>p.id and prior.paid_kind='bulk'and prior.product_id=p.product_id and prior.user_id=p.user_id and(prior.confirmed_at,prior.id)<(p.confirmed_at,p.id))then 'repeat_bulk'else p.paid_kind end run_kind
 from paid p left join public.order_factory_quotes q on q.order_id=p.id and q.factory_id=f
 left join lateral(select value tier from jsonb_array_elements(case when q.factory_id is not null then q.tiers else coalesce(p.manufacturer_quote,'[]')end)where value->>'id'=p.selected_price_option_id limit 1)t on true where q.factory_id is null or q.status='selected'
 ),filtered as materialized(select v.*,c.production_cents,c.fee_cents,c.complete,c.revision,(c.complete and c.currency=v.currency)costed
 from valued v left join public.manufacturer_order_costs c on c.order_id=v.id and c.manufacturer_id=f where(p_garment='all'or v.garment_type=p_garment)and(p_type='all'or p_type='sample_bulk'and request_kind='options'or p_type='sample'and paid_kind='sample'or p_type='bulk'and paid_kind='bulk')),
 cohort as materialized(select *from filtered where confirmed_at>=since_at),
 payout_latest as materialized(select distinct on(p.provider,p.transfer_reference)p.*from public.manufacturer_payout_records p join filtered o on o.id=p.order_id where p.manufacturer_id=f order by p.provider,p.transfer_reference,p.occurred_at desc,p.recorded_at desc,p.id),
 payout_period as(select *from payout_latest where(status='received'and received_at>=since_at)or status='pending'),
 currencies as(select distinct currency from filtered where currency is not null union select distinct currency from payout_period union select preferred where not exists(select 1 from filtered where currency is not null)and not exists(select 1 from payout_period)),
 totals as(select c.currency,coalesce(sum(o.cents),0)::text "orderValueCents",count(o.id)filter(where o.cents is not null)"confirmedOrders",count(o.id)filter(where o.costed and o.cents is not null)"costedOrders",
 (sum(o.cents-o.production_cents-o.fee_cents)filter(where o.costed and o.cents is not null))::text "profitCents",
 round(100.0*(sum(o.cents-o.production_cents-o.fee_cents)filter(where o.costed and o.cents is not null))/nullif(sum(o.cents)filter(where o.costed and o.cents is not null),0),2)"marginPercent",
 case when exists(select 1 from public.manufacturer_payout_records where manufacturer_id=f)then coalesce((select sum(amount_cents)from payout_period p where p.currency=c.currency and p.status='received'),0)::text end "receivedCents",
 case when exists(select 1 from public.manufacturer_payout_records where manufacturer_id=f)then coalesce((select sum(amount_cents)from payout_period p where p.currency=c.currency and p.status='pending'),0)::text end "pendingCents",
 (select min(expected_on)from payout_period p where p.currency=c.currency and p.status='pending')"nextPayoutDate"
 from currencies c left join cohort o on o.currency=c.currency group by c.currency),
 monthly_summary as(select c.currency,coalesce(sum(o.cents)filter(where(o.confirmed_at at time zone zone)>=month_start),0)::text "monthToDateCents",
 coalesce(sum(o.cents)filter(where(o.confirmed_at at time zone zone)>=month_start-interval '1 month'and(o.confirmed_at at time zone zone)<previous_end),0)::text "previousMonthToDateCents"
 from currencies c left join filtered o on o.currency=c.currency and(o.confirmed_at at time zone zone)>=month_start-interval '1 month'group by c.currency),
 month_list as(select m::date "month" from generate_series(greatest(date_trunc('month',since_at at time zone zone),month_start-interval '11 months'),month_start,interval '1 month')m),
 kinds as(select unnest(array['sample','bulk','repeat_bulk'])kind)
 select jsonb_build_object('schemaVersion',1,'days',p_days,'since',since_at,'generatedAt',now(),
 'payoutsConfigured',exists(select 1 from public.manufacturer_payout_records where manufacturer_id=f),
 'excludedOrders',(select count(*)from cohort where cents is null or currency is null or paid_kind not in('sample','bulk')),
 'summary',(select jsonb_agg(to_jsonb(t)||to_jsonb(ms)-'currency'||jsonb_build_object('currency',t.currency,
 'averages',(select jsonb_agg(jsonb_build_object('kind',k.kind,'orders',(select count(*)from cohort o where o.currency=t.currency and o.cents is not null and o.run_kind=k.kind),'averageCents',(select round(avg(o.cents))::text from cohort o where o.currency=t.currency and o.cents is not null and o.run_kind=k.kind)))from kinds k),
 'months',(select jsonb_agg(jsonb_build_object('month',m.month,'cents',coalesce((select sum(o.cents)from cohort o where o.currency=t.currency and(o.confirmed_at at time zone zone)::date>=m.month and(o.confirmed_at at time zone zone)::date<(m.month+interval '1 month')::date),0)::text)order by m.month)from month_list m))order by t.currency)from totals t join monthly_summary ms using(currency)),
 'orders',coalesce((select jsonb_agg(jsonb_build_object('id',o.id,'confirmedAt',o.confirmed_at,'kind',o.run_kind,'currency',o.currency,'valueCents',o.cents::text,'profitCents',case when o.costed then(o.cents-o.production_cents-o.fee_cents)::text end,'costs',case when o.revision is not null then jsonb_build_object('productionCents',o.production_cents::text,'feeCents',o.fee_cents::text,'complete',o.complete,'revision',o.revision)end)order by o.confirmed_at desc,o.id)from(select *from cohort where currency is not null and cents is not null and paid_kind in('sample','bulk')order by confirmed_at desc,id limit 50)o),'[]'),
 'payouts',coalesce((select jsonb_agg(jsonb_build_object('orderId',p.order_id,'currency',p.currency,'amountCents',p.amount_cents::text,'status',p.status,'expectedOn',p.expected_on,'receivedAt',p.received_at)order by coalesce(p.received_at,p.expected_on::timestamptz)desc nulls last)from(select *from payout_period limit 50)p),'[]'))into result;
 return result;
end$$;
revoke all on function public.factory_finance_report(integer,text,text,uuid)from public,anon;
grant execute on function public.factory_finance_report(integer,text,text,uuid)to authenticated;
notify pgrst,'reload schema';
commit;
