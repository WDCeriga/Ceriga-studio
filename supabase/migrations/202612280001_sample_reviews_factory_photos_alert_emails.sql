-- Sample feedback, production photos and alert emails for real.
-- * order_sample_reviews: the customer's pinned sample feedback. The factory sees only what was sent, and answers each point.
-- * order_progress_photos: photos the factory shares with the customer while the order is made.
-- * factory_alert_emails: emails to factory members about unread notifications, sent by the "factory-alerts" Edge Function
--   with the same Vault secret as task reminders. Nothing from before this migration is emailed.
-- Additive and repeatable. Tables are closed to direct access; everything goes through the functions below.
begin;

create table if not exists public.order_sample_reviews(
  order_id uuid primary key references public.orders(id) on delete cascade,
  photos jsonb not null default '[]' check(jsonb_typeof(photos)='array'),
  issues jsonb not null default '[]' check(jsonb_typeof(issues)='array'),
  rounds jsonb not null default '[]' check(jsonb_typeof(rounds)='array'),
  updated_at timestamptz not null default now()
);
create table if not exists public.order_progress_photos(
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  manufacturer_id uuid not null references public.manufacturer_profiles(user_id) on delete cascade,
  path text not null unique,
  caption text not null default '' check(length(caption)<=200),
  uploaded_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists order_progress_photos_order_idx on public.order_progress_photos(order_id,created_at desc);
create table if not exists public.factory_alert_emails(
  notification_id uuid not null references public.portal_notifications(id) on delete cascade,
  member_id uuid not null references auth.users(id) on delete cascade,
  status text not null default 'claimed' check(status in('claimed','sent','failed')),
  attempts integer not null default 1,
  claimed_at timestamptz not null default now(),
  sent_at timestamptz,
  error text,
  primary key(notification_id,member_id)
);
create index if not exists factory_alert_emails_member_idx on public.factory_alert_emails(member_id);
insert into public.platform_settings(key,value) values('factory_alert_emails',jsonb_build_object('since',now())) on conflict(key) do nothing;

select public.apply_superadmin_access();
revoke all on function public.apply_superadmin_access() from public,anon,authenticated;
revoke all on public.order_sample_reviews,public.order_progress_photos,public.factory_alert_emails from public,anon,authenticated;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('sample-photos','sample-photos',false,8388608,array['image/jpeg']),('progress-photos','progress-photos',false,8388608,array['image/jpeg'])
on conflict(id) do update set public=false,file_size_limit=excluded.file_size_limit,allowed_mime_types=excluded.allowed_mime_types;

-- ---------------------------------------------------------------- sample feedback

create or replace function public.uuid_or_null(p_text text) returns uuid language sql immutable set search_path=pg_catalog as $$
  select case when p_text ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then p_text::uuid end
$$;

/* What the caller may see: the customer and Ceriga everything, the factory only what was sent. Null when there is nothing. */
create or replace function public.sample_review(p_order uuid) returns jsonb
language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare r public.order_sample_reviews; o public.orders; sent jsonb;
begin
  select * into o from public.orders where id=p_order;
  if auth.uid() is null or o.id is null then raise exception 'Order access denied' using errcode='42501'; end if;
  select * into r from public.order_sample_reviews where order_id=p_order;
  if o.user_id=auth.uid() or public.is_superadmin() then
    if r.order_id is null then return null; end if;
    return jsonb_build_object('photos',r.photos,'issues',r.issues,'rounds',r.rounds,'updatedAt',r.updated_at);
  end if;
  if not public.factory_order_visible(p_order) then raise exception 'Order access denied' using errcode='42501'; end if;
  if r.order_id is null or jsonb_array_length(r.rounds)=0 then return null; end if;
  select coalesce(jsonb_agg(i order by n),'[]') into sent from jsonb_array_elements(r.issues) with ordinality a(i,n) where i ? 'round';
  return jsonb_build_object('issues',sent,'rounds',r.rounds,'updatedAt',r.updated_at,
    -- A file name can carry a person's or a brand's name; the factory does not need it.
    'photos',(select coalesce(jsonb_agg(p-'name' order by n),'[]') from jsonb_array_elements(r.photos) with ordinality a(p,n)
      where exists(select 1 from jsonb_array_elements(sent) s where s->>'photoId'=p->>'id')));
end $$;

/* The customer's open work. Points already sent, and the photos they are pinned to, stay exactly as the factory got them. */
create or replace function public.sample_review_save(p_order uuid,p_photos jsonb,p_drafts jsonb) returns jsonb
language plpgsql security definer set search_path=pg_catalog,public as $$
declare o public.orders; r public.order_sample_reviews; kept jsonb; sent jsonb; drafts jsonb;
begin
  select * into o from public.orders where id=p_order and user_id=auth.uid();
  if auth.uid() is null or o.id is null then raise exception 'Order access denied' using errcode='42501'; end if;
  if o.kind<>'production' or o.status not in('paid','processing','shipping','completed') then raise exception 'Sample feedback opens once the order is being made'; end if;
  insert into public.order_sample_reviews(order_id) values(p_order) on conflict do nothing;
  select * into r from public.order_sample_reviews where order_id=p_order for update;
  if exists(select 1 from jsonb_array_elements(r.rounds) x where (x->>'approved')::boolean) then raise exception 'This sample is already approved'; end if;
  if jsonb_typeof(p_photos) is distinct from 'array' or jsonb_typeof(p_drafts) is distinct from 'array'
    or jsonb_array_length(p_photos)>60 or jsonb_array_length(p_drafts)>100 then raise exception 'Invalid sample feedback'; end if;
  if exists(select 1 from jsonb_array_elements(p_photos) p where public.uuid_or_null(p->>'id') is null
      or p->>'path' is distinct from p_order::text||'/'||(p->>'id')||'.jpg') then raise exception 'Invalid sample photo'; end if;
  select coalesce(jsonb_agg(i order by n),'[]') into sent from jsonb_array_elements(r.issues) with ordinality a(i,n) where i ? 'round';
  select coalesce(jsonb_agg(p order by n),'[]') into kept from jsonb_array_elements(r.photos) with ordinality a(p,n)
    where exists(select 1 from jsonb_array_elements(sent) s where s->>'photoId'=p->>'id');
  select kept||coalesce(jsonb_agg(jsonb_build_object('id',p->>'id','path',p->>'path','name',left(coalesce(p->>'name',''),200),'addedAt',coalesce(p->>'addedAt',now()::text)) order by n),'[]')
    into kept from jsonb_array_elements(p_photos) with ordinality a(p,n)
    where not exists(select 1 from jsonb_array_elements(kept) k where k->>'id'=p->>'id');
  if exists(select 1 from jsonb_array_elements(p_drafts) d where public.uuid_or_null(d->>'id') is null
      or not exists(select 1 from jsonb_array_elements(kept) k where k->>'id'=d->>'photoId')
      or coalesce(jsonb_typeof(d->'x'),'')<>'number' or coalesce(jsonb_typeof(d->'y'),'')<>'number'
      or coalesce(d->>'area','') not in('fit','fabric','construction','artwork','labels','packaging','other') or length(coalesce(d->>'text',''))>1000
      or coalesce(jsonb_typeof(d->'specCm'),'number')<>'number' or coalesce(jsonb_typeof(d->'measuredCm'),'number')<>'number') then raise exception 'Invalid sample feedback'; end if;
  select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id',d->>'id','photoId',d->>'photoId','x',least(1,greatest(0,(d->>'x')::numeric)),'y',least(1,greatest(0,(d->>'y')::numeric)),
      'area',d->>'area','text',coalesce(d->>'text',''),'point',left(d->>'point',80),'specCm',d->'specCm','measuredCm',d->'measuredCm','createdAt',coalesce(d->>'createdAt',now()::text))) order by n),'[]')
    into drafts from jsonb_array_elements(p_drafts) with ordinality a(d,n) where not exists(select 1 from jsonb_array_elements(sent) s where s->>'id'=d->>'id');
  update public.order_sample_reviews set photos=kept,issues=sent||drafts,updated_at=now() where order_id=p_order;
  return public.sample_review(p_order);
