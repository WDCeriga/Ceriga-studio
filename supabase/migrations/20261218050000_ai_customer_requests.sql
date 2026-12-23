-- Customer requests group provider attempts; this migration does not enable charging or invent prices.
create table if not exists public.ai_customer_requests(
 id uuid primary key default gen_random_uuid(),account_id uuid not null references public.ai_credit_accounts(id)on delete cascade,
 request_key uuid not null,kind text not null check(kind in('assistant','artwork_image','real_view','custom_part','photo_mockup','photo_regions','techpack_analysis','techpack_review','techpack_submit')),
 state text not null default 'quoted'check(state in('quoted','accepted','active','succeeded','failed','cancelled','expired')),
 credits integer not null check(credits>=0),enforced boolean not null,policy_credits integer,
 views text[] not null default array['front']::text[],completed_stages text[] not null default '{}'::text[],
 reservation_id uuid references public.ai_credit_reservations(id)on delete set null,
 expires_at timestamptz not null default now()+interval '5 minutes',created_at timestamptz not null default now(),finished_at timestamptz,
 unique(account_id,request_key)
);
alter table public.ai_customer_requests add column if not exists views text[] not null default array['front']::text[];
alter table public.ai_customer_requests add column if not exists completed_stages text[] not null default '{}'::text[];
alter table public.ai_credit_reservations add column if not exists customer_request_id uuid references public.ai_customer_requests(id)on delete set null;
alter table public.ai_credit_reservations add column if not exists billing_only boolean not null default false;
alter table public.ai_credit_reservations add column if not exists execution_stage text;
alter table public.ai_credit_reservations add column if not exists provider_attempted boolean not null default false;
create index if not exists ai_customer_requests_owner_created on public.ai_customer_requests(account_id,created_at desc);
create index if not exists ai_credit_reservations_customer_request on public.ai_credit_reservations(customer_request_id);
create unique index if not exists ai_credit_customer_hold_once on public.ai_credit_reservations(customer_request_id)where billing_only;
alter table public.ai_customer_requests enable row level security;
revoke all on public.ai_customer_requests from public,anon,authenticated;
grant select,insert,update,delete on public.ai_customer_requests to service_role;
select public.apply_superadmin_access();
revoke all on function public.apply_superadmin_access()from public,anon,authenticated;
insert into public.ai_credit_policies(action,daily_limit,max_cost_usd,chargeable)
select 'request:'||kind,cap,0,true from(values('assistant',40),('artwork_image',40),('real_view',20),('custom_part',20),('photo_mockup',20),('photo_regions',30),('techpack_analysis',20),('techpack_review',60),('techpack_submit',60))v(kind,cap)
on conflict(action)do nothing;
create or replace function public.ai_request_stage_allowed(k text,a text,s text)returns boolean language sql immutable as $$select case
 when k='assistant'then(a='assistant_step'and s='assistant_step')or(a='artwork_image'and s='artwork_image')or(a='custom_part'and s='custom_part')
 when k in('photo_mockup','photo_regions')then a='photo_to_mockup'and s in('photo_trace:front','photo_trace:back','photo_regions:front','photo_regions:back')and(k<>'photo_regions'or s like 'photo_regions:%')
 when k='custom_part'then a='custom_part'and s='custom_part'
 else a=k and s=k end$$;
