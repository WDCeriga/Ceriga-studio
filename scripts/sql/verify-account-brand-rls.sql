begin;
select set_config('app.test_a',gen_random_uuid()::text,true),set_config('app.test_b',gen_random_uuid()::text,true),set_config('app.test_brand',gen_random_uuid()::text,true),set_config('app.test_item',gen_random_uuid()::text,true);
select set_config('app.test_admin_email',(select email from public.superadmin_emails limit 1),true);
insert into auth.users(id,email,role,aud,created_at,updated_at) values(current_setting('app.test_a')::uuid,'sync-test-'||current_setting('app.test_a')||'@example.invalid','authenticated','authenticated',now(),now()),(current_setting('app.test_b')::uuid,'sync-test-'||current_setting('app.test_b')||'@example.invalid','authenticated','authenticated',now(),now());
set local role authenticated;
select set_config('request.jwt.claims',jsonb_build_object('sub',current_setting('app.test_a'),'role','authenticated','email','sync-test@example.invalid')::text,true),set_config('request.jwt.claim.sub',current_setting('app.test_a'),true);
do $$declare result boolean; payload jsonb;begin
 if exists(select 1 from public.user_account_settings where user_id=auth.uid()) then raise exception 'Expected empty setup';end if;
 insert into public.user_account_settings(user_id,onboarding_completed_at,brand_name)values(auth.uid(),now(),'Cross-device test');
 if not exists(select 1 from public.user_account_settings where user_id=auth.uid()and onboarding_completed_at is not null)then raise exception 'Setup did not persist';end if;
 payload:=jsonb_build_object('id',current_setting('app.test_brand'),'name','Sync test','profile','{}'::jsonb,'updatedAt',now(),'items',jsonb_build_array(jsonb_build_object('id',current_setting('app.test_item'),'kind','colour','name','Navy','data',jsonb_build_object('hex','#253054'),'version',1,'sort',1)));
 result:=public.save_brand_kit(payload);if not result then raise exception 'Brand save not acknowledged';end if;
 if (select count(*)from public.brand_items where brand_id=current_setting('app.test_brand')::uuid)<>1 then raise exception 'Brand item missing';end if;
 begin perform public.save_brand_kit(jsonb_set(jsonb_set(payload,'{name}','"Must rollback"'),'{items,0,kind}','"invalid-kind"'));raise exception 'Invalid data was accepted';exception when check_violation then null;end;
 if (select name from public.brands where id=current_setting('app.test_brand')::uuid)<>'Sync test' then raise exception 'Atomic save did not rollback';end if;
end $$;
-- A fresh session for the same account reads the completed setup and brand.
select set_config('request.jwt.claims',jsonb_build_object('sub',current_setting('app.test_a'),'role','authenticated')::text,true);
do $$begin if (select count(*)from public.brands where id=current_setting('app.test_brand')::uuid)<>1 then raise exception 'Second session missing brand';end if;end $$;
-- Another ordinary account cannot read, change or remove these rows.
select set_config('request.jwt.claims',jsonb_build_object('sub',current_setting('app.test_b'),'role','authenticated','email','other-sync-test@example.invalid')::text,true),set_config('request.jwt.claim.sub',current_setting('app.test_b'),true);
do $$begin
 if exists(select 1 from public.brands where id=current_setting('app.test_brand')::uuid)or exists(select 1 from public.brand_items where id=current_setting('app.test_item')::uuid)or exists(select 1 from public.user_account_settings where user_id=current_setting('app.test_a')::uuid)then raise exception 'Account isolation failed';end if;
 update public.brands set name='Forbidden' where id=current_setting('app.test_brand')::uuid;if found then raise exception 'Foreign update allowed';end if;
 delete from public.brand_items where id=current_setting('app.test_item')::uuid;if found then raise exception 'Foreign delete allowed';end if;
 begin insert into public.user_account_settings(user_id)values(current_setting('app.test_a')::uuid);raise exception 'Foreign insert allowed';exception when insufficient_privilege then null;end;
end $$;
-- The allowlisted admin retains all four table operations on test rows only.
select set_config('request.jwt.claims',jsonb_build_object('sub',current_setting('app.test_b'),'role','authenticated','email',current_setting('app.test_admin_email'))::text,true);
do $$begin
 if not public.is_superadmin()then raise exception 'Admin fixture not allowlisted';end if;
 if not exists(select 1 from public.brands where id=current_setting('app.test_brand')::uuid)then raise exception 'Admin read denied';end if;
 insert into public.user_account_settings(user_id)values(auth.uid());
 update public.user_account_settings set brand_name='Admin test'where user_id=current_setting('app.test_a')::uuid;if not found then raise exception 'Admin update denied';end if;
 delete from public.user_account_settings where user_id=current_setting('app.test_a')::uuid;if not found then raise exception 'Admin delete denied';end if;
end $$;
reset role;set local role anon;
do $$begin begin perform count(*)from public.brands;raise exception 'Anonymous brand read allowed';exception when insufficient_privilege then null;end;end $$;
reset role;
rollback;
select 'PASS: fresh-account setup, same-account second session, atomic brand/items save, invalid-data rollback, ordinary-user isolation, anonymous denial and admin access. All synthetic rows rolled back.' as verification;
