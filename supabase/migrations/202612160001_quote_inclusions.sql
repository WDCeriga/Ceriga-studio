-- What a factory's price covers, stored with each submitted quotation and in its private draft.
begin;
alter table public.manufacturer_quote_terms add column if not exists includes text[] not null default '{}';
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'manufacturer_quote_terms_includes_known') then
    alter table public.manufacturer_quote_terms add constraint manufacturer_quote_terms_includes_known
      check (includes <@ array['fabric','trims','labels','packaging','decoration']::text[]);
  end if;
end $$;

-- The existing functions are extended in place, so their access checks stay exactly as they are.
do $patch$ declare d text; before text; begin
  select pg_get_functiondef('public.factory_quote_draft(uuid,text,jsonb,jsonb,integer)'::regprocedure) into d;
  if position('''includes''' in d) = 0 then
    before := d;
    d := replace(d, $q$'comments','validUntil')$q$, $q$'comments','validUntil','includes')$q$);
    if d = before then raise exception 'factory_quote_draft has changed; update this migration'; end if;
    execute d;
  end if;

  select pg_get_functiondef('public.factory_quote_workspace(uuid)'::regprocedure) into d;
  if position('''includes''' in d) = 0 then
    before := d;
    d := replace(d, $q$'notes',x.notes)$q$, $q$'notes',x.notes,'includes',to_jsonb(x.includes))$q$);
    if d = before then raise exception 'factory_quote_workspace has changed; update this migration'; end if;
    execute d;
  end if;

  select pg_get_functiondef('public.submit_factory_quote_workspace(uuid,jsonb,jsonb,boolean,jsonb)'::regprocedure) into d;
  if position('includes' in d) = 0 then
    before := d;
    d := replace(d, $q$ v:=(p_terms->>'validUntil')::date;$q$, $q$ if jsonb_typeof(coalesce(p_terms->'includes','[]'::jsonb))is distinct from 'array'
 or exists(select 1 from jsonb_array_elements(coalesce(p_terms->'includes','[]'::jsonb))i where jsonb_typeof(i)<>'string' or i#>>'{}' not in('fabric','trims','labels','packaging','decoration')) then raise exception 'Enter valid quotation terms';end if;
 v:=(p_terms->>'validUntil')::date;$q$);
    d := replace(d, $q$quoted_at,valid_until,notes,submitted_by)$q$, $q$quoted_at,valid_until,notes,submitted_by,includes)$q$);
    d := replace(d, $q$trim(coalesce(p_terms->>'notes','')),auth.uid());$q$, $q$trim(coalesce(p_terms->>'notes','')),auth.uid(),
 array(select distinct i from jsonb_array_elements_text(coalesce(p_terms->'includes','[]'::jsonb))i order by i));$q$);
    if (length(d) - length(replace(d, 'includes', ''))) / length('includes') < 4 then raise exception 'submit_factory_quote_workspace has changed; update this migration'; end if;
    execute d;
  end if;
end $patch$;
select public.apply_superadmin_access();
revoke all on function public.apply_superadmin_access()from public,anon,authenticated;
notify pgrst, 'reload schema';
commit;
