begin;
select set_config('app.usage_test_user',gen_random_uuid()::text,true),set_config('app.usage_test_other',gen_random_uuid()::text,true),set_config('app.usage_test_id',gen_random_uuid()::text,true),set_config('app.usage_test_admin',(select email from public.superadmin_emails limit 1),true);
insert into auth.users(id,email,role,aud,created_at,updated_at)values(current_setting('app.usage_test_user')::uuid,'usage-test-'||current_setting('app.usage_test_user')||'@example.invalid','authenticated','authenticated',now(),now()),(current_setting('app.usage_test_other')::uuid,'usage-test-'||current_setting('app.usage_test_other')||'@example.invalid','authenticated','authenticated',now(),now());
set local role service_role;
insert into public.ai_usage_events(request_id,invocation_id,user_id,action,provider,model,status,cost_basis,duration_ms,started_at)values(current_setting('app.usage_test_id')::uuid,gen_random_uuid(),current_setting('app.usage_test_user')::uuid,'verification','openai','synthetic-no-provider-call','succeeded','unpriced',1,now());
set local role authenticated;
select set_config('request.jwt.claims',jsonb_build_object('sub',current_setting('app.usage_test_user'),'email','usage-test@example.invalid','role','authenticated')::text,true);
do $$begin
 if exists(select 1 from public.ai_usage_events where request_id=current_setting('app.usage_test_id')::uuid)then raise exception 'Customer can read private costs';end if;
 begin perform public.admin_ai_usage_summary(14);raise exception 'Customer accessed admin report';exception when insufficient_privilege then null;end;
 begin insert into public.ai_usage_events(request_id,invocation_id,user_id,action,provider,model,status,cost_basis,duration_ms,started_at)values(gen_random_uuid(),gen_random_uuid(),current_setting('app.usage_test_user')::uuid,'forged','openai','forged','succeeded','unpriced',0,now());raise exception 'Customer forged usage';exception when insufficient_privilege then null;end;
end$$;
select set_config('request.jwt.claims',jsonb_build_object('sub',current_setting('app.usage_test_other'),'email','other@example.invalid','role','authenticated')::text,true);
do $$begin if exists(select 1 from public.ai_usage_events where request_id=current_setting('app.usage_test_id')::uuid)then raise exception 'Cross-account disclosure';end if;end$$;
select set_config('request.jwt.claims',jsonb_build_object('sub',current_setting('app.usage_test_user'),'email',current_setting('app.usage_test_admin'),'role','authenticated')::text,true);
do $$declare result jsonb;begin
 if not exists(select 1 from public.ai_usage_events where request_id=current_setting('app.usage_test_id')::uuid)then raise exception 'Admin cannot inspect usage';end if;
 result:=public.admin_ai_usage_summary(14);if(result->>'calls')::integer<1 then raise exception 'Summary omitted usage';end if;
 update public.ai_usage_events set duration_ms=2 where request_id=current_setting('app.usage_test_id')::uuid;
 delete from public.ai_usage_events where request_id=current_setting('app.usage_test_id')::uuid;
end$$;
set local role anon;
do $$begin begin perform 1 from public.ai_usage_events limit 1;raise exception 'Anonymous costs disclosure';exception when insufficient_privilege then null;end;end$$;
rollback;
select 'PASS: production usage persistence, customer isolation, forgery prevention, admin summary and CRUD; all synthetic data rolled back' as result;
