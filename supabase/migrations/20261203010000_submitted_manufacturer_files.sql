begin;
-- Submitted order uploads follow the existing assigned-factory access boundary.
-- A withdrawal is retained as a tombstone so later updates cannot silently re-share it.
alter table public.factory_order_documents add column if not exists withdrawn boolean not null default false;
create or replace function public.sync_submitted_order_documents(p_order uuid) returns void
language sql security definer set search_path=public as $$
 insert into public.factory_order_documents(order_id,manufacturer_id,storage_path,purpose)
 select o.id,o.assigned_manufacturer_id,files.path,'quotation'
 from public.orders o
 cross join lateral jsonb_array_elements_text(case when jsonb_typeof(o.quote_request->'storagePaths')='array' then o.quote_request->'storagePaths' else '[]'::jsonb end) files(path)
 join storage.objects obj on obj.bucket_id='order-uploads' and obj.name=files.path
 where o.id=p_order and o.assigned_manufacturer_id is not null
 and split_part(files.path,'/',1)=o.user_id::text and split_part(files.path,'/',2)=o.id::text
 and files.path not like '%/../%' and files.path not like '%/./%'
 on conflict(order_id,manufacturer_id,storage_path) do nothing;
$$;
revoke all on function public.sync_submitted_order_documents(uuid) from public,anon,authenticated;
create or replace function public.sync_submitted_order_documents_trigger() returns trigger
language plpgsql security definer set search_path=public as $$
begin
 perform public.sync_submitted_order_documents(new.id);return new;
end $$;
revoke all on function public.sync_submitted_order_documents_trigger() from public,anon,authenticated;
drop trigger if exists sync_submitted_order_documents on public.orders;
create trigger sync_submitted_order_documents after insert or update of quote_request,assigned_manufacturer_id on public.orders
for each row execute function public.sync_submitted_order_documents_trigger();
-- Upload completion may occur after the order is submitted/assigned.
create or replace function public.sync_uploaded_order_document_trigger() returns trigger
language plpgsql security definer set search_path=public as $$
begin
 if new.bucket_id='order-uploads' then
 perform public.sync_submitted_order_documents(o.id) from public.orders o
 where o.id::text=split_part(new.name,'/',2) and o.user_id::text=split_part(new.name,'/',1);
 end if;return new;
end $$;
revoke all on function public.sync_uploaded_order_document_trigger() from public,anon,authenticated;
drop trigger if exists sync_uploaded_order_document on storage.objects;
create trigger sync_uploaded_order_document after insert on storage.objects for each row execute function public.sync_uploaded_order_document_trigger();
do $patch$ declare d text;begin
 select pg_get_functiondef('public.factory_order_documents_list(uuid)'::regprocedure) into d;
 if position('not d.withdrawn' in d)=0 then
 d:=replace(d,'where d.order_id = p_order','where not d.withdrawn and d.order_id = p_order');execute d;
 end if;
 select pg_get_functiondef('public.admin_share_factory_order_document(uuid,integer,text,boolean)'::regprocedure) into d;
 d:=replace(d,'delete from public.factory_order_documents where','update public.factory_order_documents set withdrawn=true where');
 if position('withdrawn=false' in d)=0 then d:=replace(d,'do update set purpose = excluded.purpose','do update set purpose = excluded.purpose, withdrawn=false');end if;execute d;
end $patch$;
-- Respect recorded withdrawals made before tombstones were introduced.
insert into public.factory_order_documents(order_id,manufacturer_id,storage_path,purpose,withdrawn)
select a.subject_id,a.manufacturer_id,o.quote_request->'storagePaths'->>(a.details->>'index')::integer,'quotation',true
from (select distinct on(manufacturer_id,subject_id,details->>'index') *
 from public.manufacturer_team_audit where action='change_order_document_access'
 and details->>'index' ~ '^[0-9]{1,6}$' order by manufacturer_id,subject_id,details->>'index',created_at desc) a
join public.orders o on o.id=a.subject_id
where a.details->>'purpose' is null
and o.quote_request->'storagePaths'->>(a.details->>'index')::integer is not null
on conflict(order_id,manufacturer_id,storage_path) do nothing;
select public.sync_submitted_order_documents(id) from public.orders where assigned_manufacturer_id is not null;
notify pgrst,'reload schema';
commit;
