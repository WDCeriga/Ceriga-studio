-- Correct conservative provider accounting without enabling customer charging or increasing caps.
alter table public.ai_usage_events drop constraint if exists ai_usage_events_provider_check;
alter table public.ai_usage_events add constraint ai_usage_events_provider_check check(provider in('openai','openrouter'));
alter table public.ai_usage_events drop constraint if exists ai_usage_events_cost_basis_check;
alter table public.ai_usage_events add constraint ai_usage_events_cost_basis_check check(cost_basis in('unpriced','token_estimate','rejected_request','provider_reported'));
-- The original anonymous consistency check must admit explicitly classified zero-cost rejections.
do $$declare c record;begin
 for c in select conname from pg_constraint where conrelid='public.ai_usage_events'::regclass and contype='c'and pg_get_constraintdef(oid)like '%cost_basis%cost_usd%'loop execute format('alter table public.ai_usage_events drop constraint %I',c.conname);end loop;
end$$;
alter table public.ai_usage_events add constraint ai_usage_events_cost_consistency check(
 (cost_basis='unpriced'and cost_usd is null)or(cost_basis in('token_estimate','provider_reported')and cost_usd is not null)or(cost_basis='rejected_request'and cost_usd=0));
-- Historical invalid HTTP 400 requests have no inference usage. Keep the attempt and its HTTP status.
-- Do not reclassify timeouts, rate limits, 5xx failures or incomplete successful responses.
update public.ai_usage_events set cost_usd=0,cost_basis='rejected_request'
 where provider='openai'and status='failed'and http_status=400 and cost_basis='unpriced'
 and input_tokens is null and output_tokens is null and image_count is null;
create table if not exists public.ai_budget_reconciliations(
 id uuid primary key default gen_random_uuid(),reservation_id uuid not null references public.ai_credit_reservations(id)on delete cascade,
 previous_usd numeric(18,9)not null,new_usd numeric(18,9)not null,reason text not null,created_at timestamptz not null default now());
alter table public.ai_budget_reconciliations enable row level security;
revoke all on public.ai_budget_reconciliations from public,anon,authenticated;
grant select,insert,update,delete on public.ai_budget_reconciliations to service_role;
select public.apply_superadmin_access();
revoke all on function public.apply_superadmin_access()from public,anon,authenticated;
create or replace function public.ai_reconcile_provider_budget()returns integer language plpgsql security definer set search_path=pg_catalog,public as $$
declare x record;amount numeric;n integer:=0;
begin
 perform 1 from public.ai_billing_settings where id for update;
 for x in select r.id,r.budget_spent_usd,r.budget_reserved_usd,r.billing_only,
 count(u.request_id)as total,count(*)filter(where u.request_id is not null and u.cost_usd is null)as missing,coalesce(sum(u.cost_usd),0)as priced
 from public.ai_credit_reservations r join public.ai_credit_accounts a on a.id=r.account_id
 left join public.ai_usage_events u on u.invocation_id=r.id and u.user_id=a.owner_id
 where r.status<>'held' group by r.id loop
  -- Missing telemetry retains the full bound. Late complete telemetry can safely replace it.
  amount:=case when x.billing_only then 0 when x.total=0 then x.budget_spent_usd when x.missing>0 then greatest(x.priced*1.25,x.budget_reserved_usd)else x.priced*1.25 end;
  if amount is distinct from x.budget_spent_usd then
   insert into public.ai_budget_reconciliations(reservation_id,previous_usd,new_usd,reason)values(x.id,coalesce(x.budget_spent_usd,0),amount,'Usage evidence reconciliation; 25% estimate headroom retained');
   update public.ai_credit_reservations set budget_spent_usd=amount,provider_attempted=provider_attempted or x.total>0 where id=x.id;n:=n+1;
  end if;
 end loop;
 return n;
