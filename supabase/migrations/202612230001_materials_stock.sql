-- Materials & stock (Figma "Materials · Redesign"): optional stock tracking linked to orders. Off changes nothing for the factory.
-- The database keeps the facts. What an order needs, what is reserved and what is short is worked out in src/app/lib/materials.ts.
-- Stock warnings never block an order. Unit costs are only returned to members who may see financial data.
begin;

create table if not exists public.factory_stock_settings(
 manufacturer_id uuid primary key references public.manufacturer_profiles(user_id) on delete cascade,
 tracking boolean not null default false,
 tracking_since timestamptz,
 stocktake_at timestamptz,
 stocktake_asked_at timestamptz,
 updated_at timestamptz not null default now(),
 updated_by uuid references public.profiles(id) on delete set null
);
create table if not exists public.factory_suppliers(
 id uuid primary key default gen_random_uuid(),
 manufacturer_id uuid not null references public.manufacturer_profiles(user_id) on delete cascade,
 name text not null check(length(btrim(name)) between 1 and 120),
 supplies text not null default '' check(length(supplies)<=200),
 lead_days integer check(lead_days between 0 and 365),
 minimum text not null default '' check(length(minimum)<=80),
 archived_at timestamptz,
 created_at timestamptz not null default now(),
 unique(id,manufacturer_id)
);
create index if not exists factory_suppliers_factory_idx on public.factory_suppliers(manufacturer_id) where archived_at is null;

alter table public.factory_materials add column if not exists colour_hex text;
alter table public.factory_materials add column if not exists certificate text not null default '';
alter table public.factory_materials add column if not exists supplier_id uuid;
alter table public.factory_materials add column if not exists archived_at timestamptz;
alter table public.factory_materials drop constraint if exists factory_materials_unit_check;
alter table public.factory_materials add constraint factory_materials_unit_check check(unit in('metres','kg','yards','rolls','units','cones'));
do $c$begin
 if not exists(select 1 from pg_constraint where conrelid='public.factory_materials'::regclass and conname='factory_materials_owner_key') then
  alter table public.factory_materials add constraint factory_materials_owner_key unique(id,user_id);end if;
 if not exists(select 1 from pg_constraint where conrelid='public.factory_materials'::regclass and conname='factory_materials_supplier_fkey') then
  alter table public.factory_materials add constraint factory_materials_supplier_fkey foreign key(supplier_id,user_id) references public.factory_suppliers(id,manufacturer_id);end if;
 if not exists(select 1 from pg_constraint where conrelid='public.factory_materials'::regclass and conname='factory_materials_details_check') then
  alter table public.factory_materials add constraint factory_materials_details_check check((colour_hex is null or colour_hex~'^#[0-9a-fA-F]{6}$') and length(certificate)<=120);end if;
end$c$;
create index if not exists factory_materials_supplier_idx on public.factory_materials(supplier_id) where supplier_id is not null;

-- Costs sit apart from the material, because members with stock access may read factory_materials directly.
create table if not exists public.factory_material_costs(
 material_id uuid primary key,
 manufacturer_id uuid not null,
 unit_cost numeric not null check(unit_cost>=0 and unit_cost<=1000000),
 currency text not null check(currency in('EUR','GBP','USD')),
 updated_at timestamptz not null default now(),
 foreign key(material_id,manufacturer_id) references public.factory_materials(id,user_id) on delete cascade
);
create table if not exists public.factory_material_lots(
 id uuid primary key default gen_random_uuid(),
 material_id uuid not null,
 manufacturer_id uuid not null,
 lot text not null check(length(btrim(lot)) between 1 and 80),
 rolls integer check(rolls between 0 and 100000),
 quantity numeric not null default 0 check(quantity>=0),
 received_on date not null default current_date,
 created_at timestamptz not null default now(),
 unique(material_id,lot),
 unique(id,material_id),
 foreign key(material_id,manufacturer_id) references public.factory_materials(id,user_id) on delete cascade
);
create index if not exists factory_material_lots_factory_idx on public.factory_material_lots(manufacturer_id);
create table if not exists public.factory_material_estimates(
 material_id uuid not null,
 manufacturer_id uuid not null,
 garment text not null check(length(btrim(garment)) between 1 and 80),
 per_unit numeric not null check(per_unit>0 and per_unit<=10000),
 waste numeric not null default 0 check(waste between 0 and 60),
 updated_at timestamptz not null default now(),
 primary key(material_id,garment),
 foreign key(material_id,manufacturer_id) references public.factory_materials(id,user_id) on delete cascade
);
create index if not exists factory_material_estimates_factory_idx on public.factory_material_estimates(manufacturer_id);
-- What the factory decided for one order and one material: extra trims, a dye lot, a different amount, or "ignore this shortage".
create table if not exists public.factory_order_materials(
 order_id uuid not null references public.orders(id) on delete cascade,
 material_id uuid not null,
 manufacturer_id uuid not null,
 used boolean not null default true,
 per_unit numeric check(per_unit>0 and per_unit<=10000),
 lot_id uuid,
 ignored_at timestamptz,
 updated_at timestamptz not null default now(),
 updated_by uuid references public.profiles(id) on delete set null,
 primary key(order_id,material_id),
 foreign key(material_id,manufacturer_id) references public.factory_materials(id,user_id) on delete cascade,
 foreign key(lot_id,material_id) references public.factory_material_lots(id,material_id)
);
create index if not exists factory_order_materials_factory_idx on public.factory_order_materials(manufacturer_id);
create index if not exists factory_order_materials_material_idx on public.factory_order_materials(material_id);
create index if not exists factory_order_materials_lot_idx on public.factory_order_materials(lot_id) where lot_id is not null;
create table if not exists public.factory_supply_orders(
 id uuid primary key default gen_random_uuid(),
 manufacturer_id uuid not null references public.manufacturer_profiles(user_id) on delete cascade,
 number integer not null,
 source text not null default 'supplier' check(source in('supplier','brand')),
 supplier_id uuid,
 material_id uuid,
 name text not null default '' check(length(name)<=160),
 quantity numeric check(quantity>0),
 order_id uuid references public.orders(id) on delete set null,
 ordered_on date not null default current_date,
 arrives_on date not null,
 first_arrives_on date not null,
 confirmed boolean not null default false,
 received numeric not null default 0 check(received>=0),
 received_on date,
 cancelled_at timestamptz,
 event_id uuid references public.factory_schedule_events(id) on delete set null,
 revision integer not null default 1,
 created_by uuid references public.profiles(id) on delete set null,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 unique(manufacturer_id,number),
 foreign key(supplier_id,manufacturer_id) references public.factory_suppliers(id,manufacturer_id),
 foreign key(material_id,manufacturer_id) references public.factory_materials(id,user_id) on delete cascade,
 check(source='brand' or(material_id is not null and quantity is not null)),
 check(material_id is not null or length(btrim(name))>0)
);
create index if not exists factory_supply_orders_open_idx on public.factory_supply_orders(manufacturer_id,arrives_on) where cancelled_at is null;
create index if not exists factory_supply_orders_material_idx on public.factory_supply_orders(material_id);
create index if not exists factory_supply_orders_supplier_idx on public.factory_supply_orders(supplier_id) where supplier_id is not null;
create index if not exists factory_supply_orders_order_idx on public.factory_supply_orders(order_id) where order_id is not null;
create index if not exists factory_supply_orders_event_idx on public.factory_supply_orders(event_id) where event_id is not null;
create table if not exists public.factory_material_moves(
 id uuid primary key default gen_random_uuid(),
 material_id uuid not null,
 manufacturer_id uuid not null,
 kind text not null check(kind in('opening','received','cutting','undo','stocktake','correction')),
 change numeric not null,
 lot text not null default '',
 order_id uuid references public.orders(id) on delete set null,
 details jsonb not null default '{}' check(jsonb_typeof(details)='object' and octet_length(details::text)<=2000),
 actor_id uuid references public.profiles(id) on delete set null,
 created_at timestamptz not null default clock_timestamp(),
 foreign key(material_id,manufacturer_id) references public.factory_materials(id,user_id) on delete cascade
);
create index if not exists factory_material_moves_material_idx on public.factory_material_moves(material_id,created_at desc);
create index if not exists factory_material_moves_factory_idx on public.factory_material_moves(manufacturer_id,created_at desc);
create index if not exists factory_material_moves_order_idx on public.factory_material_moves(order_id) where order_id is not null;
create table if not exists public.factory_cutting_logs(
 id uuid primary key default gen_random_uuid(),
 order_id uuid not null references public.orders(id) on delete cascade,
 manufacturer_id uuid not null references public.manufacturer_profiles(user_id) on delete cascade,
 garment text not null default '',
 pieces integer not null check(pieces between 1 and 1000000),
 weighted numeric not null check(weighted>0),
 photos text[] not null default '{}' check(cardinality(photos)<=12),
 created_by uuid references public.profiles(id) on delete set null,
 created_at timestamptz not null default now(),
 unique(order_id,manufacturer_id)
);
create index if not exists factory_cutting_logs_factory_idx on public.factory_cutting_logs(manufacturer_id,created_at desc);
create table if not exists public.factory_cutting_usage(
 id uuid primary key default gen_random_uuid(),
 log_id uuid not null references public.factory_cutting_logs(id) on delete cascade,
 manufacturer_id uuid not null references public.manufacturer_profiles(user_id) on delete cascade,
 material_id uuid references public.factory_materials(id) on delete set null,
 lot_id uuid references public.factory_material_lots(id) on delete set null,
 name text not null,
 kind text not null,
 unit text not null,
 lot text not null default '',
 estimate numeric check(estimate>=0),
 used numeric not null check(used>=0),
 taken numeric not null check(taken>=0),
 waste jsonb check(waste is null or jsonb_typeof(waste)='object'),
 unit_cost numeric,
 currency text,
 position integer not null default 0
);
create index if not exists factory_cutting_usage_log_idx on public.factory_cutting_usage(log_id);
create index if not exists factory_cutting_usage_factory_idx on public.factory_cutting_usage(manufacturer_id);
create index if not exists factory_cutting_usage_material_idx on public.factory_cutting_usage(material_id) where material_id is not null;
create index if not exists factory_cutting_usage_lot_idx on public.factory_cutting_usage(lot_id) where lot_id is not null;

