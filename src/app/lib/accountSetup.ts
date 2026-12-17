import {getSupabase,isSupabaseConfigured} from './supabaseClient';
export type AccountSetup={onboarding_completed_at:string|null;persona?:string|null;brand_name?:string};
const key=(id:string|null)=>'ceriga.onboarding:'+ (id??'guest');
export async function accountSetup(userId?:string|null):Promise<AccountSetup>{
 if(!isSupabaseConfigured)return {onboarding_completed_at:localStorage.getItem(key(userId??null))==='1'?'local':null};
 const client=getSupabase();const id=userId??(await client.auth.getSession()).data.session?.user.id;
 if(!id)throw Error('Sign in to load account setup.');
 const {data,error}=await client.from('user_account_settings').select('onboarding_completed_at,persona,brand_name').eq('user_id',id).maybeSingle();
 if(error)throw error;if(data?.onboarding_completed_at)return data;
 // A previously configured brand is evidence of completed setup for older accounts.
 const {data:brand,error:brandError}=await client.from('brands').select('name').eq('owner_id',id).is('archived_at',null).limit(1).maybeSingle();
 if(brandError)throw brandError;if(brand){await completeAccountSetup(id,data?.persona??null,brand.name);return{onboarding_completed_at:new Date().toISOString(),persona:data?.persona,brand_name:brand.name};}
 return data??{onboarding_completed_at:null};
}
export async function completeAccountSetup(userId:string|null,persona:string|null,brand:string){
 if(isSupabaseConfigured){if(!userId)throw Error('Sign in to save account setup.');const {error}=await getSupabase().from('user_account_settings').upsert({user_id:userId,onboarding_completed_at:new Date().toISOString(),persona,brand_name:brand.trim(),updated_at:new Date().toISOString()});if(error)throw error;}
 try{localStorage.setItem(key(userId),'1')}catch{/* The cloud acknowledgement remains authoritative. */}
}
