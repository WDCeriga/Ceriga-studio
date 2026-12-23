-- Provisional provider safety budget: user delegated the initial amount; customer prices remain unset.
-- Standard-tier default models, current bounded output sizes, and conservative retry/image headroom.
update public.ai_credit_policies set max_cost_usd=case action when 'assistant_step'then 20 when 'artwork_image'then 2 else 25 end
 where max_cost_usd is null;
update public.ai_billing_settings set monthly_usd_limit=50 where id and monthly_usd_limit is null;
create table if not exists public.ai_budget_changes(id uuid primary key default gen_random_uuid(),actor_id uuid references auth.users(id)on delete set null,previous_limit numeric(18,9),new_limit numeric(18,9)not null,created_at timestamptz not null default now());
alter table public.ai_budget_changes enable row level security;
revoke all on public.ai_budget_changes from public,anon,authenticated;
grant select,insert,update,delete on public.ai_budget_changes to service_role;
select public.apply_superadmin_access();
revoke all on function public.apply_superadmin_access()from public,anon,authenticated;
create or replace function public.admin_ai_provider_budget()returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare s public.ai_billing_settings; m timestamptz:=date_trunc('month',now()at time zone 'UTC')at time zone 'UTC';result jsonb;
begin
 if not public.is_superadmin()then raise exception 'Super admin access required'using errcode='42501';end if;
 select * into s from public.ai_billing_settings where id;
 select jsonb_build_object('limitUsd',s.monthly_usd_limit,'chargingEnabled',s.charging_enabled,
 'spentUsd',coalesce(sum(budget_spent_usd)filter(where status<>'held'and coalesce(finished_at,created_at)>=m),0),
 'heldUsd',coalesce(sum(budget_reserved_usd)filter(where status='held'),0),
 'resetsAt',m+interval '1 month',
 'unpricedCalls',(select count(*)from public.ai_usage_events where started_at>=m and cost_usd is null))into result from public.ai_credit_reservations;
 return result;
end$$;
create or replace function public.admin_set_ai_provider_budget(p_limit numeric,p_expected numeric)returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare current_limit numeric;
begin
 if not public.is_superadmin()then raise exception 'Super admin access required'using errcode='42501';end if;
 if p_limit is null or p_limit<0 or p_limit>100000 or p_limit<>trunc(p_limit)then raise exception 'Choose a whole-dollar budget from 0 to 100000'using errcode='22023';end if;
 select monthly_usd_limit into current_limit from public.ai_billing_settings where id for update;
 if current_limit is distinct from p_expected then raise exception 'The budget changed elsewhere. Refresh before saving.'using errcode='P0001';end if;
 update public.ai_billing_settings set monthly_usd_limit=p_limit where id;
 insert into public.ai_budget_changes(actor_id,previous_limit,new_limit)values(auth.uid(),current_limit,p_limit);
 return public.admin_ai_provider_budget();
end$$;
revoke all on function public.admin_ai_provider_budget(),public.admin_set_ai_provider_budget(numeric,numeric)from public,anon;
grant execute on function public.admin_ai_provider_budget(),public.admin_set_ai_provider_budget(numeric,numeric)to authenticated;
notify pgrst,'reload schema';
