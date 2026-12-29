-- One source for plans and AI credits. The customer page (Credits & usage) reads billing_products, ai_credit_policies and the
-- AI credit ledger; superadmin Settings, user profiles, statistics and integrations now read and change the same rows.
-- subscription_plans, credit_topups and profiles.message_credits are no longer used by the app; they stay so no record is lost.
begin;

/* ---------- shared reads ---------- */
-- 'live' once Stripe has sent a live event, 'test' while only test events have arrived, otherwise 'none'.
create or replace function public.billing_payments_mode()
returns text language sql stable security definer set search_path=pg_catalog,public as $$
  select case when exists(select 1 from public.stripe_events where livemode) then 'live'
    when exists(select 1 from public.stripe_events) then 'test' else 'none' end
$$;

-- The customer billing screen for one account. ai_billing_overview() shows it to its owner, admin_user_billing() to superadmins.
create or replace function public.ai_billing_overview_for(p_user uuid)returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare a public.ai_credit_accounts;s public.ai_billing_settings;result jsonb;
 day_start timestamptz:=date_trunc('day',now()at time zone 'UTC')at time zone 'UTC';
 month_start timestamptz:=date_trunc('month',now()at time zone 'UTC')at time zone 'UTC';
begin
 perform public.ai_expire_credit_holds();
 insert into public.ai_credit_accounts(owner_id)values(p_user)on conflict do nothing;
 select * into a from public.ai_credit_accounts where owner_id=p_user;select * into s from public.ai_billing_settings where id;
 select jsonb_build_object(
  'mode',case when a.charging_enabled and s.charging_enabled then 'enforced'else 'preview'end,
  'available',public.ai_credit_available(a.id),
  'reserved',coalesce((select sum(credits)from public.ai_credit_reservations where account_id=a.id and status='held'),0),
  'usedThisMonth',coalesce((select sum(credits)from public.ai_credit_reservations where account_id=a.id and status='settled'and finished_at>=month_start),0),
  'refundedThisMonth',coalesce((select sum(e.credits)from public.ai_credit_events e where e.account_id=a.id and e.kind='refund'and e.created_at>=month_start),0),
  'nextExpiry',(select jsonb_build_object('at',g.expires_at,'credits',g.left_over)from(select x.expires_at,x.credits-coalesce((select sum(z.credits)from public.ai_credit_allocations z join public.ai_credit_reservations r on r.id=z.reservation_id where z.grant_id=x.id and r.status in('held','settled')),0)as left_over from public.ai_credit_grants x where x.account_id=a.id and x.expires_at>now())g where g.left_over>0 order by g.expires_at limit 1),
  'monthResetsAt',month_start+interval '1 month','dayResetsAt',day_start+interval '1 day',
  'limits',jsonb_build_object('dailyActions',a.daily_action_limit,'monthlyCredits',a.monthly_credit_limit,
   'todayActions',(select count(*)from public.ai_credit_reservations where account_id=a.id and(customer_request_id is null or billing_only)and created_at>=day_start),
   'monthCredits',coalesce((select sum(credits)from public.ai_credit_reservations where account_id=a.id and(status='held'or(status='settled'and finished_at>=month_start))),0)),
  'prices',coalesce((select jsonb_agg(jsonb_build_object('kind',substr(action,9),'credits',credits,'dailyLimit',daily_limit,'usedToday',(select count(*)from public.ai_customer_requests q join public.ai_credit_reservations r on r.id=q.reservation_id where q.account_id=a.id and q.kind=substr(p.action,9)and r.created_at>=day_start))order by credits desc nulls last)from public.ai_credit_policies p where action like 'request:%'),'[]'::jsonb),
  'requests',coalesce((select jsonb_agg(x order by x->>'createdAt' desc)from(select jsonb_build_object('id',q.id,'kind',q.kind,'views',q.views,'createdAt',q.created_at,'finishedAt',q.finished_at,
    'status',case when r.status='refunded'then 'refunded'when q.state in('quoted','accepted','active')and q.expires_at<=now()then 'expired'else q.state end,
    'credits',case when r.status='settled'then r.credits when r.status='refunded'then r.credits else 0 end,
    'charged',r.status='settled','enforced',q.enforced)x
   from public.ai_customer_requests q left join public.ai_credit_reservations r on r.id=q.reservation_id
   where q.account_id=a.id and q.state<>'quoted'and not(q.state='cancelled'and q.reservation_id is null)order by q.created_at desc limit 60)t),'[]'::jsonb),
  'grants',coalesce((select jsonb_agg(jsonb_build_object('kind',case when g.source like 'subscription:%'then 'plan'when g.source like 'topup:%'then 'topup'when g.source like 'welcome:%'then 'welcome'else 'added'end,
    'credits',g.credits,'createdAt',g.created_at,'expiresAt',g.expires_at)order by g.created_at desc)from public.ai_credit_grants g where g.account_id=a.id),'[]'::jsonb)
 )into result;
 return result;