end $$;

/* Sends every open point to the factory, or approves the sample. The factory and Ceriga are told in the same step. */
create or replace function public.sample_review_send(p_order uuid,p_approve boolean default false) returns jsonb
language plpgsql security definer set search_path=pg_catalog,public as $$
declare o public.orders; r public.order_sample_reviews; n integer; points integer; title text; body text;
begin
  select * into o from public.orders where id=p_order and user_id=auth.uid();
  if auth.uid() is null or o.id is null then raise exception 'Order access denied' using errcode='42501'; end if;
  select * into r from public.order_sample_reviews where order_id=p_order for update;
  if r.order_id is null or jsonb_array_length(r.photos)=0 then raise exception 'Add a photo of the sample first'; end if;
  if exists(select 1 from jsonb_array_elements(r.rounds) x where (x->>'approved')::boolean) then raise exception 'This sample is already approved'; end if;
  if o.assigned_manufacturer_id is null then raise exception 'This order has no factory yet'; end if;
  select count(*) into points from jsonb_array_elements(r.issues) i where not i ? 'round';
  n:=jsonb_array_length(r.rounds)+1;
  if p_approve then
    if points>0 then raise exception 'Send or delete your open points first'; end if;
    if exists(select 1 from jsonb_array_elements(r.issues) i where not coalesce((i->>'fixed')::boolean,false)) then raise exception 'The factory has not fixed every point yet'; end if;
    title:='Sample approved'; body:='The customer approved the sample.';
  else
    if points=0 then raise exception 'Pin at least one point first'; end if;
    if exists(select 1 from jsonb_array_elements(r.issues) i where not i ? 'round' and btrim(i->>'text')='' and not(i ? 'point' or i ? 'specCm' or i ? 'measuredCm')) then raise exception 'Describe every point before sending'; end if;
    if exists(select 1 from jsonb_array_elements(r.issues) i where not i ? 'round' and public.factory_safe_order_title(i->>'text','',o.user_id,o.contact_name,o.contact_email) is distinct from i->>'text')
      then raise exception 'Take out names, emails, links and phone numbers before sending'; end if;
    title:='Sample changes requested'; body:=points||case when points=1 then ' change' else ' changes' end||' to make on the sample. Open the order to see each one.';
  end if;
  update public.order_sample_reviews set updated_at=now(),
    rounds=r.rounds||jsonb_build_array(jsonb_strip_nulls(jsonb_build_object('n',n,'sentAt',now(),'approved',case when p_approve then true end))),
    issues=(select coalesce(jsonb_agg(case when i ? 'round' then i else i||jsonb_build_object('round',n) end order by pos),'[]') from jsonb_array_elements(r.issues) with ordinality a(i,pos))
    where order_id=p_order;
  if p_approve then
    -- Remembers the exact specification that was approved, once the sample order itself is finished.
    begin perform public.customer_approve_history_sample(p_order); exception when raise_exception then null; end;
  end if;
  perform public.notify_manufacturer(o.assigned_manufacturer_id,'order',title,body,'/manufacturer/orders/'||p_order,p_order);
  perform public.notify_superadmin('order',title,body,'/superadmin/orders/'||p_order,p_order);
  return public.sample_review(p_order);
