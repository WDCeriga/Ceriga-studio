-- Emails to customers about their orders: quote, payment, dates, photos, sample answers, messages and shipping.
-- Sent by the "customer-emails" Edge Function with the same Vault secret as the factory emails, a few minutes after the
-- Inbox message and only if it is still unread. "Email" in the customer's Settings turns them off.
-- Nothing from before this migration is emailed. Additive and repeatable.
begin;

create table if not exists public.brand_notification_emails(
  notification_id uuid primary key references public.brand_notifications(id) on delete cascade,
  status text not null default 'claimed' check(status in('claimed','sent','failed')),
  attempts integer not null default 1,
  claimed_at timestamptz not null default now(),
  sent_at timestamptz,
  error text
);
alter table public.brand_notification_emails enable row level security;
revoke all on public.brand_notification_emails from public,anon,authenticated;
insert into public.platform_settings(key,value) values('customer_order_emails',jsonb_build_object('since',now())) on conflict(key) do nothing;
-- Test accounts use made-up addresses at domains that belong to other people. Nothing is ever sent there.
insert into public.platform_settings(key,value) values('email_blocked_domains','["admin.com","user.com","team.com","test.com","hmail.com","example.com","example.org","example.net"]') on conflict(key) do nothing;

create or replace function public.email_can_receive(p_email text) returns boolean
language sql stable security definer set search_path=pg_catalog,public as $$
  select p_email ~ '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$' and lower(split_part(p_email,'@',2)) !~ '[.](test|invalid|example|localhost)$'
    and not coalesce((select value ? lower(split_part(p_email,'@',2)) from public.platform_settings where key='email_blocked_domains'),false)
$$;

/* Unread order messages the customer has not been emailed about. */
create or replace function public.customer_order_emails_due() returns table(notification_id uuid,user_id uuid)
language sql stable security definer set search_path=pg_catalog,public as $$
  select n.id,n.user_id
  from public.brand_notifications n
  join auth.users u on u.id=n.user_id and u.email_confirmed_at is not null and public.email_can_receive(u.email)
  left join public.profiles p on p.id=n.user_id
  left join public.brand_notification_emails e on e.notification_id=n.id
  where not n.read and n.category in('order','payment','shipping') and n.href like '/orders/%'
    -- A few minutes' wait: the customer may be on the site, and a factory can take back a slip.
    and n.created_at<now()-interval '3 minutes' and n.created_at>now()-interval '2 days'
    and n.created_at>=(select (value->>'since')::timestamptz from public.platform_settings where key='customer_order_emails')
    and coalesce(p.display_prefs#>>'{settings,notifyEmail}','true')<>'false'
    and (e.notification_id is null or (e.attempts<3 and (e.status='failed' or (e.status='claimed' and e.claimed_at<now()-interval '15 minutes'))))
    -- Small steps stay in the Inbox, and only the latest of the same message counts.
    and n.title<>'Your order moved forward'
    and not exists(select 1 from public.brand_notifications later where later.user_id=n.user_id and later.href=n.href and later.title=n.title and (later.created_at,later.id)>(n.created_at,n.id))
    and not (n.title='New photos of your order' and exists(select 1 from public.brand_notification_emails sent join public.brand_notifications s on s.id=sent.notification_id
      where s.user_id=n.user_id and s.href=n.href and s.title=n.title and sent.status='sent' and sent.sent_at>now()-interval '20 hours'))
$$;

/* One email per customer with everything new for them. */
create or replace function public.customer_order_emails_claim(p_secret text) returns jsonb
language plpgsql security definer set search_path=pg_catalog,public as $$
declare result jsonb;
begin
  if not coalesce(public.admin_task_reminder_secret_ok(p_secret),false) then raise exception 'Email access denied' using errcode='42501'; end if;
  perform pg_advisory_xact_lock(hashtext('customer_order_emails'));
  with due as materialized(select * from public.customer_order_emails_due()),
  people as(select distinct user_id from due order by user_id limit 40),
  claimed as(
    insert into public.brand_notification_emails as e(notification_id) select d.notification_id from due d join people using(user_id)
    on conflict(notification_id) do update set status='claimed',attempts=e.attempts+1,claimed_at=now(),error=null
    returning e.notification_id)
  select coalesce(jsonb_agg(row),'[]') into result from (
    select jsonb_build_object('userId',n.user_id,'email',max(u.email),'items',jsonb_agg(jsonb_build_object('id',n.id,'title',n.title,'body',n.body,'href',n.href) order by n.created_at desc)) row
    from claimed c join public.brand_notifications n on n.id=c.notification_id join auth.users u on u.id=n.user_id group by n.user_id) rows;
  return result;
end $$;

create or replace function public.customer_order_emails_complete(p_secret text,p_results jsonb) returns void
language plpgsql security definer set search_path=pg_catalog,public as $$
begin
  if not coalesce(public.admin_task_reminder_secret_ok(p_secret),false) then raise exception 'Email access denied' using errcode='42501'; end if;
  update public.brand_notification_emails e set status=case when (r->>'sent')::boolean then 'sent' else 'failed' end,
    sent_at=case when (r->>'sent')::boolean then now() end,error=left(r->>'error',300)
  from jsonb_array_elements(p_results) r where e.status='claimed' and r->'ids' ? e.notification_id::text;
end $$;

create or replace function public.customer_order_emails_dispatch() returns bigint
language plpgsql security definer set search_path=pg_catalog,public as $$
declare endpoint text; secret text; request_id bigint;
begin
  if not exists(select 1 from public.customer_order_emails_due()) then return null; end if;
  select replace(value#>>'{}','/task-reminders','/customer-emails') into endpoint from public.platform_settings where key='task_reminders_endpoint';
  if endpoint is null or endpoint not like '%/customer-emails' or to_regclass('vault.decrypted_secrets') is null then return null; end if;
  execute 'select decrypted_secret from vault.decrypted_secrets where name=$1 limit 1' into secret using 'task_reminders_secret';
  if secret is null then return null; end if;
  execute 'select net.http_post(url:=$1,headers:=$2,body:=$3,timeout_milliseconds:=15000)' into request_id
    using endpoint,jsonb_build_object('Content-Type','application/json','x-reminder-secret',secret),'{}'::jsonb;
  return request_id;
end $$;

-- Factory emails skip the same made-up addresses.
create or replace function public.factory_alert_emails_due() returns table(notification_id uuid,member_id uuid)
language sql stable security definer set search_path=pg_catalog,public as $$
  select n.id,m.user_id
  from public.portal_notifications n
  join public.manufacturer_team_members m on m.manufacturer_id=n.user_id and m.removed_at is null
  join auth.users u on u.id=m.user_id and u.email is not null and u.email_confirmed_at is not null and public.email_can_receive(u.email)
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

revoke all on function public.email_can_receive(text),public.customer_order_emails_due(),public.customer_order_emails_claim(text),public.customer_order_emails_complete(text,jsonb),
  public.customer_order_emails_dispatch(),public.factory_alert_emails_due() from public,anon,authenticated;
grant execute on function public.customer_order_emails_claim(text),public.customer_order_emails_complete(text,jsonb) to service_role;

do $cron$
begin
  if to_regprocedure('cron.schedule(text,text,text)') is not null then
    perform cron.schedule('ceriga-customer-order-emails','*/5 * * * *','select public.customer_order_emails_dispatch();');
  end if;
end $cron$;

notify pgrst,'reload schema';
commit;
