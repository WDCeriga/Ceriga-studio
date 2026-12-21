begin;
-- Fields already read and written by the administrator's factory editor.
alter table public.manufacturer_profiles add column if not exists specialties text[] not null default '{}',
 add column if not exists certifications text[] not null default '{}';

-- Internal evidence only. A review is transcribed from the brand, never inferred from QC.
create table if not exists public.factory_rating_evidence (
 order_id uuid primary key references public.orders(id) on delete cascade,
 manufacturer_id uuid not null references public.manufacturer_profiles(user_id) on delete cascade,
 stars smallint check(stars between 1 and 5),
 feedback text not null default '' check(length(feedback)<=1500),
 promised_on date, delivered_on date,
 recorded_by uuid references auth.users(id) on delete set null,
 recorded_at timestamptz not null default now(),
 check((promised_on is null)=(delivered_on is null)),
 check(stars is not null or delivered_on is not null),
 check(stars is not null or feedback='')
);
create index if not exists factory_rating_evidence_factory_idx on public.factory_rating_evidence(manufacturer_id,recorded_at desc);
alter table public.factory_rating_evidence enable row level security;
revoke all on public.factory_rating_evidence from public,anon;
-- This migration-only helper enumerates every public table.
select public.apply_superadmin_access();
revoke all on function public.apply_superadmin_access() from public,anon,authenticated;

create or replace function public.validate_factory_evidence() returns trigger
language plpgsql security definer set search_path=pg_catalog,public as $$
begin
 if auth.uid() is null or not coalesce(public.is_superadmin(),false) then raise exception 'Superadmin required' using errcode='42501';end if;
 if not exists(select 1 from public.orders o where o.id=new.order_id and o.assigned_manufacturer_id=new.manufacturer_id
    and o.kind='production' and o.status='completed' and (new.delivered_on is null or new.delivered_on between o.created_at::date and current_date)) then
   raise exception 'Check the completed order, factory and delivery dates.';end if;
 new.recorded_by:=auth.uid(); new.recorded_at:=now();
 return new;
end $$;
revoke all on function public.validate_factory_evidence() from public,anon,authenticated;
drop trigger if exists check_factory_evidence on public.factory_rating_evidence;
create trigger check_factory_evidence before insert or update of order_id,manufacturer_id,stars,feedback,promised_on,delivered_on
on public.factory_rating_evidence for each row execute function public.validate_factory_evidence();

insert into public.platform_settings(key,value) values ('factory_rating_weights',
 '{"quality":20,"delivery":15,"reviews":15,"speed":10,"price":10,"communication":8,"variety":7,"production":5,"reliability":5,"verification":5}')
on conflict(key) do nothing;
create or replace function public.save_factory_weights(p_weights jsonb,p_previous jsonb)
returns void language plpgsql security definer set search_path=pg_catalog,public as $$
begin
 if auth.uid() is null or not coalesce(public.is_superadmin(),false) then raise exception 'Superadmin required' using errcode='42501';end if;
 if p_weights is null or jsonb_typeof(p_weights)<>'object'
   or not (p_weights ?& array['quality','delivery','reviews','speed','price','communication','variety','production','reliability','verification'])
   or (select count(*) from jsonb_each(p_weights))<>10
   or exists(select 1 from jsonb_each(p_weights) where jsonb_typeof(value)<>'number' or value::text !~ '^[0-9]{1,3}$')
   or (select sum(value::int) from jsonb_each_text(p_weights))<>100 then raise exception 'Weights must total 100';end if;
 update public.platform_settings set value=p_weights,updated_at=now() where key='factory_rating_weights' and value=p_previous;
 if not found then raise exception 'Weights changed. Reload and retry.';end if;
end $$;

