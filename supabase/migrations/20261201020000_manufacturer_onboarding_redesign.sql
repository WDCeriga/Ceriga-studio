begin;
-- Additive onboarding v2 metadata stays on the existing factory profile.
-- No row backfill, completion resets, quotation changes or eligibility changes.
create or replace function public.validate_factory_onboarding_setup() returns trigger
language plpgsql security definer set search_path=public,pg_temp as $$
declare setup jsonb; item record; file jsonb;
begin
 -- Older clients must not erase the new setup when saving their known fields.
 if tg_op='UPDATE' and old.profile_details?'onboardingSetup' and not(new.profile_details?'onboardingSetup')then
  new.profile_details:=new.profile_details||jsonb_build_object('onboardingSetup',old.profile_details->'onboardingSetup');
 end if;
 setup:=new.profile_details->'onboardingSetup';
 if setup is null then return new;end if;
 if jsonb_typeof(setup)is distinct from 'object' or octet_length(setup::text)>150000
 or jsonb_typeof(setup->'version')is distinct from 'number' or setup->>'version' is distinct from '2'
 or jsonb_typeof(setup->'section')is distinct from 'number'
 or coalesce(setup->>'section','')!~'^(0|[1-9]|10|11)$'
 or jsonb_typeof(setup->'visited')is distinct from 'array'
 or jsonb_array_length(setup->'visited')>12
 or jsonb_typeof(setup->'values')is distinct from 'object'
 or setup-array['version','section','visited','values','evidence']<>'{}'::jsonb then raise exception 'Invalid onboarding setup';end if;
 if exists(select 1 from jsonb_array_elements(setup->'visited')v where jsonb_typeof(v)is distinct from 'number' or v::text!~'^(0|[1-9]|10|11)$')then raise exception 'Invalid onboarding progress';end if;
 for item in select key,value from jsonb_each(setup->'values')loop
  if not(item.key=any(array['sourcing','development','intakePolicy','acceptedFiles','missingInformation','shoulders','bodyLength','sizeCoverage','gradeRules','sizeTables','measurementPoints','customMeasurements','tolerances','blends','substitutions','partMaterials','colourMatching','colourways','materialLimits','neckCollar','sleeves','hemsCuffs','trims','seams','stitching','washLimits','methodExceptions','placements','artworkTypes','patterns','textures','artworkLimits','proofing','labelTypes','labelInputs','labelPlacement','packagingTypes','packagingDesign','packagingMaterials','packOut','splitOrders','pricingTerms','quantityOptions','workingCalendar','closures','timingFactors','qcResponsibility','qcEvidence','qcCorrections','dispatchOrigin','handover','responsibilities','notifications','communication']))or jsonb_typeof(item.value)is distinct from 'string' or length(item.value#>>'{}')>2000 then raise exception 'Invalid onboarding declaration';end if;
 end loop;
 if setup?'evidence' then
  if jsonb_typeof(setup->'evidence')is distinct from 'array' or jsonb_array_length(setup->'evidence')>12 then raise exception 'Invalid onboarding evidence';end if;
  for file in select value from jsonb_array_elements(setup->'evidence')loop
   if jsonb_typeof(file)is distinct from 'object' or file-array['path','name','section']<>'{}'::jsonb
   or jsonb_typeof(file->'path')is distinct from 'string' or jsonb_typeof(file->'name')is distinct from 'string'
   or length(file->>'name')not between 1 and 200
   or jsonb_typeof(file->'section')is distinct from 'number' or coalesce(file->>'section','')!~'^(1|2|3|5|6)$'
   or split_part(file->>'path','/',1)<>new.user_id::text
   or split_part(file->>'path','/',2)<>'onboarding'
   or not exists(select 1 from storage.objects where bucket_id='manufacturer-assets' and name=file->>'path' and metadata->>'mimetype'in('application/pdf','image/jpeg','image/png','image/webp'))then raise exception 'Use evidence belonging to this factory';end if;
  end loop;
 end if;
 return new;
end $$;
revoke all on function public.validate_factory_onboarding_setup()from public,anon,authenticated;
drop trigger if exists zz_onboarding_setup_validation on public.manufacturer_profiles;
create trigger zz_onboarding_setup_validation before insert or update on public.manufacturer_profiles for each row execute function public.validate_factory_onboarding_setup();
-- Retain referenced evidence. Removing a reference leaves the original in storage.
create or replace function public.factory_onboarding_evidence_unused(p_path text)returns boolean
language plpgsql stable security definer set search_path=public,pg_temp as $$
begin
 if auth.uid()is null then raise exception 'Sign in required';end if;
 if not public.is_superadmin() and split_part(p_path,'/',1)is distinct from public.current_factory_id()::text then raise exception 'Factory access denied';end if;
 return not exists(select 1 from public.manufacturer_profiles m,jsonb_array_elements(coalesce(m.profile_details->'onboardingSetup'->'evidence','[]'))f where f->>'path'=p_path);
end $$;
revoke all on function public.factory_onboarding_evidence_unused(text)from public,anon;
grant execute on function public.factory_onboarding_evidence_unused(text)to authenticated;
drop policy if exists onboarding_evidence_retention on storage.objects;
create policy onboarding_evidence_retention on storage.objects as restrictive for delete to authenticated
using(bucket_id<>'manufacturer-assets' or public.is_superadmin() or public.factory_onboarding_evidence_unused(name));
-- Isolated onboarding namespace: settings staff can upload their own draft files,
-- and read shared references, without gaining access to portfolio/verification files.
create or replace function public.factory_asset_can_read(p_path text,p_owner uuid)returns boolean language sql stable security definer set search_path=public as $$
 select split_part(p_path,'/',1)=public.current_factory_id()::text and(
 (p_owner=public.team_actor()and(public.factory_has_permission(public.current_factory_id(),'portfolio')or public.factory_has_permission(public.current_factory_id(),'verification'))and not exists(select 1 from manufacturer_portfolio_items where p_path=any(image_paths))and not exists(select 1 from manufacturer_verification_submissions where p_path=any(document_paths)))
 or(public.factory_has_permission(public.current_factory_id(),'portfolio')and exists(select 1 from manufacturer_portfolio_items where manufacturer_id=public.current_factory_id()and p_path=any(image_paths)))
 or(public.factory_has_permission(public.current_factory_id(),'verification')and exists(select 1 from manufacturer_verification_submissions where manufacturer_id=public.current_factory_id()and p_path=any(document_paths)))
 or(split_part(p_path,'/',2)='onboarding'and public.factory_has_permission(public.current_factory_id(),'settings')and(p_owner=public.team_actor()or exists(select 1 from manufacturer_profiles m,jsonb_array_elements(coalesce(m.profile_details->'onboardingSetup'->'evidence','[]'))f where m.user_id=public.current_factory_id()and f->>'path'=p_path))));
$$;
revoke all on function public.factory_asset_can_read(text,uuid)from public,anon;
grant execute on function public.factory_asset_can_read(text,uuid)to authenticated;
drop policy if exists onboarding_assets_upload on storage.objects;
create policy onboarding_assets_upload on storage.objects for insert to authenticated
with check(bucket_id='manufacturer-assets'and split_part(name,'/',1)=public.current_factory_id()::text and split_part(name,'/',2)='onboarding'and public.factory_has_permission(public.current_factory_id(),'settings'));
drop policy if exists team_assets_restriction on storage.objects;
create policy team_assets_restriction on storage.objects as restrictive for all to authenticated
using(bucket_id<>'manufacturer-assets'or public.is_superadmin()or public.factory_asset_can_read(name,owner))
with check(bucket_id<>'manufacturer-assets'or public.is_superadmin()or(split_part(name,'/',1)=public.current_factory_id()::text and(public.factory_has_permission(public.current_factory_id(),'portfolio')or public.factory_has_permission(public.current_factory_id(),'verification')or(split_part(name,'/',2)='onboarding'and public.factory_has_permission(public.current_factory_id(),'settings')))));
-- Existing table, foreign keys, factory/team RLS and allowlisted root CRUD remain in force.
notify pgrst,'reload schema';
commit;