end$$;

create or replace function public.ai_billing_overview()returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
begin
 if auth.uid()is null then raise exception 'Sign in to view AI credits'using errcode='42501';end if;
 return public.ai_billing_overview_for(auth.uid());
end$$;

-- A plan that is no longer sold stays visible to the customers who are still on it.
create or replace function public.billing_plan_overview()returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare mine text;
begin
 if auth.uid()is null then raise exception 'Sign in to view billing'using errcode='42501';end if;
 select s.product_code into mine from public.billing_subscriptions s where s.owner_id=auth.uid()and s.status in('active','trialing','past_due','incomplete')order by s.updated_at desc limit 1;
 return jsonb_build_object(
  'products',coalesce((select jsonb_agg(jsonb_build_object('code',code,'kind',kind,'name',name,'amountCents',amount_cents,'currency',currency,'credits',credits,'carryMonths',carry_months,'validMonths',valid_months)order by sort)from public.billing_products where active or code=mine),'[]'::jsonb),
  'subscription',(select jsonb_build_object('product',s.product_code,'status',s.status,'periodEnd',s.current_period_end,'cancelAtPeriodEnd',s.cancel_at_period_end)from public.billing_subscriptions s where s.owner_id=auth.uid()and s.status in('active','trialing','past_due','incomplete')order by s.updated_at desc limit 1),
  'hasCustomer',exists(select 1 from public.billing_customers where owner_id=auth.uid()));
end$$;

create or replace function public.admin_user_ai_credits(p_user uuid)
returns integer language sql stable security definer set search_path=pg_catalog,public as $$
  select coalesce((select public.ai_credit_available(a.id) from public.ai_credit_accounts a where a.owner_id=p_user),0)::integer
$$;
create or replace function public.admin_user_plan(p_user uuid)
returns jsonb language sql stable security definer set search_path=pg_catalog,public as $$
  select jsonb_build_object('code',b.code,'name',b.name,'priceCents',b.amount_cents,'currency',upper(b.currency),'credits',b.credits,'status',s.status,
    'periodEnd',s.current_period_end,'cancelAtPeriodEnd',s.cancel_at_period_end,'test',not s.livemode)
  from public.billing_subscriptions s join public.billing_products b on b.code=s.product_code
  where s.owner_id=p_user and s.status in('active','trialing','past_due') order by s.updated_at desc limit 1
$$;
revoke all on function public.billing_payments_mode(),public.ai_billing_overview_for(uuid),public.admin_user_ai_credits(uuid),public.admin_user_plan(uuid) from public,anon,authenticated;
revoke all on function public.ai_billing_overview(),public.billing_plan_overview() from public,anon;
grant execute on function public.ai_billing_overview(),public.billing_plan_overview() to authenticated;