-- Row level security and superadmin access. Factory members only use the functions below.
select public.apply_superadmin_access();
revoke all on function public.apply_superadmin_access() from public,anon,authenticated;
revoke all on public.factory_stock_settings,public.factory_suppliers,public.factory_material_costs,public.factory_material_lots,public.factory_material_estimates,public.factory_order_materials,
 public.factory_supply_orders,public.factory_material_moves,public.factory_cutting_logs,public.factory_cutting_usage from anon;

create or replace function public.stock_enter(p_permission text) returns uuid
language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare f uuid:=public.current_factory_id();
begin
 if auth.uid() is null or f is null or not(public.factory_has_permission(f,'inventory') or(p_permission='cutting' and public.factory_has_permission(f,'production')))
  then raise exception 'You do not have access to this factory''s stock' using errcode='42501';end if;
 return f;
end $$;
create or replace function public.stock_number(p text) returns numeric
language plpgsql immutable set search_path=pg_catalog,public as $$
begin
 if nullif(btrim(coalesce(p,'')),'') is null then return null;end if;
 if p!~'^\s*[0-9]{1,9}(\.[0-9]{1,6})?\s*$' then raise exception 'Enter amounts as numbers of zero or more' using errcode='22023';end if;
 return btrim(p)::numeric;
end $$;
-- The run being made: the client's choice, else the largest bulk run asked for. Sizes scale around M (XS -12% … 3XL +22%).
create or replace function public.stock_run(o public.orders) returns jsonb
language sql stable set search_path=pg_catalog,public as $$
 with runs as(
  select r,case when coalesce(r->>'targetTotal','')~'^[0-9]{1,8}$' then(r->>'targetTotal')::numeric else 0 end total,coalesce(r->>'kind','')='sample' sample
  from jsonb_array_elements((case when jsonb_typeof(o.order_quantities->'bulkRuns')='array' then o.order_quantities->'bulkRuns' else '[]'::jsonb end)||(case when jsonb_typeof(o.order_quantities->'sample')='object' then jsonb_build_array(o.order_quantities->'sample') else '[]'::jsonb end)) r),
 pick as(select * from runs order by(r->>'id' is not distinct from o.selected_price_option_id) desc,sample,total desc limit 1),
 sizes as(select lower(e.k) k,e.v::numeric n from pick,jsonb_each_text(case when jsonb_typeof(pick.r->'bySize')='object' then pick.r->'bySize' else '{}'::jsonb end) e(k,v) where e.v~'^[0-9]{1,8}$'),
 ratio as(select sum(n*case k when 'xxs' then .82 when 'xs' then .88 when 's' then .94 when 'l' then 1.05 when 'xl' then 1.11 when 'xxl' then 1.17 when '2xl' then 1.17 when 'xxxl' then 1.22 when '3xl' then 1.22 else 1 end)/nullif(sum(n),0) v from sizes),
 units as(select coalesce(case when o.selected_price_option_id is not null and coalesce(public.schedule_option(o)->>'totalUnits','')~'^[1-9][0-9]{0,8}$' then(public.schedule_option(o)->>'totalUnits')::numeric end,(select nullif(total,0) from pick)) n)
 select jsonb_build_object('units',units.n,'weighted',round(units.n*coalesce((select v from ratio),1),2)) from units
$$;
-- The main fabric on the tech pack, read from the few fields that name it.
create or replace function public.stock_fabric(o public.orders) returns jsonb
language sql stable set search_path=pg_catalog,public as $$
 select jsonb_build_object(
  'name',left(btrim(coalesce(nullif(s->>'fabricType',''),nullif(b->>'fabricType',''),case jsonb_typeof(s->'fabric') when 'string' then s->>'fabric' when 'object' then s->'fabric'->>'name' end,case when jsonb_typeof(s->'materials')='string' then s->>'materials' end,'')),120),
  'gsm',substring(coalesce(nullif(s->>'gsm',''),b->>'gsm','') from '[0-9]{2,4}')::int,
  'colour',left(btrim(coalesce(nullif(s->>'colorName',''),case when jsonb_typeof(s->'colour')='string' then s->>'colour' end,'')),80),
  'hex',case when coalesce(s->>'color',s->>'colourCode','')~'^#[0-9a-fA-F]{6}$' then upper(coalesce(s->>'color',s->>'colourCode')) end)
 from(select case when jsonb_typeof(o.specifications)='object' then o.specifications else '{}'::jsonb end s,case when jsonb_typeof(o.specifications->'builderState')='object' then o.specifications->'builderState' else '{}'::jsonb end b) x
$$;

