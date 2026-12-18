-- Super admin access for the customer-app tables added since the last access pass:
-- tech_pack_requests, brands, brand_items, ai_lessons, ai_traces, drops, shares, asset_projects,
-- tester_feedback, account_library and garment_renders.
-- apply_superadmin_access() adds the superadmin_full_access policy (select, insert, update, delete through
-- public.is_superadmin()) to every public table that lacks it, and keeps RLS on. Customer policies are unchanged,
-- so customers still see only their own rows (and shares stay readable only through get_share()).
select public.apply_superadmin_access();
