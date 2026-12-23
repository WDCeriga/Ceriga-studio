-- Transaction-only production verification: no provider calls, grants or charging activation.
begin;
do $$begin if(select charging_enabled from public.ai_billing_settings where id)then raise exception 'Charging must remain off';end if;end$$;
insert into auth.users(id,email,email_confirmed_at)values
 ('ae3f4a54-a379-48a5-b76b-3ca60fb245c1','request-probe-a@example.invalid',now()),
 ('ae3f4a54-a379-48a5-b76b-3ca60fb245c2','request-probe-b@example.invalid',now());
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"ae3f4a54-a379-48a5-b76b-3ca60fb245c1","email":"request-probe-a@example.invalid","role":"authenticated"}',true);
select set_config('ceriga_probe.quote',(public.quote_ai_customer_request('assistant','ae3f4a54-a379-48a5-b76b-3ca60fb245c3'))::text,true);
do $$begin if(current_setting('ceriga_probe.quote')::jsonb->>'credits')::integer<>0 or(current_setting('ceriga_probe.quote')::jsonb->>'enforced')::boolean then raise exception 'Preview quote must be free';end if;end$$;
select public.accept_ai_customer_request((current_setting('ceriga_probe.quote')::jsonb->>'id')::uuid,0);
set local role service_role;
select set_config('ceriga_probe.provider_blocked','false',true);
do $$declare r jsonb;begin
 begin
  r:=public.reserve_ai_credits_v2('ae3f4a54-a379-48a5-b76b-3ca60fb245c1','ae3f4a54-a379-48a5-b76b-3ca60fb245c4','assistant_step',(current_setting('ceriga_probe.quote')::jsonb->>'id')::uuid,false,'assistant_step');
  perform public.finish_ai_credits((r->>'id')::uuid,true,false);
  r:=public.reserve_ai_credits_v2('ae3f4a54-a379-48a5-b76b-3ca60fb245c1','ae3f4a54-a379-48a5-b76b-3ca60fb245c5','assistant_step',(current_setting('ceriga_probe.quote')::jsonb->>'id')::uuid,false,'assistant_step');
  perform public.finish_ai_credits((r->>'id')::uuid,true,false);
  if(select count(*)from public.ai_credit_reservations where customer_request_id=(current_setting('ceriga_probe.quote')::jsonb->>'id')::uuid and billing_only)<>1 then raise exception 'Expected one customer hold';end if;
 exception when raise_exception then
  if sqlerrm not like '%monthly AI spending ceiling%'then raise;end if;
  -- Respect the live budget rather than raising it for a test. Grouped paid holds are tested in the isolated database.
  perform set_config('ceriga_probe.provider_blocked','true',true);
 end;
end$$;
select public.complete_ai_customer_request('ae3f4a54-a379-48a5-b76b-3ca60fb245c1',(current_setting('ceriga_probe.quote')::jsonb->>'id')::uuid,true,'assistant_final');
set local role authenticated;
do $$declare b jsonb;begin b:=public.ai_credit_balance();if(b->>'todayActions')::integer<>(case when current_setting('ceriga_probe.provider_blocked')='true'then 0 else 1 end)or(b->>'reserved')::integer<>0 or(b->>'usedThisMonth')::integer<>0 then raise exception 'Incorrect grouped balance';end if;end$$;
select set_config('request.jwt.claims','{"sub":"ae3f4a54-a379-48a5-b76b-3ca60fb245c2","email":"request-probe-b@example.invalid","role":"authenticated"}',true);
do $$begin begin perform public.accept_ai_customer_request((current_setting('ceriga_probe.quote')::jsonb->>'id')::uuid,0);raise exception 'Other account accepted a quote';exception when insufficient_privilege then null;end;end$$;
rollback;
select jsonb_build_object('chargingEnabled',charging_enabled,'monthlyBudget',monthly_usd_limit,'pricedRequestPolicies',(select count(*)from public.ai_credit_policies where action like 'request:%'and credits is not null),'syntheticUsersRemaining',(select count(*)from auth.users where id in('ae3f4a54-a379-48a5-b76b-3ca60fb245c1','ae3f4a54-a379-48a5-b76b-3ca60fb245c2')))as verification from public.ai_billing_settings;