end $$;

/* The factory ticks a point off or answers it. The customer is told once every point is fixed, or when an answer arrives. */
create or replace function public.sample_review_reply(p_order uuid,p_issue uuid,p_fixed boolean,p_note text default null) returns jsonb
language plpgsql security definer set search_path=pg_catalog,public as $$
declare o public.orders; r public.order_sample_reviews; was jsonb; note text:=nullif(btrim(coalesce(p_note,'')),''); all_fixed boolean;
begin
  if auth.uid() is null or not public.factory_order_visible(p_order) or not public.factory_has_permission(public.current_factory_id(),'production') then raise exception 'Order access denied' using errcode='42501'; end if;
  if p_fixed is null or length(note)>500 then raise exception 'Invalid answer'; end if;
  if note ~* '(@|https?://|[+]?[0-9][0-9 ()-]{8,}[0-9])' then raise exception 'Take out emails, links and phone numbers before sending'; end if;
  select * into o from public.orders where id=p_order;
  select * into r from public.order_sample_reviews where order_id=p_order for update;
  select i into was from jsonb_array_elements(r.issues) i where i->>'id'=p_issue::text and i ? 'round';
  if was is null then raise exception 'This point is no longer there'; end if;
  if exists(select 1 from jsonb_array_elements(r.rounds) x where (x->>'approved')::boolean) then raise exception 'This sample is already approved'; end if;
  update public.order_sample_reviews set updated_at=now(),issues=(select jsonb_agg(case when i->>'id'=p_issue::text
      then (i-'factoryNote')||jsonb_strip_nulls(jsonb_build_object('fixed',p_fixed,'factoryNote',note)) else i end order by pos) from jsonb_array_elements(r.issues) with ordinality a(i,pos))
    where order_id=p_order returning not exists(select 1 from jsonb_array_elements(issues) i where i ? 'round' and not coalesce((i->>'fixed')::boolean,false)) into all_fixed;
  if p_fixed and not coalesce((was->>'fixed')::boolean,false) and all_fixed then
    perform public.notify_brand(o.user_id,'order','Sample changes made','The factory has fixed every change you asked for. Check them, then approve the sample.','/orders/'||p_order);
  elsif note is not null and note is distinct from was->>'factoryNote' then
    perform public.notify_brand(o.user_id,'order','The factory answered your sample feedback',note,'/orders/'||p_order);
  end if;
  return public.sample_review(p_order);
