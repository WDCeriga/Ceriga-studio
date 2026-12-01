begin;
-- A cloud profile envelope is transport metadata, not part of the factory profile.
-- Strip independently persisted media before applying the existing core-profile size limit.
do $patch$declare d text;begin
 select pg_get_functiondef('public.team_impl_save_manufacturer_profile(jsonb,boolean)'::regprocedure)into d;
 if position('factoryProfile'in d)=0 then
 d:=replace(d,
 $old$if jsonb_typeof(p_profile)is distinct from 'object'or octet_length(p_profile::text)>500000 then raise exception 'Invalid factory profile';end if;$old$,
 $new$if jsonb_typeof(p_profile)is distinct from 'object'then raise exception 'Invalid factory profile';end if;
 p_profile:=p_profile-array['factoryProfile','portfolio','verification','pricing','status','commission_plan_id','userId'];
 if octet_length(p_profile::text)>500000 then raise exception 'Invalid factory profile';end if;$new$);
 if position('factoryProfile'in d)=0 then raise exception 'Profile save function did not match the expected version';end if;
 execute d;
 end if;
end$patch$;
-- Remove only the recursive envelope. Preserve actual profile fields and separate media records.
update public.manufacturer_profiles set profile_details=profile_details-'factoryProfile'where profile_details?'factoryProfile';
notify pgrst,'reload schema';
commit;