/* ---------- user profile: real balance, plan and credit activity ---------- */
create or replace function public.admin_user_record(p_user uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare result jsonb;
begin
  perform public.admin_require_superadmin();
  select jsonb_build_object(
    'id', p.id, 'code', 'U-' || c.account_number, 'name', public.admin_customer_name(p.id), 'email', coalesce(p.email, u.email),
    'email_verified', u.email_confirmed_at is not null, 'brand', c.brand_name, 'country', c.country,
    'status', case when c.suspended_at is not null then 'suspended' when u.email_confirmed_at is null then 'unverified' else 'active' end,
    'suspended_at', c.suspended_at, 'suspension_reason', c.suspension_reason,
    'suspended_by', case when c.suspended_by is null then null else public.admin_customer_name(c.suspended_by) end,
    'joined', p.created_at, 'last_sign_in', u.last_sign_in_at, 'role', p.role, 'credits', public.admin_user_ai_credits(p.id), 'plan', public.admin_user_plan(p.id),
    'is_superadmin', exists (select 1 from public.superadmin_emails s where lower(s.email) = lower(coalesce(p.email, u.email))),
    'is_you', p.id = auth.uid(),
    'orders_total', (select count(*) from public.account_orders o where o.user_id = p.id),
    'orders', coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'title', coalesce(nullif(o.product_name, ''), o.garment_type, 'Order'), 'status', o.status,
                         'status_label', o.status_label, 'updated_at', coalesce(o.updated_at, o.created_at)) order by coalesce(o.updated_at, o.created_at) desc)
                        from (select * from public.account_orders o where o.user_id = p.id order by coalesce(o.updated_at, o.created_at) desc limit 3) o), '[]'::jsonb))
  into result
  from public.profiles p join auth.users u on u.id = p.id join public.customer_accounts c on c.user_id = p.id
  where p.id = p_user and p.role = 'brand';
  if result is null then raise exception 'Customer account not found'; end if;
  return result;
end $$;

create or replace function public.admin_user_billing(p_user uuid)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
begin
  if not public.is_superadmin() then raise exception 'Super admin access required' using errcode='42501'; end if;
  if not public.admin_is_customer(p_user) then raise exception 'Customer account not found'; end if;
  return public.ai_billing_overview_for(p_user)||jsonb_build_object('plan',public.admin_user_plan(p_user));
end$$;
revoke all on function public.admin_user_billing(uuid) from public,anon;
grant execute on function public.admin_user_billing(uuid) to authenticated;

-- Adds or removes AI credits. Added credits last 12 months, like bought ones, and show on the customer page as "Credits added".
-- Removing takes unspent credits only (added by Ceriga first), so spent and held credits stay as they were.
create or replace function public.admin_change_ai_credits(p_user uuid, p_delta integer)
returns void language plpgsql security definer set search_path=pg_catalog,public as $$
declare a uuid; g record; remaining integer; take integer;
begin
  if not public.is_superadmin() then raise exception 'Super admin access required' using errcode='42501'; end if;
  if p_delta>0 then
    perform public.admin_grant_ai_credits(p_user,p_delta,'admin:'||gen_random_uuid(),now()+interval '12 months');
    return;
  end if;
  perform 1 from public.ai_billing_settings where id for update;
  select id into a from public.ai_credit_accounts where owner_id=p_user for update;
  remaining := -p_delta;
  for g in select x.id,x.credits,x.credits-coalesce((select sum(z.credits) from public.ai_credit_allocations z join public.ai_credit_reservations r on r.id=z.reservation_id
      where z.grant_id=x.id and r.status in('held','settled')),0)::integer as unspent
    from public.ai_credit_grants x where x.account_id=a and x.expires_at>now() order by (x.source like 'admin:%') desc,x.created_at desc,x.id loop
    exit when remaining=0;
    take := least(remaining,g.unspent); continue when take<=0;
    if take=g.credits then update public.ai_credit_grants set expires_at=now() where id=g.id;
    else update public.ai_credit_grants set credits=credits-take where id=g.id; end if;
    remaining := remaining-take;
  end loop;
  if remaining>0 then raise exception 'Credits cannot go below zero'; end if;
end$$;
revoke all on function public.admin_change_ai_credits(uuid,integer) from public,anon,authenticated;

create or replace function public.admin_user_adjust_credits(p_user uuid, p_delta integer) returns jsonb
language plpgsql security definer set search_path=pg_catalog,public as $$
declare v_old integer; request uuid;
begin
  perform public.admin_require_superadmin();
  if p_delta is null or p_delta=0 then raise exception 'Enter a non-zero amount'; end if;
  if abs(p_delta)>100000 then raise exception 'Adjust by 100000 or less at a time'; end if;
  if not public.admin_is_customer(p_user) then raise exception 'Customer account not found'; end if;
  perform 1 from public.ai_billing_settings where id for update;
  v_old := public.admin_user_ai_credits(p_user);
  if v_old+p_delta<0 then raise exception 'Credits cannot go below zero'; end if;
  if public.admin_needs_approval('adjust_credits',p_delta) then
    request := public.admin_request_approval('adjust_credits',p_user,jsonb_build_object('delta',p_delta),'');
    return public.admin_user_record(p_user)||jsonb_build_object('approvalPending',request);
  end if;
  perform public.admin_change_ai_credits(p_user,p_delta);
  perform public.admin_account_log(p_user,'adjust_credits',jsonb_build_object('from',v_old,'to',v_old+p_delta));
  return public.admin_user_record(p_user);
