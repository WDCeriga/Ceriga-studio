begin;
create or replace function public.manufacturer_mfa_ready()returns boolean language sql stable security definer set search_path=pg_catalog,public as $$
select coalesce(auth.jwt()->>'aal','aal1')='aal2' or not exists(select 1 from auth.mfa_factors where user_id=auth.uid() and status='verified')
$$;
revoke all on function public.manufacturer_mfa_ready()from public,anon,authenticated;
do $patch$declare d text;begin
select pg_get_functiondef('public.factory_has_permission(uuid,text)'::regprocedure)into d;
if position('manufacturer_mfa_ready' in d)=0 then
 if position('select public.factory_password_ready' in d)=0 then raise exception 'Unexpected factory permission definition';end if;
 d:=replace(d,'select public.factory_password_ready','select public.manufacturer_mfa_ready() and public.factory_password_ready');execute d;
end if;end$patch$;
create table if not exists public.manufacturer_account_deletion_requests(
 user_id uuid primary key references auth.users(id)on delete restrict,
 requested_at timestamptz not null default now(),status text not null default 'pending' check(status in('pending','cancelled','reviewed')),
 reviewed_by uuid references auth.users(id)on delete set null,reviewed_at timestamptz);
alter table public.manufacturer_account_deletion_requests enable row level security;
select public.apply_superadmin_access();
revoke all on function public.apply_superadmin_access()from public,anon,authenticated;
grant select on public.manufacturer_account_deletion_requests to authenticated;
drop policy if exists own_deletion_request on public.manufacturer_account_deletion_requests;
create policy own_deletion_request on public.manufacturer_account_deletion_requests for select to authenticated using(user_id=auth.uid() and public.manufacturer_mfa_ready());
-- Policies execute this helper under the caller, but it exposes only their own assurance status.
grant execute on function public.manufacturer_mfa_ready()to authenticated;
create or replace function public.manufacturer_account_deletion(p_action text default 'read')returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare actor uuid:=auth.uid();result public.manufacturer_account_deletion_requests;
begin
if actor is null or not public.manufacturer_mfa_ready() or not exists(select 1 from public.manufacturer_team_members where user_id=actor and removed_at is null)then raise exception 'Manufacturer authentication required' using errcode='42501';end if;
if p_action not in('read','request','cancel')then raise exception 'Invalid deletion action';end if;
perform pg_advisory_xact_lock(hashtextextended(actor::text,0));
select *into result from public.manufacturer_account_deletion_requests where user_id=actor;
if p_action='request' and(result.user_id is null or result.status='cancelled')then
insert into public.manufacturer_account_deletion_requests(user_id,status)values(actor,'pending')on conflict(user_id)do update set status='pending',requested_at=now(),reviewed_by=null,reviewed_at=null returning *into result;
perform public.notify_superadmin('system','Account deletion requested','A manufacturer team member requested deletion. Review account ownership and outstanding commitments before using the authorised account deletion workflow.','/superadmin/users/'||actor,null);
elsif p_action='cancel'and result.status='pending'then
update public.manufacturer_account_deletion_requests set status='cancelled'where user_id=actor returning *into result;
end if;
return case when result.user_id is null then jsonb_build_object('status','none')else jsonb_build_object('status',result.status,'requestedAt',result.requested_at)end;
end$$;
revoke all on function public.manufacturer_account_deletion(text)from public,anon;
grant execute on function public.manufacturer_account_deletion(text)to authenticated;
notify pgrst,'reload schema';
commit;
