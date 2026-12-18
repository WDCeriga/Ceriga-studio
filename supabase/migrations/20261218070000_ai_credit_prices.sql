-- Customer credit prices per approved request (Ceriga pricing review, 17 December 2026; checked against
-- measured usage on 18 December 2026). One credit covers up to $0.025 of provider cost.
-- Charging stays OFF: quotes remain 0 credits until both the global and the account switch are enabled.
-- Internal provider steps (real_view, artwork_image, ...) stay unpriced: they never charge on their own.
update public.ai_credit_policies p set credits=v.credits from(values
 ('request:real_view',15),          -- one side; measured about $0.10 a side, review ceiling $0.375
 ('request:artwork_image',6),       -- one 1024 x 1024 image, about $0.13
 ('request:custom_part',14),        -- analysis, one image edit, tracing; about $0.25-$0.35
 ('request:assistant',8),           -- Ceriga AI request on GPT-6.2 Astra (about $0.19)
 ('request:photo_mockup',60),       -- per garment view (front, back): several reads, drawings, regions
 ('request:photo_regions',10),      -- find garment parts on one view
 ('request:support_chat',0),        -- free support models
 ('request:techpack_analysis',0),   -- tech packs lead to production orders: free, still capped daily
 ('request:techpack_review',0),
 ('request:techpack_submit',0)
)as v(action,credits) where p.action=v.action;
-- Every customer request must now have a price; a missing one would stop that action once charging starts.
do $$begin if exists(select 1 from public.ai_credit_policies where action like 'request:%' and credits is null)then raise exception 'A customer request has no credit price';end if;end$$;
notify pgrst,'reload schema';
