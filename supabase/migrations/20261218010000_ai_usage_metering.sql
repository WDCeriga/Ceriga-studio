-- Billing preparation, phase 1: server-owned cost telemetry, separate from consent-based AI learning.
create table if not exists public.ai_usage_events (
 request_id uuid primary key,
 invocation_id uuid not null,
 user_id uuid not null references auth.users(id) on delete cascade,
 action text not null check(length(action) between 1 and 80),
 provider text not null check(provider='openai'),
 provider_request_id text,
 model text not null check(length(model) between 1 and 200),
 status text not null check(status in ('succeeded','failed','incomplete','cancelled','unknown')),
 input_tokens bigint check(input_tokens>=0), cached_input_tokens bigint check(cached_input_tokens>=0), output_tokens bigint check(output_tokens>=0),
 image_count integer check(image_count>=0),
 cost_usd numeric(18,9) check(cost_usd>=0),
 pricing_rates jsonb check(pricing_rates is null or jsonb_typeof(pricing_rates)='object'),
 cost_basis text not null check(cost_basis in ('unpriced','token_estimate')),
 http_status integer check(http_status between 100 and 599),
 duration_ms bigint not null check(duration_ms>=0),
 started_at timestamptz not null,
 created_at timestamptz not null default now(),
 check(cached_input_tokens is null or input_tokens is null or cached_input_tokens<=input_tokens),
 check((cost_basis='unpriced' and cost_usd is null) or (cost_basis='token_estimate' and cost_usd is not null))
);
create index if not exists ai_usage_events_user_started on public.ai_usage_events(user_id,started_at desc);
create index if not exists ai_usage_events_started_action on public.ai_usage_events(started_at desc,action);
alter table public.ai_usage_events enable row level security;
revoke all on public.ai_usage_events from public,anon,authenticated;
grant select,insert,update,delete on public.ai_usage_events to service_role;
-- The helper enumerates public tables, so includes ai_usage_events; access is superadmin-only.
select public.apply_superadmin_access();
revoke all on function public.apply_superadmin_access() from public,anon,authenticated;

create or replace function public.admin_ai_usage_summary(p_days integer default 14)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare result jsonb;
begin
 if not public.is_superadmin() then raise exception 'Super admin access required' using errcode='42501';end if;
 if p_days is null or p_days<1 or p_days>366 then raise exception 'Choose between 1 and 366 days' using errcode='22023';end if;
 select jsonb_build_object('days',p_days,'calls',count(*),'users',count(distinct user_id),
 'knownCostUsd',coalesce(sum(cost_usd),0),'unpricedCalls',count(*)filter(where cost_usd is null),
 'failedCalls',count(*)filter(where status in('failed','cancelled','incomplete','unknown')),
 'inputTokens',coalesce(sum(input_tokens),0),'outputTokens',coalesce(sum(output_tokens),0),
 'images',coalesce(sum(image_count),0),'generatedAt',now(),
 'actions',coalesce((select jsonb_agg(to_jsonb(a)) from (
 select action,model,count(*)calls,coalesce(sum(cost_usd),0) as known_cost_usd,
 count(*)filter(where cost_usd is null) as unpriced_calls,count(*)filter(where status<>'succeeded') as unsuccessful_calls
 from public.ai_usage_events where started_at>=now()-make_interval(days=>p_days)group by action,model order by action,model
 )a),'[]'::jsonb)) into result from public.ai_usage_events where started_at>=now()-make_interval(days=>p_days);
 return result;
end$$;
revoke all on function public.admin_ai_usage_summary(integer) from public,anon;
grant execute on function public.admin_ai_usage_summary(integer) to authenticated;
