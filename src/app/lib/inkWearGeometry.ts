/** Seeded broken-ink geometry shared by live SVG previews and pixel exports. */
export type InkPoint={x:number;y:number};
export type InkPatch={points:InkPoint[];opacity:number};
export type InkCrack={points:InkPoint[];width:number;opacity:number};
export function inkRandom(seed:number){let state=seed>>>0;return()=>{state=(Math.imul(state,1664525)+1013904223)>>>0;return state/4294967296}}
export function inkPatch(cx:number,cy:number,rx:number,ry:number,random:()=>number):InkPoint[]{return Array.from({length:18},(_,i)=>{const a=i/18*Math.PI*2,r=.65+random()*.55;return{x:cx+Math.cos(a)*rx*r,y:cy+Math.sin(a)*ry*r}})}
export function inkCracks(cx:number,cy:number,length:number,angle:number,random:()=>number,width=1):InkCrack[]{const points=[{x:cx,y:cy}];let direction=angle;for(let i=0;i<7;i++){direction+=(random()-.5)*1.1;const last=points.at(-1)!;points.push({x:last.x+Math.cos(direction)*length/7,y:last.y+Math.sin(direction)*length/7})}const branch=points[2+Math.floor(random()*3)],turn=angle+(random()>.5?1:-1)*(.6+random()*.7);return[{points,width,opacity:1},{points:[branch,{x:branch.x+Math.cos(turn)*length*.16,y:branch.y+Math.sin(turn)*length*.16},{x:branch.x+Math.cos(turn+.3)*length*.32,y:branch.y+Math.sin(turn+.3)*length*.32}],width:width*.55,opacity:1}]}
export const inkPointsPath=(points:InkPoint[],closed=false)=>'M'+points.map(p=>p.x.toFixed(2)+','+p.y.toFixed(2)).join('L')+(closed?'Z':'');