-- Everything the Materials pages need for one factory. p_root: superadmin view with real order names. p_check: apply the member's own order access
-- (hidden orders still reserve stock, but without a name or id). p_costs: include money.
create or replace function public.stock_facts(f uuid,p_root boolean,p_check boolean,p_costs boolean) returns jsonb
language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare tz text;today date;result jsonb;
begin
 select coalesce(calendar_timezone,'UTC') into tz from public.manufacturer_profiles where user_id=f;today:=(now() at time zone tz)::date;
 select jsonb_build_object('factoryId',f,'today',today,'timezone',tz,'costs',p_costs,
  'currency',case when m.pricing->>'preferredCurrency' in('EUR','GBP','USD') then m.pricing->>'preferredCurrency' else 'GBP' end,'garments',coalesce(to_jsonb(m.garments),'[]'::jsonb),
  'tracking',coalesce(c.tracking,false),'since',c.tracking_since,'stocktakeAt',c.stocktake_at,'askedAt',c.stocktake_asked_at,
  'suppliers',coalesce((select jsonb_agg(jsonb_build_object('id',s.id,'name',s.name,'supplies',s.supplies,'leadDays',s.lead_days,'minimum',s.minimum) order by s.created_at,s.id) from public.factory_suppliers s where s.manufacturer_id=f and s.archived_at is null),'[]'::jsonb),
  'materials',coalesce((select jsonb_agg(jsonb_build_object('id',a.id,'name',a.name,'kind',a.kind,'colour',coalesce(a.colour,''),'hex',a.colour_hex,'gsm',a.gsm,'unit',a.unit,'quantity',a.quantity,'reorderAt',a.reorder_at,'supplierId',a.supplier_id,
     'supplier',coalesce((select s.name from public.factory_suppliers s where s.id=a.supplier_id),a.supplier,''),'certificate',a.certificate,'location',coalesce(a.location,''),'notes',case when not p_root then coalesce(a.notes,'') else '' end,
     'cost',case when p_costs then x.unit_cost end,'costCurrency',case when p_costs then x.currency end,
     'lots',coalesce((select jsonb_agg(jsonb_build_object('id',l.id,'lot',l.lot,'rolls',l.rolls,'quantity',l.quantity,'on',l.received_on) order by l.received_on,l.created_at) from public.factory_material_lots l where l.material_id=a.id),'[]'::jsonb),
     'estimates',coalesce((select jsonb_agg(jsonb_build_object('garment',e.garment,'perUnit',e.per_unit,'waste',e.waste) order by e.garment) from public.factory_material_estimates e where e.material_id=a.id),'[]'::jsonb)) order by a.kind,a.name,a.colour,a.id)
    from public.factory_materials a left join public.factory_material_costs x on x.material_id=a.id where a.user_id=f and a.archived_at is null),'[]'::jsonb),
  'orders',coalesce((select jsonb_agg(jsonb_build_object('id',case when v.visible then o.id end,'key',md5(o.id::text||f::text),
     'name',case when not v.visible then null when p_root then o.product_name else public.factory_safe_order_title(o.product_name,o.garment_type,o.user_id,o.contact_name,o.contact_email) end,
     'garment',coalesce(o.garment_type,''),'state',case when o.status in('paid','processing') then 'confirmed' else 'quote' end,
     'cuttable',o.production_released_at is not null and o.status='processing',
     -- Fabric is held back until cutting is logged, or until the order is clearly past cutting.
     'holds',o.status in('paid','processing') and g.order_id is null and o.qc_status is distinct from 'pending_review' and o.qc_status is distinct from 'approved' and public.production_stage_key(coalesce(u.stage,'preparation')) in('preparation','cutting_sewing'),
     'cut',g.order_id is not null,'at',coalesce(o.production_released_at,o.payment_verified_at,o.created_at),'dueOn',public.schedule_due(o,tz),
     'units',r.run->'units','weighted',r.run->'weighted','fabric',public.stock_fabric(o),
     'lines',coalesce((select jsonb_agg(jsonb_build_object('materialId',q.material_id,'used',q.used,'perUnit',q.per_unit,'lotId',q.lot_id,'ignored',q.ignored_at is not null)) from public.factory_order_materials q where q.order_id=o.id and q.manufacturer_id=f),'[]'::jsonb)) order by coalesce(o.production_released_at,o.payment_verified_at,o.created_at),o.id)
    from public.orders o cross join lateral(select(not p_check or public.single_factory_order_visible(o.id)) visible) v cross join lateral(select public.stock_run(o) run) r
     left join public.factory_cutting_logs g on g.order_id=o.id and g.manufacturer_id=f
     left join lateral(select w.stage from public.order_production_updates w where w.order_id=o.id and w.manufacturer_id=f order by w.version desc limit 1) u on true
    where o.assigned_manufacturer_id=f and o.kind='production' and o.fully_dispatched_at is null and o.status in('submitted','priced','awaiting_payment','paid','processing') and o.factory_status is distinct from 'rejected'),'[]'::jsonb),
  'supplies',coalesce((select jsonb_agg(jsonb_build_object('id',y.id,'number',y.number,'source',y.source,'supplierId',y.supplier_id,'supplier',coalesce(z.name,''),'materialId',y.material_id,'name',coalesce(nullif(y.name,''),(select a.name from public.factory_materials a where a.id=y.material_id),''),
     'quantity',y.quantity,'orderId',case when w.visible then y.order_id end,'forOrder',y.order_id is not null,
     'orderName',case when y.order_id is null or not w.visible then null when p_root then w.product_name else public.factory_safe_order_title(w.product_name,w.garment_type,w.user_id,w.contact_name,w.contact_email) end,
     'orderedOn',y.ordered_on,'on',y.arrives_on,'firstOn',y.first_arrives_on,'confirmed',y.confirmed,'received',y.received,'receivedOn',y.received_on,'revision',y.revision) order by(y.received_on is not null),y.arrives_on,y.number)
    from public.factory_supply_orders y left join public.factory_suppliers z on z.id=y.supplier_id
     left join lateral(select o.product_name,o.garment_type,o.user_id,o.contact_name,o.contact_email,(not p_check or public.single_factory_order_visible(o.id)) visible from public.orders o where o.id=y.order_id) w on true
    where y.manufacturer_id=f and y.cancelled_at is null and(y.received_on is null or y.received_on>=today-120)),'[]'::jsonb),
  'logs',coalesce((select jsonb_agg(l.j order by l.at desc) from(select g.created_at at,jsonb_build_object('orderId',case when v.visible then g.order_id end,'name',case when not v.visible then null when p_root then o.product_name else public.factory_safe_order_title(o.product_name,o.garment_type,o.user_id,o.contact_name,o.contact_email) end,
      'garment',g.garment,'pieces',g.pieces,'weighted',g.weighted,'at',g.created_at,'photos',case when v.visible then to_jsonb(g.photos) else '[]'::jsonb end,
      'usage',(select coalesce(jsonb_agg(jsonb_build_object('materialId',k.material_id,'name',k.name,'kind',k.kind,'unit',k.unit,'lot',k.lot,'estimate',k.estimate,'used',k.used,'waste',k.waste,'cost',case when p_costs then k.unit_cost end,'currency',case when p_costs then k.currency end) order by k.position),'[]'::jsonb) from public.factory_cutting_usage k where k.log_id=g.id)) j
     from public.factory_cutting_logs g join public.orders o on o.id=g.order_id cross join lateral(select(not p_check or public.single_factory_order_visible(g.order_id)) visible) v where g.manufacturer_id=f and g.created_at>now()-interval '2 years' order by g.created_at desc limit 400) l),'[]'::jsonb))
 into result from public.manufacturer_profiles m left join public.factory_stock_settings c on c.manufacturer_id=m.user_id where m.user_id=f;
 return result;
