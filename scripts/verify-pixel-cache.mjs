import assert from'node:assert/strict';import{build}from'esbuild';import{resolve}from'node:path';import{pathToFileURL}from'node:url';
const out=resolve('node_modules/.cache/pixel-cache-performance.mjs');await build({entryPoints:['src/app/lib/pixelCache.ts'],outfile:out,bundle:true,platform:'node',format:'esm',logLevel:'silent'});const{PixelCache,pixelBytes}=await import(pathToFileURL(out));
const cache=new PixelCache(1024,3,x=>pixelBytes(x));let loads=0;const make=(bytes)=>async()=>{loads++;return new Uint8ClampedArray(bytes)};
const first=cache.get('a',make(400));assert.strictEqual(first,cache.get('a',make(400)));await first;await Promise.resolve();assert.equal(loads,1);await cache.get('b',make(400));await cache.get('c',make(400));assert(cache.retainedBytes<=1024);await cache.get('oversized',make(2000));await Promise.resolve();assert(cache.retainedBytes<=1024);assert(cache.size>0,'an oversized export should not evict small preview buffers');
await assert.rejects(cache.get('failed',async()=>{throw Error('offline')}));await cache.get('failed',make(20));assert(cache.size<=3);
const shared=new Uint8ClampedArray(128);assert.equal(pixelBytes(shared,shared.subarray(8)),128);
// A late evicted promise must not corrupt accounting for its replacement.
let release;const pending=cache.get('pending',()=>new Promise(r=>release=r));await Promise.resolve();for(let i=0;i<5;i++)await cache.get('key'+i,make(50));release(new Uint8ClampedArray(4096));await pending;await Promise.resolve();assert(cache.retainedBytes<=1024);
console.log('PASS byte-bounded image caches: shared loads, eviction, oversized exports, failure recovery, shared-buffer accounting and late results.');
