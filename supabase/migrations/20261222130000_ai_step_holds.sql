-- Money set aside while one AI step runs. The highest real cost so far is $0.34; real costs still count in full toward the monthly limit.
update public.ai_credit_policies set max_cost_usd = 3
where action in ('assistant_step','photo_to_mockup','real_view','techpack_analysis','techpack_review','techpack_submit','custom_part') and max_cost_usd > 3;
