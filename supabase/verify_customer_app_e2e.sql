-- End-to-end check of the redesigned customer app against the live workflow. Everything is undone:
-- the block always ends by raising, so success is the error "E2E_OK_ROLLED_BACK"; anything else names the failing step.
-- Steps: customer order with Builder design + artwork file -> customer read -> owner-only Brand Kit / artwork / tech pack
-- -> outsider sees nothing -> superadmin sees all and assigns a factory -> factory sees the full design, not the brand kit
-- -> priced -> customer submits -> factory sees released production.
-- Needs one superadmin account and one onboarded factory. First passed on 12 Dec 2026 (Supabase connector).
do $$
declare a uuid; ae text; f uuid; c uuid:=gen_random_uuid(); outsider uuid:=gen_random_uuid(); oid uuid:=gen_random_uuid(); tp uuid:=gen_random_uuid();
  res jsonb; n int; path text; bid uuid; step text:='start'; fspec jsonb;
begin
  select u.id,u.email into a,ae from auth.users u join public.superadmin_emails s on lower(s.email)=lower(u.email) limit 1;
  select user_id into f from public.manufacturer_profiles where onboarding_complete and status is distinct from 'paused' and user_id is distinct from a limit 1;
  if a is null or f is null then raise exception 'NEED_FIXTURES admin=% factory=%',a is not null,f is not null; end if;
  insert into auth.users(id,email,raw_user_meta_data) values (c,'e2e-customer-'||c||'@example.invalid','{}'),(outsider,'e2e-outsider-'||outsider||'@example.invalid','{}');
  step:='customer order';
  path:=c||'/'||oid||'/artwork-abc123.png';
  insert into storage.objects(bucket_id,name,owner,metadata) values('order-uploads',path,c,'{"mimetype":"image/png","size":4096}');
  perform set_config('request.jwt.claims',jsonb_build_object('sub',c,'email','e2e@example.invalid','role','authenticated')::text,true);
  execute 'set local role authenticated';
  res:=public.create_customer_order(jsonb_build_object('id',oid,'kind','production','product_name','E2E hoodie','garment_type','Hoodie','product_id','hd-001',
    'order_quantities',jsonb_build_object('mode','custom_clothing','sample',jsonb_build_object('id','sample','kind','sample','bySize',jsonb_build_object('m',1)),'bulkRuns',jsonb_build_array(jsonb_build_object('id','bulk-1','kind','bulk','targetTotal',100,'bySize',jsonb_build_object('s',30,'m',40,'l',30)))),
    'quote_request',jsonb_build_object('notes','Rollback test','fileNames',jsonb_build_array('artwork-abc123.png'),'storagePaths',jsonb_build_array(path)),
    'specifications',jsonb_build_object('schemaVersion',3,'source','builder','fit','regular','fabricType','Brushed fleece','gsm',350,'colours',jsonb_build_array(jsonb_build_object('hex','#1f3d2b','pantone','19-5918')),
       'decoration','[]'::jsonb,'requiredCapabilities','[]'::jsonb,'imageFiles',jsonb_build_object('abc123','artwork-abc123.png'),'builderState',jsonb_build_object('garmentType','hoodie','studioArtwork',jsonb_build_array(jsonb_build_object('id','a1','src','ceriga-image:abc123')))),
    'contact_name','E2E Customer','contact_email','e2e@example.invalid','delivery_address',jsonb_build_object('firstName','E2E','lastName','Customer','email','e2e@example.invalid','phone','','address1','1 Test St','city','London','postcode','N1','country','UK')));
  if res->>'id' is distinct from oid::text then raise exception 'order id not returned'; end if;
  step:='customer reads';
  select count(*) into n from public.account_orders where id=oid and specifications->'builderState'->'studioArtwork' is not null and delivery_address->>'city'='London';
  if n<>1 then raise exception 'customer cannot read own order with design'; end if;
  step:='customer tables';
  insert into public.brands(id,owner_id,name) values (gen_random_uuid(),c,'E2E brand') returning id into bid;
  insert into public.asset_projects(id,user_id,name,width,height) values ('e2e-art',c,'Logo',100,100);
  insert into public.tech_pack_requests(id,user_id,filename,storage_path,purpose) values (tp,c,'tp.pdf',c||'/'||tp||'/techpack.pdf','quote');
  execute 'reset role';
  step:='outsider';
  perform set_config('request.jwt.claims',jsonb_build_object('sub',outsider,'email','x@example.invalid','role','authenticated')::text,true);
  execute 'set local role authenticated';
  select (select count(*) from public.account_orders where id=oid)+(select count(*) from public.brands where id=bid)+(select count(*) from public.asset_projects where user_id=c)+(select count(*) from public.tech_pack_requests where id=tp)+(select count(*) from storage.objects where name=path) into n;
  if n<>0 then raise exception 'outsider can see customer data (%)',n; end if;
  execute 'reset role';
  step:='superadmin assign';
  perform set_config('request.jwt.claims',jsonb_build_object('sub',a,'email',ae,'role','authenticated')::text,true);
  execute 'set local role authenticated';
  select (select count(*) from public.account_orders where id=oid)+(select count(*) from public.brands where id=bid)+(select count(*) from public.asset_projects where user_id=c)+(select count(*) from public.tech_pack_requests where id=tp) into n;
  if n<>4 then raise exception 'superadmin cannot see order/brand/artwork/tech pack (%)',n; end if;
  perform public.assign_order_manufacturer(oid,f,current_date+7);
  execute 'reset role';
  step:='factory view';
  perform set_config('request.jwt.claims',jsonb_build_object('sub',f,'email','factory@example.invalid','role','authenticated')::text,true);
  execute 'set local role authenticated';
  select specifications into fspec from public.account_orders where id=oid;
  if fspec is null then raise exception 'factory cannot see assigned order'; end if;
  if not (fspec ? 'builderState') or not (fspec->'imageFiles' ? 'abc123') then raise exception 'factory view drops design fields'; end if;
  select (select count(*) from public.brands where id=bid)+(select count(*) from public.tech_pack_requests where id=tp) into n;
  if n<>0 then raise exception 'factory can read customer brand kit or tech pack'; end if;
  execute 'reset role';
  step:='publish';
  perform set_config('app.routing_write',oid::text,true); perform set_config('app.workflow_write',oid::text,true);
  update public.orders set status='priced',factory_status='quoted',quoted_at=now(),priced_at=current_date,offer_issued_at=now(),quote_expires_at=now()+interval '7 days',
    price_options='[{"id":"bulk-1","label":"Bulk 100","totalUnits":100,"priceCents":250000}]' where id=oid;
  step:='customer accepts';
  perform set_config('request.jwt.claims',jsonb_build_object('sub',c,'email','e2e@example.invalid','role','authenticated')::text,true);
  execute 'set local role authenticated';
  perform public.submit_order_to_manufacturer(oid,'bulk-1');
  select count(*) into n from public.account_orders where id=oid and status='processing';
  if n<>1 then raise exception 'customer submission did not persist'; end if;
  execute 'reset role';
  step:='factory production';
  perform set_config('request.jwt.claims',jsonb_build_object('sub',f,'email','factory@example.invalid','role','authenticated')::text,true);
  execute 'set local role authenticated';
  select count(*) into n from public.account_orders where id=oid and factory_status='in_production';
  if n<>1 then raise exception 'factory does not see released production'; end if;
  execute 'reset role';
  raise exception 'E2E_OK_ROLLED_BACK';
exception when others then
  if sqlerrm='E2E_OK_ROLLED_BACK' then raise; end if;
  raise exception 'E2E_FAILED at %: %',step,sqlerrm;
end $$;
