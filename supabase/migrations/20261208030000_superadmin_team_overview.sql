-- Team & roles redesign: owners row and per-member recent activity.
-- No new tables. Owners are the allowlisted super admin accounts (super admins only);
-- activity reads the existing worker audit log (anyone allowed to view workers).

create or replace function public.platform_team_owners()
returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public as $$
begin
  if not public.is_superadmin() then raise exception 'Super admin access required'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
        'user_id',u.id,
        'name',coalesce(nullif(btrim(p.full_name),''),split_part(u.email,'@',1)),
        'email',u.email,
        'last_active_at',to_jsonb(u)->>'last_sign_in_at',
        'is_you',u.id=auth.uid())
      order by (u.id=auth.uid()) desc,lower(u.email))
    from auth.users u
    join public.superadmin_emails s on lower(s.email)=lower(u.email)
    left join public.profiles p on p.id=u.id),'[]'::jsonb);
end$$;
revoke all on function public.platform_team_owners() from public,anon;
grant execute on function public.platform_team_owners() to authenticated;

create or replace function public.platform_worker_activity(p_user uuid)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public as $$
begin
  if not public.platform_worker_can('workers.view') then raise exception 'Worker management access denied'; end if;
  if p_user is null or not exists(select 1 from public.platform_workers where user_id=p_user) then raise exception 'Worker not found'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('action',x.action,'created_at',x.created_at,'actor_name',x.actor_name,'role_name',x.role_name) order by x.created_at desc)
    from (
      select a.action,a.created_at,
        coalesce(nullif(btrim(p.full_name),''),nullif(split_part(p.email,'@',1),''),'Ceriga') actor_name,
        r.name role_name
      from public.platform_worker_audit a
      left join public.profiles p on p.id=a.actor_id
      left join public.platform_worker_roles r on r.id=case when coalesce(a.details->>'role_id','')~'^[0-9a-fA-F-]{36}$' then (a.details->>'role_id')::uuid end
      where (a.subject_id=p_user and a.action in('change_role','suspend','reactivate','rename'))
         or (a.actor_id=p_user and a.action='accept_invitation')
      order by a.created_at desc
      limit 15) x),'[]'::jsonb);
end$$;
revoke all on function public.platform_worker_activity(uuid) from public,anon;
grant execute on function public.platform_worker_activity(uuid) to authenticated;
