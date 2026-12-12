begin;
-- Six display steps retain the original onboardingSetup version and section IDs.
-- No account, progress, capability, pricing, evidence or order data is rewritten.
do $simplify_onboarding$
declare definition text; original text; replacement text;
begin
 select pg_get_functiondef('public.team_impl_save_manufacturer_profile(jsonb,boolean)'::regprocedure) into definition;
 if position('-- Preserve optional onboarding details' in definition)=0 then
  original:=$old$details:=p_profile-array['verification','portfolio','pricing','status','commission_plan_id','userId'];$old$;
  replacement:=original||$new$
 -- Preserve optional onboarding details omitted by the simplified or older client.
 -- Explicit values still win, including intentional clearing. Actor checks above
 -- bind uid to the authorised factory before any existing profile is read.
 details:=coalesce((select jsonb_object_agg(key,value)
  from jsonb_each(coalesce((select profile_details from public.manufacturer_profiles where user_id=uid),'{}'::jsonb))
  where key=any(array['website','yearsInOperation','factorySizeSqFt','employeeCount','businessRegNumber','supportedLanguages','companyDescription','additionalServices'])),'{}'::jsonb)||details;
 p_profile:=details||p_profile;
$new$;
  if position(original in definition)=0 then raise exception 'Unexpected factory profile save implementation';end if;
  definition:=replace(definition,original,replacement);execute definition;
 end if;
end;
$simplify_onboarding$;
notify pgrst, 'reload schema';
commit;
