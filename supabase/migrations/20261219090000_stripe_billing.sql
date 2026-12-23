-- Stripe billing (test mode first): plans and credit top-ups add AI credits. Prices, credits and validity live here,
-- server-side; the browser only names a product code. Stripe events are verified in the stripe-webhook function and
-- applied through service-only functions. Credit grants are idempotent by Stripe reference, so a replayed or
-- duplicated event never adds credits twice. Charging AI actions stays a separate switch (ai_billing_settings).
create table if not exists public.billing_products(
 code text primary key check(code ~ '^[a-z0-9_]{2,40}$'),
 kind text not null check(kind in('plan','topup')),
 name text not null check(length(name)between 1 and 80),
 amount_cents integer not null check(amount_cents between 50 and 10000000),
 currency text not null default 'eur'check(currency in('eur','gbp','usd')),
 credits integer not null check(credits between 1 and 1000000),
 carry_months integer not null default 0 check(carry_months between 0 and 12),
 valid_months integer not null default 12 check(valid_months between 1 and 24),
 sort integer not null default 0,active boolean not null default true
);
insert into public.billing_products(code,kind,name,amount_cents,credits,carry_months,valid_months,sort)values
 ('creator','plan','Creator',2200,350,0,1,1),
 ('studio','plan','Studio',5900,1000,1,1,2),
 ('brand','plan','Brand',14900,2500,1,1,3),
 ('topup_100','topup','100 credits',700,100,0,12,11),
 ('topup_500','topup','500 credits',2900,500,0,12,12),
 ('topup_1500','topup','1,500 credits',7500,1500,0,12,13)
on conflict(code)do nothing;

create table if not exists public.billing_customers(
 owner_id uuid primary key references auth.users(id)on delete cascade,
 stripe_customer_id text not null unique check(stripe_customer_id ~ '^cus_[A-Za-z0-9]+$'),
 livemode boolean not null default false,created_at timestamptz not null default now()
);
create table if not exists public.billing_subscriptions(
 stripe_subscription_id text primary key check(stripe_subscription_id ~ '^sub_[A-Za-z0-9]+$'),
 owner_id uuid not null references auth.users(id)on delete cascade,
 product_code text not null references public.billing_products(code),
 status text not null,current_period_end timestamptz,cancel_at_period_end boolean not null default false,
 livemode boolean not null default false,updated_at timestamptz not null default now(),event_created timestamptz
);
create index if not exists billing_subscriptions_owner on public.billing_subscriptions(owner_id);
create table if not exists public.stripe_events(
 id text primary key check(id ~ '^evt_[A-Za-z0-9]+$'),type text not null,livemode boolean not null,
 received_at timestamptz not null default now(),processed_at timestamptz,outcome text
);
do $$declare t text;begin foreach t in array array['billing_products','billing_customers','billing_subscriptions','stripe_events']loop
 execute format('alter table public.%I enable row level security',t);execute format('revoke all on public.%I from public,anon,authenticated',t);execute format('grant all on public.%I to service_role',t);
end loop;end$$;

-- Service only: record a verified event once. Returns false for a duplicate that was already processed.
create or replace function public.billing_begin_event(p_id text,p_type text,p_livemode boolean)returns boolean language plpgsql security definer set search_path=pg_catalog,public as $$
declare e public.stripe_events;
begin
 insert into public.stripe_events(id,type,livemode)values(p_id,p_type,p_livemode)on conflict(id)do nothing;
 select * into e from public.stripe_events where id=p_id for update;
 return e.processed_at is null;
end$$;
create or replace function public.billing_finish_event(p_id text,p_outcome text)returns void language sql security definer set search_path=pg_catalog,public as $$
 update public.stripe_events set processed_at=now(),outcome=left(p_outcome,200)where id=p_id
$$;
create or replace function public.billing_set_customer(p_user uuid,p_customer text,p_livemode boolean)returns text language plpgsql security definer set search_path=pg_catalog,public as $$
declare c text;
begin
 insert into public.billing_customers(owner_id,stripe_customer_id,livemode)values(p_user,p_customer,p_livemode)on conflict(owner_id)do nothing;
 select stripe_customer_id into c from public.billing_customers where owner_id=p_user;return c;
