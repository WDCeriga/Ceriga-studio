-- Empty optional builder fields are not manufacturing instructions.
create or replace function public.checklist_instruction_present(value jsonb) returns boolean language plpgsql immutable set search_path=pg_catalog,public as $$
declare entry record;
begin
 if value is null or value='null'::jsonb then return false;end if;
 if jsonb_typeof(value)='string' then return lower(btrim(value#>>'{}')) not in ('','none','no','n/a','not applicable','not-applicable','no packaging','no labels');end if;
 if jsonb_typeof(value)='array' then return exists(select 1 from jsonb_array_elements(value) v where public.checklist_instruction_present(v));end if;
 if jsonb_typeof(value)='object' then
  for entry in select * from jsonb_each(value) loop
   if entry.key not in ('id','version','artworkRevision','color','colour','labelColor','packagingColor','width','height','x','y','rotation','opacity','shadowBlur','shadowColor','shadowOffsetY','shadowOffsetX','borderWidth','filePosition','flipHorizontal') and public.checklist_instruction_present(entry.value) then return true;end if;
  end loop;return false;
 end if;
 return false;
end$$;
revoke all on function public.checklist_instruction_present(jsonb) from public,anon,authenticated;
create or replace function public.checklist_task_applicable(task text, details jsonb) returns boolean language sql immutable set search_path=pg_catalog,public as $$
 select case when task in ('packaging','labels','decoration') then public.checklist_instruction_present(details) else true end
$$;
revoke all on function public.checklist_task_applicable(text,jsonb) from public,anon,authenticated;
create or replace function public.ensure_production_checklist(p_order uuid)returns uuid language plpgsql security definer set search_path=pg_catalog,public as $$
declare o public.orders;spec jsonb;raw jsonb;v integer;cid uuid;h text;
begin
 select *into o from public.orders where id=p_order for update;
 if o.id is null or o.production_released_at is null or o.assigned_manufacturer_id is null then raise exception 'Production must be authorised before creating its checklist';end if;
 select sv.specification,sv.source_specification,sv.version into spec,raw,v from public.order_product_history ph join public.order_specification_versions sv on sv.order_id=ph.order_id and sv.version=ph.approved_version where ph.order_id=o.id;
 if spec is null then raw:=o.specifications;spec:=public.order_history_specification(o);select max(version)into v from public.order_specification_versions where order_id=o.id;end if;
 spec:=spec||jsonb_strip_nulls(jsonb_build_object('labels',coalesce(raw->'labels',raw->'labelType'),'packaging',raw->'packaging'));
 spec:=public.factory_safe_specification(spec,o.user_id,o.contact_name,o.contact_email);
 h:=md5(spec::text||coalesce(v::text,''));select id into cid from public.production_checklists where order_id=o.id and manufacturer_id=o.assigned_manufacturer_id and source_hash=h;
 if cid is not null then return cid;end if;
 insert into public.production_checklists(order_id,manufacturer_id,source_hash,source_version,specification)values(o.id,o.assigned_manufacturer_id,h,v,spec)returning id into cid;
 insert into public.production_checklist_items(checklist_id,stage,task_key,details)values
 (cid,'preparation','approved',jsonb_build_object('version',v)),
 (cid,'preparation','quantities',jsonb_strip_nulls(jsonb_build_object('quantity',spec->'quantity','sizing',spec->'sizing','quantityPlan',spec->'quantityPlan'))),
 (cid,'preparation','materials',jsonb_strip_nulls(jsonb_build_object('fabric',spec->'fabric','gsm',spec->'gsm','colour',spec->'colour','colourCode',spec->'colourCode','materials',spec->'materials'))),
 (cid,'cutting_sewing','measurements',jsonb_strip_nulls(jsonb_build_object('fit',spec->'fit','measurements',spec->'measurements','sizing',spec->'sizing'))),
 (cid,'cutting_sewing','construction',jsonb_strip_nulls(jsonb_build_object('construction',spec->'construction','neckline',spec->'neckline','sleeveStyle',spec->'sleeveStyle'))),
 (cid,'finishing','finish','{}'),(cid,'finishing','ready','{}');
 if public.checklist_instruction_present(spec->'decoration')then insert into public.production_checklist_items(checklist_id,stage,task_key,details)values(cid,'cutting_sewing','decoration',jsonb_strip_nulls(jsonb_build_object('decoration',spec->'decoration','artworkRevision',spec->'artworkRevision')));end if;
 if public.checklist_instruction_present(spec->'labels') then insert into public.production_checklist_items(checklist_id,stage,task_key,details)values(cid,'finishing','labels',jsonb_build_object('labels',spec->'labels'));end if;
 if public.checklist_instruction_present(spec->'packaging')then insert into public.production_checklist_items(checklist_id,stage,task_key,details)values(cid,'finishing','packaging',jsonb_build_object('packaging',spec->'packaging'));end if;
 return cid;
end$$;
revoke all on function public.ensure_production_checklist(uuid)from public,anon,authenticated;
create or replace function public.production_checklist_ready(p_order uuid,p_stage text)returns boolean language plpgsql security definer set search_path=pg_catalog,public as $$
declare cid uuid;
begin
 if public.production_stage_key(p_stage)='quality_control'then return true;end if;
 cid:=public.ensure_production_checklist(p_order);
 return exists(select 1 from public.production_checklist_items where checklist_id=cid and public.checklist_task_applicable(task_key,details) and stage=public.production_stage_key(p_stage))and not exists(select 1 from public.production_checklist_items where checklist_id=cid and public.checklist_task_applicable(task_key,details) and stage=public.production_stage_key(p_stage)and confirmed_at is null);
end$$;
revoke all on function public.production_checklist_ready(uuid,text)from public,anon,authenticated;
create or replace function public.production_checklist(p_order uuid,p_item uuid default null,p_confirm boolean default null,p_revision integer default null)returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare f uuid:=public.current_factory_id();o public.orders;cid uuid;current_stage text;item public.production_checklist_items;reviewer boolean:=public.platform_worker_can('orders.view',p_order);
begin
 select *into o from public.orders where id=p_order for update;
 if o.id is null or not coalesce(reviewer or(f=o.assigned_manufacturer_id and public.factory_has_permission(f,'view_orders')and public.factory_order_visible(p_order)),false)then raise exception 'Checklist access denied'using errcode='42501';end if;
 cid:=public.ensure_production_checklist(p_order);
 select public.production_stage_key(coalesce((select stage from public.order_production_updates where order_id=o.id and manufacturer_id=o.assigned_manufacturer_id order by version desc limit 1),'preparation'))into current_stage;
 if p_item is not null then
 if f is distinct from o.assigned_manufacturer_id or not public.factory_has_permission(f,'production')or not public.factory_order_visible(p_order)or o.status<>'processing'or o.factory_status<>'in_production'or o.qc_status in('pending_review','approved')then raise exception 'Assigned production permission required'using errcode='42501';end if;
 select *into item from public.production_checklist_items where id=p_item and checklist_id=cid and public.checklist_task_applicable(task_key,details) for update;
 if item.id is null or item.stage<>current_stage then raise exception 'Only the current production stage can be confirmed';end if;
 if p_confirm is null or item.revision is distinct from p_revision then raise exception 'Checklist changed. Refresh before retrying'using errcode='40001';end if;
 if (item.confirmed_at is not null)is distinct from p_confirm then
 update public.production_checklist_items set confirmed_by=case when p_confirm then public.team_actor()end,confirmed_at=case when p_confirm then clock_timestamp()end,revision=revision+1 where id=item.id;
 insert into public.production_checklist_events(item_id,actor_id,confirmed)values(item.id,public.team_actor(),p_confirm);
 end if;end if;
 return jsonb_build_object('id',cid,'stage',current_stage,'version',(select source_version from public.production_checklists where id=cid),'editable',f=o.assigned_manufacturer_id and public.factory_has_permission(f,'production')and o.status='processing'and o.factory_status='in_production'and o.qc_status not in('pending_review','approved'),
 'items',(select coalesce(jsonb_agg(jsonb_build_object('id',i.id,'stage',i.stage,'key',i.task_key,'details',i.details,'confirmedAt',i.confirmed_at,'confirmedBy',i.confirmed_by,'revision',i.revision)order by i.stage,i.created_sort),'[]')from(select t.*,case task_key when 'approved'then 1 when 'quantities'then 2 when 'materials'then 3 else 4 end created_sort from public.production_checklist_items t where t.checklist_id=cid and public.checklist_task_applicable(t.task_key,t.details))i),
 'history',(select coalesce(jsonb_agg(jsonb_build_object('key',i.task_key,'stage',i.stage,'confirmed',e.confirmed,'actor',e.actor_id,'at',e.created_at)order by e.created_at desc),'[]')from public.production_checklist_events e join public.production_checklist_items i on i.id=e.item_id join public.production_checklists c on c.id=i.checklist_id where c.order_id=o.id and c.manufacturer_id=o.assigned_manufacturer_id));
end$$;
revoke all on function public.production_checklist(uuid,uuid,boolean,integer)from public,anon;grant execute on function public.production_checklist(uuid,uuid,boolean,integer)to authenticated;
-- Guard every insertion path, including legacy clients and scheduler writes.

notify pgrst,'reload schema';