end$$;

create or replace function public.admin_user_adjust_with_reason(p_user uuid,p_delta integer,p_balance integer,p_reason text)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare prior integer; request uuid; approval text := nullif(current_setting('ceriga.approval_id',true),'');
begin
  if auth.uid() is null or not coalesce(public.is_superadmin(),false) then
    raise exception 'Super admin access required' using errcode='42501';
  end if;
  if p_delta is null or p_delta=0 or p_delta not between -100000 and 100000 then raise exception 'Invalid credit adjustment'; end if;
  if length(btrim(coalesce(p_reason,''))) not between 3 and 500 then raise exception 'Enter a reason'; end if;
  if not public.admin_is_customer(p_user) then raise exception 'Customer account not found'; end if;
  perform 1 from public.ai_billing_settings where id for update;
  prior := public.admin_user_ai_credits(p_user);
  if p_balance is distinct from prior then raise exception 'Balance changed. Refresh the profile before trying again.'; end if;
  if prior+p_delta<0 then raise exception 'Credits cannot go below zero'; end if;
  if public.admin_needs_approval('adjust_credits',p_delta) then
    request := public.admin_request_approval('adjust_credits',p_user,jsonb_build_object('delta',p_delta),btrim(p_reason));
    return public.admin_user_record(p_user)||jsonb_build_object('approvalPending',request);
  end if;
  perform public.admin_change_ai_credits(p_user,p_delta);
  perform public.admin_account_log(p_user,'adjust_credits',jsonb_build_object('from',prior,'to',prior+p_delta,'reason',btrim(p_reason))
    ||case when approval is null then '{}'::jsonb else jsonb_build_object('approval',approval) end);
  return public.admin_user_record(p_user);
end$$;

create or replace function public.admin_approval_decide(p_id uuid, p_approve boolean, p_note text default '')
returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare r public.admin_approval_requests; balance integer;
begin
  if not public.is_superadmin() then raise exception 'Super admin access required'; end if;
  select * into r from public.admin_approval_requests where id=p_id for update;
  if not found then raise exception 'Request not found'; end if;
  if r.status<>'pending' then raise exception 'This request has already been decided'; end if;
  if r.requested_by=auth.uid() then raise exception 'A second superadmin must approve your own request'; end if;
  update public.admin_approval_requests set status=case when p_approve then 'approved' else 'declined' end,decided_by=auth.uid(),decided_at=now(),note=left(btrim(coalesce(p_note,'')),500) where id=p_id;
  perform public.admin_settings_log(case when p_approve then 'approve_request' else 'decline_request' end,r.action,jsonb_build_object('subject',r.subject_id,'request',r.id));
  if p_approve and r.action='adjust_credits' then
    balance := public.admin_user_ai_credits(r.subject_id);
    perform set_config('ceriga.approval_id',r.id::text,true);
    perform public.admin_user_adjust_with_reason(r.subject_id,(r.payload->>'delta')::int,balance,coalesce(nullif(r.reason,''),'Approved credit adjustment'));
    perform set_config('ceriga.approval_id','',true);
    update public.admin_approval_requests set status='done',done_at=now() where id=p_id;
  end if;
  return public.admin_approvals();
end$$;
revoke all on function public.admin_user_record(uuid),public.admin_user_adjust_credits(uuid,integer),public.admin_user_adjust_with_reason(uuid,integer,integer,text),public.admin_approval_decide(uuid,boolean,text) from public,anon;
grant execute on function public.admin_user_record(uuid),public.admin_user_adjust_credits(uuid,integer),public.admin_user_adjust_with_reason(uuid,integer,integer,text),public.admin_approval_decide(uuid,boolean,text) to authenticated;

