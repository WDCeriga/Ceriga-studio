import {getSupabase} from './supabaseClient';
export type OrderFile = {id:string;purpose:'quotation'|'production';extension?:string;role?:string;position?:number;type?:string;view?:'front'|'back'|null};
export async function fetchFactoryOrderFile(orderId:string,factoryId:string,documentId:string){
 const result=await getSupabase().functions.invoke('factory-order-document',{body:{orderId,documentId,factoryId}});
 if(result.error||!(result.data instanceof Blob))throw Error('Could not retrieve the approved file.');
 const type=result.response?.headers.get('x-ceriga-file-type')??'application/octet-stream';
 return {blob:result.data,type};
}
export async function previewFactoryOrderFile(orderId:string,factoryId:string,documentId:string){
 const {blob,type}=await fetchFactoryOrderFile(orderId,factoryId,documentId);
 const bytes=new Uint8Array(await blob.slice(0,8).arrayBuffer());
 const valid=type==='application/pdf'?new TextDecoder().decode(bytes).startsWith('%PDF-'):type==='image/png'&&[137,80,78,71,13,10,26,10].every((v,i)=>bytes[i]===v);
 if(!valid)throw Error('This file cannot be previewed. Please download it instead.');
 return blob.slice(0,blob.size,type);
}