end$$;
revoke all on function public.ai_reconcile_provider_budget()from public,anon,authenticated;
grant execute on function public.ai_reconcile_provider_budget()to service_role;
create or replace function public.finish_ai_credits(p_reservation uuid,p_success boolean,p_attempted boolean)returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare r public.ai_credit_reservations;spent numeric;missing bigint;total bigint;
begin
 perform 1 from public.ai_billing_settings where id for update;
 select * into r from public.ai_credit_reservations where id=p_reservation for update;if not found then raise exception 'AI reservation not found'using errcode='P0002';end if;
 if r.status<>'held'then perform public.ai_reconcile_provider_budget(); return jsonb_build_object('status',r.status,'duplicate',true);end if;
 select count(*),count(*)filter(where cost_usd is null),coalesce(sum(cost_usd),0)into total,missing,spent from public.ai_usage_events where invocation_id=r.id and user_id=(select owner_id from public.ai_credit_accounts where id=r.account_id);
 spent:=spent*1.25; -- safety headroom on estimates; this is budget accounting, not an invoice amount
 if not p_attempted and total=0 then spent:=0;elsif missing>0 or total=0 then spent:=greatest(spent,r.budget_reserved_usd);end if;
 update public.ai_credit_reservations set status=case when p_success and expires_at>now()then 'settled'else 'released'end,finished_at=now(),budget_spent_usd=spent,provider_attempted=(p_attempted or total>0) where id=r.id returning * into r;
 insert into public.ai_credit_events(account_id,reservation_id,kind,credits)values(r.account_id,r.id,case when r.status='settled'then 'settle'else 'release'end,case when r.status='settled'then 0 else r.credits end)on conflict do nothing;
 return jsonb_build_object('status',r.status,'duplicate',false);
end$$;