end $$;
create or replace function public.stock_reply(f uuid) returns jsonb
language sql stable security definer set search_path=pg_catalog,public as $$ select public.stock_facts(f,false,true,public.factory_has_permission(f,'view_financial')) $$;

create or replace function public.factory_stock() returns jsonb
language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare f uuid:=public.stock_enter('cutting');
begin return public.stock_reply(f);end $$;

-- One place changes stock: it locks the material, writes the history line and keeps the dye lots within the total.
-- Real life wins over the records: using more than was recorded empties the stock instead of failing.
create or replace function public.stock_change(f uuid,p_material uuid,p_lot uuid,p_change numeric,p_kind text,p_order uuid,p_details jsonb) returns numeric
language plpgsql security definer set search_path=pg_catalog,public as $$
declare a public.factory_materials%rowtype;l public.factory_material_lots%rowtype;v_change numeric;v_over numeric;r record;
begin
 select * into a from public.factory_materials where id=p_material and user_id=f for update;
 if not found then raise exception 'This material no longer exists. Refresh and try again';end if;
 if p_lot is not null then
  select * into l from public.factory_material_lots where id=p_lot and material_id=p_material for update;
  if not found then raise exception 'This dye lot no longer exists. Refresh and try again';end if;
 end if;
 v_change:=greatest(p_change,-a.quantity);
 update public.factory_materials set quantity=quantity+v_change where id=p_material;
 if p_lot is not null then update public.factory_material_lots set quantity=greatest(0,quantity+v_change) where id=p_lot;end if;
 select coalesce(sum(quantity),0)-(a.quantity+v_change) into v_over from public.factory_material_lots where material_id=p_material;
 for r in select id,quantity from public.factory_material_lots where material_id=p_material and quantity>0 order by received_on,created_at loop
  exit when v_over<=0;
  update public.factory_material_lots set quantity=quantity-least(quantity,v_over) where id=r.id;v_over:=v_over-least(r.quantity,v_over);
 end loop;
 if v_change<>0 or p_kind in('stocktake','cutting') then
  insert into public.factory_material_moves(material_id,manufacturer_id,kind,change,lot,order_id,details,actor_id) values(p_material,f,p_kind,v_change,coalesce(l.lot,''),p_order,coalesce(p_details,'{}'::jsonb),public.team_actor());end if;
 return v_change;
end $$;

create or replace function public.factory_stock_tracking(p_on boolean) returns jsonb
language plpgsql security definer set search_path=pg_catalog,public as $$
declare f uuid:=public.stock_enter('inventory');
begin
 if p_on is null then raise exception 'Choose on or off';end if;
 insert into public.factory_stock_settings(manufacturer_id,tracking,tracking_since,updated_by) values(f,p_on,case when p_on then now() end,public.team_actor())
  on conflict(manufacturer_id) do update set tracking=p_on,tracking_since=case when p_on and not factory_stock_settings.tracking then now() when p_on then factory_stock_settings.tracking_since end,updated_at=now(),updated_by=excluded.updated_by;
 return public.stock_reply(f);
end $$;

create or replace function public.stock_supplier(f uuid,p_id text,p_name text) returns uuid
language plpgsql security definer set search_path=pg_catalog,public as $$
declare v uuid;
begin
 if nullif(p_id,'') is not null then
  select id into v from public.factory_suppliers where id=p_id::uuid and manufacturer_id=f and archived_at is null;
  if v is null then raise exception 'Choose one of your suppliers';end if;
 elsif length(btrim(coalesce(p_name,'')))>0 then
  select id into v from public.factory_suppliers where manufacturer_id=f and archived_at is null and lower(btrim(name))=lower(btrim(p_name)) limit 1;
  if v is null then
   if(select count(*) from public.factory_suppliers where manufacturer_id=f and archived_at is null)>=300 then raise exception 'A factory can have up to 300 suppliers';end if;
   insert into public.factory_suppliers(manufacturer_id,name) values(f,btrim(p_name)) returning id into v;
  end if;
 end if;
 return v;
end $$;
create or replace function public.stock_cost(f uuid,p_material uuid,p jsonb) returns void
language plpgsql security definer set search_path=pg_catalog,public as $$
declare v numeric;
begin
 if not(p?'cost') or not public.factory_has_permission(f,'view_financial') then return;end if;
 v:=public.stock_number(p->>'cost');
 if v is null then delete from public.factory_material_costs where material_id=p_material;
 else insert into public.factory_material_costs(material_id,manufacturer_id,unit_cost,currency) values(p_material,f,v,coalesce(nullif(p->>'currency',''),(select case when pricing->>'preferredCurrency' in('EUR','GBP','USD') then pricing->>'preferredCurrency' else 'GBP' end from public.manufacturer_profiles where user_id=f)))
  on conflict(material_id) do update set unit_cost=excluded.unit_cost,currency=excluded.currency,updated_at=now();end if;
end $$;
create or replace function public.stock_add(f uuid,p jsonb,p_source text) returns uuid
language plpgsql security definer set search_path=pg_catalog,public as $$
declare v uuid;q numeric;l uuid;
begin
 if jsonb_typeof(p) is distinct from 'object' or length(btrim(coalesce(p->>'name','')))=0 then raise exception 'Give the material a name';end if;
 if(select count(*) from public.factory_materials where user_id=f and archived_at is null)>=1000 then raise exception 'A factory can track up to 1,000 materials';end if;
 if exists(select 1 from public.factory_materials where user_id=f and archived_at is null and lower(btrim(name))=lower(btrim(p->>'name')) and lower(btrim(coalesce(colour,'')))=lower(btrim(coalesce(p->>'colour',''))) and gsm is not distinct from public.stock_number(p->>'gsm')::int)
  then raise exception 'You already track this material in this colour';end if;
 q:=coalesce(public.stock_number(p->>'quantity'),0);
 insert into public.factory_materials(user_id,name,kind,colour,colour_hex,gsm,quantity,unit,reorder_at,supplier_id,certificate,location,notes)
 values(f,btrim(p->>'name'),coalesce(nullif(p->>'kind',''),'fabric'),btrim(coalesce(p->>'colour','')),nullif(p->>'hex',''),public.stock_number(p->>'gsm')::int,0,coalesce(nullif(p->>'unit',''),'metres'),coalesce(public.stock_number(p->>'reorderAt'),0),
  public.stock_supplier(f,p->>'supplierId',p->>'supplier'),btrim(coalesce(p->>'certificate','')),left(btrim(coalesce(p->>'location','')),200),left(btrim(coalesce(p->>'notes','')),2000)) returning id into v;
 perform public.stock_cost(f,v,p);
 if length(btrim(coalesce(p->>'lot','')))>0 then insert into public.factory_material_lots(material_id,manufacturer_id,lot,rolls) values(v,f,btrim(p->>'lot'),public.stock_number(p->>'rolls')::int) returning id into l;end if;
 perform public.stock_change(f,v,l,q,'opening',null,jsonb_build_object('source',p_source));
 return v;
end $$;