end $$;

/* Storage: photos are {order}/{photo}.jpg. A photo the factory already has cannot be taken away. */
create or replace function public.sample_photo_allowed(p_path text,p_action text) returns boolean
language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare ord uuid:=public.uuid_or_null(split_part(p_path,'/',1)); sent boolean;
begin
  if auth.uid() is null or ord is null or p_path !~ '^[0-9a-f-]{36}/[0-9a-f-]{36}[.]jpg$' then return false; end if;
  select exists(select 1 from public.order_sample_reviews r, jsonb_array_elements(r.photos) p, jsonb_array_elements(r.issues) i
    where r.order_id=ord and p->>'path'=p_path and i ? 'round' and i->>'photoId'=p->>'id') into sent;
  if exists(select 1 from public.orders where id=ord and user_id=auth.uid()) then return p_action in('read','add') or (p_action='remove' and not sent); end if;
  return p_action='read' and (public.is_superadmin() or (sent and public.factory_order_visible(ord)));
end $$;
drop policy if exists sample_photos_read on storage.objects;
create policy sample_photos_read on storage.objects for select to authenticated using(bucket_id='sample-photos' and public.sample_photo_allowed(name,'read'));
drop policy if exists sample_photos_add on storage.objects;
create policy sample_photos_add on storage.objects for insert to authenticated with check(bucket_id='sample-photos' and public.sample_photo_allowed(name,'add'));
drop policy if exists sample_photos_remove on storage.objects;
create policy sample_photos_remove on storage.objects for delete to authenticated using(bucket_id='sample-photos' and public.sample_photo_allowed(name,'remove'));

-- ---------------------------------------------------------------- photos from the factory

/* Newest first. Photos of an approved quality check are shown beside the ones the factory added. */
create or replace function public.order_progress_photo_list(p_order uuid) returns jsonb
language plpgsql stable security definer set search_path=pg_catalog,public as $$
begin
  if auth.uid() is null or not(public.is_superadmin() or public.factory_order_visible(p_order) or exists(select 1 from public.orders where id=p_order and user_id=auth.uid()))
    then raise exception 'Order access denied' using errcode='42501'; end if;
  return (select coalesce(jsonb_agg(to_jsonb(x) order by x.at desc),'[]') from (
    select id,'progress-photos' bucket,path,caption,created_at at from public.order_progress_photos where order_id=p_order
    union all
    select e.id,'qc-evidence',e.path,'',e.created_at from public.qc_evidence e join public.qc_inspections i on i.id=e.inspection_id
      where e.order_id=p_order and i.qc_status='approved' and coalesce(i.photo_ids,'[]')?(e.id::text) and coalesce(e.mime_type,'') like 'image/%'
  ) x);
