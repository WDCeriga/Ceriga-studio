begin;
-- Manufacturer fit presets are redundant with manufacturer type. Customer orders and
-- historical order snapshots are deliberately untouched.
create or replace function public.without_manufacturer_fit_presets(p jsonb)
returns jsonb language plpgsql immutable set search_path='' as $$
declare result jsonb:=p; details jsonb; category text; detail jsonb; field text; filtered jsonb;
begin
 if jsonb_typeof(p) is distinct from 'object' then return p; end if;
 details:=p->'garmentDetails';
 if jsonb_typeof(details) is distinct from 'object' then return p; end if;
 for category,detail in select key,value from jsonb_each(details) loop
  if jsonb_typeof(detail) is distinct from 'object' then continue; end if;
  detail:=detail-array['fit','fits','supportedFits','fitPresets'];
  foreach field in array array['styles','customStyles'] loop
   if jsonb_typeof(detail->field)='array' then
    select coalesce(jsonb_agg(value order by ordinal),'[]'::jsonb) into filtered
    from jsonb_array_elements(detail->field) with ordinality a(value,ordinal)
    where jsonb_typeof(value)<>'string' or regexp_replace(lower(value#>>'{}'),'[^a-z0-9]','','g')
      not in ('custom','customfit','slim','slimfit','regular','regularfit','relaxed','relaxedfit','oversized','oversizedfit','boxy','boxyfit','baggy','baggyfit','baggyrelaxed');
    detail:=jsonb_set(detail,array[field],filtered);
   end if;
  end loop;
  details:=jsonb_set(details,array[category],detail);
 end loop;
 return jsonb_set(result-array['fits','supportedFits','fitPresets'],array['garmentDetails'],details);
end;
$$;
revoke all on function public.without_manufacturer_fit_presets(jsonb) from public,anon,authenticated;

create or replace function public.clean_manufacturer_fit_presets()
returns trigger language plpgsql set search_path='' as $$
begin
 if tg_table_name='manufacturer_profiles' then
  new.profile_details:=public.without_manufacturer_fit_presets(new.profile_details);
 else
  new.settings:=public.without_manufacturer_fit_presets(new.settings);
 end if;
 return new;
end;
$$;
revoke all on function public.clean_manufacturer_fit_presets() from public,anon,authenticated;
-- Trigger functions execute with the invoking role; allow the pure JSON helper,
-- which reads no tables and grants no record access.
grant execute on function public.without_manufacturer_fit_presets(jsonb) to authenticated,service_role;
drop trigger if exists zz_remove_fit_presets on public.manufacturer_profiles;
create trigger zz_remove_fit_presets before insert or update on public.manufacturer_profiles
 for each row execute function public.clean_manufacturer_fit_presets();
drop trigger if exists zz_remove_fit_presets on public.manufacturer_customisation_settings;
create trigger zz_remove_fit_presets before insert or update on public.manufacturer_customisation_settings
 for each row execute function public.clean_manufacturer_fit_presets();
update public.manufacturer_profiles set profile_details=public.without_manufacturer_fit_presets(profile_details)
 where profile_details is distinct from public.without_manufacturer_fit_presets(profile_details);
update public.manufacturer_customisation_settings set settings=public.without_manufacturer_fit_presets(settings)
 where settings is distinct from public.without_manufacturer_fit_presets(settings);

create or replace function public.matching_requirements(o public.orders, m public.manufacturer_profiles, s jsonb)
returns jsonb language plpgsql stable set search_path = '' as $$
declare
  spec jsonb := coalesce(o.specifications,'{}');
  garment_key text := public.calendar_garment_key(o.garment_type);
  detail jsonb;
  capabilities text[];
  required text[];
  styles text[];
  materials text[];
  regions text[];
  failures text[] := '{}';
  warnings text[] := '{}';
  reasons text[] := '{}';
  item text;
  run jsonb;
  units numeric;
  bulk_moq numeric;
  weight numeric := public.matching_number(spec->>'gsm');
  ceiling numeric := public.matching_number(s->>'maxSingleOrderQuantity');
  available numeric := public.matching_number(s->>'currentAvailableMonthlyCapacity');
  destination text := o.delivery_address->>'country';
  lead_days integer;
  run_lead integer;
  requested_days integer;
begin
  if m.status='paused' or not m.onboarding_complete then
    failures := array_append(failures, 'Factory is paused or has not completed onboarding');
  end if;
  if s->>'acceptingNewOrders'='false' then
    failures := array_append(failures, 'Factory is not accepting new orders');
  end if;
  if garment_key='' or not exists (select 1 from unnest(m.garments) g where public.calendar_garment_key(g)=garment_key) then
    failures := array_append(failures, 'Garment category is not offered');
  else
    reasons := array_append(reasons, 'Produces ' || o.garment_type);
  end if;
  if exists(select 1 from public.order_routing_events e where e.order_id=o.id and e.manufacturer_id=m.user_id
      and e.event_type in ('manufacturer_declined','admin_rejected','manufacturer_quotation_rejected'))
    or (o.assigned_manufacturer_id=m.user_id and o.factory_status='rejected') then
    failures := array_append(failures, 'Previously rejected for this order');
  end if;

  select value into detail from jsonb_each(coalesce(s->'garmentDetails','{}'))
    where public.calendar_garment_key(key)=garment_key order by key limit 1;
  capabilities := case when jsonb_typeof(s->'capabilitiesMap')='object' then
    array(select public.matching_token(key) from jsonb_each_text(s->'capabilitiesMap') where value in ('in_house','outsourced'))
    else array(select public.matching_token(value) from unnest(m.capabilities) value) end;
  required := array(select distinct value from jsonb_array_elements_text(coalesce(spec->'requiredCapabilities','[]')) value);
  foreach item in array required loop
    if not public.matching_token(item)=any(capabilities) then
      failures := array_append(failures, 'Decoration not offered: ' || item);
    else
      reasons := array_append(reasons, 'Supports ' || item);
    end if;
  end loop;

  if detail->>'confirmed' is distinct from 'true' then
    warnings := array_append(warnings, 'Confirm fabric and construction during quotation');
  else
    materials := array(select public.matching_token(value) from jsonb_array_elements_text(
      coalesce(detail->'materials','[]') || coalesce(detail->'customMaterials','[]')));
    if nullif(spec->>'fabricType','') is not null then
      if not public.matching_token(spec->>'fabricType')=any(materials) then
        failures := array_append(failures, 'Fabric not supported: ' || (spec->>'fabricType'));
      else
        reasons := array_append(reasons, 'Fabric: ' || (spec->>'fabricType'));
      end if;
    end if;
    if nullif(spec->>'gsm','') is not null then
      if weight is null or weight<=0 or weight<public.matching_number(detail->>'minGsm') or weight>public.matching_number(detail->>'maxGsm') then
        failures := array_append(failures, 'Fabric weight is outside the supported range');
      elsif public.matching_number(detail->>'minGsm') is null or public.matching_number(detail->>'maxGsm') is null then
        warnings := array_append(warnings, 'Confirm fabric weight range');
      end if;
    end if;
    styles := capabilities || array(select public.matching_token(value) from jsonb_array_elements_text(
      coalesce(detail->'styles','[]') || coalesce(detail->'customStyles','[]') ||
      coalesce(detail->'constructionDetails','[]') || coalesce(detail->'customConstructionDetails','[]')));
    for item in select value from jsonb_array_elements_text(
      jsonb_build_array(spec->'neckType', spec->'sleeveType', spec->'sleeveLength')
      || coalesce(spec->'constructionDetails','[]')) where nullif(value,'') is not null
    loop
      if not public.matching_token(item)=any(styles) then
        failures := array_append(failures, 'Style or construction not confirmed: ' || item);
      else
        reasons := array_append(reasons, 'Supports ' || item);
      end if;
    end loop;
  end if;

  -- Fits are order specifications, not separately declared factory capabilities.
  if coalesce(m.profile_details->'manufacturerTypes','[]'::jsonb) ? 'Cut-and-sew factory' then
    reasons := array_append(reasons, 'Fit covered by cut-and-sew manufacturing');
  end if;

  select public.matching_number(value) into bulk_moq from jsonb_each_text(coalesce(s->'garmentMoqOverrides','{}'))
    where public.calendar_garment_key(key)=garment_key and coalesce(s->'confirmedGarmentMoqOverrides','[]') ? key
    order by key limit 1;
  bulk_moq := coalesce(bulk_moq, public.matching_number(s->>'generalMoq'), nullif(m.moq,0));
  for run in select value from jsonb_array_elements(jsonb_build_array(o.order_quantities->'sample') || coalesce(o.order_quantities->'bulkRuns','[]'))
  loop
    units := public.matching_units(run);
    continue when units is null or units=0;
    if units<0 or trunc(units)<>units then
      failures := array_append(failures, 'Invalid order quantity');
    end if;
    reasons := array_append(reasons, initcap(run->>'kind') || ': ' || units || ' units checked');
    if units>ceiling then failures := array_append(failures, 'Exceeds single-order quantity limit'); end if;
    if units>coalesce(available,nullif(m.monthly_capacity,0)) then
      failures := array_append(failures, 'Exceeds recorded factory capacity');
    end if;
    if run->>'kind'='bulk' then
      if units<bulk_moq then failures := array_append(failures, 'Bulk quantity is below MOQ ' || bulk_moq);
      elsif bulk_moq is null then warnings := array_append(warnings, 'Confirm bulk MOQ');
      else reasons := array_append(reasons, 'Meets bulk MOQ ' || bulk_moq);
      end if;
    end if;
    for item in select value->>'method' from jsonb_array_elements(coalesce(s->'customMethodMoqs','[]'))
      where units<public.matching_number(value->>'moq') and exists (
        select 1 from unnest(required) r where public.matching_token(r)=public.matching_token(value->>'method'))
    loop
      failures := array_append(failures, 'Quantity is below the minimum for ' || item);
    end loop;
    run_lead := least(365, coalesce(public.matching_number(s->>(case when run->>'kind'='sample'
      then 'sampleLeadTimeMaxDays' else 'bulkLeadTimeMaxDays' end)), nullif(m.typical_lead_days,0)))::integer;
    if run_lead>0 then lead_days := greatest(lead_days,run_lead); end if;
  end loop;
  if not exists(select 1 from jsonb_array_elements(jsonb_build_array(o.order_quantities->'sample') || coalesce(o.order_quantities->'bulkRuns','[]')) r where public.matching_units(r)>0) then
    failures := array_append(failures, 'Sample or bulk quantities are not recorded');
  end if;
  regions := case when jsonb_typeof(s->'shippingDestinations')='array'
    then array(select jsonb_array_elements_text(s->'shippingDestinations')) else m.shipping_regions end;
  if nullif(destination,'') is not null then
    if cardinality(regions)>0 and not public.matching_serves_destination(regions,destination) then
      failures := array_append(failures, 'Delivery destination is not served');
    elsif coalesce(cardinality(regions),0)=0 then
      warnings := array_append(warnings, 'Confirm shipping coverage');
    else
      reasons := array_append(reasons, 'Ships to ' || destination);
    end if;
  end if;
  if lead_days is null then warnings := array_append(warnings, 'Production lead time is unknown'); end if;
  -- Upload-quote timelines are the only structured relative delivery requirement.
  -- A quotation due date is never treated as a customer delivery deadline.
  if o.quote_request->>'timeline' ~ '^[1-9][0-9]{0,2} (day|days|week|weeks|month|months)$' then
    requested_days := split_part(o.quote_request->>'timeline',' ',1)::integer *
      case when o.quote_request->>'timeline' like '%week%' then 7
        when o.quote_request->>'timeline' like '%month%' then 30 else 1 end;
    if lead_days>requested_days then
      failures := array_append(failures, 'Recorded production lead time exceeds the requested timeline');
    end if;
  end if;
  return jsonb_build_object('eligible',cardinality(failures)=0,'failures',failures,'warnings',warnings,
    'reasons',reasons,'leadDays',lead_days);
end;
$$;
notify pgrst, 'reload schema';
commit;
