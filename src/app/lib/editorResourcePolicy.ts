/** Selected garment parts always load. Avoid speculative whole-catalogue downloads on tablets/low-memory laptops. */
export function allowSpeculativeArtworkLoads(){
 if(typeof window==='undefined'||document.visibilityState==='hidden')return false;
 const device=navigator as Navigator&{deviceMemory?:number;connection?:{saveData?:boolean}};
 return !matchMedia('(pointer:coarse)').matches&&!device.connection?.saveData&&!(device.deviceMemory&&device.deviceMemory<=4);
}