create or replace function public.factory_material_save(p_id uuid,p_material jsonb,p_remove boolean default false) returns jsonb
language plpgsql security definer set search_path=pg_catalog,public as $$
declare f uuid:=public.stock_enter('inventory');a public.factory_materials%rowtype;
begin
 perform pg_advisory_xact_lock(hashtextextended('stock:'||f::text,0));
 if p_id is null then
  if p_remove then raise exception 'Choose a material';end if;
  perform public.stock_add(f,p_material,'manual');
 else
  select * into a from public.factory_materials where id=p_id and user_id=f and archived_at is null for update;
  if not found then raise exception 'This material no longer exists. Refresh and try again';end if;
  if p_remove then
   if exists(select 1 from public.factory_supply_orders where material_id=p_id and received_on is null and cancelled_at is null) then raise exception 'A delivery of this material is still on the way. Receive or cancel it first';end if;
   update public.factory_materials set archived_at=now() where id=p_id;
  else
   if jsonb_typeof(p_material) is distinct from 'object' or(p_material?'name' and length(btrim(coalesce(p_material->>'name','')))=0) then raise exception 'Give the material a name';end if;
   update public.factory_materials set name=btrim(coalesce(p_material->>'name',name)),kind=coalesce(nullif(p_material->>'kind',''),kind),colour=case when p_material?'colour' then btrim(coalesce(p_material->>'colour','')) else colour end,
    colour_hex=case when p_material?'hex' then nullif(p_material->>'hex','') else colour_hex end,gsm=case when p_material?'gsm' then public.stock_number(p_material->>'gsm')::int else gsm end,unit=coalesce(nullif(p_material->>'unit',''),unit),
    reorder_at=case when p_material?'reorderAt' then coalesce(public.stock_number(p_material->>'reorderAt'),0) else reorder_at end,
    supplier_id=case when p_material?'supplierId' or p_material?'supplier' then public.stock_supplier(f,p_material->>'supplierId',p_material->>'supplier') else supplier_id end,
    certificate=case when p_material?'certificate' then btrim(coalesce(p_material->>'certificate','')) else certificate end,location=case when p_material?'location' then left(btrim(coalesce(p_material->>'location','')),200) else location end,
    notes=case when p_material?'notes' then left(btrim(coalesce(p_material->>'notes','')),2000) else notes end where id=p_id;
   perform public.stock_cost(f,p_id,p_material);
  end if;
 end if;
 return public.stock_reply(f);
exception when check_violation or invalid_text_representation or not_null_violation or numeric_value_out_of_range then raise exception 'Check the material details and try again' using errcode='22023';
end $$;

-- Several materials at once, from a stock sheet, an invoice or the open orders. All of them are saved, or none.
create or replace function public.factory_materials_import(p_rows jsonb,p_source text default 'sheet') returns jsonb
language plpgsql security definer set search_path=pg_catalog,public as $$
declare f uuid:=public.stock_enter('inventory');r record;
begin
 if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows) not between 1 and 500 then raise exception 'Add between 1 and 500 materials at a time';end if;
 perform pg_advisory_xact_lock(hashtextextended('stock:'||f::text,0));
 for r in select value,ordinality line from jsonb_array_elements(p_rows) with ordinality loop
  begin perform public.stock_add(f,r.value,case when p_source in('sheet','orders') then p_source else 'sheet' end);
  exception when check_violation or invalid_text_representation or not_null_violation or numeric_value_out_of_range then raise exception 'Row %: check the amount, unit and weight',r.line using errcode='22023';
   when raise_exception or invalid_parameter_value then raise exception 'Row %: %',r.line,sqlerrm;end;
 end loop;
 return public.stock_reply(f);
end $$;

create or replace function public.factory_material_estimate_save(p_material uuid,p_garment text,p_per_unit text,p_waste text default null) returns jsonb
language plpgsql security definer set search_path=pg_catalog,public as $$
declare f uuid:=public.stock_enter('inventory');
begin
 if not exists(select 1 from public.factory_materials where id=p_material and user_id=f and archived_at is null) then raise exception 'This material no longer exists. Refresh and try again';end if;
 if public.stock_number(p_per_unit) is null then delete from public.factory_material_estimates where material_id=p_material and garment=btrim(p_garment);
 else insert into public.factory_material_estimates(material_id,manufacturer_id,garment,per_unit,waste) values(p_material,f,btrim(p_garment),public.stock_number(p_per_unit),coalesce(public.stock_number(p_waste),0))
  on conflict(material_id,garment) do update set per_unit=excluded.per_unit,waste=excluded.waste,updated_at=now();end if;
 return public.stock_reply(f);
exception when check_violation or not_null_violation then raise exception 'Enter an amount above zero and waste of 0 to 60 percent' using errcode='22023';
end $$;

create or replace function public.factory_supplier_save(p_id uuid,p_supplier jsonb,p_remove boolean default false) returns jsonb
language plpgsql security definer set search_path=pg_catalog,public as $$
declare f uuid:=public.stock_enter('inventory');v uuid:=p_id;
begin
 if p_id is not null and not exists(select 1 from public.factory_suppliers where id=p_id and manufacturer_id=f and archived_at is null) then raise exception 'This supplier no longer exists. Refresh and try again';end if;
 if p_remove then update public.factory_suppliers set archived_at=now() where id=p_id;update public.factory_materials set supplier_id=null where supplier_id=p_id and user_id=f;
 else
  if length(btrim(coalesce(p_supplier->>'name','')))=0 then raise exception 'Give the supplier a name';end if;
  if p_id is null then v:=public.stock_supplier(f,null,p_supplier->>'name');end if;
  update public.factory_suppliers set name=btrim(p_supplier->>'name'),supplies=btrim(coalesce(p_supplier->>'supplies','')),lead_days=public.stock_number(p_supplier->>'leadDays')::int,minimum=btrim(coalesce(p_supplier->>'minimum','')) where id=v;
 end if;
 return public.stock_reply(f);
exception when check_violation or not_null_violation or numeric_value_out_of_range then raise exception 'Check the supplier details and try again' using errcode='22023';
end $$;

-- A supplier order (or something the brand sends). It appears on the Schedule as a delivery, and moving either date moves the other.
create or replace function public.stock_supply_event(p_supply uuid) returns void
language plpgsql security definer set search_path=pg_catalog,public as $$
declare y public.factory_supply_orders%rowtype;t text;v uuid;
begin
 select * into y from public.factory_supply_orders where id=p_supply;
 t:=left(concat_ws(' · ',coalesce(nullif(y.name,''),(select name||coalesce(' '||nullif(colour,''),'') from public.factory_materials where id=y.material_id)),(select name from public.factory_suppliers where id=y.supplier_id)),160);
 if y.event_id is not null then
  update public.factory_schedule_events set on_day=coalesce(y.received_on,y.arrives_on),title=t,order_id=y.order_id,removed_at=case when y.cancelled_at is not null then now() end,updated_at=now() where id=y.event_id;
 elsif y.cancelled_at is null then
  insert into public.factory_schedule_events(manufacturer_id,kind,on_day,title,order_id,details,created_by) values(y.manufacturer_id,'delivery',y.arrives_on,t,y.order_id,jsonb_build_object('supplyId',y.id),public.team_actor()) returning id into v;
  update public.factory_supply_orders set event_id=v where id=y.id;
 end if;
end $$;
create or replace function public.stock_event_moved() returns trigger
language plpgsql security definer set search_path=pg_catalog,public as $$
begin
 update public.factory_supply_orders set arrives_on=new.on_day,revision=revision+1,updated_at=now() where event_id=new.id and received_on is null and cancelled_at is null and arrives_on is distinct from new.on_day;
 return null;
end $$;
drop trigger if exists stock_event_moved on public.factory_schedule_events;
create trigger stock_event_moved after update of on_day on public.factory_schedule_events for each row when(old.on_day is distinct from new.on_day and new.kind='delivery') execute function public.stock_event_moved();

create or replace function public.stock_order(p_order uuid,f uuid) returns public.orders
language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare o public.orders%rowtype;
begin
 select * into o from public.orders where id=p_order and assigned_manufacturer_id=f and public.single_factory_order_visible(id);
 if not found then raise exception 'This order is not one of yours' using errcode='42501';end if;
 return o;
end $$;