end $$;

create or replace function public.order_progress_photo_add(p_order uuid,p_paths text[],p_caption text default '') returns jsonb
language plpgsql security definer set search_path=pg_catalog,public as $$
declare f uuid:=public.current_factory_id(); o public.orders; words text:=btrim(coalesce(p_caption,''));
begin
  if auth.uid() is null or f is null or not public.factory_order_visible(p_order) or not public.factory_has_permission(f,'production') then raise exception 'Order access denied' using errcode='42501'; end if;
  select * into o from public.orders where id=p_order for update;
  if o.production_released_at is null then raise exception 'Photos open once production is released'; end if;
  if coalesce(cardinality(p_paths),0) not between 1 and 12 or length(words)>200 then raise exception 'Choose up to 12 photos'; end if;
  if words ~* '(@|https?://|[+]?[0-9][0-9 ()-]{8,}[0-9])' then raise exception 'Take out emails, links and phone numbers before sending'; end if;
  if (select count(*) from public.order_progress_photos where order_id=p_order)+cardinality(p_paths)>200 then raise exception 'This order has the most photos it can hold'; end if;
  if exists(select 1 from unnest(p_paths) p where p !~ ('^'||f::text||'/'||p_order::text||'/[0-9a-f-]{36}[.]jpg$')
    or not exists(select 1 from storage.objects s where s.bucket_id='progress-photos' and s.name=p)) then raise exception 'Invalid photo'; end if;
  insert into public.order_progress_photos(order_id,manufacturer_id,path,caption,uploaded_by) select p_order,f,p,words,auth.uid() from unnest(p_paths) p;
  perform public.notify_brand(o.user_id,'order','New photos of your order',case when words='' then 'The factory added photos. See how your order is coming along.' else words end,'/orders/'||p_order);
  return public.order_progress_photo_list(p_order);
end $$;

create or replace function public.order_progress_photo_remove(p_photo uuid) returns text
language plpgsql security definer set search_path=pg_catalog,public as $$
declare p public.order_progress_photos;
begin
  select * into p from public.order_progress_photos where id=p_photo;
  if auth.uid() is null or p.id is null or not(public.is_superadmin() or (p.manufacturer_id=public.current_factory_id() and public.factory_order_visible(p.order_id)
    and public.factory_has_permission(p.manufacturer_id,'production'))) then raise exception 'Photo access denied' using errcode='42501'; end if;
  delete from public.order_progress_photos where id=p_photo;
  return p.path;
end $$;

/* Storage: photos are {factory}/{order}/{photo}.jpg. */
create or replace function public.progress_photo_allowed(p_path text,p_action text) returns boolean
language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare f uuid:=public.uuid_or_null(split_part(p_path,'/',1)); ord uuid:=public.uuid_or_null(split_part(p_path,'/',2)); listed boolean; mine boolean;
begin
  if auth.uid() is null or f is null or ord is null or p_path !~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}[.]jpg$' then return false; end if;
  listed:=exists(select 1 from public.order_progress_photos where path=p_path);
  mine:=coalesce(f=public.current_factory_id() and public.factory_order_visible(ord) and public.factory_has_permission(f,'production'),false);
  if p_action='add' then return mine; end if;
  if p_action='remove' then return not listed and (mine or public.is_superadmin()); end if;
  return mine or public.is_superadmin() or (listed and (public.factory_order_visible(ord) or exists(select 1 from public.orders where id=ord and user_id=auth.uid())));
