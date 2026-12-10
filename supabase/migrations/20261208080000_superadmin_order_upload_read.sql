-- Super admins can open files customers attached to orders (garment mockups, tech packs, artwork,
-- references) from the superadmin order page. Read-only: uploads, edits and deletions keep their
-- existing owner and approved-sample protections. Ordinary accounts stay limited to their own folder.
drop policy if exists order_uploads_superadmin_read on storage.objects;
create policy order_uploads_superadmin_read on storage.objects
  for select to authenticated
  using (bucket_id = 'order-uploads' and public.is_superadmin());
