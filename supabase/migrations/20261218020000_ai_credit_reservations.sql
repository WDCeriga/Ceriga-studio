-- Credit preparation: no paid pricing, free allowance or checkout is activated by this migration.
create table if not exists public.ai_billing_settings(
 id boolean primary key default true check(id),charging_enabled boolean not null default false,
 monthly_usd_limit numeric(18,9) check(monthly_usd_limit>=0)
);
insert into public.ai_billing_settings(id)values(true)on conflict do nothing;
create table if not exists public.ai_credit_accounts(
 id uuid primary key default gen_random_uuid(),owner_id uuid not null unique references auth.users(id)on delete cascade,
 charging_enabled boolean not null default false,daily_action_limit integer check(daily_action_limit between 0 and 10000),
 monthly_credit_limit integer check(monthly_credit_limit between 0 and 100000000),
 monthly_usd_limit numeric(18,9) check(monthly_usd_limit>=0),created_at timestamptz not null default now()
);
create table if not exists public.ai_credit_policies(
 action text primary key check(length(action)between 1 and 80),credits integer check(credits between 0 and 1000000),
 daily_limit integer not null check(daily_limit between 0 and 10000),max_cost_usd numeric(18,9)check(max_cost_usd>=0),
 chargeable boolean not null default true
);
insert into public.ai_credit_policies(action,daily_limit,chargeable)values
 ('assistant_step',200,false),('artwork_image',40,true),('real_view',20,true),
 ('techpack_analysis',20,true),('techpack_review',60,true),('techpack_submit',60,true)
on conflict do nothing;
create table if not exists public.ai_credit_grants(
 id uuid primary key default gen_random_uuid(),account_id uuid not null references public.ai_credit_accounts(id)on delete cascade,
 source text not null check(length(source)between 1 and 200),credits integer not null check(credits between 1 and 100000000),
 expires_at timestamptz not null,created_at timestamptz not null default now(),unique(account_id,source)
);
create table if not exists public.ai_credit_reservations(
 id uuid primary key default gen_random_uuid(),account_id uuid not null references public.ai_credit_accounts(id)on delete cascade,
 request_key uuid not null,action text not null references public.ai_credit_policies(action),
 status text not null default 'held' check(status in('held','settled','released','refunded')),
 credits integer not null check(credits>=0),budget_reserved_usd numeric(18,9)not null default 0 check(budget_reserved_usd>=0),
 budget_spent_usd numeric(18,9)check(budget_spent_usd>=0),enforced boolean not null,
 expires_at timestamptz not null default now()+interval '15 minutes',finished_at timestamptz,
 created_at timestamptz not null default now(),unique(account_id,request_key)
);
create table if not exists public.ai_credit_allocations(
 reservation_id uuid not null references public.ai_credit_reservations(id)on delete cascade,
 grant_id uuid not null references public.ai_credit_grants(id)on delete cascade,
 credits integer not null check(credits>0),primary key(reservation_id,grant_id)
);
create table if not exists public.ai_credit_events(
 id uuid primary key default gen_random_uuid(),account_id uuid not null references public.ai_credit_accounts(id)on delete cascade,
 reservation_id uuid references public.ai_credit_reservations(id)on delete cascade,
 grant_id uuid references public.ai_credit_grants(id)on delete cascade,
 kind text not null check(kind in('grant','reserve','settle','release','refund')),credits integer not null,
 created_at timestamptz not null default now(),unique(reservation_id,kind),unique(grant_id,kind)
);
create index if not exists ai_credit_grants_account_expiry on public.ai_credit_grants(account_id,expires_at);
create index if not exists ai_credit_reservations_account_created on public.ai_credit_reservations(account_id,created_at);
create index if not exists ai_credit_reservations_held on public.ai_credit_reservations(expires_at)where status='held';
create index if not exists ai_credit_events_account_created on public.ai_credit_events(account_id,created_at desc);
-- Normal accounts use authenticated RPCs; only trusted server functions and superadmins may write ledger tables.
do $$declare t text;begin foreach t in array array['ai_billing_settings','ai_credit_accounts','ai_credit_policies','ai_credit_grants','ai_credit_reservations','ai_credit_allocations','ai_credit_events']loop
 execute format('alter table public.%I enable row level security',t);
 execute format('revoke all on public.%I from public,anon,authenticated',t);
 execute format('grant select,insert,update,delete on public.%I to service_role',t);
end loop;end$$;
select public.apply_superadmin_access();
revoke all on function public.apply_superadmin_access()from public,anon,authenticated;

