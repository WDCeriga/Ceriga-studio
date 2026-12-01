begin;
-- Retain the complete submitted manufacturing snapshot. Factory reads still sanitize identity and storage data.
do $patch$declare d text;begin
 select pg_get_functiondef('public.order_history_specification(public.orders)'::regprocedure)into d;
 if position('select coalesce(o.specifications,''{}''::jsonb) ||'in d)=0 then d:=replace(d,'select jsonb_strip_nulls','select coalesce(o.specifications,''{}''::jsonb) || jsonb_strip_nulls');execute d;end if;
 select pg_get_functiondef('public.factory_order_history_detail(uuid)'::regprocedure)into d;
 d:=replace(d,'public.factory_safe_specification(current_spec.specification,','public.factory_safe_specification(coalesce(current_spec.source_specification,''{}''::jsonb)||current_spec.specification,');
 d:=replace(d,'public.factory_safe_specification(previous_spec.specification,','public.factory_safe_specification(coalesce(previous_spec.source_specification,''{}''::jsonb)||previous_spec.specification,');
 d:=replace(d,'public.factory_safe_specification(v.specification,','public.factory_safe_specification(coalesce(v.source_specification,''{}''::jsonb)||v.specification,');
 execute d;
 select pg_get_functiondef('public.factory_safe_specification(jsonb,uuid,text,text,integer)'::regprocedure)into d;
 d:=replace(d,'when ''string'' then','when ''string'' then if p_value#>>''{}'' ~* ''^(data:|blob:)'' then return null;end if;');
 if position('^(data:|blob:)'in pg_get_functiondef('public.factory_safe_specification(jsonb,uuid,text,text,integer)'::regprocedure))=0 then execute d;end if;
end$patch$;
-- Only already-approved documents are described. Filenames, paths and customer identities remain private.
create or replace function public.factory_order_detail_assets(p_order uuid)returns jsonb language sql stable security definer set search_path=public as $$
 select coalesce(jsonb_agg(jsonb_build_object('id',d.id,'purpose',d.purpose,'type',lower(coalesce(obj.metadata->>'mimetype','application/octet-stream')),
 'extension',case when lower(d.storage_path)~'\.(pdf|png|jpg|jpeg|webp|gif|svg|ai|eps|zip)$'then lower(substring(d.storage_path from '\.([^.]+)$'))else 'bin'end,
 'role',case when d.storage_path~*'/[^/]*submitted-mockup\.png$'then 'mockup'when d.storage_path~*'/[^/]*submitted-tech-pack\.pdf$'then 'techpack'when d.storage_path~*'/[^/]*artwork-[0-9]+\.'then 'artwork'when d.storage_path~*'/[^/]*label-[0-9]+\.'then 'label'when d.storage_path~*'/[^/]*packaging-[0-9]+\.'then 'packaging'else 'reference'end,
 'position',substring(d.storage_path from '(?:artwork|label|packaging)-([0-9]{1,5})\.')::int)order by(d.storage_path~*'/[^/]*submitted-mockup\.png$')desc,d.id),'[]'::jsonb)
 from jsonb_array_elements(public.factory_order_documents_list(p_order))allowed(item)
 join public.factory_order_documents d on d.id=(allowed.item->>'id')::uuid and d.order_id=p_order
 join storage.objects obj on obj.bucket_id='order-uploads'and obj.name=d.storage_path;
$$;
revoke all on function public.factory_order_detail_assets(uuid)from public,anon;grant execute on function public.factory_order_detail_assets(uuid)to authenticated;
-- Accepted reference formats remain private; SVG/EPS/AI are attachment downloads, never executable inline previews.
update storage.buckets set allowed_mime_types=array(select distinct unnest(allowed_mime_types||array['image/svg+xml','image/gif','application/postscript','application/illustrator']))where id='order-uploads';
notify pgrst,'reload schema';
commit;
