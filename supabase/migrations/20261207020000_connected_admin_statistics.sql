-- Read-only reporting. Period cohorts remain separate from the current operational snapshot.
begin;
create or replace function public.admin_statistics_connected(p_days integer default 30)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare report jsonb; dashboard jsonb; pending_requests bigint;
begin
 if auth.uid() is null or not coalesce(public.is_superadmin(),false) then
  raise exception 'Superadmin access required' using errcode='42501';
 end if;
 -- Reuse the validated reporting period, verified payment ledger and existing workflow classification.
 report:=public.admin_statistics_insights(p_days);
 dashboard:=public.portal_dashboard(true,30);
 select count(*) into pending_requests from public.order_communication_requests r
 where r.status in ('pending_review','customer_responded')
 and public.order_communication_factory_active(r.order_id,r.factory_id);
 return report || jsonb_build_object('operations',(dashboard->'counts')||jsonb_build_object('qcChangesRequired',(select count(*) from public.orders where kind='production' and status='processing' and qc_status='changes_required')),'pendingRequests',pending_requests);
end$$;
revoke all on function public.admin_statistics_connected(integer) from public,anon,authenticated;
grant execute on function public.admin_statistics_connected(integer) to authenticated;
notify pgrst,'reload schema';
commit;
