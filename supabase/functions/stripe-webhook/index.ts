import {createClient} from 'npm:@supabase/supabase-js@2';
import {StripeError,stripeKey,stripeRequest,verifyStripeSignature} from '../_shared/stripe.ts';

/**
 * Stripe webhook. Called by Stripe only: every event must carry a valid Stripe-Signature (STRIPE_WEBHOOK_SECRET).
 * Events handled:
 *  checkout.session.completed / async_payment_succeeded  paid top-up -> credits (12 months)
 *  invoice.paid                                          plan payment -> that month's plan credits
 *  customer.subscription.created / updated / deleted     plan status shown to the customer
 * Each event is applied once; credit grants are also unique per Stripe reference, so retries never add twice.
 */
const env=(name:string)=>Deno.env.get(name);
const json=(value:unknown,status=200)=>new Response(JSON.stringify(value),{status,headers:{'Content-Type':'application/json'}});
type Obj=Record<string,any>;
const iso=(seconds:unknown)=>typeof seconds==='number'?new Date(seconds*1000).toISOString():null;
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ref=(id:unknown)=>typeof id==='string'&&/^[A-Za-z0-9_]{3,90}$/.test(id)?id:null;

Deno.serve(async request=>{
 if(request.method!=='POST')return json({error:'Use POST.'},405);
 const payload=await request.text();
 const secret=env('STRIPE_WEBHOOK_SECRET')?.trim()??'';
 if(!secret||!await verifyStripeSignature(payload,request.headers.get('Stripe-Signature'),secret))return json({error:'Invalid signature.'},400);
 let event:Obj;try{event=JSON.parse(payload);}catch{return json({error:'Invalid payload.'},400);}
 if(typeof event?.id!=='string'||!/^evt_[A-Za-z0-9]+$/.test(event.id)||typeof event.type!=='string')return json({error:'Invalid event.'},400);
 const db=createClient(env('SUPABASE_URL')!,env('SUPABASE_SERVICE_ROLE_KEY')!);
 const rpc=async(name:string,args:Obj)=>{const r=await db.rpc(name,args);if(r.error)throw new Error(r.error.message);return r.data;};
 try{
  const key=stripeKey(env);
  if(Boolean(event.livemode)!==key.includes('_live_'))return json({received:true,ignored:'mode mismatch'});
  if(!await rpc('billing_begin_event',{p_id:event.id,p_type:event.type,p_livemode:Boolean(event.livemode)}))return json({received:true,duplicate:true});
  const object:Obj=event.data?.object??{};let outcome='ignored';

  if((event.type==='checkout.session.completed'||event.type==='checkout.session.async_payment_succeeded')&&object.mode==='payment'){
   const owner=object.metadata?.owner_id,product=object.metadata?.product;
   if(object.payment_status!=='paid')outcome='awaiting payment';
   else if(!uuid.test(owner??'')||typeof product!=='string'||!ref(object.id))outcome='missing metadata';
   else{await rpc('billing_grant_credits',{p_user:owner,p_product:product,p_source:'topup:'+object.id,p_period_end:null});outcome='top-up credited';}
  }
  else if(event.type==='invoice.paid'){
   const subscriptionId=ref(object.subscription??object.parent?.subscription_details?.subscription);
   if(!subscriptionId||!ref(object.id))outcome='not a plan invoice';
   else{
    const sub=await stripeRequest<Obj>(key,'GET','subscriptions/'+subscriptionId);
    const owner=sub.metadata?.owner_id,product=sub.metadata?.product;
    const periodEnd=iso(sub.current_period_end??sub.items?.data?.[0]?.current_period_end);
    if(!uuid.test(owner??'')||typeof product!=='string')outcome='missing metadata';
    else{
     await rpc('billing_upsert_subscription',{p_user:owner,p_subscription:subscriptionId,p_product:product,p_status:sub.status,p_period_end:periodEnd,p_cancel:Boolean(sub.cancel_at_period_end),p_livemode:Boolean(event.livemode),p_event_created:iso(event.created)});
     await rpc('billing_grant_credits',{p_user:owner,p_product:product,p_source:`subscription:${subscriptionId}:${object.id}`,p_period_end:periodEnd});
     outcome='plan credited';
    }
   }
  }
  else if(event.type.startsWith('customer.subscription.')){
   const owner=object.metadata?.owner_id,product=object.metadata?.product,id=ref(object.id);
   if(!id||!uuid.test(owner??'')||typeof product!=='string')outcome='missing metadata';
   else{
    const status=event.type==='customer.subscription.deleted'?'canceled':String(object.status);
    await rpc('billing_upsert_subscription',{p_user:owner,p_subscription:id,p_product:product,p_status:status,p_period_end:iso(object.current_period_end??object.items?.data?.[0]?.current_period_end),p_cancel:Boolean(object.cancel_at_period_end),p_livemode:Boolean(event.livemode),p_event_created:iso(event.created)});
    outcome='plan '+status;
   }
  }
  await rpc('billing_finish_event',{p_id:event.id,p_outcome:outcome});
  return json({received:true,outcome});
 }catch(error){
  // Not marked processed: Stripe retries, and the grant references keep the retry from adding credits twice.
  return json({error:error instanceof StripeError?error.message:'The event could not be applied.'},500);
 }
});
