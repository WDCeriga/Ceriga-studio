import assert from'node:assert/strict';
import{build}from'esbuild';
import{createServer}from'node:http';
import{mkdtemp,rm}from'node:fs/promises';
import{tmpdir}from'node:os';
import path from'node:path';
const state={finishes:[],spawns:0};globalThis.__uploadBillingTest=state;
await build({entryPoints:['scripts/collar/custom-asset-plugin.ts'],outfile:'node_modules/.cache/upload-lifecycle-test.mjs',bundle:true,format:'esm',platform:'node',alias:{vite:'./server/tools/vite-shim.ts'},plugins:[{name:'synthetic-runtime',setup(b){
 b.onResolve({filter:/^\.\/tools-billing$/},()=>({path:'billing',namespace:'fixture'}));
 b.onResolve({filter:/^node:child_process$/},()=>({path:'child',namespace:'fixture'}));
 b.onLoad({filter:/.*/,namespace:'fixture'},({path:p})=>({contents:p==='billing'?`
 export async function toolsOwner(req){if(!req.headers.authorization)throw Error('Sign in');return req.headers.authorization;}
 export async function toolsBilling(req,env,action,owner){let done=false;return{env,userId:owner,async finish(success,terminal=true){if(!done){done=true;globalThis.__uploadBillingTest.finishes.push({success,terminal,owner,action});}}};}
 `:`
 import{EventEmitter}from'node:events';import{PassThrough}from'node:stream';import{readFileSync}from'node:fs';
 export function execFile(){}
 export function spawn(bin,args){globalThis.__uploadBillingTest.spawns++;const child=new EventEmitter();child.stdout=new PassThrough();child.stderr=new PassThrough();child.exitCode=null;child.kill=()=>{};
 const options=JSON.parse(readFileSync(args.at(-1),'utf8'));
 setImmediate(()=>{child.stdout.end(JSON.stringify({type:'result',asset:{isolationPending:!options.resumeIsolation,id:'synthetic-part'}})+'\\n');child.exitCode=0;child.emit('close',0);});return child;}
 `}));
}}]});
const{customAssetPlugin}=await import('../node_modules/.cache/upload-lifecycle-test.mjs?'+Date.now());
const root=await mkdtemp(path.join(tmpdir(),'ceriga-upload-billing-test-'));let handler;
customAssetPlugin().configureServer({config:{root,mode:'test'},middlewares:{use(fn){handler=fn;}}});
const server=createServer((req,res)=>{void handler(req,res,()=>res.end()).catch(e=>{res.statusCode=500;res.end(e.message);});});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const url=`http://127.0.0.1:${server.address().port}/api/custom-assets`;
const customerRoot=crypto.randomUUID();
const payload={requestId:crypto.randomUUID(),image:'AA==',garmentType:'hoodie',category:'sleeve',contextCategory:'sleeve',source:'photo',view:'front'};
async function request(owner,body,method='POST',root=customerRoot){const r=await fetch(url,{method,headers:{Authorization:owner,'Content-Type':'application/json','X-Ceriga-Customer-Request-Id':root},body:JSON.stringify(body)});return(await r.text()).trim().split('\n').map(l=>JSON.parse(l));}
try{
 const first=await request('owner-a',payload),isolation=first.find(m=>m.type==='isolation');assert.ok(isolation?.isolationToken);assert.deepEqual(state.finishes,[{success:true,terminal:false,owner:'owner-a',action:'custom_part'}]);
 for(const method of['POST','DELETE']){const denied=await request('owner-b',{...payload,isolationToken:isolation.isolationToken,confirmIsolation:true},method);assert.equal(denied[0].type,'error');}
 const wrongRoot=await request('owner-a',{...payload,isolationToken:isolation.isolationToken,confirmIsolation:true},'POST',crypto.randomUUID());assert.equal(wrongRoot[0].type,'error');
 assert.equal(state.spawns,1,'another account must not reach Python or remove the isolation');
 const resumed=await request('owner-a',{...payload,isolationToken:isolation.isolationToken,confirmIsolation:true});assert.equal(resumed.at(-1).type,'result');assert.equal(state.spawns,2);assert.equal(state.finishes.at(-1).success,true);
 console.log('PASS upload lifecycle: isolation keeps the approved request open, confirmation settles before result, other accounts cannot resume or delete saved work. No provider calls.');
}finally{server.closeAllConnections();await new Promise(r=>server.close(r));assert.equal(path.dirname(root),path.resolve(tmpdir()));assert.ok(path.basename(root).startsWith('ceriga-upload-billing-test-'));await rm(root,{recursive:true,force:true});delete globalThis.__uploadBillingTest;}
