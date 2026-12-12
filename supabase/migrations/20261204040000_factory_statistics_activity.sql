-- Reuse the existing factory-scoped statistics query and verified-payment evidence.
begin;
do $patch$ declare d text;begin
 select pg_get_functiondef('public.factory_statistics_report(integer,text,text,uuid)'::regprocedure) into d;
 if position('''activity''' in d)=0 then
 if position($needle$'activeOrders',(select count(*)from active),$needle$ in d)=0 then raise exception 'Unexpected factory statistics definition';end if;
 d:=replace(d,$needle$'activeOrders',(select count(*)from active),$needle$,$replacement$'activeOrders',(select count(*)from active),'activity',jsonb_build_object('production',(select count(*)from active),'quality',(select count(*)from filtered where status='processing' and qc_status='pending_review'),'shipping',(select count(*)from filtered where status='shipping'),'quotations',(select count(*)from filtered where status in('submitted','awaiting_payment') and factory_status in('new','reviewing','clarifying')),'unverified',(select count(*)from filtered o where production_released_at is not null and status not in('cancelled','declined') and not exists(select 1 from paid_all p where p.id=o.id))),$replacement$);execute d;
 end if;
end$patch$;
notify pgrst,'reload schema';
commit;
