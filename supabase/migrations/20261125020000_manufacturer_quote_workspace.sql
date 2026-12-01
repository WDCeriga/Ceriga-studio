begin;
-- Terms supplement the existing quotation revisions; prices remain in their original records.
create table if not exists public.manufacturer_quote_terms(
 id uuid primary key default gen_random_uuid(),order_id uuid not null references public.orders(id) on delete cascade,
 factory_id uuid not null references public.manufacturer_profiles(user_id),quoted_at timestamptz not null,
 valid_until date not null,notes text not null default '' check(length(notes)<=2000),
 submitted_by uuid references auth.users(id) on delete set null,created_at timestamptz not null default now(),
 unique(order_id,factory_id,quoted_at)
);
create index if not exists manufacturer_quote_terms_factory_idx on public.manufacturer_quote_terms(factory_id,order_id,quoted_at desc);
alter table public.manufacturer_quote_terms enable row level security;
grant select,insert,update,delete on public.manufacturer_quote_terms to authenticated;
select public.apply_superadmin_access();
revoke all on function public.apply_superadmin_access() from public,anon,authenticated;

create or replace function public.factory_quote_workspace(p_order uuid default null) returns jsonb
language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare f uuid:=public.current_factory_id();reviewer boolean:=p_order is not null and public.internal_reviewer_can('quotations','view',p_order);terms jsonb;drafts jsonb;
begin
 if not reviewer and (f is null or not public.factory_has_permission(f,'quote') or not public.factory_has_permission(f,'view_orders'))then raise exception 'Quotation access denied'using errcode='42501';end if;
 select coalesce(jsonb_agg(jsonb_build_object('orderId',x.order_id,'factoryId',x.factory_id,'factoryName',(select factory_name from public.manufacturer_profiles where user_id=x.factory_id),'at',x.quoted_at,'validUntil',x.valid_until,'notes',x.notes)order by x.quoted_at desc),'[]')into terms
 from(select distinct on(t.order_id,t.factory_id)t.* from public.manufacturer_quote_terms t join public.orders o on o.id=t.order_id
 where(p_order is null or t.order_id=p_order)and(reviewer or(t.factory_id=f and((o.assigned_manufacturer_id=f and public.factory_order_visible(o.id))or exists(select 1 from public.order_factory_quotes q where q.order_id=o.id and q.factory_id=f))))
 and t.quoted_at=case when exists(select 1 from public.order_factory_quotes q where q.order_id=o.id and q.factory_id=t.factory_id)
 then(select q.submitted_at from public.order_factory_quotes q where q.order_id=o.id and q.factory_id=t.factory_id)else o.quoted_at end
 order by t.order_id,t.factory_id,t.quoted_at desc)x;
 select case when reviewer then '[]'::jsonb else coalesce(jsonb_agg(jsonb_build_object('orderId',d.order_id,'revision',d.revision)),'[]')end into drafts
 from public.factory_quote_drafts d join public.orders o on o.id=d.order_id where d.factory_id=f and d.actor_id=auth.uid()
 and(p_order is null or d.order_id=p_order)and o.status in('submitted','awaiting_payment')and o.offer_issued_at is null and o.production_released_at is null
 and((o.assigned_manufacturer_id=f and public.factory_order_visible(o.id))or exists(select 1 from public.order_factory_quotes q where q.order_id=o.id and q.factory_id=f and q.status in('pending','submitted')));
 return jsonb_build_object('terms',terms,'drafts',drafts,'today',(clock_timestamp()at time zone coalesce((select calendar_timezone from public.manufacturer_profiles where user_id=f),'UTC'))::date);
end$$;
revoke all on function public.factory_quote_workspace(uuid) from public,anon;
grant execute on function public.factory_quote_workspace(uuid) to authenticated;

-- Keep private drafts and optimistic concurrency checks; add the optional validity field.
do $patch$declare d text;begin
 select pg_get_functiondef('public.factory_quote_draft(uuid,text,jsonb,jsonb,integer)'::regprocedure)into d;
 if position('''validUntil'''in d)=0 then
 d:=replace(d,$find$k not in('rows','shipping','currency','comments')$find$,$new$k not in('rows','shipping','currency','comments','validUntil')$new$);
 execute d;end if;
end$patch$;

create or replace function public.submit_factory_quote_workspace(p_order uuid,p_tiers jsonb,p_expected jsonb,p_comparison boolean,p_terms jsonb)returns uuid
language plpgsql security definer set search_path=pg_catalog,public as $$
declare f uuid:=public.current_factory_id();v date;stamp timestamptz;result uuid;zone text;
begin
 if f is null or not public.factory_has_permission(f,'quote')or not public.factory_has_permission(f,'view_orders')then raise exception 'Quotation access denied'using errcode='42501';end if;
 if jsonb_typeof(p_terms)is distinct from 'object'or jsonb_typeof(p_terms->'validUntil')is distinct from 'string'
 or coalesce(p_terms->>'validUntil','')!~'^\d{4}-\d{2}-\d{2}$'or length(coalesce(p_terms->>'notes',''))>2000 then raise exception 'Enter valid quotation terms';end if;
 v:=(p_terms->>'validUntil')::date;
 select calendar_timezone into zone from public.manufacturer_profiles where user_id=f;
 if v<(clock_timestamp()at time zone coalesce(zone,'UTC'))::date then raise exception 'Quotation validity has expired';end if;
 result:=public.submit_factory_quote_checked(p_order,p_tiers,p_expected,p_comparison,coalesce(p_terms->>'notes',''));
 if p_comparison then
  update public.order_factory_quotes set valid_until=least(valid_until,(v+1)::timestamp at time zone coalesce(zone,'UTC'))where order_id=p_order and factory_id=f returning submitted_at into stamp;
 else select quoted_at into stamp from public.orders where id=p_order and assigned_manufacturer_id=f;end if;
 if stamp is null then raise exception 'The database did not confirm quotation submission';end if;
 insert into public.manufacturer_quote_terms(order_id,factory_id,quoted_at,valid_until,notes,submitted_by)
 values(p_order,f,stamp,v,trim(coalesce(p_terms->>'notes','')),auth.uid());
 return result;
end$$;
revoke all on function public.submit_factory_quote_workspace(uuid,jsonb,jsonb,boolean,jsonb) from public,anon;
grant execute on function public.submit_factory_quote_workspace(uuid,jsonb,jsonb,boolean,jsonb) to authenticated;

-- Validity is the deadline for Ceriga to accept this manufacturer offer.
-- Existing customer quotations, payment dates and production gates are unchanged.
do $patch$declare d text;begin
 select pg_get_functiondef('public.publish_order_quote(uuid,jsonb)'::regprocedure)into d;
 if position('manufacturer_quote_terms'in d)=0 then
 d:=replace(d,'return public.freight_publish_base',
 'if not public.is_superadmin()then raise exception ''Superadmin authorization required'';end if; if exists(select 1 from public.manufacturer_quote_terms t join public.orders o on o.id=t.order_id join public.manufacturer_profiles m on m.user_id=t.factory_id where o.id=p_order_id and t.factory_id=o.assigned_manufacturer_id and t.quoted_at=o.quoted_at and t.valid_until<(clock_timestamp()at time zone coalesce(m.calendar_timezone,''UTC''))::date)then raise exception ''Manufacturer quotation expired; request a revision'';end if; return public.freight_publish_base');
 execute d;end if;
end$patch$;
notify pgrst,'reload schema';
commit;
