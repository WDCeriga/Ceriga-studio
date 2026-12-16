import type {ImportedPart,ImportedPoint} from './importedGarment';
const cross=(a:ImportedPoint,b:ImportedPoint,c:ImportedPoint)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);

const outlineValidity=new WeakMap<ImportedPoint[],boolean>();
/** Validate an immutable outline once. Nearby-edge buckets avoid a quadratic scan of dense traces. */
export function validImportedOutline(part: ImportedPart): part is ImportedPart & { outline: ImportedPoint[] } {
  const points=part.outline,transform=part.transform;
  if(transform&&(transform.x!==0||transform.y!==0||transform.rotation!==0||transform.scale!==1))return false;
  if(!points||points.length<3)return false;
  const known=outlineValidity.get(points);if(known!==undefined)return known;
  const finish=(valid:boolean)=>{outlineValidity.set(points,valid);return valid};
  if(points.some(p=>p.length!==2||p.some(n=>!Number.isFinite(n)||n<0||n>1)))return finish(false);
  const cells=Math.min(64,Math.max(4,Math.ceil(Math.sqrt(points.length)))),buckets=new Map<number,number[]>();
  for(let i=0;i<points.length;i++){
    const a=points[i],b=points[(i+1)%points.length];if(a[0]===b[0]&&a[1]===b[1])continue;
    const x0=Math.floor(Math.min(a[0],b[0])*cells),x1=Math.floor(Math.max(a[0],b[0])*cells),y0=Math.floor(Math.min(a[1],b[1])*cells),y1=Math.floor(Math.max(a[1],b[1])*cells),checked=new Set<number>();
    for(let x=x0;x<=x1;x++)for(let y=y0;y<=y1;y++){
      const key=y*(cells+1)+x,near=buckets.get(key)??[];
      for(const j of near){
        if(checked.has(j)||j===i-1||(j===0&&i===points.length-1))continue;checked.add(j);
        const c=points[j],d=points[(j+1)%points.length];
        if(cross(a,b,c)*cross(a,b,d)<0&&cross(c,d,a)*cross(c,d,b)<0)return finish(false);
      }
      near.push(i);buckets.set(key,near);
    }
  }
  return finish(true);
}
