import {loadAiBilling,type AiBillingOverview} from './aiCredits';
import {formatPrice,loadBillingPlan,type BillingPlan} from './billing';

/** What the support assistant may say about plans and credits, taken from the same data as Credits & usage so the two never disagree. */
const ACTIONS:Record<string,string>={real_view:'Real view (a side)',artwork_image:'AI artwork image',custom_part:'Custom AI part',assistant:'Ceriga AI request',photo_mockup:'Garment from a photo (a view)',photo_regions:'Find garment parts',support_chat:'Support chat',techpack_analysis:'Tech pack upload',techpack_review:'Tech pack review',techpack_submit:'Tech pack check'};
const TITLE='## AI plans, credits and prices';
export const PRICING_UNKNOWN=TITLE+'\nCurrent prices could not be loaded. Do not state any plan or credit price; point to Settings, then Credits & usage.';

export function pricingKnowledge(plan:Pick<BillingPlan,'products'>,billing:Pick<AiBillingOverview,'mode'|'prices'>){
 const plans=plan.products.filter(p=>p.kind==='plan'),packs=plan.products.filter(p=>p.kind==='topup');
 return [TITLE,
  ...(billing.mode==='preview'?['- AI is free while we test it: nothing is charged yet. These are the prices once credits start.']:[]),
  ...plans.map(p=>`- ${p.name} plan: ${formatPrice(p.amountCents,p.currency)} a month, ${p.credits} credits a month${p.carryMonths?`, unused credits carry over ${p.carryMonths} month${p.carryMonths===1?'':'s'}`:', unused credits do not carry over'}.`),
  ...packs.map(p=>`- Credit pack: ${p.credits} credits for ${formatPrice(p.amountCents,p.currency)}, valid ${p.validMonths} months.`),
  '- Prices include VAT. Payment is handled securely by Stripe.',
  ...billing.prices.filter(p=>p.credits!==null).map(p=>`- ${ACTIONS[p.kind]??p.kind}: ${p.credits===0?'free':`${p.credits} credits`}.`),
 ].join('\n');
}

let cached:{at:number;text:string}|null=null;
export async function loadPricingKnowledge():Promise<string>{
 if(cached&&Date.now()-cached.at<10*60e3)return cached.text;
 let timer:ReturnType<typeof setTimeout>|undefined;
 try{
  const slow=new Promise<never>((_,reject)=>{timer=setTimeout(()=>reject(Error('timeout')),2500);});
  const [plan,billing]=await Promise.race([Promise.all([loadBillingPlan(),loadAiBilling()]),slow]);
  cached={at:Date.now(),text:pricingKnowledge(plan,billing)};return cached.text;
 }catch{return PRICING_UNKNOWN;}finally{clearTimeout(timer);}
}