create or replace function public.reserve_ai_credits_v2(p_user uuid,p_request uuid,p_action text,p_customer_request uuid,p_billing_only boolean,p_stage text)returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare q public.ai_customer_requests;parent_cost integer; a public.ai_credit_accounts;s public.ai_billing_settings;p public.ai_credit_policies;r public.ai_credit_reservations;g record;remaining integer;take integer;cost integer;ceiling numeric;month_start timestamptz:=date_trunc('month',now()at time zone 'UTC')at time zone 'UTC';day_start timestamptz:=date_trunc('day',now()at time zone 'UTC')at time zone 'UTC';
begin
 select * into s from public.ai_billing_settings where id for update;
 perform public.ai_expire_credit_holds();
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
  if q.kind in('artwork_image','real_view','techpack_analysis','techpack_review','techpack_submit')and exists(select 1 from public.ai_credit_reservations where customer_request_id=q.id and not billing_only)then raise exception 'This request has already started its generation'using errcode='P0001';end if;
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
create or replace function public.finish_ai_credits(p_reservation uuid,p_success boolean,p_attempted boolean)returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare r public.ai_credit_reservations;spent numeric;missing bigint;total bigint;
begin
 perform 1 from public.ai_billing_settings where id for update;
 select * into r from public.ai_credit_reservations where id=p_reservation for update;if not found then raise exception 'AI reservation not found'using errcode='P0002';end if;
 if r.status<>'held'then return jsonb_build_object('status',r.status,'duplicate',true);end if;
 select count(*),count(*)filter(where cost_usd is null),coalesce(sum(cost_usd),0)into total,missing,spent from public.ai_usage_events where invocation_id=r.id and user_id=(select owner_id from public.ai_credit_accounts where id=r.account_id);
 spent:=spent*1.25; -- safety headroom on estimates; this is budget accounting, not an invoice amount
 if not p_attempted and total=0 then spent:=0;elsif missing>0 or total=0 then spent:=greatest(spent,r.budget_reserved_usd);end if;
 update public.ai_credit_reservations set status=case when p_success and expires_at>now()then 'settled'else 'released'end,finished_at=now(),budget_spent_usd=spent,provider_attempted=(p_attempted or total>0) where id=r.id returning * into r;
 insert into public.ai_credit_events(account_id,reservation_id,kind,credits)values(r.account_id,r.id,case when r.status='settled'then 'settle'else 'release'end,case when r.status='settled'then 0 else r.credits end)on conflict do nothing;
 return jsonb_build_object('status',r.status,'duplicate',false);
end$$;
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
 'todayActions',(select count(*)from public.ai_credit_reservations where account_id=a.id and(customer_request_id is null or billing_only)and created_at>=date_trunc('day',now()at time zone 'UTC')at time zone 'UTC'),
 'history',coalesce((select jsonb_agg(to_jsonb(e))from(select kind,credits,created_at from public.ai_credit_events where account_id=a.id and(reservation_id is null or exists(select 1 from public.ai_credit_reservations r where r.id=reservation_id and(r.customer_request_id is null or r.billing_only)))order by created_at desc,id desc limit 30)e),'[]'::jsonb),
 'actions',coalesce((select jsonb_agg(jsonb_build_object('action',action,'credits',case when s.charging_enabled and a.charging_enabled and chargeable then credits else null end,'dailyLimit',daily_limit))from public.ai_credit_policies),'[]'::jsonb))into result;
 return result;
end$$;
-- Safe quote/status views never expose provider costs, prompts or other accounts.
create or replace function public.ai_customer_quote_json(p_id uuid)returns jsonb language sql stable security definer set search_path=pg_catalog,public as $$
 select jsonb_build_object('id',q.id,'kind',q.kind,'status',case when q.state in('quoted','accepted','active')and q.expires_at<=now()then 'expired'else q.state end,'credits',q.credits,'enforced',q.enforced,'expiresAt',q.expires_at,'available',public.ai_credit_available(q.account_id),'views',q.views)from public.ai_customer_requests q where q.id=p_id