-- All mutations lock the singleton before the account: one lock order for global budgets and concurrent reservations.
create or replace function public.ai_expire_credit_holds()returns void language plpgsql security definer set search_path=pg_catalog,public as $$
begin
 perform 1 from public.ai_billing_settings where id for update;
 with expired as(
 update public.ai_credit_reservations r set status='released',finished_at=now(),
 budget_spent_usd=r.budget_reserved_usd
 where r.status='held'and r.expires_at<=now()returning *
 )insert into public.ai_credit_events(account_id,reservation_id,kind,credits)select account_id,id,'release',credits from expired on conflict do nothing;
end$$;
create or replace function public.ai_credit_available(p_account uuid)returns bigint language sql stable security definer set search_path=pg_catalog,public as $$
 select coalesce(sum(g.credits-coalesce((select sum(a.credits)from public.ai_credit_allocations a join public.ai_credit_reservations r on r.id=a.reservation_id where a.grant_id=g.id and r.status in('held','settled')),0)),0)
 from public.ai_credit_grants g where g.account_id=p_account and g.expires_at>now()
$$;
create or replace function public.ai_credit_balance()returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare a public.ai_credit_accounts;s public.ai_billing_settings; result jsonb;
begin
 if auth.uid()is null then raise exception 'Sign in to view AI credits'using errcode='42501';end if;
 perform public.ai_expire_credit_holds();
 insert into public.ai_credit_accounts(owner_id)values(auth.uid())on conflict do nothing;
 select * into a from public.ai_credit_accounts where owner_id=auth.uid();select * into s from public.ai_billing_settings where id;
 select jsonb_build_object('mode',case when a.charging_enabled and s.charging_enabled then 'enforced'else 'preview'end,
 'available',public.ai_credit_available(a.id),'reserved',coalesce((select sum(credits)from public.ai_credit_reservations where account_id=a.id and status='held'),0),
 'usedThisMonth',coalesce((select sum(credits)from public.ai_credit_reservations where account_id=a.id and status='settled'and finished_at>=date_trunc('month',now()at time zone 'UTC')at time zone 'UTC'),0),
 'dailyActionLimit',a.daily_action_limit,'monthlyCreditLimit',a.monthly_credit_limit,
 'todayActions',(select count(*)from public.ai_credit_reservations where account_id=a.id and created_at>=date_trunc('day',now()at time zone 'UTC')at time zone 'UTC'),
 'history',coalesce((select jsonb_agg(to_jsonb(e))from(select kind,credits,created_at from public.ai_credit_events where account_id=a.id order by created_at desc,id desc limit 30)e),'[]'::jsonb),
 'actions',coalesce((select jsonb_agg(jsonb_build_object('action',action,'credits',case when s.charging_enabled and a.charging_enabled and chargeable then credits else null end,'dailyLimit',daily_limit))from public.ai_credit_policies),'[]'::jsonb))into result;
 return result;
end$$;
create or replace function public.set_ai_spending_limits(p_daily integer,p_monthly integer)returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
begin
 if auth.uid()is null then raise exception 'Sign in to change spending limits'using errcode='42501';end if;
 if p_daily<0 or p_daily>10000 or p_monthly<0 or p_monthly>100000000 then raise exception 'Invalid spending limits'using errcode='22023';end if;
 perform 1 from public.ai_billing_settings where id for update;
 insert into public.ai_credit_accounts(owner_id)values(auth.uid())on conflict do nothing;
 update public.ai_credit_accounts set daily_action_limit=p_daily,monthly_credit_limit=p_monthly where owner_id=auth.uid();
 return public.ai_credit_balance();
