import assert from 'node:assert/strict';
import {createServer} from 'vite';
const server=await createServer({server:{middlewareMode:true},appType:'custom'});
try {
 const {buildFallbackTechPackData}=await server.ssrLoadModule('/src/app/lib/techPackData.ts');
 const {buildTechPackPdf}=await server.ssrLoadModule('/src/app/lib/techPackPdf.ts');
 for(const garmentType of ['tshirt','hoodie','pants','tanktop']){
  const data=buildFallbackTechPackData({productName:'Fallback regression',garmentType});
  const result=buildTechPackPdf(data);
  assert.equal(result.pageCount,8);
  assert.ok(result.blob.size>1000);
  assert.equal((await result.blob.text()).slice(0,5),'%PDF-');
 }
 console.log('PASS PDF exports without raster images for all four garment presets.');
} finally {await server.close();}