$$;
create or replace function public.quote_ai_customer_request(p_kind text,p_key uuid,p_views text[] default array['front']::text[])returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare a public.ai_credit_accounts;s public.ai_billing_settings;p public.ai_credit_policies;q public.ai_customer_requests;cost integer;
begin
 if auth.uid()is null or not exists(select 1 from auth.users where id=auth.uid()and email_confirmed_at is not null)then raise exception 'Sign in and verify your email to review AI prices'using errcode='42501';end if;
 if p_views is null or array_ndims(p_views)<>1 or(p_kind='photo_regions'and cardinality(p_views)<>1)or cardinality(p_views)not between 1 and 2 or exists(select 1 from unnest(p_views)v where v not in('front','back'))or cardinality(p_views)<>(select count(distinct v)from unnest(p_views)v)then raise exception 'Choose valid garment views'using errcode='22023';end if;
 if p_key is null then raise exception 'A request identity is required'using errcode='22023';end if;
 select * into s from public.ai_billing_settings where id for update;perform public.ai_expire_credit_holds();
 select * into p from public.ai_credit_policies where action='request:'||p_kind;if not found then raise exception 'Unsupported customer request'using errcode='22023';end if;
 insert into public.ai_credit_accounts(owner_id)values(auth.uid())on conflict do nothing;select * into a from public.ai_credit_accounts where owner_id=auth.uid()for update;
 select * into q from public.ai_customer_requests where account_id=a.id and request_key=p_key;
 if found then if q.kind<>p_kind or q.views<>p_views then raise exception 'This request identity belongs to a different action'using errcode='22023';end if;return public.ai_customer_quote_json(q.id);end if;
 if(select count(*)from public.ai_customer_requests where account_id=a.id and state in('quoted','accepted','active')and expires_at>now())>=30 then raise exception 'Too many open price reviews. Close an earlier review first'using errcode='P0001';end if;
 if(select count(*)from public.ai_customer_requests where account_id=a.id and created_at>=now()-interval '1 hour')>=200 then raise exception 'Too many price reviews. Please try again later'using errcode='P0001';end if;
 cost:=case when s.charging_enabled and a.charging_enabled then p.credits*case when p_kind='photo_mockup'then cardinality(p_views)else 1 end else 0 end;
 if cost is null then raise exception 'Credit pricing is not configured for this action'using errcode='P0001';end if;
 insert into public.ai_customer_requests(account_id,request_key,kind,credits,enforced,policy_credits,views)values(a.id,p_key,p_kind,cost,s.charging_enabled and a.charging_enabled,p.credits,p_views)returning * into q;
 return public.ai_customer_quote_json(q.id);
end$$;
create or replace function public.accept_ai_customer_request(p_id uuid,p_expected integer)returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare q public.ai_customer_requests;a public.ai_credit_accounts;s public.ai_billing_settings;p public.ai_credit_policies;
begin
 select * into s from public.ai_billing_settings where id for update;
 select x.* into q from public.ai_customer_requests x join public.ai_credit_accounts owner_ac on owner_ac.id=x.account_id where x.id=p_id and owner_ac.owner_id=auth.uid()for update of x;
 if not found then raise exception 'Price review not found'using errcode='42501';end if;
 if q.credits is distinct from p_expected then raise exception 'The approved price does not match this quote'using errcode='P0001';end if;
 if q.state in('accepted','active')and q.expires_at>now()then return public.ai_customer_quote_json(q.id);end if;
 if q.state<>'quoted'or q.expires_at<=now()then raise exception 'This price review expired. Review the price again'using errcode='P0001';end if;
 select * into a from public.ai_credit_accounts where id=q.account_id;select * into p from public.ai_credit_policies where action='request:'||q.kind;
 if q.enforced is distinct from(s.charging_enabled and a.charging_enabled)or q.policy_credits is distinct from p.credits then raise exception 'The price changed. Review the updated price before continuing'using errcode='P0001';end if;
 if public.ai_credit_available(a.id)<q.credits then raise exception 'Not enough AI credits'using errcode='P0001';end if;
 update public.ai_customer_requests set state='accepted',expires_at=now()+interval '60 minutes'where id=q.id;
 return public.ai_customer_quote_json(q.id);
