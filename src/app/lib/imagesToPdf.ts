/**
 * Some customers send their tech pack as photos or screenshots. Those are turned into one PDF on this device,
 * one page per image in the order chosen, so the rest of the intake (reading, AI check, storage) is unchanged.
 */
export const TECH_PACK_IMAGE_TYPES=['image/png','image/jpeg','image/webp'];
export const MAX_TECH_PACK_IMAGES=20;
const MAX_SIDE=2000;

export function isTechPackImage(file:File){
  return TECH_PACK_IMAGE_TYPES.includes(file.type)||/\.(png|jpe?g|webp)$/i.test(file.name);
}

export async function imagesToPdf(files:File[]):Promise<File>{
  if(files.length>MAX_TECH_PACK_IMAGES)throw new Error(`Up to ${MAX_TECH_PACK_IMAGES} images at a time.`);
  const {jsPDF}=await import('jspdf');
  let doc:InstanceType<typeof jsPDF>|null=null;
  for(const file of files){
    if(file.size>15*1024*1024)throw new Error(`${file.name} is over 15 MB.`);
    let bitmap:ImageBitmap;
    try{bitmap=await createImageBitmap(file);}catch{throw new Error(`${file.name} can’t be opened.`);}
    const scale=Math.min(1,MAX_SIDE/Math.max(bitmap.width,bitmap.height));
    const w=Math.max(1,Math.round(bitmap.width*scale)),h=Math.max(1,Math.round(bitmap.height*scale));
    const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;
    const context=canvas.getContext('2d');
    if(!context)throw new Error('This browser can’t convert images.');
    context.fillStyle='#fff';context.fillRect(0,0,w,h);context.drawImage(bitmap,0,0,w,h);bitmap.close();
    const data=canvas.toDataURL('image/jpeg',.86);
    // Page size in points follows the image, so nothing is cropped or stretched.
    const pw=w*.75,ph=h*.75,orientation=pw>ph?'landscape':'portrait';
    if(!doc)doc=new jsPDF({unit:'pt',format:[pw,ph],orientation,compress:true});
    else doc.addPage([pw,ph],orientation);
    doc.addImage(data,'JPEG',0,0,pw,ph);
  }
  if(!doc)throw new Error('Choose at least one image.');
  const base=files.length===1?files[0].name.replace(/\.[^.]+$/,''):`${files.length} images`;
  return new File([doc.output('blob')],base+'.pdf',{type:'application/pdf'});
}
