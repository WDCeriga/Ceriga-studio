-- Artwork drawn in the Builder is stored as studioArtwork-<hash>: call it artwork, not a reference file.
begin;
create or replace function public.factory_order_detail_assets(p_order uuid)returns jsonb language sql stable security definer set search_path=public as $$
 select coalesce(jsonb_agg(jsonb_build_object('id',d.id,'purpose',d.purpose,'view',case when d.storage_path~*'/[^/]*(submitted-mockup-back|garment-back|back-mockup)\.png$' then 'back'when d.storage_path~*'/[^/]*(submitted-mockup(?:-front)?|garment-front|front-mockup)\.png$' then 'front'else null end,'type',lower(coalesce(obj.metadata->>'mimetype','application/octet-stream')),
 'extension',case when lower(d.storage_path)~'\.(pdf|png|jpg|jpeg|webp|gif|svg|ai|eps|zip)$'then lower(substring(d.storage_path from '\.([^.]+)$'))else 'bin'end,
 'role',case when (d.storage_path~*'/[^/]*(submitted-mockup(?:-front)?|garment-front|front-mockup)\.png$' or d.storage_path~*'/[^/]*(submitted-mockup-back|garment-back|back-mockup)\.png$')then 'mockup'when d.storage_path~*'/[^/]*submitted-tech-pack\.pdf$'then 'techpack'when d.storage_path~*'/[^/]*(artwork-[0-9]+|studioArtwork-[0-9a-f]{8,})\.'then 'artwork'when d.storage_path~*'/[^/]*label-[0-9]+\.'then 'label'when d.storage_path~*'/[^/]*packaging-[0-9]+\.'then 'packaging'else 'reference'end,
 'position',substring(d.storage_path from '(?:artwork|label|packaging)-([0-9]{1,5})\.')::int)order by(d.storage_path~*'/[^/]*submitted-mockup\.png$')desc,d.id),'[]'::jsonb)
 from jsonb_array_elements(public.factory_order_documents_list(p_order))allowed(item)
 join public.factory_order_documents d on d.id=(allowed.item->>'id')::uuid and d.order_id=p_order
 join storage.objects obj on obj.bucket_id='order-uploads'and obj.name=d.storage_path;
$$;
revoke all on function public.factory_order_detail_assets(uuid)from public,anon;grant execute on function public.factory_order_detail_assets(uuid)to authenticated;
notify pgrst,'reload schema';
commit;