end$$;
-- Service-only: all identity comes from the authenticated Edge Function, never a browser user ID.
create or replace function public.reserve_ai_credits(p_user uuid,p_request uuid,p_action text)returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare a public.ai_credit_accounts;s public.ai_billing_settings;p public.ai_credit_policies;r public.ai_credit_reservations;g record;remaining integer;take integer;cost integer;ceiling numeric;month_start timestamptz:=date_trunc('month',now()at time zone 'UTC')at time zone 'UTC';day_start timestamptz:=date_trunc('day',now()at time zone 'UTC')at time zone 'UTC';
begin
 select * into s from public.ai_billing_settings where id for update;
 perform public.ai_expire_credit_holds();
 if p_request is null or p_user is null then raise exception 'Invalid action identity'using errcode='22023';end if;
 if not exists(select 1 from auth.users where id=p_user and email_confirmed_at is not null)then raise exception 'Verify your email before using AI'using errcode='42501';end if;
 select * into p from public.ai_credit_policies where action=p_action;if not found then raise exception 'Unsupported AI action'using errcode='22023';end if;
 insert into public.ai_credit_accounts(owner_id)values(p_user)on conflict do nothing;
 select * into a from public.ai_credit_accounts where owner_id=p_user for update;
 select * into r from public.ai_credit_reservations where account_id=a.id and request_key=p_request;
 if found then
  if r.action<>p_action then raise exception 'Request key belongs to a different action'using errcode='22023';end if;
  return jsonb_build_object('id',r.id,'duplicate',true,'status',r.status,'credits',r.credits,'enforced',r.enforced,'budgeted',s.monthly_usd_limit is not null or a.monthly_usd_limit is not null);
 end if;
 if(select count(*)from public.ai_credit_reservations where account_id=a.id and action=p_action and created_at>=day_start)>=p.daily_limit then raise exception 'Daily limit reached for this AI action'using errcode='P0001';end if;
 if a.daily_action_limit is not null and(select count(*)from public.ai_credit_reservations where account_id=a.id and created_at>=day_start)>=a.daily_action_limit then raise exception 'Your daily AI limit has been reached'using errcode='P0001';end if;
 cost:=case when s.charging_enabled and a.charging_enabled and p.chargeable then p.credits else 0 end;
 if cost is null then raise exception 'Credit pricing is not configured for this action'using errcode='P0001';end if;
 -- A chat tool step is not a complete customer action: never turn on per-step charging accidentally.
 if s.charging_enabled and a.charging_enabled and not p.chargeable then raise exception 'This AI action is not ready for paid credits'using errcode='P0001';end if;
 if a.monthly_credit_limit is not null and cost+(select coalesce(sum(credits),0)from public.ai_credit_reservations where account_id=a.id and (status='held'or(status='settled'and finished_at>=month_start)))>a.monthly_credit_limit then raise exception 'Your monthly credit limit has been reached'using errcode='P0001';end if;
 if public.ai_credit_available(a.id)<cost then raise exception 'Not enough AI credits'using errcode='P0001';end if;
 ceiling:=coalesce(p.max_cost_usd,0);
 if (s.monthly_usd_limit is not null or a.monthly_usd_limit is not null)and(p.max_cost_usd is null or p.max_cost_usd<=0)then raise exception 'AI cost ceiling is not configured; spending protection paused this action'using errcode='P0001';end if;
 if s.monthly_usd_limit is not null and ceiling+(select coalesce(sum(case when status='held'then budget_reserved_usd else coalesce(budget_spent_usd,budget_reserved_usd)end),0)from public.ai_credit_reservations where(status='held'or coalesce(finished_at,created_at)>=month_start))>s.monthly_usd_limit then raise exception 'The monthly AI spending ceiling has been reached'using errcode='P0001';end if;
 if a.monthly_usd_limit is not null and ceiling+(select coalesce(sum(case when status='held'then budget_reserved_usd else coalesce(budget_spent_usd,budget_reserved_usd)end),0)from public.ai_credit_reservations where account_id=a.id and(status='held'or coalesce(finished_at,created_at)>=month_start))>a.monthly_usd_limit then raise exception 'Your monthly AI spending ceiling has been reached'using errcode='P0001';end if;
 insert into public.ai_credit_reservations(account_id,request_key,action,credits,budget_reserved_usd,enforced)values(a.id,p_request,p_action,cost,ceiling,s.charging_enabled and a.charging_enabled)returning * into r;
 remaining:=cost;
 for g in select x.*,x.credits-coalesce((select sum(z.credits)from public.ai_credit_allocations z join public.ai_credit_reservations q on q.id=z.reservation_id where z.grant_id=x.id and q.status in('held','settled')),0)as available from public.ai_credit_grants x where x.account_id=a.id and x.expires_at>now()order by x.expires_at,x.id loop
  exit when remaining=0;take:=least(remaining,g.available);if take>0 then insert into public.ai_credit_allocations values(r.id,g.id,take);remaining:=remaining-take;end if;
 end loop;
 if remaining<>0 then raise exception 'Credit reservation could not be completed'using errcode='P0001';end if;
 insert into public.ai_credit_events(account_id,reservation_id,kind,credits)values(a.id,r.id,'reserve',-cost);
 return jsonb_build_object('id',r.id,'duplicate',false,'status','held','credits',cost,'enforced',r.enforced,'budgeted',s.monthly_usd_limit is not null or a.monthly_usd_limit is not null);
