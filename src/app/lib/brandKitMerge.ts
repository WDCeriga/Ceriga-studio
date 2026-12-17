import {documentEqual} from './documentEquality';
import type {BrandKit} from './brandKit';
/** Cloud-only brands must load on a new device; unsent newer local edits must survive hydration. */
export function mergeBrandCopies<T extends {id:string;updatedAt:string}>(local:T[],remote:T[]):T[]{
 return [...remote.map(r=>{const l=local.find(b=>b.id===r.id);return l&&Date.parse(l.updatedAt)>=Date.parse(r.updatedAt)?l:r}),...local.filter(l=>!remote.some(r=>r.id===l.id))];
}

export function sameBrandContent(a:BrandKit,b:BrandKit){
 const content=(k:BrandKit)=>({name:k.name,profile:k.profile,items:[...k.items].sort((a,b)=>a.id.localeCompare(b.id)).map(i=>({id:i.id,kind:i.kind,role:i.role??null,name:i.name,assetId:i.assetId??null,data:i.data,version:i.version,sort:i.sort}))});
 return documentEqual(content(a),content(b));
}