create or replace function public.factory_supply_save(p_id uuid,p_supply jsonb,p_remove boolean default false) returns jsonb
language plpgsql security definer set search_path=pg_catalog,public as $$
declare f uuid:=public.stock_enter('inventory');y public.factory_supply_orders%rowtype;v uuid:=p_id;d date;target uuid;mat uuid;src text;
begin
 perform pg_advisory_xact_lock(hashtextextended('supply:'||f::text,0));
 if p_id is not null then
  select * into y from public.factory_supply_orders where id=p_id and manufacturer_id=f and cancelled_at is null for update;
  if not found then raise exception 'This supplier order no longer exists. Refresh and try again';end if;
  if y.received_on is not null then raise exception 'This delivery was already received';end if;
  if y.revision is distinct from(p_supply->>'revision')::int then raise exception 'Someone else changed this supplier order. Refresh and try again';end if;
 end if;
 if p_remove then
  if p_id is null then raise exception 'Choose a supplier order';end if;
  update public.factory_supply_orders set cancelled_at=now(),revision=revision+1,updated_at=now() where id=p_id;
 else
  d:=nullif(p_supply->>'on','')::date;target:=nullif(p_supply->>'orderId','')::uuid;mat:=nullif(p_supply->>'materialId','')::uuid;src:=coalesce(y.source,nullif(p_supply->>'source',''),'supplier');
  if d is null then raise exception 'Add the date it should arrive';end if;
  if d>current_date+730 or(p_id is null and d<current_date-31) then raise exception 'Choose an arrival date within the next two years';end if;
  if target is not null and target is distinct from y.order_id then perform public.stock_order(target,f);end if;
  if mat is not null and not exists(select 1 from public.factory_materials where id=mat and user_id=f and archived_at is null) then raise exception 'Choose one of your materials';end if;
  if src='brand' and target is null then raise exception 'Choose the order the brand is sending this for';end if;
  if src='brand' and mat is null and length(btrim(coalesce(p_supply->>'name','')))=0 then raise exception 'Say what the brand is sending';end if;
  if src='supplier' and(mat is null or public.stock_number(p_supply->>'quantity') is null) then raise exception 'Choose the material and how much you ordered';end if;
  if p_id is null then
   insert into public.factory_supply_orders(manufacturer_id,number,source,supplier_id,material_id,name,quantity,order_id,arrives_on,first_arrives_on,confirmed,created_by)
   values(f,coalesce((select max(number) from public.factory_supply_orders where manufacturer_id=f),0)+1,src,case when src='supplier' then public.stock_supplier(f,p_supply->>'supplierId',p_supply->>'supplier') end,mat,btrim(coalesce(p_supply->>'name','')),public.stock_number(p_supply->>'quantity'),target,d,d,coalesce((p_supply->>'confirmed')::boolean,false),public.team_actor()) returning id into v;
  else
   update public.factory_supply_orders set supplier_id=case when source='supplier' then public.stock_supplier(f,p_supply->>'supplierId',p_supply->>'supplier') end,material_id=mat,name=btrim(coalesce(p_supply->>'name','')),quantity=public.stock_number(p_supply->>'quantity'),order_id=target,arrives_on=d,confirmed=coalesce((p_supply->>'confirmed')::boolean,confirmed),revision=revision+1,updated_at=now() where id=p_id;
   if d<>y.arrives_on then insert into public.factory_schedule_log(manufacturer_id,order_id,kind,before_on,after_on,reason,actor_id) values(f,target,'delivery',y.arrives_on,d,left(btrim(coalesce(p_supply->>'reason','')),500),public.team_actor());end if;
  end if;
 end if;
 perform public.stock_supply_event(v);
 return public.stock_reply(f);
exception when check_violation or invalid_text_representation or not_null_violation or invalid_datetime_format or datetime_field_overflow then raise exception 'Check the supplier order and try again' using errcode='22023';
end $$;

-- Receiving rolls, with or without a supplier order. The brand's own items have no stock, so only their arrival is recorded.
create or replace function public.factory_stock_receive(p_material uuid,p_supply uuid,p_receipt jsonb) returns jsonb
language plpgsql security definer set search_path=pg_catalog,public as $$
declare f uuid:=public.stock_enter('inventory');y public.factory_supply_orders%rowtype;q numeric:=public.stock_number(p_receipt->>'quantity');l uuid;mat uuid:=p_material;d date;v_rolls integer:=public.stock_number(p_receipt->>'rolls')::int;v_lot text:=btrim(coalesce(p_receipt->>'lot',''));v_all boolean:=coalesce((p_receipt->>'complete')::boolean,true);
begin
 d:=coalesce(nullif(p_receipt->>'on','')::date,current_date);
 if d>current_date+1 or d<current_date-365 then raise exception 'Choose the day it arrived';end if;
 if p_supply is not null then
  select * into y from public.factory_supply_orders where id=p_supply and manufacturer_id=f and cancelled_at is null and received_on is null for update;
  if not found then raise exception 'This delivery was already received or cancelled. Refresh and try again';end if;
  mat:=y.material_id;
 end if;
 if mat is null and p_supply is null then raise exception 'Choose what arrived';end if;
 if mat is not null then
  if not exists(select 1 from public.factory_materials where id=mat and user_id=f and archived_at is null) then raise exception 'This material no longer exists. Refresh and try again';end if;
  if q is null or q<=0 then raise exception 'Enter how much arrived';end if;
  if length(v_lot)>0 then
   insert into public.factory_material_lots(material_id,manufacturer_id,lot,rolls,received_on) values(mat,f,v_lot,v_rolls,d)
    on conflict(material_id,lot) do update set rolls=case when excluded.rolls is null then factory_material_lots.rolls else coalesce(factory_material_lots.rolls,0)+excluded.rolls end,received_on=excluded.received_on returning id into l;
  end if;
  perform public.stock_change(f,mat,l,q,'received',y.order_id,jsonb_strip_nulls(jsonb_build_object('rolls',v_rolls,'number',y.number)));
 end if;
 if p_supply is not null then
  update public.factory_supply_orders set received=received+coalesce(q,0),received_on=case when v_all then d end,revision=revision+1,updated_at=now() where id=p_supply;
  if v_all then perform public.stock_supply_event(p_supply);end if;
 end if;
 return public.stock_reply(f);
exception when check_violation or invalid_text_representation or invalid_datetime_format or datetime_field_overflow then raise exception 'Check the delivery and try again' using errcode='22023';
end $$;

-- A stocktake writes the counted amounts. "expected" is what the counter saw, so a change made meanwhile is never overwritten.
create or replace function public.factory_stocktake(p_rows jsonb) returns jsonb
language plpgsql security definer set search_path=pg_catalog,public as $$
declare f uuid:=public.stock_enter('inventory');r jsonb;q numeric;have numeric;l uuid;m uuid;
begin
 if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows) not between 1 and 3000 then raise exception 'Count at least one material';end if;
 for r in select value from jsonb_array_elements(p_rows) loop
  m:=(r->>'materialId')::uuid;l:=nullif(r->>'lotId','')::uuid;q:=public.stock_number(r->>'counted');
  if q is null then raise exception 'Enter a counted amount for every line you save';end if;
  perform 1 from public.factory_materials where id=m and user_id=f and archived_at is null for update;
  if not found then raise exception 'This material no longer exists. Refresh and try again';end if;
  if l is not null then select quantity into have from public.factory_material_lots where id=l and material_id=m;
  else select a.quantity-coalesce((select sum(quantity) from public.factory_material_lots where material_id=m),0) into have from public.factory_materials a where a.id=m;end if;
  if have is null or have is distinct from(r->>'expected')::numeric then raise exception 'Stock changed while you were counting. Refresh and check the count again' using errcode='40001';end if;
  perform public.stock_change(f,m,l,q-have,'stocktake',null,jsonb_build_object('counted',q));
 end loop;
 insert into public.factory_stock_settings(manufacturer_id,stocktake_at,updated_by) values(f,now(),public.team_actor()) on conflict(manufacturer_id) do update set stocktake_at=now(),stocktake_asked_at=null,updated_at=now(),updated_by=excluded.updated_by;
 return public.stock_reply(f);