end$$;
-- Settlement is idempotent and uses the provider log, not costs submitted by the browser.
create or replace function public.finish_ai_credits(p_reservation uuid,p_success boolean,p_attempted boolean)returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare r public.ai_credit_reservations;spent numeric;missing bigint;total bigint;
begin
 perform 1 from public.ai_billing_settings where id for update;
 select * into r from public.ai_credit_reservations where id=p_reservation for update;if not found then raise exception 'AI reservation not found'using errcode='P0002';end if;
 if r.status<>'held'then return jsonb_build_object('status',r.status,'duplicate',true);end if;
 select count(*),count(*)filter(where cost_usd is null),coalesce(sum(cost_usd),0)into total,missing,spent from public.ai_usage_events where invocation_id=r.id and user_id=(select owner_id from public.ai_credit_accounts where id=r.account_id);
 spent:=spent*1.25; -- safety headroom on estimates; this is budget accounting, not an invoice amount
 if not p_attempted and total=0 then spent:=0;elsif missing>0 or total=0 then spent:=greatest(spent,r.budget_reserved_usd);end if;
 update public.ai_credit_reservations set status=case when p_success and expires_at>now()then 'settled'else 'released'end,finished_at=now(),budget_spent_usd=spent where id=r.id returning * into r;
 insert into public.ai_credit_events(account_id,reservation_id,kind,credits)values(r.account_id,r.id,case when r.status='settled'then 'settle'else 'release'end,case when r.status='settled'then 0 else r.credits end)on conflict do nothing;
 return jsonb_build_object('status',r.status,'duplicate',false);
end$$;
create or replace function public.admin_grant_ai_credits(p_user uuid,p_credits integer,p_source text,p_expires timestamptz)returns uuid language plpgsql security definer set search_path=pg_catalog,public as $$
declare a uuid;g public.ai_credit_grants;
begin
 if not public.is_superadmin()then raise exception 'Super admin access required'using errcode='42501';end if;
 if p_credits is null or p_credits<1 or p_credits>100000000 or p_expires is null or p_expires<=now()or p_source is null or length(p_source)not between 1 and 200 then raise exception 'Invalid credit grant'using errcode='22023';end if;
 perform 1 from public.ai_billing_settings where id for update;
 insert into public.ai_credit_accounts(owner_id)values(p_user)on conflict do nothing;
 select id into a from public.ai_credit_accounts where owner_id=p_user for update;
 select * into g from public.ai_credit_grants where account_id=a and source=p_source;
 if found then if g.credits<>p_credits or g.expires_at<>p_expires then raise exception 'Credit grant reference already used with different values'using errcode='22023';end if;return g.id;end if;
 insert into public.ai_credit_grants(account_id,source,credits,expires_at)values(a,p_source,p_credits,p_expires)returning * into g;
 insert into public.ai_credit_events(account_id,grant_id,kind,credits)values(a,g.id,'grant',p_credits);
 return g.id;
end$$;
create or replace function public.admin_refund_ai_credits(p_reservation uuid)returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare r public.ai_credit_reservations;
begin
 if not public.is_superadmin()then raise exception 'Super admin access required'using errcode='42501';end if;
 perform 1 from public.ai_billing_settings where id for update;
 select * into r from public.ai_credit_reservations where id=p_reservation for update;if not found then raise exception 'AI reservation not found'using errcode='P0002';end if;
 if r.status in('released','refunded')then return jsonb_build_object('status',r.status,'duplicate',true);end if;
 if r.status<>'settled'then raise exception 'Only completed actions can be refunded'using errcode='22023';end if;
 update public.ai_credit_reservations set status='refunded'where id=r.id;
 insert into public.ai_credit_events(account_id,reservation_id,kind,credits)values(r.account_id,r.id,'refund',r.credits)on conflict do nothing;
 return jsonb_build_object('status','refunded','duplicate',false);
end$$;
revoke all on function public.ai_expire_credit_holds(),public.ai_credit_available(uuid),public.reserve_ai_credits(uuid,uuid,text),public.finish_ai_credits(uuid,boolean,boolean)from public,anon,authenticated;
grant execute on function public.ai_expire_credit_holds(),public.ai_credit_available(uuid),public.reserve_ai_credits(uuid,uuid,text),public.finish_ai_credits(uuid,boolean,boolean)to service_role;
revoke all on function public.ai_credit_balance(),public.set_ai_spending_limits(integer,integer),public.admin_grant_ai_credits(uuid,integer,text,timestamptz),public.admin_refund_ai_credits(uuid)from public,anon;
grant execute on function public.ai_credit_balance(),public.set_ai_spending_limits(integer,integer),public.admin_grant_ai_credits(uuid,integer,text,timestamptz),public.admin_refund_ai_credits(uuid)to authenticated;
notify pgrst,'reload schema';
