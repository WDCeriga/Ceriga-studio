import {getSupabase} from './supabaseClient';
import type {Currency} from './currency';
/** A quote sent without naming a courier stores this wording; it is not worth showing. */
export const namedCarrier=(provider?:string)=>provider&&provider!=='Not specified'?provider:'';
export type ShippingTerms={priceCents:number;currency:Currency;provider:string;method:string;origin:string;destination:string;transitDays?:number;weightKg?:number;lengthCm?:number;widthCm?:number;heightCm?:number;cartons?:number;insurance?:string;services?:string;tradeTerms?:string;validUntil?:string};
export type Forwarder={id:string;company_name:string;contact_details:string;countries:string;routes:string;methods:string;typical_delivery:string;terms:string;active:boolean};
export type FreightQuote={id:string;option_id:string;source:string;forwarder_id:string|null;terms:ShippingTerms;created_at:string};
export type FreightContext={operational?:Omit<ShippingTerms,'priceCents'|'currency'>;approved:(ShippingTerms&{manufacturingCents:number;serviceFeeCents:number;taxCents:number;dutiesCents:number;otherCents:number;roundingCents:number;totalCents:number})|null;events:{id:string;status:string;details:Record<string,string>;created_at:string}[];canManage:boolean;paid:boolean;releaseAuthorized?:boolean;qcApproved:boolean;manufacturerQuotes:{id:string;label:string;shipping?:ShippingTerms;currency:Currency}[]|null;quotes:FreightQuote[];selections:{option_id:string;quote_id:string}[];amendments:unknown[]};
export async function freightRpc<T>(name:string,args:Record<string,unknown>):Promise<T>{const{data,error}=await getSupabase().rpc(name,args);if(error)throw new Error(error.message);if(data==null)throw new Error('The database did not confirm this action.');return data as T;}
export const loadFreight=(id:string)=>freightRpc<FreightContext>('freight_context',{p_order:id});
export async function loadForwarders():Promise<Forwarder[]>{const{data,error}=await getSupabase().from('freight_forwarders').select('*').order('company_name');if(error)throw new Error(error.message);return data||[];}