end$$;
create or replace function public.complete_ai_customer_request(p_user uuid,p_id uuid,p_success boolean,p_stage text)returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare q public.ai_customer_requests;r record;attempted boolean;terminal boolean;
begin
 perform 1 from public.ai_billing_settings where id for update;
 select x.* into q from public.ai_customer_requests x join public.ai_credit_accounts owner_ac on owner_ac.id=x.account_id where x.id=p_id and owner_ac.owner_id=p_user for update of x;
 if not found then raise exception 'Customer request not found'using errcode='42501';end if;
 if q.state in('succeeded','failed','cancelled','expired')then return public.ai_customer_quote_json(q.id);end if;
 if p_success and q.state='quoted'then raise exception 'Review the credit price first'using errcode='P0001';end if;
 if p_success and not(p_stage=any(q.completed_stages))then update public.ai_customer_requests set completed_stages=array_append(completed_stages,p_stage)where id=q.id returning * into q;end if;
 terminal:=case q.kind when 'assistant'then p_stage='assistant_final'when 'photo_mockup'then not exists(select 1 from unnest(q.views)v where not(('photo_regions:'||v)=any(q.completed_stages)))when 'photo_regions'then p_stage='photo_regions:'||q.views[1]when 'custom_part'then p_stage='custom_part'else p_stage=q.kind end;
 if p_success and not terminal then return public.ai_customer_quote_json(q.id);end if;
 if not p_success and q.kind='assistant'and p_stage in('artwork_image','custom_part','custom_preview')then return public.ai_customer_quote_json(q.id);end if;
 if p_success and exists(select 1 from public.ai_credit_reservations where customer_request_id=q.id and not billing_only and status='held')then raise exception 'This request still has work in progress'using errcode='P0001';end if;
 if not p_success then
  for r in select id from public.ai_credit_reservations where customer_request_id=q.id and not billing_only and status='held'loop perform public.finish_ai_credits(r.id,false,true);end loop;
 end if;
 select exists(select 1 from public.ai_credit_reservations where customer_request_id=q.id and not billing_only and provider_attempted)into attempted;
 if q.reservation_id is not null then perform public.finish_ai_credits(q.reservation_id,p_success and attempted,attempted);end if;
 update public.ai_customer_requests set state=case when expires_at<=now()then 'expired'when p_success then 'succeeded'when p_stage='cancel'then 'cancelled'else 'failed'end,finished_at=now()where id=q.id;
 return public.ai_customer_quote_json(q.id);
end$$;
create or replace function public.cancel_ai_customer_request(p_id uuid)returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
begin
 if auth.uid()is null then raise exception 'Sign in to cancel this request'using errcode='42501';end if;
 return public.complete_ai_customer_request(auth.uid(),p_id,false,'cancel');
end$$;
create or replace function public.ai_customer_request_history()returns jsonb language sql stable security definer set search_path=pg_catalog,public as $$
 select coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb)from(select q.id,q.kind,q.state,q.created_at,q.finished_at,
 case when r.status='settled'then r.credits else 0 end as credits_charged,coalesce(r.status,'free')as credit_status
 from public.ai_customer_requests q join public.ai_credit_accounts a on a.id=q.account_id left join public.ai_credit_reservations r on r.id=q.reservation_id
 where a.owner_id=auth.uid()and q.state<>'quoted'order by q.created_at desc limit 30)x
$$;
create or replace function public.reserve_ai_credits(p_user uuid,p_request uuid,p_action text)returns jsonb language sql security definer set search_path=pg_catalog,public as $$select public.reserve_ai_credits_v2(p_user,p_request,p_action,null,false,null)$$;
create or replace function public.ai_expire_credit_holds()returns void language plpgsql security definer set search_path=pg_catalog,public as $$
begin
 perform 1 from public.ai_billing_settings where id for update;
 with expired as(update public.ai_credit_reservations r set status='released',finished_at=now(),budget_spent_usd=r.budget_reserved_usd where r.status='held'and r.expires_at<=now()returning *)
 insert into public.ai_credit_events(account_id,reservation_id,kind,credits)select account_id,id,'release',credits from expired on conflict do nothing;
 update public.ai_customer_requests set state='expired',finished_at=now()where state in('quoted','accepted','active')and expires_at<=now();
end$$;
revoke all on function public.ai_customer_quote_json(uuid),public.reserve_ai_credits_v2(uuid,uuid,text,uuid,boolean,text),public.complete_ai_customer_request(uuid,uuid,boolean,text),public.ai_request_stage_allowed(text,text,text)from public,anon,authenticated;
grant execute on function public.ai_customer_quote_json(uuid),public.reserve_ai_credits_v2(uuid,uuid,text,uuid,boolean,text),public.complete_ai_customer_request(uuid,uuid,boolean,text),public.ai_request_stage_allowed(text,text,text)to service_role;
revoke all on function public.quote_ai_customer_request(text,uuid,text[]),public.accept_ai_customer_request(uuid,integer),public.cancel_ai_customer_request(uuid),public.ai_customer_request_history()from public,anon;
grant execute on function public.quote_ai_customer_request(text,uuid,text[]),public.accept_ai_customer_request(uuid,integer),public.cancel_ai_customer_request(uuid),public.ai_customer_request_history()to authenticated;
notify pgrst,'reload schema';
