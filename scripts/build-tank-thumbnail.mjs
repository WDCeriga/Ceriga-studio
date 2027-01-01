import fs from 'node:fs';
import path from 'node:path';
import {build} from 'esbuild';
import {neckDrawingsFromDisk} from './support/neckDrawings.mjs';
// The catalogue's tank top picture is drawn from the tank's neckline artwork (about 9 MB of SVG source).
// Importing that artwork from the product list put it in every page's startup download, so the picture is
// saved here as a file instead. Re-run after changing the tank artwork: node scripts/build-tank-thumbnail.mjs
// (scripts/test-tank-thumbnail.mjs fails while the saved file is out of date).
export const TANK_THUMBNAIL_FILE='src/assets/products/tank-top-thumbnail.svg';
const rawText={name:'raw-text',setup(b){
 b.onResolve({filter:/\?raw$/},a=>({path:path.resolve(a.resolveDir,a.path.slice(0,-4)),namespace:'raw-text'}));
 b.onLoad({filter:/.*/,namespace:'raw-text'},a=>({contents:fs.readFileSync(a.path,'utf8'),loader:'text'}));
}};
export async function renderTankThumbnail(){
 const out='node_modules/.cache/tank-thumbnail.mjs';
 await build({stdin:{contents:"export {tankThumbnail,loadTankNeckArtwork} from './src/app/data/tankTop';",resolveDir:process.cwd(),loader:'ts'},bundle:true,platform:'node',format:'esm',outfile:out,plugins:[rawText,neckDrawingsFromDisk],logLevel:'error'});
 const {tankThumbnail,loadTankNeckArtwork}=await import(new URL('../'+out+'?t='+Date.now(),import.meta.url));
 await loadTankNeckArtwork();
 return decodeURIComponent(tankThumbnail().replace(/^data:image\/svg\+xml,/,''));
}
if(import.meta.url===new URL('file:///'+path.resolve(process.argv[1]).replace(/\\/g,'/')).href){
 const svg=await renderTankThumbnail();
 fs.mkdirSync(path.dirname(TANK_THUMBNAIL_FILE),{recursive:true});fs.writeFileSync(TANK_THUMBNAIL_FILE,svg);
 console.log(TANK_THUMBNAIL_FILE,(svg.length/1024).toFixed(0)+' KB');
}
