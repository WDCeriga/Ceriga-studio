-- Measured sizes on the factory's quality report: what one finished garment per size really measures, in the order's unit.
-- {"chestWidth":{"m":"55.2"}}. The page compares them with the agreed sizes and tolerances. Additive and repeatable.
begin;

alter table public.qc_inspections add column if not exists measurements jsonb not null default '{}'::jsonb;

create or replace function public.qc_save_measurements(p_order uuid,p_report uuid,p_values jsonb) returns void
language plpgsql security definer set search_path=pg_catalog,public as $$
declare f uuid:=public.current_factory_id(); report public.qc_inspections; latest uuid;
begin
  if f is null or not public.factory_has_permission(f,'qc') then raise exception 'QC access denied for this order' using errcode='42501'; end if;
  perform 1 from public.orders where id=p_order and assigned_manufacturer_id=f and status='processing' and production_released_at is not null for update;
  if not found then raise exception 'QC access denied for this order' using errcode='42501'; end if;
  select * into report from public.qc_inspections where id=p_report and order_id=p_order and workflow_version=2 for update;
  select id into latest from public.qc_inspections where order_id=p_order and workflow_version=2 order by report_version desc limit 1;
  if report.id is null or report.manufacturer_id is distinct from f or report.id is distinct from latest or report.qc_status<>'not_submitted' then raise exception 'This draft is no longer editable. Reload the current order'; end if;
  if jsonb_typeof(p_values) is distinct from 'object' or pg_column_size(p_values)>60000
    or exists(select 1 from jsonb_each(p_values) m where jsonb_typeof(m.value)<>'object' or length(m.key)>200) then raise exception 'Enter measurements as numbers'; end if;
  if exists(select 1 from jsonb_each(p_values) m,jsonb_each_text(m.value) s where length(s.key)>20 or s.value !~ '^[0-9]{1,4}([.][0-9]{1,2})?$') then raise exception 'Enter measurements as numbers'; end if;
  perform set_config('app.qc_write',p_order::text,true);
  update public.qc_inspections set measurements=p_values where id=p_report;
  perform set_config('app.qc_write','',true);
end $$;

-- A corrected report starts from the sizes measured last time, like its photos and notes.
create or replace function public.qc_carry_measurements() returns trigger language plpgsql security definer set search_path=pg_catalog,public as $$
begin
  if new.workflow_version=2 and new.measurements='{}'::jsonb then
    select coalesce(i.measurements,'{}') into new.measurements from public.qc_inspections i
      where i.order_id=new.order_id and i.workflow_version=2 and i.manufacturer_id=new.manufacturer_id order by i.report_version desc limit 1;
    new.measurements:=coalesce(new.measurements,'{}');
  end if;
  return new;
end $$;
drop trigger if exists qc_carry_measurements on public.qc_inspections;
create trigger qc_carry_measurements before insert on public.qc_inspections for each row execute function public.qc_carry_measurements();

revoke all on function public.qc_save_measurements(uuid,uuid,jsonb),public.qc_carry_measurements() from public,anon,authenticated;
grant execute on function public.qc_save_measurements(uuid,uuid,jsonb) to authenticated;
notify pgrst,'reload schema';
commit;
