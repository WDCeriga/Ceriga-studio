-- Prints (artwork) sent with a tech pack request: pulled from the PDF on the customer's device, or uploaded.
-- Vector prints also keep an SVG rebuilt from the PDF's own paths (generated on the device, paths only).
-- Files live next to the PDF in the private tech-packs bucket, under <user>/<request>/prints/.
alter table public.tech_pack_requests add column if not exists prints jsonb not null default '[]'::jsonb;
update storage.buckets
  set allowed_mime_types=array['application/pdf','image/png','image/jpeg','image/webp','image/svg+xml']
  where id='tech-packs';
-- Re-uploading a kept print replaces it (upsert), which needs update on the customer's own files.
create policy "tech_pack_update_own" on storage.objects for update to authenticated
  using (bucket_id='tech-packs' and (storage.foldername(name))[1]=auth.uid()::text)
  with check (bucket_id='tech-packs' and (storage.foldername(name))[1]=auth.uid()::text);
