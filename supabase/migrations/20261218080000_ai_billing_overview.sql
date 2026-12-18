-- Customer billing screen: one owner-bound read of balance, prices, limits, request history and credits added.
-- Never exposes provider costs, prompts, internal steps, grant source references or other accounts.
create or replace function public.ai_billing_overview()returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare a public.ai_credit_accounts;s public.ai_billing_settings;result jsonb;
 day_start timestamptz:=date_trunc('day',now()at time zone 'UTC')at time zone 'UTC';
 month_start timestamptz:=date_trunc('month',now()at time zone 'UTC')at time zone 'UTC';
begin
 if auth.uid()is null then raise exception 'Sign in to view AI credits'using errcode='42501';end if;
 perform public.ai_expire_credit_holds();
 insert into public.ai_credit_accounts(owner_id)values(auth.uid())on conflict do nothing;
 select * into a from public.ai_credit_accounts where owner_id=auth.uid();select * into s from public.ai_billing_settings where id;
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
revoke all on function public.ai_billing_overview()from public,anon;
grant execute on function public.ai_billing_overview()to authenticated;
notify pgrst,'reload schema';
