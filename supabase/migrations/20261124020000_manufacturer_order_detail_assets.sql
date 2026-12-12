-- Expose only the type and opaque IDs of already-authorised order documents.
-- Reuse the existing approval, assignment, payment-release and staff isolation gates.
create or replace function public.factory_order_detail_assets(p_order uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id',d.id,'type',lower(obj.metadata->>'mimetype')) order by
    (d.storage_path ~* '/[^/]*submitted-mockup\.png$') desc, d.id),'[]'::jsonb)
  from jsonb_array_elements(public.factory_order_documents_list(p_order)) as allowed(item)
  join public.factory_order_documents d on d.id=(allowed.item->>'id')::uuid and d.order_id=p_order
  join storage.objects obj on obj.bucket_id='order-uploads' and obj.name=d.storage_path
  where lower(obj.metadata->>'mimetype') in ('image/png','image/jpeg','image/webp','application/pdf')
$$;
revoke all on function public.factory_order_detail_assets(uuid) from public, anon;
grant execute on function public.factory_order_detail_assets(uuid) to authenticated;
notify pgrst, 'reload schema';
