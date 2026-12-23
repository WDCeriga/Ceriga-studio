/**
 * Minimal Stripe client for edge functions (no SDK): form-encoded REST calls and webhook signature checks.
 * Secrets: STRIPE_SECRET_KEY (sk_test_... until STRIPE_LIVE_ENABLED=1) and STRIPE_WEBHOOK_SECRET (whsec_...).
 */
export class StripeError extends Error{constructor(message:string,public status=502){super(message);}}

export function stripeKey(env:(name:string)=>string|undefined){
 const key=env('STRIPE_SECRET_KEY')?.trim();
 if(!key)throw new StripeError('Payments are not set up yet.',503);
 if(key.startsWith('sk_live_')||key.startsWith('rk_live_')){if(env('STRIPE_LIVE_ENABLED')!=='1')throw new StripeError('Live payments are not switched on.',503);}
 else if(!key.startsWith('sk_test_')&&!key.startsWith('rk_test_'))throw new StripeError('Payments are not set up correctly.',503);
 return key;
}

/** Flattens nested values into Stripe's form encoding: a[b][0][c]=v. */
export function stripeForm(value:Record<string,unknown>,prefix='',out=new URLSearchParams()){
 for(const[key,item]of Object.entries(value)){
  if(item===undefined||item===null)continue;
  const name=prefix?`${prefix}[${key}]`:key;
  if(Array.isArray(item))item.forEach((entry,i)=>typeof entry==='object'&&entry!==null?stripeForm(entry as Record<string,unknown>,`${name}[${i}]`,out):out.append(`${name}[${i}]`,String(entry)));
  else if(typeof item==='object')stripeForm(item as Record<string,unknown>,name,out);
  else out.append(name,String(item));
 }
 return out;
}

export async function stripeRequest<T=Record<string,unknown>>(key:string,method:'GET'|'POST',path:string,body?:Record<string,unknown>,idempotencyKey?:string,fetchImpl:typeof fetch=fetch):Promise<T>{
 const headers:Record<string,string>={Authorization:`Bearer ${key}`,'Stripe-Version':'2024-06-20'};
 if(body)headers['Content-Type']='application/x-www-form-urlencoded';
 if(idempotencyKey)headers['Idempotency-Key']=idempotencyKey;
 const response=await fetchImpl('https://api.stripe.com/v1/'+path,{method,headers,body:body?stripeForm(body).toString():undefined});
 const data=await response.json().catch(()=>null) as (T&{error?:{message?:string}})|null;
 if(!response.ok||!data)throw new StripeError(data?.error?.message?'Stripe: '+data.error.message:'Stripe could not be reached. Please try again.',response.status>=500?502:400);
 return data;
}

const hex=(bytes:ArrayBuffer)=>[...new Uint8Array(bytes)].map(b=>b.toString(16).padStart(2,'0')).join('');
function equal(a:string,b:string){if(a.length!==b.length)return false;let d=0;for(let i=0;i<a.length;i++)d|=a.charCodeAt(i)^b.charCodeAt(i);return d===0;}

/** Verifies a Stripe-Signature header against the raw body. Rejects anything older than five minutes. */
export async function verifyStripeSignature(payload:string,header:string|null,secret:string,now=Date.now(),tolerance=300){
 if(!header||!secret)return false;
 const parts=header.split(',').map(p=>p.split('=') as [string,string]);
 const t=Number(parts.find(([k])=>k==='t')?.[1]);const signatures=parts.filter(([k])=>k==='v1').map(([,v])=>v);
 if(!Number.isFinite(t)||!signatures.length||Math.abs(now/1000-t)>tolerance)return false;
 const cryptoKey=await crypto.subtle.importKey('raw',new TextEncoder().encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 const expected=hex(await crypto.subtle.sign('HMAC',cryptoKey,new TextEncoder().encode(`${t}.${payload}`)));
 return signatures.some(s=>equal(s,expected));
}
