-- Superadmin Users → Create account.
-- The admin-invite-customer Edge Function creates (or re-invites) the Auth user with the service role and emails a
-- password-setup link. It then calls this function as the signed-in super admin to store the onboarding details
-- (name, brand, country) and record the invitation in the account's activity history.
-- The account stays "Unverified" in the directory until the customer opens the link and creates a password.

create or replace function public.admin_customer_invited(
  p_user uuid, p_name text, p_brand text default null, p_country text default null, p_resend boolean default false) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_name text := nullif(btrim(coalesce(p_name, '')), '');
  v_brand text := nullif(btrim(coalesce(p_brand, '')), '');
  v_country text := nullif(btrim(coalesce(p_country, '')), '');
  v_role text; v_email text;
begin
  perform public.admin_require_superadmin();
  if length(coalesce(v_name, '')) > 120 then raise exception 'Full name is too long'; end if;
  if length(coalesce(v_brand, '')) > 120 then raise exception 'Brand name is too long'; end if;
  if length(coalesce(v_country, '')) > 80 then raise exception 'Country is too long'; end if;
  select p.role, coalesce(p.email, u.email) into v_role, v_email
    from auth.users u join public.profiles p on p.id = u.id where u.id = p_user for update of p;
  if not found then raise exception 'Customer account not found'; end if;
  if v_role <> 'brand' then raise exception 'This email belongs to a manufacturer or team account'; end if;
  insert into public.customer_accounts(user_id) values (p_user) on conflict (user_id) do nothing;
  if v_name is not null then update public.profiles set full_name = v_name, updated_at = now() where id = p_user; end if;
  if v_brand is not null or v_country is not null then
    update public.customer_accounts set brand_name = coalesce(v_brand, brand_name), country = coalesce(v_country, country), updated_at = now()
      where user_id = p_user;
  end if;
  perform public.admin_account_log(p_user, case when p_resend then 'invite_resent' else 'invite_sent' end,
    jsonb_build_object('email', v_email));
  return public.admin_user_record(p_user);
end $$;

revoke all on function public.admin_customer_invited(uuid, text, text, text, boolean) from public, anon;
grant execute on function public.admin_customer_invited(uuid, text, text, text, boolean) to authenticated;

-- No new tables; keep the super admin access pass current.
select public.apply_superadmin_access();
