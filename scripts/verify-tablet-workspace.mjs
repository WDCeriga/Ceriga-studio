import assert from 'node:assert/strict';
import{build}from'esbuild';import{pathToFileURL}from'node:url';import{resolve}from'node:path';
const outfile=resolve('node_modules/.cache/tablet-workspace-check.mjs');
await build({entryPoints:['src/app/components/builder/shell/TabletWorkspace.tsx'],outfile,bundle:true,platform:'node',format:'esm',external:['react','lucide-react'],jsx:'automatic',logLevel:'silent'});
const {tabletDrawerHeights}=await import(pathToFileURL(outfile));
for(const height of [320,390,480,600,768,1024,1133,1180,1366]){
 const snaps=tabletDrawerHeights(height);
 assert.equal(snaps.peek,56);assert(snaps.half>=56&&snaps.half<=snaps.full);
 assert(snaps.full<=height-124-100,'Preview remains usable with browser chrome or keyboard');
 if(height>=390)assert(height-124-snaps.full>=160,'At least 160px of garment preview remains');
}
console.log('PASS tablet drawers preserve canvas space at nine viewport heights.');

const deviceFile=resolve('node_modules/.cache/tablet-device-check.mjs');
await build({entryPoints:['src/app/components/builder/shell/builderDevice.ts'],outfile:deviceFile,bundle:true,platform:'node',format:'esm',external:['react'],logLevel:'silent'});
const {detectBuilderDevice}=await import(pathToFileURL(deviceFile));
globalThis.window={};globalThis.localStorage={getItem:()=>null};
const checkDevice=(width,height,screenWidth,screenHeight,agent,touches,coarse,expected)=>{
 globalThis.innerWidth=width;globalThis.innerHeight=height;globalThis.screen={width:screenWidth,height:screenHeight};
 Object.defineProperty(globalThis,'navigator',{configurable:true,value:{userAgent:agent,maxTouchPoints:touches}});
 globalThis.matchMedia=()=>({matches:coarse});
 assert.equal(detectBuilderDevice(),expected);
};
checkDevice(744,1133,744,1133,'Macintosh',5,false,'tablet');
checkDevice(560,900,744,1133,'Macintosh',5,true,'tablet');
checkDevice(744,500,744,1133,'Macintosh',5,true,'tablet');
checkDevice(390,844,390,844,'iPhone',5,true,'phone');
checkDevice(1024,768,1920,1080,'Windows',10,false,'desktop');
console.log('PASS iPad desktop mode, split view and keyboard remain tablet; phones and mouse-first laptops retain their modes.');
