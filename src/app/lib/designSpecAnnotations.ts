import type {jsPDF} from 'jspdf';
import type {DesignSpec} from './designSpec';
import {measurementCode,validSpecPoint} from './designSpecStructured';
/** Vector annotations are an overlay. Original reference images are never raster-edited. */
export function drawSpecAnnotations(pdf:jsPDF,doc:DesignSpec,imageId:string,frame:{x:number;y:number;width:number;height:number}){
 doc.measurements.forEach((row,index)=>{const a=row.annotation;if(!a||a.imageId!==imageId||!validSpecPoint(a.start)||!validSpecPoint(a.end))return;
 const x1=frame.x+a.start.x*frame.width,y1=frame.y+a.start.y*frame.height,x2=frame.x+a.end.x*frame.width,y2=frame.y+a.end.y*frame.height,dx=x2-x1,dy=y2-y1,length=Math.hypot(dx,dy);if(length<.1)return;const ux=dx/length,uy=dy/length;
 pdf.setDrawColor('#b43d30');pdf.setLineWidth(.35);pdf.line(x1,y1,x2,y2);
 const head=(x:number,y:number,d:number)=>{pdf.line(x,y,x+d*ux*2-uy*.8,y+d*uy*2+ux*.8);pdf.line(x,y,x+d*ux*2+uy*.8,y+d*uy*2-ux*.8)};head(x1,y1,1);head(x2,y2,-1);
 const value=doc.baseSize?row.values[doc.baseSize]:row.sampleValue,label=measurementCode(index)+(value?' / '+value+' '+doc.unit:''),cx=(x1+x2)/2,cy=(y1+y2)/2;pdf.setFont('helvetica','bold');pdf.setFontSize(8);const width=pdf.getTextWidth(label)+4;pdf.setFillColor('#ffffff');pdf.roundedRect(cx-width/2,cy-2.8,width,5.6,1,1,'F');pdf.setTextColor('#a33c30');pdf.text(label,cx,cy+1,{align:'center'});
 });
}