end$$;
-- Adds a product's credits once per Stripe reference. Plan credits last until the paid period ends (plus any carry-over);
-- top-ups last valid_months from purchase.
create or replace function public.billing_grant_credits(p_user uuid,p_product text,p_source text,p_period_end timestamptz)returns uuid language plpgsql security definer set search_path=pg_catalog,public as $$
declare p public.billing_products;a uuid;g public.ai_credit_grants;expires timestamptz;
begin
 select * into p from public.billing_products where code=p_product;if not found then raise exception 'Unknown billing product'using errcode='22023';end if;
 if p_source is null or p_source !~ '^(topup|subscription):[A-Za-z0-9_:]{3,190}$'then raise exception 'Invalid billing reference'using errcode='22023';end if;
 if not exists(select 1 from auth.users where id=p_user)then raise exception 'Unknown customer'using errcode='22023';end if;
 expires:=case when p.kind='plan'then coalesce(p_period_end,now()+interval '1 month')+make_interval(months=>p.carry_months)else now()+make_interval(months=>p.valid_months)end;
 perform 1 from public.ai_billing_settings where id for update;
 insert into public.ai_credit_accounts(owner_id)values(p_user)on conflict do nothing;
 select id into a from public.ai_credit_accounts where owner_id=p_user for update;
 select * into g from public.ai_credit_grants where account_id=a and source=p_source;
 if found then return g.id;end if;
 insert into public.ai_credit_grants(account_id,source,credits,expires_at)values(a,p_source,p.credits,expires)returning * into g;
 insert into public.ai_credit_events(account_id,grant_id,kind,credits)values(a,g.id,'grant',p.credits);
 return g.id;
end$$;
-- Ignores out-of-order events: an older event never overwrites a newer subscription state.
create or replace function public.billing_upsert_subscription(p_user uuid,p_subscription text,p_product text,p_status text,p_period_end timestamptz,p_cancel boolean,p_livemode boolean,p_event_created timestamptz)returns void language plpgsql security definer set search_path=pg_catalog,public as $$
begin
 if not exists(select 1 from public.billing_products where code=p_product and kind='plan')then raise exception 'Unknown plan'using errcode='22023';end if;
 insert into public.billing_subscriptions(stripe_subscription_id,owner_id,product_code,status,current_period_end,cancel_at_period_end,livemode,event_created)
 values(p_subscription,p_user,p_product,p_status,p_period_end,coalesce(p_cancel,false),p_livemode,p_event_created)
 on conflict(stripe_subscription_id)do update set product_code=excluded.product_code,status=excluded.status,current_period_end=coalesce(excluded.current_period_end,billing_subscriptions.current_period_end),
  cancel_at_period_end=excluded.cancel_at_period_end,updated_at=now(),event_created=excluded.event_created
 where billing_subscriptions.owner_id=excluded.owner_id and(billing_subscriptions.event_created is null or excluded.event_created is null or excluded.event_created>=billing_subscriptions.event_created);
end$$;
revoke all on function public.billing_begin_event(text,text,boolean),public.billing_finish_event(text,text),public.billing_set_customer(uuid,text,boolean),public.billing_grant_credits(uuid,text,text,timestamptz),public.billing_upsert_subscription(uuid,text,text,text,timestamptz,boolean,boolean,timestamptz)from public,anon,authenticated;
grant execute on function public.billing_begin_event(text,text,boolean),public.billing_finish_event(text,text),public.billing_set_customer(uuid,text,boolean),public.billing_grant_credits(uuid,text,text,timestamptz),public.billing_upsert_subscription(uuid,text,text,text,timestamptz,boolean,boolean,timestamptz)to service_role;

-- Customer read: the catalogue, and the signed-in customer's own plan. No Stripe ids are returned.
create or replace function public.billing_plan_overview()returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public as $$
begin
 if auth.uid()is null then raise exception 'Sign in to view billing'using errcode='42501';end if;
 return jsonb_build_object(
  'products',coalesce((select jsonb_agg(jsonb_build_object('code',code,'kind',kind,'name',name,'amountCents',amount_cents,'currency',currency,'credits',credits,'carryMonths',carry_months,'validMonths',valid_months)order by sort)from public.billing_products where active),'[]'::jsonb),
  'subscription',(select jsonb_build_object('product',s.product_code,'status',s.status,'periodEnd',s.current_period_end,'cancelAtPeriodEnd',s.cancel_at_period_end)from public.billing_subscriptions s where s.owner_id=auth.uid()and s.status in('active','trialing','past_due','incomplete')order by s.updated_at desc limit 1),
  'hasCustomer',exists(select 1 from public.billing_customers where owner_id=auth.uid()));
end$$;
revoke all on function public.billing_plan_overview()from public,anon;
grant execute on function public.billing_plan_overview()to authenticated;
notify pgrst,'reload schema';
