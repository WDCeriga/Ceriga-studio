begin;
-- New reference-only settings live on the existing factory record. Core onboarding fields remain canonical.
alter table public.manufacturer_profiles add column if not exists settings_workspace jsonb not null default '{}';
create or replace function public.factory_settings_section(p_section text,p_expected integer default null,p_data jsonb default null)returns jsonb
language plpgsql security definer set search_path=pg_catalog,public as $$
declare f uuid:=public.current_factory_id();m public.manufacturer_profiles;stored jsonb;value jsonb;revision integer;item jsonb;k text;allowed text[];path text;previous jsonb;operational jsonb;
begin
 if auth.uid()is null or f is null or not public.factory_has_permission(f,case when p_section='certificates'then 'verification'else 'settings'end)then raise exception 'Factory settings access denied'using errcode='42501';end if;
 if p_section not in('identity','products','capacity','availability','pricing','shipping','certificates')or p_section is null then raise exception 'Unknown settings section';end if;
 select *into m from public.manufacturer_profiles where user_id=f for update;
 if not found then raise exception 'Factory profile not found';end if;
 select settings into operational from public.manufacturer_customisation_settings where user_id=f;
 stored:=coalesce(m.settings_workspace->p_section,'{}');revision:=coalesce((stored->>'revision')::integer,0);
 value:=coalesce(stored->'data','{}');
 if p_section='identity'then value:=jsonb_build_object('factoryName',m.factory_name,'contactName',coalesce(m.contact_name,''),'contactEmail',coalesce(m.contact_email,''),'contactPhone',coalesce(m.contact_phone,''),'website',coalesce(m.website,''),'addressLine',coalesce(m.address_line,''),'country',coalesce(m.country,''),'city',coalesce(m.city,''),'manufacturerTypes',coalesce(m.profile_details->'manufacturerTypes','[]'));end if;
 if p_section='availability'then value:=jsonb_build_object('acceptingNewOrders',coalesce(operational->'acceptingNewOrders',m.profile_details->'acceptingNewOrders'),'currentAvailableMonthlyCapacity',coalesce(operational->'currentAvailableMonthlyCapacity',m.profile_details->'currentAvailableMonthlyCapacity'));end if;
 if p_section='products'then value:=value||jsonb_build_object('garments',to_jsonb(m.garments),'sizeRange',coalesce(value->>'sizeRange',''),'supportedOrderTypes',coalesce(value->'supportedOrderTypes','[]'),'garmentMoqOverrides',coalesce(operational->'garmentMoqOverrides',m.profile_details->'garmentMoqOverrides','{}'),'confirmedGarmentMoqOverrides',coalesce(operational->'confirmedGarmentMoqOverrides',m.profile_details->'confirmedGarmentMoqOverrides','[]'));end if;
 if p_section='capacity'then value:=value||jsonb_build_object('moq',m.moq,'monthlyCapacity',m.monthly_capacity,'sampleLeadTimeMinDays',coalesce(operational->'sampleLeadTimeMinDays',m.profile_details->'sampleLeadTimeMinDays'),'sampleLeadTimeMaxDays',coalesce(operational->'sampleLeadTimeMaxDays',m.profile_details->'sampleLeadTimeMaxDays'),'bulkLeadTimeMinDays',coalesce(operational->'bulkLeadTimeMinDays',m.profile_details->'bulkLeadTimeMinDays'),'bulkLeadTimeMaxDays',coalesce(operational->'bulkLeadTimeMaxDays',m.profile_details->'bulkLeadTimeMaxDays'),'acceptingNewOrders',coalesce(operational->'acceptingNewOrders',m.profile_details->'acceptingNewOrders'),'currentAvailableMonthlyCapacity',coalesce(operational->'currentAvailableMonthlyCapacity',m.profile_details->'currentAvailableMonthlyCapacity'));end if;
 if p_data is not null then
  if p_expected is null or p_expected<>revision then raise exception 'Settings changed. Reload this section before saving.'using errcode='40001';end if;
  if jsonb_typeof(p_data)<>'object'or octet_length(p_data::text)>100000 then raise exception 'Invalid settings';end if;
  allowed:=case p_section when 'identity'then array['factoryName','contactName','contactEmail','contactPhone','website','addressLine','country','city','manufacturerTypes']when 'availability'then array['acceptingNewOrders','currentAvailableMonthlyCapacity']when 'products'then array['garments','sizeRange','supportedOrderTypes','garmentMoqOverrides','confirmedGarmentMoqOverrides']when 'capacity'then array['moq','monthlyCapacity','sampleLeadTimeMinDays','sampleLeadTimeMaxDays','bulkLeadTimeMinDays','bulkLeadTimeMaxDays','acceptingNewOrders','currentAvailableMonthlyCapacity','currency','sampleStartingPrice','bulkStartingPrice','notes']when 'pricing'then array['currency','sampleStartingPrice','bulkStartingPrice','notes']when 'shipping'then array['dispatchOrigin','carrierAccount','freightForwarding','dispatchInstructions','collectionWindow']else array['items']end;
  if exists(select 1 from jsonb_object_keys(p_data)keys(key)where not(key=any(allowed)))then raise exception 'Unsupported settings field';end if;
  foreach k in array allowed loop
   if k not in('garments','supportedOrderTypes','garmentMoqOverrides','confirmedGarmentMoqOverrides','items','manufacturerTypes','acceptingNewOrders','currentAvailableMonthlyCapacity','moq','monthlyCapacity','sampleLeadTimeMinDays','sampleLeadTimeMaxDays','bulkLeadTimeMinDays','bulkLeadTimeMaxDays')and p_data?k and(jsonb_typeof(p_data->k)<>'string'or length(p_data->>k)>4000)then raise exception 'Invalid settings field: %',k;end if;
  end loop;
  if p_section='products'then
   if p_data->'garments' is distinct from to_jsonb(m.garments)then raise exception 'Supported garments changed. Reload this section.'using errcode='40001';end if;
   if jsonb_typeof(p_data->'garmentMoqOverrides')is distinct from 'object'or jsonb_typeof(p_data->'confirmedGarmentMoqOverrides')is distinct from 'array'or jsonb_typeof(p_data->'supportedOrderTypes')is distinct from 'array'then raise exception 'Invalid capability exceptions';end if;
   if exists(select 1 from jsonb_array_elements(p_data->'supportedOrderTypes')x where x#>>'{}'not in('sample','bulk','repeat_bulk'))then raise exception 'Invalid supported order type';end if;
   for k in select jsonb_object_keys(p_data->'garmentMoqOverrides')loop
    if not(k=any(m.garments))or coalesce(p_data->'garmentMoqOverrides'->>k,'')!~'^[1-9][0-9]*$'or(p_data->'garmentMoqOverrides'->>k)::numeric>1000000000 then raise exception 'Enter positive garment minimums for supported garments';end if;
   end loop;
   if exists(select 1 from jsonb_array_elements_text(p_data->'confirmedGarmentMoqOverrides')x where not(p_data->'garmentMoqOverrides'?x))then raise exception 'Invalid confirmed garment minimum';end if;
  end if;
  if p_section='capacity'then
   if coalesce(p_data->>'monthlyCapacity','')=''then p_data:=jsonb_set(p_data,'{monthlyCapacity}','0');end if;
   if coalesce(p_data->>'moq','')!~'^[1-9][0-9]*$'or(p_data->>'moq')::numeric>1000000000 or coalesce(p_data->>'monthlyCapacity','')!~'^[0-9]+$'or(p_data->>'monthlyCapacity')::numeric>1000000000 then raise exception 'Enter positive MOQ and a non-negative whole capacity';end if;
   foreach k in array array['sampleLeadTimeMinDays','sampleLeadTimeMaxDays','bulkLeadTimeMinDays','bulkLeadTimeMaxDays']loop
    if coalesce(p_data->>k,'')=''then p_data:=jsonb_set(p_data,array[k],'null');elsif p_data->>k!~'^[1-9][0-9]*$'or(p_data->>k)::numeric>3650 then raise exception 'Enter ordered lead-time ranges up to 3650 days';end if;
   end loop;
   foreach k in array array['sample','bulk']loop
    if((p_data->>(k||'LeadTimeMinDays'))is null)<>((p_data->>(k||'LeadTimeMaxDays'))is null)or(p_data->>(k||'LeadTimeMinDays'))::int>(p_data->>(k||'LeadTimeMaxDays'))::int then raise exception 'Enter ordered lead-time ranges up to 3650 days';end if;
   end loop;
   if p_data->'acceptingNewOrders'<>'null'::jsonb and jsonb_typeof(p_data->'acceptingNewOrders')is distinct from 'boolean'then raise exception 'Invalid availability';end if;
   if p_data->'currentAvailableMonthlyCapacity'<>'null'::jsonb and(coalesce(p_data->>'currentAvailableMonthlyCapacity','')!~'^[0-9]+$'or(p_data->>'currentAvailableMonthlyCapacity')::numeric>1000000000 or((p_data->>'monthlyCapacity')::numeric>0 and(p_data->>'currentAvailableMonthlyCapacity')::numeric>(p_data->>'monthlyCapacity')::numeric))then raise exception 'Available capacity must be between zero and monthly capacity';end if;
  end if;
  if p_section='identity'then
   if length(btrim(coalesce(p_data->>'factoryName','')))=0 or coalesce(p_data->>'contactEmail','')!~'^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'then raise exception 'Enter a factory name and valid contact email';end if;
   if jsonb_typeof(p_data->'manufacturerTypes')is distinct from 'array'or jsonb_array_length(p_data->'manufacturerTypes')>15 or exists(select 1 from jsonb_array_elements(p_data->'manufacturerTypes')x where jsonb_typeof(x)<>'string'or length(x#>>'{}')>150)then raise exception 'Invalid facility types';end if;
   if length(coalesce(p_data->>'country',''))>150 or length(coalesce(p_data->>'city',''))>150 then raise exception 'Invalid location';end if;
  elsif p_section='availability'then
   if p_data->'acceptingNewOrders'<>'null'::jsonb and jsonb_typeof(p_data->'acceptingNewOrders')is distinct from 'boolean'then raise exception 'Invalid availability';end if;
   if p_data->'currentAvailableMonthlyCapacity'<>'null'::jsonb and(coalesce(p_data->>'currentAvailableMonthlyCapacity','')!~'^[0-9]+$'or(p_data->>'currentAvailableMonthlyCapacity')::numeric>m.monthly_capacity)then raise exception 'Available capacity must be between zero and monthly capacity';end if;
  elsif p_section in('pricing','capacity')then
   if coalesce(p_data->>'currency','')not in('','EUR','GBP','USD','CAD','AUD','CNY','TRY')then raise exception 'Unsupported reference currency';end if;
   foreach k in array array['sampleStartingPrice','bulkStartingPrice']loop
    if coalesce(p_data->>k,'')<>''and(p_data->>k!~'^[0-9]{1,9}([.][0-9]{1,2})?$'or coalesce(p_data->>'currency','')='')then raise exception 'Enter a reference currency and a non-negative price with at most two decimals';end if;
   end loop;
  elsif p_section='certificates'then
   if jsonb_typeof(p_data->'items')is distinct from 'array'or jsonb_array_length(p_data->'items')>100 then raise exception 'Invalid certificates';end if;
   for item in select jsonb_array_elements(p_data->'items')loop
    if jsonb_typeof(item)<>'object'or length(btrim(coalesce(item->>'name','')))=0 or length(item->>'name')>200 or length(coalesce(item->>'issuer',''))>200 or length(coalesce(item->>'document',''))>1000 or exists(select 1 from jsonb_object_keys(item)keys(key)where key not in('id','name','issuer','expires','document'))then raise exception 'Invalid certificate';end if;
    if coalesce(item->>'expires','')<>''then perform (item->>'expires')::date;end if;
    path:=item->>'document';
    if coalesce(path,'')<>''and(split_part(path,'/',1)<>f::text or not exists(select 1 from storage.objects where bucket_id='manufacturer-assets'and name=path and metadata->>'mimetype'in('application/pdf','image/jpeg','image/png','image/webp')))then raise exception 'Upload certificate evidence belonging to this factory';end if;
   end loop;
   if (select count(distinct x->>'id')from jsonb_array_elements(p_data->'items')x)<>jsonb_array_length(p_data->'items')then raise exception 'Certificate IDs must be unique';end if;
  end if;
  previous:=value;value:=p_data;
  update public.manufacturer_profiles set settings_workspace=jsonb_set(settings_workspace,array[p_section],jsonb_build_object('revision',revision+1,'data',p_data,'updatedAt',now())),
   moq=case when p_section='capacity'then(p_data->>'moq')::int else moq end,monthly_capacity=case when p_section='capacity'then(p_data->>'monthlyCapacity')::int else monthly_capacity end,
   factory_name=case when p_section='identity'then p_data->>'factoryName'else factory_name end,
   contact_name=case when p_section='identity'then p_data->>'contactName'else contact_name end,contact_email=case when p_section='identity'then p_data->>'contactEmail'else contact_email end,contact_phone=case when p_section='identity'then p_data->>'contactPhone'else contact_phone end,website=case when p_section='identity'then p_data->>'website'else website end,address_line=case when p_section='identity'then p_data->>'addressLine'else address_line end,
   country=case when p_section='identity'then p_data->>'country'else country end,
   city=case when p_section='identity'then p_data->>'city'else city end,
   profile_details=case when p_section in('identity','availability','capacity','products')then profile_details||(p_data-array['currency','sampleStartingPrice','bulkStartingPrice','notes'])||case when p_section='capacity'then jsonb_build_object('generalMoq',(p_data->>'moq')::int)else '{}'::jsonb end else profile_details end where user_id=f;
  if p_section in('availability','capacity','products')then
   insert into public.manufacturer_customisation_settings(user_id,settings)values(f,
    jsonb_strip_nulls(jsonb_build_object('version',1,'capabilitiesMap',coalesce(m.profile_details->'capabilitiesMap','{}'),'customCapabilities',coalesce(m.profile_details->'customCapabilities','[]'),'capabilityCatalog',coalesce(m.profile_details->'capabilityCatalog','[]'),'customMethodMoqs',coalesce(m.profile_details->'customMethodMoqs','[]'),'sampleLeadTimeMinDays',m.profile_details->'sampleLeadTimeMinDays','sampleLeadTimeMaxDays',m.profile_details->'sampleLeadTimeMaxDays','bulkLeadTimeMinDays',m.profile_details->'bulkLeadTimeMinDays','bulkLeadTimeMaxDays',m.profile_details->'bulkLeadTimeMaxDays','garmentDetails',m.profile_details->'garmentDetails','generalMoq',m.moq))||coalesce(operational,'{}')||(p_data-array['currency','sampleStartingPrice','bulkStartingPrice','notes','moq','monthlyCapacity'])||case when p_section='capacity'then jsonb_build_object('generalMoq',(p_data->>'moq')::int)else '{}'::jsonb end)
   on conflict(user_id)do update set settings=excluded.settings,updated_at=now();
  end if;
  insert into public.manufacturer_team_audit(manufacturer_id,actor_id,action,subject_id,details)values(f,auth.uid(),'settings.'||p_section,f,jsonb_build_object('before',previous,'after',p_data));
  revision:=revision+1;
 end if;
 return jsonb_build_object('revision',revision,'data',value);
end$$;
revoke all on function public.factory_settings_section(text,integer,jsonb)from public,anon;
grant execute on function public.factory_settings_section(text,integer,jsonb)to authenticated;
-- Resolve evidence references server-side even when verification-only staff cannot SELECT the profile row.
create or replace function public.factory_certificate_evidence_unused(p_path text)returns boolean
language sql stable security definer set search_path=pg_catalog,public as $$
 select not exists(select 1 from public.manufacturer_profiles m where m.user_id=public.current_factory_id()and exists(select 1 from jsonb_array_elements(coalesce(m.settings_workspace->'certificates'->'data'->'items','[]'))c where c->>'document'=p_path))
$$;
revoke all on function public.factory_certificate_evidence_unused(text)from public,anon;
grant execute on function public.factory_certificate_evidence_unused(text)to authenticated;
drop policy if exists certificate_evidence_retention on storage.objects;
create policy certificate_evidence_retention on storage.objects as restrictive for delete to authenticated using(public.is_superadmin()or bucket_id<>'manufacturer-assets'or public.factory_certificate_evidence_unused(name));
-- The generic workspace projection is used by staff without Settings access. Do not expose private reference fields there.
do $projection$declare definition text;begin
 select pg_get_functiondef('public.factory_workspace_profile()'::regprocedure)into definition;
 if position('settings_workspace'in definition)=0 then
  definition:=replace(definition,'return result;','return result-''settings_workspace'';');execute definition;
 end if;
end$projection$;
-- Team managers without Settings/Verification access must not see the private before/after values.
drop policy if exists settings_audit_visibility on public.manufacturer_team_audit;
create policy settings_audit_visibility on public.manufacturer_team_audit as restrictive for select to authenticated using(public.is_superadmin()or action not like 'settings.%'or public.factory_has_permission(manufacturer_id,case when action='settings.certificates'then 'verification'else 'settings'end));
do $audit$declare definition text;begin
 select pg_get_functiondef('public.factory_team_list()'::regprocedure)into definition;
 if position('settings.%'in definition)=0 then
  definition:=replace(definition,'from manufacturer_team_audit where manufacturer_id=f order by created_at desc limit 30','from manufacturer_team_audit where manufacturer_id=f and(action not like ''settings.%''or public.factory_has_permission(f,case when action=''settings.certificates''then ''verification''else ''settings''end))order by created_at desc limit 30');
  if position('settings.%'in definition)=0 then raise exception 'Team audit projection did not match the expected version';end if;
  execute definition;
 end if;
end$audit$;
-- Commit the visible garment/capability or shipping edits atomically to both matching sources.
create or replace function public.factory_update_settings_core(p_section text,p_expected timestamptz,p_data jsonb)returns jsonb
language plpgsql security definer set search_path=pg_catalog,public as $$
declare f uuid:=public.current_factory_id();m public.manufacturer_profiles;settings jsonb;details jsonb;selected_map jsonb;key text;values_array text[];previous jsonb;revision timestamptz;extras jsonb;
begin
 if auth.uid()is null or f is null or not public.factory_has_permission(f,'settings')then raise exception 'Factory settings access denied'using errcode='42501';end if;
 if p_section is null or p_section not in('products','shipping')or jsonb_typeof(p_data)is distinct from 'object'or octet_length(p_data::text)>100000 then raise exception 'Invalid settings section';end if;
 select *into m from public.manufacturer_profiles where user_id=f for update;
 if not found or p_expected is null or p_expected is distinct from m.updated_at then raise exception 'Settings changed. Reload this section before saving.'using errcode='40001';end if;
 select s.settings into settings from public.manufacturer_customisation_settings s where user_id=f;
 details:=coalesce(m.profile_details,'{}');previous:=case when p_section='products'then jsonb_build_object('garments',m.garments,'capabilities',m.capabilities,'garmentMoqOverrides',coalesce(settings->'garmentMoqOverrides',details->'garmentMoqOverrides','{}'))||coalesce(m.settings_workspace->'products'->'data','{}')else jsonb_build_object('shippingRegions',m.shipping_regions,'notes',m.internal_notes)end;
 if p_section='products'then
  if p_data-array['garments','capabilities','sizeRange','supportedOrderTypes','garmentMoqOverrides','confirmedGarmentMoqOverrides']<>'{}'then raise exception 'Unsupported capability fields';end if;
  foreach key in array array['garments','capabilities']loop
   if jsonb_typeof(p_data->key)is distinct from 'array'or jsonb_array_length(p_data->key)not between 1 and 200 or exists(select 1 from jsonb_array_elements(p_data->key)x where jsonb_typeof(x)<>'string'or length(btrim(x#>>'{}'))not between 1 and 200)then raise exception 'Select valid garments and capabilities';end if;
  end loop;
  extras:=coalesce(m.settings_workspace->'products'->'data','{}')||(p_data-array['garments','capabilities']);
  extras:=jsonb_build_object('sizeRange',coalesce(extras->>'sizeRange',''),'supportedOrderTypes',coalesce(extras->'supportedOrderTypes','[]'),'garmentMoqOverrides',coalesce(extras->'garmentMoqOverrides',settings->'garmentMoqOverrides','{}'),'confirmedGarmentMoqOverrides',coalesce(extras->'confirmedGarmentMoqOverrides',settings->'confirmedGarmentMoqOverrides','[]'));
  if length(extras->>'sizeRange')>4000 or jsonb_typeof(extras->'supportedOrderTypes')is distinct from 'array'or jsonb_typeof(extras->'garmentMoqOverrides')is distinct from 'object'or jsonb_typeof(extras->'confirmedGarmentMoqOverrides')is distinct from 'array'or exists(select 1 from jsonb_array_elements_text(extras->'supportedOrderTypes')x where x not in('sample','bulk'))then raise exception 'Invalid production support settings';end if;
  extras:=jsonb_set(extras,'{garmentMoqOverrides}',coalesce((select jsonb_object_agg(e.key,e.value)from jsonb_each(extras->'garmentMoqOverrides')e where p_data->'garments'?e.key),'{}'));
  for key in select jsonb_object_keys(extras->'garmentMoqOverrides')loop
   if coalesce(extras->'garmentMoqOverrides'->>key,'')!~'^[1-9][0-9]*$'or(extras->'garmentMoqOverrides'->>key)::numeric>1000000000 then raise exception 'Enter positive garment minimums for supported garments';end if;
  end loop;
  extras:=jsonb_set(extras,'{confirmedGarmentMoqOverrides}',coalesce((select jsonb_agg(moq_key)from jsonb_object_keys(extras->'garmentMoqOverrides')as moq_keys(moq_key)),'[]'));
  select jsonb_object_agg(name,coalesce(nullif(settings->'capabilitiesMap'->name,'null'),nullif(details->'capabilitiesMap'->name,'null'),'"in_house"'::jsonb))into selected_map from(select distinct jsonb_array_elements_text(p_data->'capabilities')name)names;
  if exists(select 1 from jsonb_each_text(selected_map)e where e.value not in('in_house','outsourced'))then raise exception 'Invalid capability source';end if;
  details:=details||extras||jsonb_build_object('garments',p_data->'garments','capabilitiesMap',selected_map);
  settings:=coalesce(settings,'{}')||extras||jsonb_build_object('version',1,'capabilitiesMap',selected_map,'customCapabilities',coalesce(settings->'customCapabilities',details->'customCapabilities','[]'),'capabilityCatalog',coalesce(settings->'capabilityCatalog',details->'capabilityCatalog','[]'),'customMethodMoqs',coalesce(settings->'customMethodMoqs',details->'customMethodMoqs','[]'));
  update public.manufacturer_profiles set settings_workspace=jsonb_set(settings_workspace,'{products}',jsonb_build_object('revision',coalesce((settings_workspace->'products'->>'revision')::int,0)+1,'data',extras,'updatedAt',now())),garments=array(select jsonb_array_elements_text(p_data->'garments')),capabilities=array(select jsonb_array_elements_text(p_data->'capabilities')),profile_details=details where user_id=f returning updated_at into revision;
 else
  if p_data-array['shippingRegions','notes']<>'{}'or jsonb_typeof(p_data->'shippingRegions')is distinct from 'array'or jsonb_array_length(p_data->'shippingRegions')>100 or exists(select 1 from jsonb_array_elements(p_data->'shippingRegions')x where jsonb_typeof(x)<>'string'or length(x#>>'{}')>200)or jsonb_typeof(p_data->'notes')is distinct from 'string'or length(p_data->>'notes')>4000 then raise exception 'Invalid shipping coverage';end if;
  details:=details||jsonb_build_object('shippingDestinations',p_data->'shippingRegions');
  settings:=coalesce(settings,'{}')||jsonb_build_object('version',1,'shippingDestinations',p_data->'shippingRegions','capabilitiesMap',coalesce(settings->'capabilitiesMap',details->'capabilitiesMap','{}'),'customCapabilities',coalesce(settings->'customCapabilities',details->'customCapabilities','[]'),'capabilityCatalog',coalesce(settings->'capabilityCatalog',details->'capabilityCatalog','[]'),'customMethodMoqs',coalesce(settings->'customMethodMoqs',details->'customMethodMoqs','[]'));
  update public.manufacturer_profiles set shipping_regions=array(select jsonb_array_elements_text(p_data->'shippingRegions')),internal_notes=p_data->>'notes',profile_details=details where user_id=f returning updated_at into revision;
 end if;
 insert into public.manufacturer_customisation_settings(user_id,settings)values(f,settings)on conflict(user_id)do update set settings=excluded.settings,updated_at=now();
 insert into public.manufacturer_team_audit(manufacturer_id,actor_id,action,subject_id,details)values(f,auth.uid(),'settings.'||p_section,f,jsonb_build_object('before',previous,'after',p_data));
 return jsonb_build_object('revision',revision,'profile',details);
end$$;
revoke all on function public.factory_update_settings_core(text,timestamptz,jsonb)from public,anon;
grant execute on function public.factory_update_settings_core(text,timestamptz,jsonb)to authenticated;
-- Optional declared sample/bulk support is checked before workload/fairness. Empty selections preserve legacy eligibility.
do $order_types$declare d text;begin
 select pg_get_functiondef('public.matching_requirements(public.orders,public.manufacturer_profiles,jsonb)'::regprocedure)into d;
 if position('supportedOrderTypes'in d)=0 then
  d:=replace(d,'continue when units is null or units=0;',
  'continue when units is null or units=0;
    if jsonb_typeof(s->''supportedOrderTypes'')=''array''and jsonb_array_length(s->''supportedOrderTypes'')>0 and not(s->''supportedOrderTypes''?case when run->>''kind''=''sample''then ''sample''else ''bulk''end)then
      failures:=array_append(failures,case when run->>''kind''=''sample''then ''Sample orders are not offered''else ''Bulk orders are not offered''end);
    end if;');
  if position('supportedOrderTypes'in d)=0 then raise exception 'Matching requirements did not match the expected version';end if;
  execute d;
 end if;
end$order_types$;
-- Settings-only staff may read the factory's non-financial capability defaults without order access.
do $settings_read$declare d text;begin
 select pg_get_functiondef('public.factory_operational_settings()'::regprocedure)into d;
 if position('''settings'''in d)=0 then
  d:=replace(d,'if not public.factory_has_permission(f,''view_orders'')then','if not(public.factory_has_permission(f,''view_orders'')or public.factory_has_permission(f,''settings''))then');execute d;
 end if;
end$settings_read$;
notify pgrst,'reload schema';
commit;