/* ---------- Settings → Plans & AI credits: the catalogue customers buy from ---------- */
alter table public.subscription_coupons add column if not exists plan_code text references public.billing_products(code) on delete set null;

create or replace function public.admin_plans_overview()
returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare mode text := public.billing_payments_mode();
begin
  if not public.is_superadmin() then raise exception 'Super admin access required'; end if;
  return jsonb_build_object(
    'plans',coalesce((select jsonb_agg(jsonb_build_object('id',b.code,'name',b.name,'priceCents',b.amount_cents,'currency',upper(b.currency),'credits',b.credits,'carryMonths',b.carry_months,
      'subscribers',(select count(*) from public.billing_subscriptions s where s.product_code=b.code and s.status in('active','trialing','past_due') and s.livemode=(mode='live')))
      order by b.sort,b.amount_cents) from public.billing_products b where b.kind='plan' and b.active),'[]'::jsonb),
    'topups',coalesce((select jsonb_agg(jsonb_build_object('id',code,'credits',credits,'priceCents',amount_cents,'currency',upper(currency),'validMonths',valid_months) order by credits)
      from public.billing_products where kind='topup' and active),'[]'::jsonb),
    'coupons',coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'code',c.code,'kind',c.kind,'amount',c.amount,'months',c.months,
      'plan',b.name,'planId',c.plan_code,'endsOn',c.ends_on,'used',c.used) order by c.created_at desc) from public.subscription_coupons c left join public.billing_products b on b.code=c.plan_code),'[]'::jsonb),
    -- Only what customers are charged for: one price per request. Our cost is the measured provider cost per priced unit.
    'costs',coalesce((select jsonb_agg(jsonb_build_object('action',p.action,'credits',p.credits,'dailyLimit',p.daily_limit,
      'uses',(select count(*) from public.ai_customer_requests q where q.kind=substr(p.action,9) and q.reservation_id is not null and q.created_at>=now()-interval '90 days'),
      'avgCostUsd',(select round(avg(x.cost),4) from (select sum(e.cost_usd)/case when q.kind='photo_mockup' then greatest(cardinality(q.views),1) else 1 end cost from public.ai_customer_requests q
        join public.ai_credit_reservations r on r.customer_request_id=q.id join public.ai_usage_events e on e.invocation_id=r.id
        where q.kind=substr(p.action,9) and q.created_at>=now()-interval '90 days' and e.cost_usd is not null group by q.id,q.kind,q.views) x))
      order by p.credits desc nulls last,p.action) from public.ai_credit_policies p where p.action like 'request:%'),'[]'::jsonb),
    'paymentsMode',mode,'paymentsLive',mode='live',
    'charging',(select charging_enabled from public.ai_billing_settings where id));
end$$;

-- Price and credit changes reach the customer page and checkout at once. Current subscribers keep the price they signed up at in Stripe.
create or replace function public.admin_plan_save(p_plan jsonb)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare v_code text := nullif(p_plan->>'id',''); v_name text := btrim(coalesce(p_plan->>'name','')); v_currency text := lower(coalesce(nullif(p_plan->>'currency',''),'eur'));
  v_price integer; v_credits integer; v_carry integer; prior public.billing_products;
