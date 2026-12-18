-- Provisional upload policies. Prices stay unset and existing charging settings are preserved.
-- Each processing stage is capped independently; isolation previews release customer credits.
insert into public.ai_credit_policies(action,daily_limit,max_cost_usd,chargeable) values
 ('custom_part',20,25,true),('photo_to_mockup',30,25,true)
on conflict(action) do nothing;
