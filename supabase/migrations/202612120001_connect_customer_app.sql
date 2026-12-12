-- Connects the customer app's own tables to the admin side's rules.
-- Superadmins are identified by public.is_superadmin() everywhere (the earlier tech pack policies used a JWT role
-- that this project never sets). Customers keep owner-only access; nothing here widens what customers can see.

-- Tech pack requests: staff access through is_superadmin(); a submitted request links to the order it created.
alter table public.tech_pack_requests add column if not exists order_id uuid null references public.orders(id) on delete set null;
drop policy if exists "tech_pack_staff_read" on public.tech_pack_requests;
create policy "tech_pack_staff_read" on public.tech_pack_requests for select to authenticated using (public.is_superadmin());
drop policy if exists "tech_pack_staff_download" on storage.objects;
create policy "tech_pack_staff_download" on storage.objects for select to authenticated
  using (bucket_id = 'tech-packs' and public.is_superadmin());

-- Superadmin can read customers' brand kits, drops and artwork (support and order review). Writes stay owner-only.
drop policy if exists "brands superadmin read" on public.brands;
create policy "brands superadmin read" on public.brands for select to authenticated using (public.is_superadmin());
drop policy if exists "brand items superadmin read" on public.brand_items;
create policy "brand items superadmin read" on public.brand_items for select to authenticated using (public.is_superadmin());
drop policy if exists "drops superadmin read" on public.drops;
create policy "drops superadmin read" on public.drops for select to authenticated using (public.is_superadmin());
drop policy if exists "asset_projects superadmin read" on public.asset_projects;
create policy "asset_projects superadmin read" on public.asset_projects for select to authenticated using (public.is_superadmin());

-- Owner policies were created without a role; limit them to signed-in users.
alter policy "brands owner" on public.brands to authenticated;
alter policy "brand items via brand" on public.brand_items to authenticated;
alter policy "drops owner" on public.drops to authenticated;
alter policy "shares owner" on public.shares to authenticated;
alter policy "asset_projects owner" on public.asset_projects to authenticated;

alter function public.set_asset_projects_updated_at() set search_path = public;

-- Images inside saved projects (artwork, labels, packaging, custom garments) are stored once by content hash under
-- <user>/<hash>, and the project keeps a short reference. Private: the owner reads and writes; superadmin reads.
insert into storage.buckets (id, name, public, file_size_limit)
values ('project-images', 'project-images', false, 26214400)
on conflict (id) do nothing;
drop policy if exists "project_images_owner_read" on storage.objects;
create policy "project_images_owner_read" on storage.objects for select to authenticated
  using (bucket_id = 'project-images' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "project_images_owner_write" on storage.objects;
create policy "project_images_owner_write" on storage.objects for insert to authenticated
  with check (bucket_id = 'project-images' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "project_images_owner_delete" on storage.objects;
create policy "project_images_owner_delete" on storage.objects for delete to authenticated
  using (bucket_id = 'project-images' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "project_images_superadmin_read" on storage.objects;
create policy "project_images_superadmin_read" on storage.objects for select to authenticated
  using (bucket_id = 'project-images' and public.is_superadmin());