begin
  if not public.is_superadmin() then raise exception 'Super admin access required'; end if;
  if char_length(v_name) not between 1 and 40 then raise exception 'Plan name must be 1 to 40 characters'; end if;
  v_price := (p_plan->>'priceCents')::integer; v_credits := (p_plan->>'credits')::integer; v_carry := coalesce((p_plan->>'carryMonths')::integer,0);
  perform pg_advisory_xact_lock(hashtext('billing_products'));
  if exists(select 1 from public.billing_products where kind='plan' and active and lower(name)=lower(v_name) and code is distinct from v_code) then raise exception 'A plan with this name already exists'; end if;
  if v_code is null then
    v_code := btrim(left(regexp_replace(lower(v_name),'[^a-z0-9]+','_','g'),30),'_');
    if char_length(v_code)<2 or exists(select 1 from public.billing_products where code=v_code and (kind<>'plan' or active)) then
      v_code := 'plan_'||left(replace(gen_random_uuid()::text,'-',''),12);
    end if;
    insert into public.billing_products(code,kind,name,amount_cents,currency,credits,carry_months,valid_months,sort)
      values(v_code,'plan',v_name,v_price,v_currency,v_credits,v_carry,1,(select coalesce(max(sort),0)+1 from public.billing_products where kind='plan'))
      on conflict(code) do update set name=excluded.name,amount_cents=excluded.amount_cents,currency=excluded.currency,credits=excluded.credits,carry_months=excluded.carry_months,active=true;
    perform public.admin_settings_log('save_plan',v_name,jsonb_build_object('priceCents',v_price,'credits',v_credits,'carryMonths',v_carry));
  else
    select * into prior from public.billing_products where code=v_code and kind='plan' and active for update;
    if not found then raise exception 'Plan not found'; end if;
    update public.billing_products set name=v_name,amount_cents=v_price,currency=v_currency,credits=v_credits,carry_months=v_carry where code=v_code;
    perform public.admin_settings_log('save_plan',v_name,jsonb_build_object('from',jsonb_build_object('name',prior.name,'priceCents',prior.amount_cents,'credits',prior.credits,'carryMonths',prior.carry_months),
      'to',jsonb_build_object('name',v_name,'priceCents',v_price,'credits',v_credits,'carryMonths',v_carry)));
  end if;
  return public.admin_plans_overview();
exception when invalid_text_representation or numeric_value_out_of_range or check_violation or not_null_violation then raise exception 'Check the plan figures';
end$$;

create or replace function public.admin_topup_save(p_credits integer, p_price_cents integer, p_currency text default 'EUR')
returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
begin
  if not public.is_superadmin() then raise exception 'Super admin access required'; end if;
  perform pg_advisory_xact_lock(hashtext('billing_products'));
  insert into public.billing_products(code,kind,name,amount_cents,currency,credits,carry_months,valid_months,sort)
    values('topup_'||p_credits,'topup',btrim(to_char(p_credits,'FM9,999,999'))||' credits',p_price_cents,lower(coalesce(p_currency,'EUR')),p_credits,0,12,100)
    on conflict(code) do update set amount_cents=excluded.amount_cents,currency=excluded.currency,active=true;
  -- Packs are listed from smallest to largest, after the plans.
  update public.billing_products b set sort=1000+x.n from (select code,row_number() over(order by credits)::integer n from public.billing_products where kind='topup') x where x.code=b.code;
  perform public.admin_settings_log('save_topup',p_credits||' credits',jsonb_build_object('priceCents',p_price_cents));
  return public.admin_plans_overview();
exception when check_violation or not_null_violation then raise exception 'Check the top-up figures';
end$$;

create or replace function public.admin_coupon_save(p_coupon jsonb)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare v_code text := upper(btrim(coalesce(p_coupon->>'code','')));
begin
  if not public.is_superadmin() then raise exception 'Super admin access required'; end if;
  if v_code !~ '^[A-Z0-9_-]{3,24}$' then raise exception 'Codes use 3 to 24 letters, numbers, - or _'; end if;
  insert into public.subscription_coupons(code,kind,amount,months,plan_code,ends_on)
    values(v_code,p_coupon->>'kind',(p_coupon->>'amount')::int,coalesce((p_coupon->>'months')::int,1),nullif(p_coupon->>'planId',''),nullif(p_coupon->>'endsOn','')::date);
  perform public.admin_settings_log('save_coupon',v_code,'{}'::jsonb);
  return public.admin_plans_overview();
exception when unique_violation then raise exception 'This coupon code already exists';
  when invalid_text_representation or invalid_datetime_format or datetime_field_overflow or check_violation or not_null_violation or foreign_key_violation then raise exception 'Check the coupon details';
end$$;

-- Plans and credit packs are taken off sale, never deleted: past payments and current subscribers refer to them.
drop function if exists public.admin_plan_item_delete(text,uuid);
create or replace function public.admin_plan_item_delete(p_kind text, p_id text)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
begin
  if not public.is_superadmin() then raise exception 'Super admin access required'; end if;
  if p_kind in('plan','topup') then update public.billing_products set active=false where code=p_id and kind=p_kind and active;
  elsif p_kind='coupon' then delete from public.subscription_coupons where id::text=p_id;
  else raise exception 'Unknown item'; end if;
  if not found then raise exception 'Item not found'; end if;
  perform public.admin_settings_log('delete_'||p_kind,p_kind,jsonb_build_object('id',p_id));
  return public.admin_plans_overview();
