-- Pictures and people for the factory's order pages: the front mockup of every order the reader may open, and who works on it.
begin;

create or replace function public.factory_floor() returns jsonb
language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare f uuid:=public.current_factory_id(); covers jsonb; people jsonb; team jsonb;
begin
  if f is null or not public.factory_has_permission(f,'view_orders') then raise exception 'Order access denied' using errcode='42501'; end if;
  select coalesce(jsonb_object_agg(order_id,id),'{}') into covers from (
    select distinct on(d.order_id) d.order_id,d.id
    from (select id from public.orders where assigned_manufacturer_id=f order by created_at desc limit 300) o
    cross join lateral jsonb_array_elements(public.factory_order_documents_list(o.id)) a
    join public.factory_order_documents d on d.id=(a->>'id')::uuid
    where d.storage_path ~* '/[^/]*(submitted-mockup(-front)?|garment-front|front-mockup)[.]png$'
    order by d.order_id,(d.storage_path ~* '/[^/]*submitted-mockup[.]png$') desc,d.id) c;
  select coalesce(jsonb_object_agg(order_id,ids),'{}') into people from (
    select a.order_id,jsonb_agg(a.user_id order by a.user_id) ids from public.manufacturer_team_order_assignments a
    join public.manufacturer_team_members m on m.manufacturer_id=f and m.user_id=a.user_id and m.removed_at is null
    where a.manufacturer_id=f and public.factory_order_visible(a.order_id) group by a.order_id) p;
  select coalesce(jsonb_agg(jsonb_build_object('id',m.user_id,'name',coalesce(nullif(btrim(m.member_name),''),nullif(btrim(p.full_name),''),split_part(p.email,'@',1)),'role',m.role,'me',m.user_id=auth.uid()) order by (m.user_id=auth.uid()) desc,m.joined_at),'[]') into team
  from public.manufacturer_team_members m join public.profiles p on p.id=m.user_id where m.manufacturer_id=f and m.removed_at is null;
  return jsonb_build_object('covers',covers,'people',people,'team',team,'canAssign',coalesce(public.factory_has_permission(f,'team'),false));
end $$;

-- The same check as opening the file, for front mockups only and without a line in the team's activity for every small picture.
create or replace function public.factory_authorize_order_cover(p_order uuid,p_document uuid) returns uuid
language plpgsql stable security definer set search_path=pg_catalog,public as $$
begin
  if not exists(select 1 from jsonb_array_elements(public.factory_order_documents_list(p_order)) a join public.factory_order_documents d on d.id=(a->>'id')::uuid
    where d.id=p_document and d.storage_path ~* '/[^/]*(submitted-mockup(-front)?|garment-front|front-mockup)[.]png$') then raise exception 'File access denied' using errcode='42501'; end if;
  return public.current_factory_id();
end $$;

revoke all on function public.factory_floor(),public.factory_authorize_order_cover(uuid,uuid) from public,anon;
grant execute on function public.factory_floor(),public.factory_authorize_order_cover(uuid,uuid) to authenticated;
notify pgrst,'reload schema';
commit;