alter table public.ai_customer_requests drop constraint if exists ai_customer_requests_kind_check;
alter table public.ai_customer_requests add constraint ai_customer_requests_kind_check check(kind in('support_chat','assistant','artwork_image','real_view','custom_part','photo_mockup','photo_regions','techpack_analysis','techpack_review','techpack_submit'));
insert into public.ai_credit_policies(action,credits,max_cost_usd,daily_limit,chargeable)values('support_chat',null,0.25,30,true),('request:support_chat',null,0,30,true)on conflict(action)do nothing;
create or replace function public.reserve_ai_credits_v2(p_user uuid,p_request uuid,p_action text,p_customer_request uuid,p_billing_only boolean,p_stage text)returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare q public.ai_customer_requests;parent_cost integer; a public.ai_credit_accounts;s public.ai_billing_settings;p public.ai_credit_policies;r public.ai_credit_reservations;g record;remaining integer;take integer;cost integer;ceiling numeric;month_start timestamptz:=date_trunc('month',now()at time zone 'UTC')at time zone 'UTC';day_start timestamptz:=date_trunc('day',now()at time zone 'UTC')at time zone 'UTC';
begin
 select * into s from public.ai_billing_settings where id for update;
 perform public.ai_expire_credit_holds();perform public.ai_reconcile_provider_budget();
 if p_request is null or p_user is null then raise exception 'Invalid action identity'using errcode='22023';end if;
 if not exists(select 1 from auth.users where id=p_user and email_confirmed_at is not null)then raise exception 'Verify your email before using AI'using errcode='42501';end if;
 select * into p from public.ai_credit_policies where action=p_action;if not found then raise exception 'Unsupported AI action'using errcode='22023';end if;
 if p_customer_request is not null then
  select x.* into q from public.ai_customer_requests x join public.ai_credit_accounts owner_ac on owner_ac.id=x.account_id where x.id=p_customer_request and owner_ac.owner_id=p_user for update of x;
  if not found or q.state not in('accepted','active')or q.expires_at<=now()then raise exception 'This request is not approved or has expired. Review its price again'using errcode='P0001';end if;
  if p_billing_only then
   if p_action<>'request:'||q.kind or p_request<>q.id then raise exception 'Invalid customer credit reservation'using errcode='22023';end if;
  else
   if not public.ai_request_stage_allowed(q.kind,p_action,p_stage)or(q.kind in('photo_mockup','photo_regions')and not(split_part(p_stage,':',2)=any(q.views)))then raise exception 'This AI step does not belong to the approved request'using errcode='42501';end if;
   if q.state='accepted'then
    perform public.reserve_ai_credits_v2(p_user,q.id,'request:'||q.kind,q.id,true,'request');
    update public.ai_customer_requests set state='active',reservation_id=(select id from public.ai_credit_reservations where customer_request_id=q.id and billing_only),expires_at=now()+interval '60 minutes'where id=q.id returning * into q;
   end if;
  end if;
 elsif p_billing_only or p_action like 'request:%'then raise exception 'An approved customer request is required'using errcode='42501';
 end if;

 insert into public.ai_credit_accounts(owner_id)values(p_user)on conflict do nothing;
 select * into a from public.ai_credit_accounts where owner_id=p_user for update;
 select * into r from public.ai_credit_reservations where account_id=a.id and request_key=p_request;
 if found then
  if r.action<>p_action then raise exception 'Request key belongs to a different action'using errcode='22023';end if;
  return jsonb_build_object('id',r.id,'duplicate',true,'status',r.status,'credits',r.credits,'enforced',r.enforced,'budgeted',s.monthly_usd_limit is not null or a.monthly_usd_limit is not null);
 end if;

 if not p_billing_only and p_customer_request is not null then
  if q.kind in('support_chat','artwork_image','real_view','techpack_analysis','techpack_review','techpack_submit')and exists(select 1 from public.ai_credit_reservations where customer_request_id=q.id and not billing_only)then raise exception 'This request has already started its generation'using errcode='P0001';end if;
  if(q.kind='custom_part'or(q.kind='assistant'and p_action='assistant_step'))and exists(select 1 from public.ai_credit_reservations where customer_request_id=q.id and not billing_only and status='held')then raise exception 'This request still has work in progress'using errcode='P0001';end if;
 end if;
 if not p_billing_only and p_customer_request is not null and(select count(*)from public.ai_credit_reservations where customer_request_id=q.id and not billing_only)>=40 then raise exception 'This request reached its processing limit. Start a new request to continue'using errcode='P0001';end if;
 if not p_billing_only and p_customer_request is not null and q.kind in('photo_mockup','photo_regions')and exists(select 1 from public.ai_credit_reservations where customer_request_id=q.id and execution_stage=p_stage)then raise exception 'This upload stage has already been processed'using errcode='P0001';end if;
 if not p_billing_only and p_customer_request is not null and q.kind='custom_part'and(select count(*)from public.ai_credit_reservations where customer_request_id=q.id and not billing_only)>=8 then raise exception 'This custom part reached its processing limit'using errcode='P0001';end if;
 if(select count(*)from public.ai_credit_reservations where account_id=a.id and action=p_action and created_at>=day_start)>=p.daily_limit then raise exception 'Daily limit reached for this AI action'using errcode='P0001';end if;
 if (p_customer_request is null or p_billing_only)and a.daily_action_limit is not null and(select count(*)from public.ai_credit_reservations where account_id=a.id and(customer_request_id is null or billing_only)and created_at>=day_start)>=a.daily_action_limit then raise exception 'Your daily AI limit has been reached'using errcode='P0001';end if;
 cost:=case when p_billing_only then q.credits when p_customer_request is not null then 0 when s.charging_enabled and a.charging_enabled and p.chargeable then p.credits else 0 end;
 if cost is null then raise exception 'Credit pricing is not configured for this action'using errcode='P0001';end if;
 -- A chat tool step is not a complete customer action: never turn on per-step charging accidentally.
 if p_customer_request is null and s.charging_enabled and a.charging_enabled and not p.chargeable then raise exception 'This AI action is not ready for paid credits'using errcode='P0001';end if;
 if a.monthly_credit_limit is not null and cost+(select coalesce(sum(credits),0)from public.ai_credit_reservations where account_id=a.id and (status='held'or(status='settled'and finished_at>=month_start)))>a.monthly_credit_limit then raise exception 'Your monthly credit limit has been reached'using errcode='P0001';end if;
 if public.ai_credit_available(a.id)<cost then raise exception 'Not enough AI credits'using errcode='P0001';end if;
 ceiling:=case when p_billing_only then 0 else coalesce(p.max_cost_usd,0)end;
 if not p_billing_only and (s.monthly_usd_limit is not null or a.monthly_usd_limit is not null)and(p.max_cost_usd is null or p.max_cost_usd<=0)then raise exception 'AI cost ceiling is not configured; spending protection paused this action'using errcode='P0001';end if;
 if s.monthly_usd_limit is not null and ceiling+(select coalesce(sum(case when status='held'then budget_reserved_usd else coalesce(budget_spent_usd,budget_reserved_usd)end),0)from public.ai_credit_reservations where(status='held'or coalesce(finished_at,created_at)>=month_start))>s.monthly_usd_limit then raise exception 'The monthly AI spending ceiling has been reached'using errcode='P0001';end if;
 if a.monthly_usd_limit is not null and ceiling+(select coalesce(sum(case when status='held'then budget_reserved_usd else coalesce(budget_spent_usd,budget_reserved_usd)end),0)from public.ai_credit_reservations where account_id=a.id and(status='held'or coalesce(finished_at,created_at)>=month_start))>a.monthly_usd_limit then raise exception 'Your monthly AI spending ceiling has been reached'using errcode='P0001';end if;
 insert into public.ai_credit_reservations(account_id,request_key,action,credits,budget_reserved_usd,enforced,customer_request_id,billing_only,execution_stage,expires_at)values(a.id,p_request,p_action,cost,ceiling,case when p_billing_only then q.enforced when p_customer_request is not null then false else s.charging_enabled and a.charging_enabled end,p_customer_request,p_billing_only,p_stage,case when p_billing_only then q.expires_at else now()+interval '15 minutes'end)returning * into r;
 remaining:=cost;
 for g in select x.*,x.credits-coalesce((select sum(z.credits)from public.ai_credit_allocations z join public.ai_credit_reservations alloc_r on alloc_r.id=z.reservation_id where z.grant_id=x.id and alloc_r.status in('held','settled')),0)as available from public.ai_credit_grants x where x.account_id=a.id and x.expires_at>now()order by x.expires_at,x.id loop
  exit when remaining=0;take:=least(remaining,g.available);if take>0 then insert into public.ai_credit_allocations values(r.id,g.id,take);remaining:=remaining-take;end if;
 end loop;
 if remaining<>0 then raise exception 'Credit reservation could not be completed'using errcode='P0001';end if;
 insert into public.ai_credit_events(account_id,reservation_id,kind,credits)values(a.id,r.id,'reserve',-cost);
 return jsonb_build_object('id',r.id,'duplicate',false,'status','held','credits',cost,'enforced',r.enforced,'budgeted',s.monthly_usd_limit is not null or a.monthly_usd_limit is not null);
