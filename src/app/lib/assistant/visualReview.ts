export type VisualReview={warnings:string[];checked:boolean};
/** Deterministic guard: tool success is never visual evidence. Later edits invalidate a view. */
export function updateVisualReview(previous:VisualReview|undefined,name:string,ok:boolean,data:unknown,write:boolean):VisualReview|undefined{
 if(!ok)return previous;
 if(name==='view_design'){
  const result=data as {comparison?:{missing_reference_colours?:{hex:string}[];unavailable?:boolean};panel_colour_check?:{missing?:string[]}}|undefined;
  const warnings=[...(result?.comparison?.missing_reference_colours??[]).map(c=>'Reference colour '+c.hex+' appears missing from the preview'),...(result?.panel_colour_check?.missing??[]).map(c=>'Assigned panel colour '+c+' appears missing from the preview')];
  return {warnings,checked:!!result?.comparison&&!result.comparison.unavailable};
 }
 return write||['get_panelling','get_detail_geometry','show_side'].includes(name)?undefined:previous;
}
export function referenceReviewReply(text:string,review:VisualReview|undefined):string{
 if(review?.warnings.length)return 'The changes were applied, but the latest preview still needs checking: '+review.warnings.join('; ')+'. I cannot call this a reference match yet.';
 if(!review?.checked)return 'The changes were applied, but the final design has not been compared with the reference after the latest edits. The reference match is unverified.';
 return text;
}
