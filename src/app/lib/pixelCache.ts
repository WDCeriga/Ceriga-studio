/** Byte-bounded LRU for decoded pixels. In-flight values are shared; failed/oversized results are not retained. */
export class PixelCache<T>{
 private entries=new Map<string,{promise:Promise<T>;bytes:number}>();private retained=0;
 constructor(private limitBytes:number,private limitEntries:number,private bytes:(value:T)=>number){}
 get retainedBytes(){return this.retained;}get size(){return this.entries.size;}
 get(key:string,load:()=>Promise<T>):Promise<T>{
  const existing=this.entries.get(key);if(existing){this.entries.delete(key);this.entries.set(key,existing);return existing.promise;}
  const entry={promise:Promise.resolve().then(load),bytes:0};this.entries.set(key,entry);this.trim();
  void entry.promise.then(value=>{if(this.entries.get(key)!==entry)return;entry.bytes=Math.max(0,this.bytes(value));this.retained+=entry.bytes;if(entry.bytes>this.limitBytes){this.remove(key);return;}this.trim();},()=>{if(this.entries.get(key)===entry)this.remove(key);});
  return entry.promise;
 }
 private remove(key:string){const entry=this.entries.get(key);if(entry){this.retained-=entry.bytes;this.entries.delete(key);}}
 private trim(){while(this.entries.size>this.limitEntries||this.retained>this.limitBytes)this.remove(this.entries.keys().next().value!);}
}
/** Pixel buffers can share storage (unfiltered output is the original); count each allocation once. */
export function pixelBytes(...arrays:Uint8ClampedArray[]){return [...new Set(arrays.map(a=>a.buffer))].reduce((sum,buffer)=>sum+buffer.byteLength,0);}