exception when invalid_text_representation then raise exception 'Check the counted amounts and try again' using errcode='22023';
end $$;

create or replace function public.factory_order_material_save(p_order uuid,p_material uuid,p_choice jsonb) returns jsonb
language plpgsql security definer set search_path=pg_catalog,public as $$
declare f uuid:=public.stock_enter('inventory');l uuid;
begin
 l:=nullif(p_choice->>'lotId','')::uuid;
 perform public.stock_order(p_order,f);
 if not exists(select 1 from public.factory_materials where id=p_material and user_id=f and archived_at is null) then raise exception 'Choose one of your materials';end if;
 if l is not null and not exists(select 1 from public.factory_material_lots where id=l and material_id=p_material) then raise exception 'Choose one of this material''s dye lots';end if;
 insert into public.factory_order_materials(order_id,material_id,manufacturer_id,used,per_unit,lot_id,ignored_at,updated_by)
 values(p_order,p_material,f,coalesce((p_choice->>'used')::boolean,true),public.stock_number(p_choice->>'perUnit'),l,case when(p_choice->>'ignored')::boolean then now() end,public.team_actor())
 on conflict(order_id,material_id) do update set used=case when p_choice?'used' then excluded.used else factory_order_materials.used end,per_unit=case when p_choice?'perUnit' then excluded.per_unit else factory_order_materials.per_unit end,
  lot_id=case when p_choice?'lotId' then excluded.lot_id else factory_order_materials.lot_id end,ignored_at=case when p_choice?'ignored' then excluded.ignored_at else factory_order_materials.ignored_at end,updated_at=now(),updated_by=excluded.updated_by;
 return public.stock_reply(f);
exception when check_violation or invalid_text_representation then raise exception 'Enter an amount above zero' using errcode='22023';
end $$;

-- Cutting check-in: one per order. Stock goes down, the order's reservation ends and the real use teaches the averages.
create or replace function public.factory_cutting_save(p_order uuid,p_log jsonb) returns jsonb
language plpgsql security definer set search_path=pg_catalog,public as $$
declare f uuid:=public.stock_enter('cutting');o public.orders%rowtype;run jsonb;v_pieces integer:=public.stock_number(p_log->>'pieces')::int;v_log uuid;r record;a public.factory_materials%rowtype;q numeric;lost numeric;v_taken numeric;l uuid;shots text[];
begin
 o:=public.stock_order(p_order,f);
 if not coalesce((select tracking from public.factory_stock_settings where manufacturer_id=f),false) then raise exception 'Turn on stock tracking first';end if;
 if o.production_released_at is null or o.status not in('processing','shipping','completed') then raise exception 'This order is not in production yet';end if;
 if v_pieces is null or v_pieces<1 then raise exception 'Enter how many pieces were cut';end if;
 if jsonb_typeof(p_log->'usage') is distinct from 'array' or jsonb_array_length(p_log->'usage') not between 1 and 40 then raise exception 'Add what you used';end if;
 shots:=array(select jsonb_array_elements_text(case when jsonb_typeof(p_log->'photos')='array' then p_log->'photos' else '[]'::jsonb end));
 if exists(select 1 from unnest(shots) p where p not like f::text||'/'||p_order::text||'/%' or not exists(select 1 from storage.objects s where s.bucket_id='cutting-photos' and s.name=p)) then raise exception 'Upload the photos again';end if;
 run:=public.stock_run(o);
 insert into public.factory_cutting_logs(order_id,manufacturer_id,garment,pieces,weighted,photos,created_by)
 values(p_order,f,coalesce(o.garment_type,''),v_pieces,round(v_pieces*coalesce((run->>'weighted')::numeric/nullif((run->>'units')::numeric,0),1),2),shots,public.team_actor()) on conflict do nothing returning id into v_log;
 if v_log is null then raise exception 'Cutting was already logged for this order. Refresh to see it';end if;
 for r in select value v,ordinality line from jsonb_array_elements(p_log->'usage') with ordinality loop
  select * into a from public.factory_materials where id=(r.v->>'materialId')::uuid and user_id=f;
  if not found then raise exception 'This material no longer exists. Refresh and try again';end if;
  q:=public.stock_number(r.v->>'used');l:=nullif(r.v->>'lotId','')::uuid;
  if q is null then raise exception 'Enter how much you used of every material';end if;
  if jsonb_typeof(r.v->'waste')='object' then
   if exists(select 1 from jsonb_object_keys(r.v->'waste') k where k not in('marker','faults','recuts','rollEnd')) then raise exception 'Unknown waste reason';end if;
   select sum(public.stock_number(value)) into lost from jsonb_each_text(r.v->'waste');
   if lost>q then raise exception 'Waste cannot be more than what you used';end if;
  end if;
  v_taken:=-public.stock_change(f,a.id,l,-q,'cutting',p_order,jsonb_strip_nulls(jsonb_build_object('estimate',public.stock_number(r.v->>'estimate'),'used',q)));
  insert into public.factory_cutting_usage(log_id,manufacturer_id,material_id,lot_id,name,kind,unit,lot,estimate,used,taken,waste,unit_cost,currency,position)
  values(v_log,f,a.id,l,concat_ws(' · ',a.name,nullif(a.colour,'')),a.kind,a.unit,coalesce((select x.lot from public.factory_material_lots x where x.id=l),''),public.stock_number(r.v->>'estimate'),q,v_taken,
   case when jsonb_typeof(r.v->'waste')='object' then(select jsonb_object_agg(key,public.stock_number(value)) from jsonb_each_text(r.v->'waste') where public.stock_number(value) is not null) end,
   (select unit_cost from public.factory_material_costs where material_id=a.id),(select currency from public.factory_material_costs where material_id=a.id),r.line);
 end loop;
 return public.stock_reply(f);
exception when check_violation or invalid_text_representation or numeric_value_out_of_range then raise exception 'Check the amounts and try again' using errcode='22023';
end $$;
create or replace function public.factory_cutting_undo(p_order uuid) returns jsonb
language plpgsql security definer set search_path=pg_catalog,public as $$
declare f uuid:=public.stock_enter('inventory');v_log uuid;r record;
begin
 perform public.stock_order(p_order,f);
 select id into v_log from public.factory_cutting_logs where order_id=p_order and manufacturer_id=f for update;
 if v_log is null then raise exception 'There is no cutting check-in to undo';end if;
 for r in select * from public.factory_cutting_usage where log_id=v_log and material_id is not null order by position loop
  perform public.stock_change(f,r.material_id,r.lot_id,r.taken,'undo',p_order,'{}'::jsonb);
 end loop;
 delete from public.factory_cutting_logs where id=v_log;
 return public.stock_reply(f);
end $$;