end$$;

create or replace function public.admin_credit_cost_save(p_action text, p_credits integer)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare prior integer;
begin
  if not public.is_superadmin() then raise exception 'Super admin access required'; end if;
  if p_credits is null or p_credits not between 0 and 1000 then raise exception 'Credits must be from 0 to 1000'; end if;
  select credits into prior from public.ai_credit_policies where action=p_action and action like 'request:%' for update;
  if not found then raise exception 'Unknown AI action'; end if;
  update public.ai_credit_policies set credits=p_credits where action=p_action;
  if prior is distinct from p_credits then perform public.admin_settings_log('update_credit_cost',p_action,jsonb_build_object('from',prior,'to',p_credits)); end if;
  return public.admin_plans_overview();
end$$;
revoke all on function public.admin_plans_overview(),public.admin_plan_save(jsonb),public.admin_topup_save(integer,integer,text),public.admin_coupon_save(jsonb),public.admin_plan_item_delete(text,text),public.admin_credit_cost_save(text,integer) from public,anon;
grant execute on function public.admin_plans_overview(),public.admin_plan_save(jsonb),public.admin_topup_save(integer,integer,text),public.admin_coupon_save(jsonb),public.admin_plan_item_delete(text,text),public.admin_credit_cost_save(text,integer) to authenticated;

/* ---------- Statistics → Financial: subscriptions and AI credits ---------- */
create or replace function public.admin_subscription_statistics(p_days integer default 30)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare mode text := public.billing_payments_mode(); since timestamptz;
begin
  if not public.is_superadmin() then raise exception 'Super admin access required' using errcode='42501'; end if;
  if p_days is null or p_days not between 1 and 366 then raise exception 'Invalid period' using errcode='22023'; end if;
  since := now()-make_interval(days=>p_days);
  return jsonb_build_object('mode',mode,
    'plans',coalesce((select jsonb_agg(jsonb_build_object('name',b.name,'priceCents',b.amount_cents,'currency',upper(b.currency),'subscribers',x.n) order by b.sort) from public.billing_products b
      join lateral (select count(*) n from public.billing_subscriptions s where s.product_code=b.code and s.status in('active','trialing','past_due') and s.livemode=(mode='live')) x on true
      where b.kind='plan' and (b.active or x.n>0)),'[]'::jsonb),
    'topups',(select count(*) from public.ai_credit_grants where source like 'topup:%' and (source like 'topup:cs\_test\_%')=(mode<>'live') and created_at>=since),
    'requests',(select count(*) from public.ai_customer_requests where state='succeeded' and created_at>=since),
    'creditsUsed',(select coalesce(sum(credits),0) from public.ai_credit_reservations where status='settled' and finished_at>=since));
end$$;
revoke all on function public.admin_subscription_statistics(integer) from public,anon;
grant execute on function public.admin_subscription_statistics(integer) to authenticated;

/* ---------- Integrations: payments status from Stripe's own events ---------- */
create or replace function public.admin_integrations_overview()
returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public as $$
begin
  if not public.is_superadmin() then raise exception 'Super admin access required'; end if;
  return jsonb_build_object(
    'email',(public.admin_integration_status()->>'emailConfigured')::boolean,
    'taskReminders',exists(select 1 from public.platform_settings where key='task_reminders_endpoint'),
    'payments',public.billing_payments_mode()<>'none',
    'paymentsMode',public.billing_payments_mode(),
    'shipping',false,
    'ai',exists(select 1 from public.ai_credit_reservations where provider_attempted and status='settled' and created_at>=now()-interval '30 days'),
    'aiSpendUsd',coalesce((select round(sum(budget_spent_usd),2) from public.ai_credit_reservations where created_at>=date_trunc('month',now())),0),
    'aiRequests',(select count(*) from public.ai_credit_reservations where created_at>=date_trunc('month',now())),
    'slack',false,
    'whatsapp',false);
end$$;
revoke all on function public.admin_integrations_overview() from public,anon;
grant execute on function public.admin_integrations_overview() to authenticated;
notify pgrst,'reload schema';
commit;