end $$;
drop policy if exists progress_photos_read on storage.objects;
create policy progress_photos_read on storage.objects for select to authenticated using(bucket_id='progress-photos' and public.progress_photo_allowed(name,'read'));
drop policy if exists progress_photos_add on storage.objects;
create policy progress_photos_add on storage.objects for insert to authenticated with check(bucket_id='progress-photos' and public.progress_photo_allowed(name,'add'));
drop policy if exists progress_photos_remove on storage.objects;
create policy progress_photos_remove on storage.objects for delete to authenticated using(bucket_id='progress-photos' and public.progress_photo_allowed(name,'remove'));

-- ---------------------------------------------------------------- emails to factories

/* Unread notifications a member still has to hear about: their own alert choices, quiet hours, role and assigned orders all count. */
create or replace function public.factory_alert_emails_due() returns table(notification_id uuid,member_id uuid)
language sql stable security definer set search_path=pg_catalog,public as $$
  select n.id,m.user_id
  from public.portal_notifications n
  join public.manufacturer_team_members m on m.manufacturer_id=n.user_id and m.removed_at is null
  join auth.users u on u.id=m.user_id and u.email is not null and u.email_confirmed_at is not null
  left join public.orders o on o.id=n.order_id
  left join public.factory_workspace_preferences w on w.factory_id=n.user_id and w.member_id=m.user_id and w.section='alerts'
  left join public.factory_alert_emails e on e.notification_id=n.id and e.member_id=m.user_id
  cross join lateral (select case when m.role='owner' then public.factory_role_permissions('owner') else coalesce(m.permissions,public.factory_role_permissions(m.role)) end can,
    to_char(now() at time zone coalesce(w.preferences->>'zone','UTC'),'HH24:MI') clock) x
  where n.audience='manufacturer' and not n.read and n.created_at>now()-interval '2 days'
    and n.created_at>=(select (value->>'since')::timestamptz from public.platform_settings where key='factory_alert_emails')
    and (e.notification_id is null or (e.attempts<3 and (e.status='failed' or (e.status='claimed' and e.claimed_at<now()-interval '15 minutes'))))
    and coalesce(w.preferences->>('email_'||n.category),case when n.category in('order','pricing','message','shipping') then 'on' else 'off' end)='on'
    and 'view_orders'=any(x.can) and (n.category<>'pricing' or 'quote'=any(x.can))
    and (n.order_id is null or (o.id is not null
      and (o.assigned_manufacturer_id=n.user_id or exists(select 1 from public.order_factory_quotes q where q.order_id=o.id and q.factory_id=n.user_id and q.status in('pending','submitted','selected')))
      and (m.role<>'staff' or exists(select 1 from public.manufacturer_team_order_assignments a where a.manufacturer_id=n.user_id and a.order_id=o.id and a.user_id=m.user_id))))
    and not (coalesce(w.preferences->>'quiet','off')='on' and case when w.preferences->>'start'<w.preferences->>'end'
      then x.clock>=w.preferences->>'start' and x.clock<w.preferences->>'end' else x.clock>=w.preferences->>'start' or x.clock<w.preferences->>'end' end)
$$;

/* One email per member with everything new for them. Order texts go through the same identity check as the factory's inbox. */
create or replace function public.factory_alert_emails_claim(p_secret text) returns jsonb
language plpgsql security definer set search_path=pg_catalog,public as $$
declare result jsonb;
begin
  if not coalesce(public.admin_task_reminder_secret_ok(p_secret),false) then raise exception 'Alert access denied' using errcode='42501'; end if;
  perform pg_advisory_xact_lock(hashtext('factory_alert_emails'));
  with due as materialized(select * from public.factory_alert_emails_due()),
  people as(select distinct member_id from due order by member_id limit 40),
  claimed as(
    insert into public.factory_alert_emails as e(notification_id,member_id) select d.notification_id,d.member_id from due d join people using(member_id)
    on conflict(notification_id,member_id) do update set status='claimed',attempts=e.attempts+1,claimed_at=now(),error=null
    returning e.notification_id,e.member_id)
  select coalesce(jsonb_agg(row),'[]') into result from (
    select jsonb_build_object('memberId',c.member_id,'email',max(u.email),'language',coalesce(max(p.preferred_language),'en'),
      'items',jsonb_agg(jsonb_build_object('id',n.id,'title',case when o.id is null then n.title else public.factory_notification_text(n.title,o) end,
        'body',case when o.id is null then n.body else public.factory_notification_text(n.body,o) end,
        'href',case when n.order_id is not null then '/manufacturer/orders/'||n.order_id else coalesce(n.href,'/manufacturer') end) order by n.created_at desc)) row
    from claimed c join public.portal_notifications n on n.id=c.notification_id join auth.users u on u.id=c.member_id
    left join public.orders o on o.id=n.order_id left join public.profiles p on p.id=c.member_id group by c.member_id) rows;
  return result;
