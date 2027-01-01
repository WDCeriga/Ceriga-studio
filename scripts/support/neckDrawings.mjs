/** Vite lists the neck drawings for the site. Tests that bundle without Vite read them from the same folder. */
export const neckDrawingsFromDisk={name:'neck-drawings',setup(b){
 b.onLoad({filter:/[\\/]neckDrawings\.ts$/},()=>({contents:"import fs from 'node:fs';export const readNeckDrawing=async name=>fs.readFileSync('src/assets/tshirt-necks/'+name+'.svg','utf8');",loader:'ts'}));
}};
