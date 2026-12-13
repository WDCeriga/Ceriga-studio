type Point={x:number;y:number};
/** Place thread just inside the upper fold, using the current (possibly angled) hem band. */
export function sleeveHemStitchRow(ring:Point[]):Point[]{
 if(ring.length<3)return [];
 const cx=ring.reduce((n,p)=>n+p.x,0)/ring.length,cy=ring.reduce((n,p)=>n+p.y,0)/ring.length;
 const xx=ring.reduce((n,p)=>n+(p.x-cx)**2,0),yy=ring.reduce((n,p)=>n+(p.y-cy)**2,0),xy=ring.reduce((n,p)=>n+(p.x-cx)*(p.y-cy),0);
 const angle=.5*Math.atan2(2*xy,xx-yy),ux=Math.cos(angle),uy=Math.sin(angle),nx=-uy,ny=ux;
 const local=ring.map(p=>({t:p.x*ux+p.y*uy,n:p.x*nx+p.y*ny}));
 const top=Math.min(...local.map(p=>p.n)),bottom=Math.max(...local.map(p=>p.n));
 const n=top+Math.min((bottom-top)*.5,Math.max(3,Math.min(6,(bottom-top)*.2))),hits:number[]=[];
 for(let i=0;i<local.length;i++){const a=local[i],b=local[(i+1)%local.length];if((a.n>n)!==(b.n>n))hits.push(a.t+(n-a.n)*(b.t-a.t)/(b.n-a.n));}
 hits.sort((a,b)=>a-b);let lo=0,hi=0;
 for(let i=0;i+1<hits.length;i+=2)if(hits[i+1]-hits[i]>hi-lo){lo=hits[i];hi=hits[i+1];}
 if(hi<=lo)return [];
 // The intersections already lie on the fabric edges. An additional inset
 // leaves a visible unsewn gap, especially on narrow or angled sleeve hems.
 return [lo,hi].map(t=>({x:t*ux+n*nx,y:t*uy+n*ny}));
}

/** Register an authored fold row against the current band instead of retaining old end allowances. */
export function fullWidthHemRow(ring:Point[],row:Point[]):Point[]{
 if(row.length<2)return sleeveHemStitchRow(ring);
 const a=row[0],b=row[row.length-1],length=Math.hypot(b.x-a.x,b.y-a.y);if(length<.01)return [];
 const ux=(b.x-a.x)/length,uy=(b.y-a.y)/length,nx=-uy,ny=ux,n=a.x*nx+a.y*ny,hits:number[]=[];
 for(let i=0;i<ring.length;i++){const a=ring[i],b=ring[(i+1)%ring.length],an=a.x*nx+a.y*ny,bn=b.x*nx+b.y*ny;if((an>n)!==(bn>n)){const t=(n-an)/(bn-an);hits.push((a.x+t*(b.x-a.x))*ux+(a.y+t*(b.y-a.y))*uy);}}
 hits.sort((a,b)=>a-b);let lo=0,hi=0;for(let i=0;i+1<hits.length;i+=2)if(hits[i+1]-hits[i]>hi-lo){lo=hits[i];hi=hits[i+1];}
 return hi>lo?[lo,hi].map(t=>({x:t*ux+n*nx,y:t*uy+n*ny})):sleeveHemStitchRow(ring);
}