end $$;

create or replace function public.factory_alert_emails_complete(p_secret text,p_results jsonb) returns void
language plpgsql security definer set search_path=pg_catalog,public as $$
begin
  if not coalesce(public.admin_task_reminder_secret_ok(p_secret),false) then raise exception 'Alert access denied' using errcode='42501'; end if;
  update public.factory_alert_emails e set status=case when (r->>'sent')::boolean then 'sent' else 'failed' end,
    sent_at=case when (r->>'sent')::boolean then now() end,error=left(r->>'error',300)
  from jsonb_array_elements(p_results) r where e.member_id=(r->>'memberId')::uuid and e.status='claimed' and r->'ids' ? e.notification_id::text;
end $$;

create or replace function public.factory_alert_emails_dispatch() returns bigint
language plpgsql security definer set search_path=pg_catalog,public as $$
declare endpoint text; secret text; request_id bigint;
begin
  if not exists(select 1 from public.factory_alert_emails_due()) then return null; end if;
  select replace(value#>>'{}','/task-reminders','/factory-alerts') into endpoint from public.platform_settings where key='task_reminders_endpoint';
  if endpoint is null or endpoint not like '%/factory-alerts' or to_regclass('vault.decrypted_secrets') is null then return null; end if;
  execute 'select decrypted_secret from vault.decrypted_secrets where name=$1 limit 1' into secret using 'task_reminders_secret';
  if secret is null then return null; end if;
  execute 'select net.http_post(url:=$1,headers:=$2,body:=$3,timeout_milliseconds:=15000)' into request_id
    using endpoint,jsonb_build_object('Content-Type','application/json','x-reminder-secret',secret),'{}'::jsonb;
  return request_id;
end $$;

revoke all on function public.uuid_or_null(text),public.sample_review(uuid),public.sample_review_save(uuid,jsonb,jsonb),public.sample_review_send(uuid,boolean),public.sample_review_reply(uuid,uuid,boolean,text),
  public.sample_photo_allowed(text,text),public.order_progress_photo_list(uuid),public.order_progress_photo_add(uuid,text[],text),public.order_progress_photo_remove(uuid),public.progress_photo_allowed(text,text),
  public.factory_alert_emails_due(),public.factory_alert_emails_claim(text),public.factory_alert_emails_complete(text,jsonb),public.factory_alert_emails_dispatch() from public,anon,authenticated;
grant execute on function public.sample_review(uuid),public.sample_review_save(uuid,jsonb,jsonb),public.sample_review_send(uuid,boolean),public.sample_review_reply(uuid,uuid,boolean,text),
  public.sample_photo_allowed(text,text),public.order_progress_photo_list(uuid),public.order_progress_photo_add(uuid,text[],text),public.order_progress_photo_remove(uuid),public.progress_photo_allowed(text,text) to authenticated;
grant execute on function public.factory_alert_emails_claim(text),public.factory_alert_emails_complete(text,jsonb) to service_role;

do $cron$
begin
  if to_regprocedure('cron.schedule(text,text,text)') is not null then
    perform cron.schedule('ceriga-factory-alert-emails','*/5 * * * *','select public.factory_alert_emails_dispatch();');
  end if;
end $cron$;

notify pgrst,'reload schema';
commit;
