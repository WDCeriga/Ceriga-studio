begin;
-- Match exact named production methods; generic stitching is not proof of flatlock equipment.
-- heavy is the builder fading ID for Heavy Vintage, never a GSM/weight requirement.
create or replace function public.matching_token(input text)
returns text language sql immutable set search_path = '' as $$
  select coalesce($aliases${"regular":"regularfit","slim":"slimfit","relaxed":"relaxedfit","oversizedfit":"oversized","boxy":"boxyfit","crew":"crewneck","crewneckline":"crewneck","vneck":"vneck","dropped":"dropshoulder","droppedshoulder":"dropshoulder","setin":"setinsleeves","raglan":"raglansleeve","short":"shortsleeve","long":"longsleeve","threequarter":"threequartersleeve","jersey":"singlejersey","fleece":"brushedfleece","twill":"canvastwill","dtg":"directtogarment","dtgdirecttogarment":"directtogarment","dtf":"directtofilm","dtfdirecttofilm":"directtofilm","screenprint":"screenprinting","screen":"screenprinting","puffprint":"puffprinting","embroidery":"standardflatembroidery","heat":"heattransfer","cutsew":"cutandsew","hoodsingle":"singlelayerhood","hooddouble":"doublelayerhood","fullzip":"fullzipfront","halfzip":"halfzipfront","heavy":"heavyvintagewash","heavyvintage":"heavyvintagewash","flatlock":"flatlockstitching"}$aliases$::jsonb->>token, token)
  from (select regexp_replace(replace(lower(normalize(coalesce(input,''), NFKD)), '&', 'and'), '[^a-z0-9]', '', 'g') token) keys;
$$;
revoke all on function public.matching_token(text)from public,anon,authenticated;
notify pgrst,'reload schema';
commit;
