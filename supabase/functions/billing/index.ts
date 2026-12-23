import {createClient} from 'npm:@supabase/supabase-js@2';
import {StripeError,stripeKey,stripeRequest} from '../_shared/stripe.ts';

/**
 * Plans and credit top-ups through Stripe Checkout, and the Stripe customer portal for managing a plan.
 * Body: { action: 'checkout', product: '<billing_products.code>' } or { action: 'portal' }. Returns { url }.
 * Prices, credits and validity come from public.billing_products; the browser only names a product.
 * Secrets: STRIPE_SECRET_KEY (test key until STRIPE_LIVE_ENABLED=1); optional CERIGA_SITE_URL for return links.
 */
const cors={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization, x-client-info, apikey, content-type'};
const reply=(value:unknown,status=200)=>new Response(JSON.stringify(value),{status,headers:{...cors,'Content-Type':'application/json'}});
const env=(name:string)=>Deno.env.get(name);
/** Return links only ever point back at Ceriga. */
function siteUrl(request:Request){
 const origin=request.headers.get('Origin')??'';
 const allowed=/^https:\/\/([a-z0-9-]+\.)*ceriga\.co$/.test(origin)||/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
 return allowed?origin:(env('CERIGA_SITE_URL')||'https://testing.ceriga.co');
}

Deno.serve(async request=>{
 if(request.method==='OPTIONS')return new Response(null,{headers:cors});
 if(request.method!=='POST')return reply({error:'Use POST.'},405);
 try{
  const session=createClient(env('SUPABASE_URL')!,env('SUPABASE_ANON_KEY')!,{global:{headers:{Authorization:request.headers.get('Authorization')??''}}});
  const {data:identity,error:authError}=await session.auth.getUser();
  const user=identity?.user;
  if(authError||!user)return reply({error:'Sign in to buy credits.'},401);
  if(!user.email_confirmed_at)return reply({error:'Verify your email address before buying credits.'},403);
  const body=await request.json().catch(()=>null) as {action?:unknown;product?:unknown}|null;
  if(!body||(body.action!=='checkout'&&body.action!=='portal'))return reply({error:'Unknown action.'},400);
  const key=stripeKey(env);const live=key.includes('_live_');
  const db=createClient(env('SUPABASE_URL')!,env('SUPABASE_SERVICE_ROLE_KEY')!);
  const site=siteUrl(request);const back=site+'/settings/ai-usage';

  // One Stripe customer per account, created on first use.
  let customer=(await db.from('billing_customers').select('stripe_customer_id').eq('owner_id',user.id).maybeSingle()).data?.stripe_customer_id as string|undefined;
  if(!customer&&body.action==='portal')return reply({error:'You have no payments to manage yet.'},400);
  if(!customer){
   const created=await stripeRequest<{id:string}>(key,'POST','customers',{email:user.email,metadata:{owner_id:user.id}},'ceriga-customer-'+user.id);
   const saved=await db.rpc('billing_set_customer',{p_user:user.id,p_customer:created.id,p_livemode:live});
   if(saved.error)throw new StripeError('Your payment account could not be saved. Please try again.',503);
   customer=saved.data as string;
  }
  if(body.action==='portal'){
   const portal=await stripeRequest<{url:string}>(key,'POST','billing_portal/sessions',{customer,return_url:back});
   return reply({url:portal.url});
  }

  if(typeof body.product!=='string'||!/^[a-z0-9_]{2,40}$/.test(body.product))return reply({error:'Choose a plan or credit pack.'},400);
  const {data:product}=await db.from('billing_products').select('*').eq('code',body.product).eq('active',true).maybeSingle();
  if(!product)return reply({error:'That plan or credit pack is not available.'},400);
  if(product.kind==='plan'){
   const {data:current}=await db.from('billing_subscriptions').select('product_code').eq('owner_id',user.id).in('status',['active','trialing','past_due','incomplete']).limit(1);
   if(current?.length)return reply({error:'You already have a plan. Change it from Manage plan.',manage:true},409);
  }
  const plan=product.kind==='plan';
  const price_data={currency:product.currency,unit_amount:product.amount_cents,tax_behavior:'inclusive',
   product_data:{name:plan?`Ceriga ${product.name}`:`Ceriga AI credits: ${product.name}`,description:`${product.credits.toLocaleString('en-IE')} AI credits${plan?' every month':''}`},
   ...(plan?{recurring:{interval:'month'}}:{})};
  const metadata={owner_id:user.id,product:product.code};
  const checkout=await stripeRequest<{url:string}>(key,'POST','checkout/sessions',{
   mode:plan?'subscription':'payment',customer,client_reference_id:user.id,
   line_items:[{price_data,quantity:1}],metadata,
   ...(plan?{subscription_data:{metadata}}:{payment_intent_data:{metadata}}),
   allow_promotion_codes:true,
   success_url:back+'?checkout=success',cancel_url:back+'?checkout=cancelled'});
  return reply({url:checkout.url});
 }catch(error){
  return reply({error:error instanceof StripeError?error.message:'Payments are unavailable right now. Please try again.'},error instanceof StripeError?error.status:500);
 }
});
