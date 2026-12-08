/** Keep tool replies valid JSON; slicing JSON can hide ids or make a successful edit unreadable. */
export function toolPayload(value:unknown,limit=28000):string{
 const full=JSON.stringify(value)??'null';if(full.length<=limit)return full;
 const compact=(item:unknown,depth:number,arrayLimit:number):unknown=>{
  if(typeof item==='string')return item.length>1200?item.slice(0,1200)+' … [abbreviated]':item;
  if(Array.isArray(item))return item.slice(0,arrayLimit).map(row=>compact(row,depth+1,arrayLimit));
  if(item&&typeof item==='object')return depth>10?'[nested data abbreviated]':Object.fromEntries(Object.entries(item).map(([key,row])=>[key,compact(row,depth+1,arrayLimit)]));
  return item;
 };
 for(const size of [40,20,8]){
  const result=JSON.stringify({...compact(value,0,size) as object,data_abbreviated:true,notice:'Large tool data was abbreviated. Read individual object controls for the specific item before editing; do not assume omitted items are absent.'});
  if(result.length<=limit)return result;
 }
 return JSON.stringify({ok:(value as {ok?:boolean})?.ok??false,data_abbreviated:true,notice:'This result is too large to include. Read the specific object controls or a summary before editing.'});
}
