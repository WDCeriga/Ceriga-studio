import {inkRandom,inkPatch,inkCracks,inkPointsPath} from './inkWearGeometry';
export type InkWearMode='fade'|'abrasion'|'cracks'|'restore';
export type InkWearStroke={id:string;mode:InkWearMode;radius:number;strength:number;softness:number;seed:number;points:{x:number;y:number}[]};
export type InkWearBrush={id:string;mode:InkWearMode;size:number;strength:number;softness:number};
export function addInkWear(strokes:InkWearStroke[]|undefined,stroke:InkWearStroke){if(!['fade','abrasion','cracks','restore'].includes(stroke.mode)||!stroke.points.length||stroke.points.length>2000||stroke.points.some(p=>!Number.isFinite(p.x)||!Number.isFinite(p.y)||p.x<0||p.x>1||p.y<0||p.y>1)||!Number.isInteger(stroke.seed)||stroke.seed<0||stroke.seed>4294967295||!Number.isFinite(stroke.radius)||stroke.radius<.002||stroke.radius>1||!Number.isFinite(stroke.strength)||stroke.strength<0||stroke.strength>100||!Number.isFinite(stroke.softness)||stroke.softness<0||stroke.softness>100)throw Error('Invalid local ink wear stroke.');return [...(strokes??[]),{...stroke,points:stroke.points.map(p=>({...p}))}].slice(-256)}
export function updateInkWear(strokes:InkWearStroke[]|undefined,id:string,patch:Partial<Omit<InkWearStroke,'id'>>|'remove'){
 const source=strokes?.find(stroke=>stroke.id===id);if(!source)throw Error('Choose an existing painted wear stroke.');if(patch==='remove')return strokes!.filter(stroke=>stroke.id!==id);
 const next=addInkWear(undefined,{...source,...patch,id})[0];return strokes!.map(stroke=>stroke.id===id?next:stroke);
}
export function inkWearMask(strokes:InkWearStroke[],width:number,height:number,bleed=16){
 const w=Math.max(1,width),h=Math.max(1,height);let definitions='',marks='';
 for(const [index,s]of strokes.entries()){
  const random=inkRandom(s.seed),r=s.radius*w,strength=s.strength/100,colour=s.mode==='restore'?'white':'black',pts=s.points.map(p=>({x:p.x*w,y:p.y*h})),path=inkPointsPath(pts);
  if(s.mode==='fade'||s.mode==='restore'){
   const id='soft-'+index;definitions+=`<filter id="${id}" filterUnits="userSpaceOnUse" x="${-bleed}" y="${-bleed}" width="${w+bleed*2}" height="${h+bleed*2}"><feGaussianBlur stdDeviation="${r*s.softness/100*.4}"/></filter>`;
   marks+=`<g opacity="${strength}" filter="url(#${id})">${pts.length===1?`<circle cx="${pts[0].x}" cy="${pts[0].y}" r="${r}" fill="${colour}"/>`:`<path d="${path}" fill="none" stroke="${colour}" stroke-width="${r*2}" stroke-linecap="round" stroke-linejoin="round"/>`}</g>`;
  }else{
   const samples=[pts[0]];let distance=0;
   for(let i=1;i<pts.length;i++){const a=pts[i-1],b=pts[i],length=Math.hypot(b.x-a.x,b.y-a.y),spacing=Math.max(1,r*.6);let t=spacing-distance;for(;t<=length;t+=spacing)samples.push({x:a.x+(b.x-a.x)*t/(length||1),y:a.y+(b.y-a.y)*t/(length||1)});distance=(distance+length)%spacing}
   const budget=Math.max(1,Math.floor(1200/Math.max(1,strokes.length))),count=Math.min(samples.length,budget);
   for(let sample=0;sample<count;sample++){
    const p=samples[Math.floor(sample*samples.length/count)];
    if(s.mode==='abrasion'){
     // A connected scuffed patch with smaller broken islands near its boundary.
     for(let j=0;j<10;j++){const angle=random()*Math.PI*2,d=j?random()*r*.8:0,rx=r*(j?.04+random()*.09:.12+random()*.12),ry=rx*(.35+random()*.55),points=inkPatch(p.x+Math.cos(angle)*d,p.y+Math.sin(angle)*d,rx,ry,random);marks+=`<path d="${inkPointsPath(points,true)}" fill="black" opacity="${strength}"/>`;if(s.softness)marks+=`<path d="${inkPointsPath(points.map(q=>({x:p.x+(q.x-p.x)*1.04,y:p.y+(q.y-p.y)*1.04})),true)}" fill="black" opacity="${strength*s.softness/100*.12}"/>`}
    }else{
     // A few linked, irregular branches; no parallel zigzag hatch or all-over scratches.
     const angle=random()*Math.PI*2;for(const crack of inkCracks(p.x-Math.cos(angle)*r*.6,p.y-Math.sin(angle)*r*.6,r*1.3,angle,random,Math.max(.35,r*.025)))marks+=`<path d="${inkPointsPath(crack.points)}" fill="none" stroke="black" stroke-width="${crack.width}" stroke-linejoin="round" opacity="${strength}"/>`;
    }
   }
  }
 }
 const svg=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-bleed} ${-bleed} ${w+bleed*2} ${h+bleed*2}" preserveAspectRatio="none"><defs>${definitions}<mask id="wear" maskUnits="userSpaceOnUse" x="${-bleed}" y="${-bleed}" width="${w+bleed*2}" height="${h+bleed*2}" style="mask-type:luminance"><rect x="${-bleed}" y="${-bleed}" width="${w+bleed*2}" height="${h+bleed*2}" fill="white"/>${marks}</mask></defs><rect x="${-bleed}" y="${-bleed}" width="${w+bleed*2}" height="${h+bleed*2}" fill="white" mask="url(#wear)"/></svg>`;return 'data:image/svg+xml,'+encodeURIComponent(svg)
}
