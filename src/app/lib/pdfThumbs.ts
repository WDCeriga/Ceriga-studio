/** Small page images for the tech pack reading animation. Runs on this device only; nothing is uploaded. */
export async function renderPdfThumbs(file:Blob,{max=8,width=120,signal,onPageCount,onThumb}:{max?:number;width?:number;signal?:AbortSignal;onPageCount?:(count:number)=>void;onThumb?:(index:number,url:string)=>void}={}){
  const {getDocument,GlobalWorkerOptions}=await import('pdfjs-dist');
  const worker=(await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default;
  GlobalWorkerOptions.workerSrc=worker;
  const task=getDocument({data:new Uint8Array(await file.arrayBuffer())});
  try{
    const pdf=await task.promise;
    onPageCount?.(pdf.numPages);
    for(let n=1;n<=Math.min(max,pdf.numPages);n++){
      if(signal?.aborted)return;
      const page=await pdf.getPage(n);
      const base=page.getViewport({scale:1});
      const viewport=page.getViewport({scale:(width*2)/base.width});
      const canvas=document.createElement('canvas');
      canvas.width=Math.round(viewport.width);canvas.height=Math.round(viewport.height);
      const context=canvas.getContext('2d');
      if(!context)return;
      context.fillStyle='#fff';context.fillRect(0,0,canvas.width,canvas.height);
      await page.render({canvasContext:context,viewport,canvas} as Parameters<typeof page.render>[0]).promise;
      if(signal?.aborted)return;
      onThumb?.(n-1,canvas.toDataURL('image/jpeg',.72));
      page.cleanup();
    }
  }finally{await task.destroy();}
}
