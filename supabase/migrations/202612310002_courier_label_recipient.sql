begin;

-- Factories write the courier label, so the recipient's name and phone join the
-- address once the quality check is approved. Email and notes stay with Ceriga.
do $migration$
declare
  definition text := pg_get_functiondef('public.account_order_projection(public.orders)'::regprocedure);
  original text := $original$array['firstName','lastName','email','phone','instructions']$original$;
  replacement text := $replacement$array['email','instructions']$replacement$;
begin
  if strpos(definition,replacement)>0 then return; end if;
  if strpos(definition,original)=0 then raise exception 'Unexpected order projection definition'; end if;
  execute replace(definition,original,replacement);
end
$migration$;

commit;
