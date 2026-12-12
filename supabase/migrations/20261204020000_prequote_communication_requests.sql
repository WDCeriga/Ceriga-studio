begin;
do $patch$declare d text;begin
 d:=pg_get_functiondef('public.order_communication_action(uuid,text,text,uuid,integer,text,text,jsonb,jsonb,boolean)'::regprocedure);
 if position('Use a formal change proposal for an existing quotation'in d)=0 then
 if position($old$  if p_proposal is not null and p_proposal-'impact'<>'{}'::jsonb then
    if coalesce(p_proposal->>'field','') not in ('quantity','material','colour','price','lead_time','construction','shipping')
       or coalesce(length(btrim(p_proposal->>'current')),0) not between 1 and 500
       or coalesce(length(btrim(p_proposal->>'proposed')),0) not between 1 and 500
       or btrim(p_proposal->>'current')=btrim(p_proposal->>'proposed') then
      raise exception 'Enter the affected term, current value and a different proposed value';
    end if;
    new_proposal:=jsonb_build_object('field',p_proposal->>'field','current',btrim(p_proposal->>'current'),'proposed',btrim(p_proposal->>'proposed'));
  end if;
$old$ in d)=0 then raise exception 'Communication proposal validation could not be located';end if;
 d:=replace(d,$old$  if p_proposal is not null and p_proposal-'impact'<>'{}'::jsonb then
    if coalesce(p_proposal->>'field','') not in ('quantity','material','colour','price','lead_time','construction','shipping')
       or coalesce(length(btrim(p_proposal->>'current')),0) not between 1 and 500
       or coalesce(length(btrim(p_proposal->>'proposed')),0) not between 1 and 500
       or btrim(p_proposal->>'current')=btrim(p_proposal->>'proposed') then
      raise exception 'Enter the affected term, current value and a different proposed value';
    end if;
    new_proposal:=jsonb_build_object('field',p_proposal->>'field','current',btrim(p_proposal->>'current'),'proposed',btrim(p_proposal->>'proposed'));
  end if;
$old$,$new$  if p_proposal->>'kind'='request' then
    if coalesce(p_proposal->>'field','') not in ('quantity','material','colour','price','lead_time','construction','shipping') then raise exception 'Choose the affected term';end if;
    if not ((p_scope='manufacturer' and p_action in('draft','submit') and o.quoted_at is null and o.offer_issued_at is null and o.payment_verified_at is null and o.production_released_at is null)
      or (p_scope='admin' and p_action='approve' and r.proposal->>'kind'='request')) then raise exception 'Use a formal change proposal for an existing quotation';end if;
    new_proposal:=jsonb_build_object('field',p_proposal->>'field','kind','request');
  else
  if p_proposal is not null and p_proposal-'impact'<>'{}'::jsonb then
    if coalesce(p_proposal->>'field','') not in ('quantity','material','colour','price','lead_time','construction','shipping')
       or coalesce(length(btrim(p_proposal->>'current')),0) not between 1 and 500
       or coalesce(length(btrim(p_proposal->>'proposed')),0) not between 1 and 500
       or btrim(p_proposal->>'current')=btrim(p_proposal->>'proposed') then
      raise exception 'Enter the affected term, current value and a different proposed value';
    end if;
    new_proposal:=jsonb_build_object('field',p_proposal->>'field','current',btrim(p_proposal->>'current'),'proposed',btrim(p_proposal->>'proposed'));
  end if;
  end if;
$new$);execute d;end if;
end$patch$;
notify pgrst,'reload schema';
commit;