create or replace function public.admin_factory_performance(p_factory uuid default null)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare report jsonb;
begin
 if auth.uid() is null or not coalesce(public.is_superadmin(),false) then raise exception 'Superadmin required' using errcode='42501';end if;
 with factories as (
  select * from public.manufacturer_profiles where p_factory is null or user_id=p_factory
 ), jobs as (
  select o.id,o.assigned_manufacturer_id factory,o.status,o.factory_status,o.assigned_at,o.quoted_at,o.due_quote_by,o.manufacturer_quote,
    o.garment_type,o.product_name,o.created_at,o.completed_at,o.product_id,o.user_id,o.production_released_at,o.fully_dispatched_at
  from public.orders o join factories f on o.assigned_manufacturer_id=f.user_id where o.kind='production' and o.status<>'admin_draft'
 ), quotes as (
  select q.factory_id factory,q.order_id,q.requested_at,q.submitted_at,q.due_on,q.status,q.tiers,o.garment_type
   from public.order_factory_quotes q join public.orders o on o.id=q.order_id where o.kind='production'
  union all
  select j.factory,j.id,j.assigned_at,j.quoted_at,j.due_quote_by::date,
   case when j.quoted_at is not null then 'submitted' when j.factory_status='rejected' then 'declined'
    when j.status='submitted' then 'pending' else 'closed' end,j.manufacturer_quote,j.garment_type
   from jobs j where j.assigned_at is not null and not exists(select 1 from public.order_factory_quotes q where q.order_id=j.id and q.factory_id=j.factory)
 ), prices as (
  select q.factory,q.order_id,q.submitted_at,q.garment_type,t->>'currency' currency,t->>'kind' kind,t->>'totalUnits' units,
   (t->>'unitPriceCents')::numeric cents
  from quotes q cross join lateral jsonb_array_elements(case when jsonb_typeof(q.tiers)='array' then q.tiers else '[]' end) t
  where q.submitted_at>=now()-interval '24 months' and t->>'unitPriceCents' ~ '^[1-9][0-9]{0,11}$' and t->>'currency' ~ '^[A-Z]{3}$'
 ), compared as (
  select a.*, (select min(b.cents) from prices b where b.order_id=a.order_id and b.factory<>a.factory and b.kind=a.kind
    and b.units=a.units and b.currency=a.currency and b.cents>0) peer from prices a
 ), first_qc as (
  select distinct on (i.order_id) j.factory,i.order_id,i.qc_status,i.reviewed_at
  from public.qc_inspections i join jobs j on j.id=i.order_id and j.factory=i.manufacturer_id
  where i.reviewed_at is not null and i.qc_status in ('approved','rejected','changes_required','corrections_required','revision_requested')
  order by i.order_id,i.submitted_at,i.reviewed_at
 ), messages as (
  select t.participant_user_id factory,m.created_at,m.sender,
    lead(m.sender) over w next_sender,lead(m.created_at) over w next_at
   from public.admin_chat_threads t join public.admin_chat_messages m on t.id=m.thread_id join factories f on f.user_id=t.participant_user_id
   where m.deleted_at is null and m.created_at>=now()-interval '24 months' and t.channel='ceriga'
   window w as(partition by t.id order by m.created_at,m.id)
 ), payments as (
  select distinct on (manufacturer_id,order_id,provider,transfer_reference) * from public.manufacturer_payout_records
   where manufacturer_id=p_factory order by manufacturer_id,order_id,provider,transfer_reference,occurred_at desc,recorded_at desc,id desc
 )
 select jsonb_build_object('now',now(),'weights',(select value from public.platform_settings where key='factory_rating_weights'),
  'gaps',array(select jsonb_build_object('name',name,'count',count(*)) from (
    select distinct o.id,trim(r) name from public.orders o cross join lateral jsonb_array_elements_text(case when jsonb_typeof(o.specifications->'requiredCapabilities')='array'
    then o.specifications->'requiredCapabilities' else '[]' end) r where p_factory is null and o.status='submitted' and o.kind='production' and length(trim(r)) between 1 and 100
   ) needs group by name order by count(*) desc),
  'factories',coalesce(jsonb_object_agg(f.user_id,jsonb_build_object(
   'capabilities',coalesce(f.profile_details->'capabilitiesMap','{}'::jsonb),'methods',f.capabilities,
   'free',case when f.profile_details->>'acceptingNewOrders'='false' or f.status='paused' then 0
     when f.profile_details->>'currentAvailableMonthlyCapacity' ~ '^[0-9]{1,9}$' then (f.profile_details->>'currentAvailableMonthlyCapacity')::int end,
   'team',(select count(*) from public.manufacturer_team_members where manufacturer_id=f.user_id and removed_at is null),
   'verification',(select status from public.manufacturer_verification_submissions where manufacturer_id=f.user_id order by version desc limit 1),
   'active',(select count(*) from jobs where factory=f.user_id and status in('paid','processing') and fully_dispatched_at is null),
   'repeat',(select count(*) from jobs j where j.factory=f.user_id and j.status='completed' and exists(
     select 1 from jobs b where b.factory=j.factory and b.user_id=j.user_id and b.product_id=j.product_id and b.completed_at<j.created_at and b.status='completed')),
   'finished',(select count(*) from jobs where factory=f.user_id and status='completed'),
   'completions',array(select completed_at from jobs where factory=f.user_id and status='completed' and completed_at is not null order by completed_at),
   'jobs',array(select jsonb_build_object('id',id,'name',product_name,'date',completed_at) from jobs where factory=p_factory and status='completed' order by completed_at desc),
   'reviews',array(select jsonb_build_object('id',e.order_id,'date',e.recorded_at,'stars',e.stars,'feedback',case when f.user_id=p_factory then e.feedback end,
    'promised',e.promised_on,'delivered',e.delivered_on) from public.factory_rating_evidence e join jobs j on j.id=e.order_id and j.factory=e.manufacturer_id
    where j.factory=f.user_id and j.status='completed' order by e.recorded_at desc),
   'qc',array(select jsonb_build_object('date',reviewed_at,'pass',qc_status='approved') from first_qc where factory=f.user_id and reviewed_at>=now()-interval '24 months'),
   'replies',array(select jsonb_build_object('date',next_at,'hours',extract(epoch from next_at-created_at)/3600) from messages where factory=f.user_id and sender='admin' and next_sender='participant'),
   'quotes',array(select jsonb_build_object('date',submitted_at,'due',due_on,'status',status,'hours',case when submitted_at>=requested_at then extract(epoch from submitted_at-requested_at)/3600 end)
    from quotes where factory=f.user_id and (submitted_at>=now()-interval '24 months' or due_on>=current_date-interval '24 months' or status='pending')),
   'prices',array(select jsonb_build_object('date',submitted_at,'garment',garment_type,'currency',currency,'units',units,'cents',cents,'peer',peer) from compared where factory=f.user_id order by submitted_at desc),
   'payments',array(select jsonb_build_object('order',order_id,'currency',currency,'cents',amount_cents,'status',status,'date',coalesce(received_at::date,expected_on)) from payments where manufacturer_id=f.user_id order by occurred_at desc)
  )),'{}'::jsonb)) into report from factories f;
 return report;
end $$;
revoke all on function public.admin_factory_performance(uuid),public.save_factory_weights(jsonb,jsonb) from public,anon;
grant execute on function public.admin_factory_performance(uuid),public.save_factory_weights(jsonb,jsonb) to authenticated;
notify pgrst,'reload schema';
commit;
