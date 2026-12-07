begin;
-- Default new quotations only; existing terms, notes and saved drafts are retained.
create or replace function public.submit_factory_quote_workspace(p_order uuid,p_tiers jsonb,p_expected jsonb,p_comparison boolean,p_terms jsonb)returns uuid
language plpgsql security definer set search_path=pg_catalog,public as $$
declare f uuid:=public.current_factory_id();v date;stamp timestamptz;result uuid;zone text;
begin
 if f is null or not public.factory_has_permission(f,'quote')or not public.factory_has_permission(f,'view_orders')then raise exception 'Quotation access denied'using errcode='42501';end if;
 select calendar_timezone into zone from public.manufacturer_profiles where user_id=f;
 if p_terms is null or p_terms='null'::jsonb then p_terms:='{}'::jsonb;end if;
 if jsonb_typeof(p_terms)='object' and coalesce(p_terms->>'validUntil','')='' then
 p_terms:=p_terms||jsonb_build_object('validUntil',((clock_timestamp()at time zone coalesce(zone,'UTC'))::date+30)::text);
 end if;
 if jsonb_typeof(p_terms)is distinct from 'object'or jsonb_typeof(p_terms->'validUntil')is distinct from 'string'
 or coalesce(p_terms->>'validUntil','')!~'^\d{4}-\d{2}-\d{2}$'or length(coalesce(p_terms->>'notes',''))>2000 then raise exception 'Enter valid quotation terms';end if;
 v:=(p_terms->>'validUntil')::date;
 select calendar_timezone into zone from public.manufacturer_profiles where user_id=f;
 if v<(clock_timestamp()at time zone coalesce(zone,'UTC'))::date then raise exception 'Quotation validity has expired';end if;
 result:=public.submit_factory_quote_checked(p_order,p_tiers,p_expected,p_comparison,coalesce(p_terms->>'notes',''));
 if p_comparison then
  update public.order_factory_quotes set valid_until=least((v+1)::timestamp at time zone coalesce(zone,'UTC'),(select min(((value->'shipping'->>'validUntil')::date+1)::timestamp at time zone 'UTC') from jsonb_array_elements(p_tiers) where nullif(value->'shipping'->>'validUntil','') is not null))where order_id=p_order and factory_id=f returning submitted_at into stamp;
 else select quoted_at into stamp from public.orders where id=p_order and assigned_manufacturer_id=f;end if;
 if stamp is null then raise exception 'The database did not confirm quotation submission';end if;
 insert into public.manufacturer_quote_terms(order_id,factory_id,quoted_at,valid_until,notes,submitted_by)
 values(p_order,f,stamp,v,trim(coalesce(p_terms->>'notes','')),auth.uid());
 return result;
end$$;
revoke all on function public.submit_factory_quote_workspace(uuid,jsonb,jsonb,boolean,jsonb) from public,anon;
grant execute on function public.submit_factory_quote_workspace(uuid,jsonb,jsonb,boolean,jsonb) to authenticated;
notify pgrst,'reload schema';
commit;
