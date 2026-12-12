import {amountToCents,isCurrency} from './currency';
/** Only restore the review view for complete saved offers, never while a user is typing. */
export function quoteDraftReady(payload:unknown,options:{id:string;quantity:number}[],today?:string):boolean{
 if(!payload||typeof payload!=='object'||!options.length)return false;
 const draft=payload as {currency?:unknown;validUntil?:string;rows?:{id:string;unitPrice:string;days:string}[];shipping?:Record<string,{priceCents?:string;currency?:string}>};
 if(!isCurrency(draft.currency)||!/^\d{4}-\d{2}-\d{2}$/.test(draft.validUntil??'')||(today&&draft.validUntil!<today)||!Array.isArray(draft.rows))return false;
 return options.every(option=>{const row=draft.rows!.find(row=>row&&row.id===option.id);const shipping=draft.shipping?.[option.id];const unit=amountToCents(row?.unitPrice??'');const delivery=amountToCents(shipping?.priceCents??'');const days=Number(row?.days);return option.quantity>0&&unit!=null&&unit>0&&delivery!=null&&delivery>=0&&shipping?.currency===draft.currency&&Number.isInteger(days)&&days>0;});
}