end$$;
create or replace function public.admin_ai_provider_budget()returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare s public.ai_billing_settings; m timestamptz:=date_trunc('month',now()at time zone 'UTC')at time zone 'UTC';result jsonb;
begin
 if not public.is_superadmin()then raise exception 'Super admin access required'using errcode='42501';end if;
 perform public.ai_expire_credit_holds();perform public.ai_reconcile_provider_budget();
 select * into s from public.ai_billing_settings where id;
 select jsonb_build_object('limitUsd',s.monthly_usd_limit,'chargingEnabled',s.charging_enabled,
 'spentUsd',coalesce(sum(budget_spent_usd)filter(where status<>'held'and coalesce(finished_at,created_at)>=m),0),
 'heldUsd',coalesce(sum(budget_reserved_usd)filter(where status='held'),0),
 'estimatedProviderUsd',(select coalesce(sum(cost_usd),0)from public.ai_usage_events where started_at>=m),
 'uncertainUsd',coalesce(sum(budget_spent_usd)filter(where status<>'held'and coalesce(finished_at,created_at)>=m and exists(select 1 from public.ai_usage_events u where u.invocation_id=ai_credit_reservations.id and u.cost_usd is null)),0),
 'rejectedAttempts',(select count(*)from public.ai_usage_events where started_at>=m and cost_basis='rejected_request'),
 'reconciliationCount',(select count(*)from public.ai_budget_reconciliations where created_at>=m),
 'resetsAt',m+interval '1 month',
 'unpricedCalls',(select count(*)from public.ai_usage_events where started_at>=m and cost_usd is null))into result from public.ai_credit_reservations;
 return result;
end$$;

select public.ai_reconcile_provider_budget();
notify pgrst,'reload schema';