create or replace function public.factory_material_history(p_material uuid) returns jsonb
language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare f uuid:=public.stock_enter('inventory');
begin
 return coalesce((select jsonb_agg(h.j order by h.at desc) from(select v.created_at at,jsonb_build_object('id',v.id,'at',v.created_at,'kind',v.kind,'change',v.change,'lot',v.lot,'details',v.details,'orderId',case when public.single_factory_order_visible(v.order_id) then v.order_id end,
   'who',coalesce(nullif(btrim(tm.member_name),''),nullif(btrim(pr.full_name),''),'')) j
  from public.factory_material_moves v left join public.profiles pr on pr.id=v.actor_id left join public.manufacturer_team_members tm on tm.manufacturer_id=f and tm.user_id=v.actor_id
  where v.material_id=p_material and v.manufacturer_id=f order by v.created_at desc limit 200) h),'[]'::jsonb);
end $$;
-- The material cost logged for one order, shown beside its cost form in Statistics. Null when a cost is missing or currencies differ.
create or replace function public.factory_order_material_cost(p_order uuid) returns jsonb
language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare f uuid:=public.current_factory_id();
begin
 if auth.uid() is null or f is null or not public.factory_has_permission(f,'view_financial') or not public.single_factory_order_visible(p_order) then raise exception 'Financial access denied' using errcode='42501';end if;
 return(select case when count(*)>0 and count(k.unit_cost)=count(*) and count(distinct k.currency)=1 then jsonb_build_object('cents',round(sum(k.used*k.unit_cost)*100),'currency',min(k.currency)) end
  from public.factory_cutting_logs g join public.factory_cutting_usage k on k.log_id=g.id where g.order_id=p_order and g.manufacturer_id=f);
end $$;

create or replace function public.admin_factory_stock(p_factory uuid) returns jsonb
language plpgsql stable security definer set search_path=pg_catalog,public as $$
begin
 if not coalesce(public.is_superadmin(),false) then raise exception 'Superadmin authorization required' using errcode='42501';end if;
 if not exists(select 1 from public.manufacturer_profiles where user_id=p_factory) then raise exception 'This factory no longer exists';end if;
 -- The Ceriga average: the mean share of fabric wasted, over every fabric line with waste recorded in the last 90 days.
 return public.stock_facts(p_factory,true,false,true)||jsonb_build_object('averageWaste',(select round(avg(w.lost/k.used)*100,1) from public.factory_cutting_usage k join public.factory_cutting_logs g on g.id=k.log_id
   cross join lateral(select sum(value::numeric) lost from jsonb_each_text(k.waste)) w where k.kind='fabric' and k.used>0 and w.lost is not null and g.created_at>now()-interval '90 days'));
end $$;
-- Every factory that tracks stock, for Schedule → Find room.
create or replace function public.admin_stock_network() returns jsonb
language plpgsql stable security definer set search_path=pg_catalog,public as $$
begin
 if not coalesce(public.is_superadmin(),false) then raise exception 'Superadmin authorization required' using errcode='42501';end if;
 return jsonb_build_object('factories',coalesce((select jsonb_agg(public.stock_facts(manufacturer_id,true,false,false)) from public.factory_stock_settings where tracking),'[]'::jsonb),
  'orders',coalesce((select jsonb_agg(q.j) from(select jsonb_build_object('id',o.id,'garment',coalesce(o.garment_type,''),'fabric',public.stock_fabric(o),'units',r.run->'units','weighted',r.run->'weighted') j
    from public.orders o cross join lateral(select public.stock_run(o) run) r where o.kind='production' and o.assigned_manufacturer_id is null and o.status='submitted' order by o.created_at desc limit 100) q),'[]'::jsonb));
end $$;
create or replace function public.admin_stock_ask(p_factory uuid) returns boolean
language plpgsql security definer set search_path=pg_catalog,public as $$
begin
 if not coalesce(public.is_superadmin(),false) then raise exception 'Superadmin authorization required' using errcode='42501';end if;
 update public.factory_stock_settings set stocktake_asked_at=now() where manufacturer_id=p_factory and tracking and(stocktake_asked_at is null or stocktake_asked_at<now()-interval '1 day');
 if not found then
  if exists(select 1 from public.factory_stock_settings where manufacturer_id=p_factory and tracking) then return false;end if;
  raise exception 'This factory does not track stock';
 end if;
 perform public.notify_manufacturer(p_factory,'system','Can you count your stock?','Ceriga would like you to do a stocktake, so your fabric and trims are up to date.','/manufacturer/settings/materials?stocktake=1',null);
 return true;
end $$;

-- Photos from cutting: private to the factory and Ceriga, under <factory>/<order>/<file>.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values('cutting-photos','cutting-photos',false,10485760,array['image/jpeg','image/png','image/webp'])
on conflict(id) do update set public=false,file_size_limit=excluded.file_size_limit,allowed_mime_types=excluded.allowed_mime_types;
create or replace function public.cutting_photo_allowed(p_path text) returns boolean
language sql stable security definer set search_path=pg_catalog,public as $$
 select coalesce(split_part(p_path,'/',1)=public.current_factory_id()::text and(public.factory_has_permission(public.current_factory_id(),'production') or public.factory_has_permission(public.current_factory_id(),'inventory'))
  and public.single_factory_order_visible(case when split_part(p_path,'/',2)~'^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then split_part(p_path,'/',2)::uuid end),false)
$$;
create or replace function public.cutting_photo_unused(p_path text) returns boolean
language sql stable security definer set search_path=pg_catalog,public as $$ select not exists(select 1 from public.factory_cutting_logs where p_path=any(photos)) $$;
drop policy if exists cutting_photos_read on storage.objects;
create policy cutting_photos_read on storage.objects for select to authenticated using(bucket_id='cutting-photos' and(public.is_superadmin() or public.cutting_photo_allowed(name)));
drop policy if exists cutting_photos_add on storage.objects;
create policy cutting_photos_add on storage.objects for insert to authenticated with check(bucket_id='cutting-photos' and public.cutting_photo_allowed(name));
drop policy if exists cutting_photos_remove on storage.objects;
create policy cutting_photos_remove on storage.objects for delete to authenticated using(bucket_id='cutting-photos' and public.cutting_photo_allowed(name) and public.cutting_photo_unused(name));

do $grants$declare s text;begin
 foreach s in array array['stock_enter(text)','stock_number(text)','stock_run(public.orders)','stock_fabric(public.orders)','stock_facts(uuid,boolean,boolean,boolean)','stock_reply(uuid)','stock_change(uuid,uuid,uuid,numeric,text,uuid,jsonb)','stock_supplier(uuid,text,text)',
  'stock_cost(uuid,uuid,jsonb)','stock_add(uuid,jsonb,text)','stock_supply_event(uuid)','stock_event_moved()','stock_order(uuid,uuid)'] loop
  execute format('revoke all on function public.%s from public,anon,authenticated',s);
 end loop;
 foreach s in array array['factory_stock()','factory_stock_tracking(boolean)','factory_material_save(uuid,jsonb,boolean)','factory_materials_import(jsonb,text)','factory_material_estimate_save(uuid,text,text,text)','factory_supplier_save(uuid,jsonb,boolean)',
  'factory_supply_save(uuid,jsonb,boolean)','factory_stock_receive(uuid,uuid,jsonb)','factory_stocktake(jsonb)','factory_order_material_save(uuid,uuid,jsonb)','factory_cutting_save(uuid,jsonb)','factory_cutting_undo(uuid)','factory_material_history(uuid)',
  'factory_order_material_cost(uuid)','admin_factory_stock(uuid)','admin_stock_network()','admin_stock_ask(uuid)','cutting_photo_allowed(text)','cutting_photo_unused(text)'] loop
  execute format('revoke all on function public.%s from public,anon',s);execute format('grant execute on function public.%s to authenticated',s);
 end loop;
end$grants$;
notify pgrst,'reload schema';
commit;
