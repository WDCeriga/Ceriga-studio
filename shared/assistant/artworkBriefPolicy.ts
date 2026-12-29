/** Conservative first-turn guard. The studio skill handles nuance beyond these clear open briefs. */
export function artworkNeedsBrief(turn: {builder:string;scope:string[];input:unknown[]}) {
 if(!turn.scope.includes('artwork'))return false;
 const input=turn.input as {role?:string;type?:string;content?:unknown}[];
 const at=input.findLastIndex(row=>row.role==='user');if(at<0||input.slice(at+1).some(row=>row.type==='function_call'))return false;
 const parts=input[at].content;
 if(Array.isArray(parts)&&parts.some(row=>row.type==='input_image'))return false;
 const text=(typeof parts==='string'?parts:Array.isArray(parts)?parts.filter(row=>row.type==='input_text').map(row=>row.text).join(' '):'').trim();
 if(!text||/^(Idea:|Use the pictures I attached|None of these yet)/i.test(text)||/\b(surprise me|choose for me|you decide|your own best idea|no questions|don't ask|do not ask)\b/i.test(text))return false;
 if(!/\b(make|create|generate|design|draw)\b/i.test(text)||!(/\b(graphic|artwork|logo|poster|illustration|wordmark|brand)\b/i.test(text)))return false;
 // A targeted edit is not a new composition.
 if(/\bmake\s+(this|the existing|my existing)\b/i.test(text))return false;
 if(/\b(change|recolou?r|resize|move|replace|adjust|edit)\b/i.test(text)&&!/\b(new|fresh|start over|from scratch)\b/i.test(text))return false;
 // Palette and mood alone deliberately do not count as a concept. Concrete composition + craft does.
 if(text.length>280)return false; // Let the skill interpret nuanced long briefs; do not hard-force a questionnaire.
 const decisions=[/\b(collage|portrait|silhouette|runner|runners|fox|animal|mountain|eye|eyes|figure|figures|photograph|cut.out|monogram|wordmark|text.only)\b/i,/\b(overlap|behind|foreground|background|inside|interlock|left|right|top|bottom|centred|centered|edge.to.edge|full.bleed|diagonal|stacked|circular|circle|one line|single line)\b/i,/\b(halftone|engraving|monoline|photocopy|duotone|satin|negative space|chrome|screen.print|hand.drawn|outline)\b/i,/\b(text|wording|reads|reading|says|lettering)\b.{0,30}["“']/i].filter(pattern=>pattern.test(text)).length;
 return decisions<2;
}
/** Making something new, or answering its brief, needs a designed idea first; a small edit does not. */
export function startsArtwork(turn: {scope:string[];input:unknown[]}) {
 if(!turn.scope.includes('artwork'))return false;
 const rows=turn.input as {role?:string;type?:string;name?:string;content?:unknown}[],last=rows.findLast(row=>row.role==='user'&&(typeof row.content==='string'||Array.isArray(row.content)));
 const text=typeof last?.content==='string'?last.content:Array.isArray(last?.content)?(last.content as {text?:string}[]).map(part=>part.text??'').join(' '):'';
 return /^(Idea:|Use the pictures I attached|None of these yet|\[Studio review)/i.test(text.trim())||/\b(surprise me|make|create|generate|design|draw|build|redo|redesign)\b/i.test(text)&&/\b(graphic|artwork|logo|poster|illustration|wordmark|brand|print|cover|background|composition|design|something)\b/i.test(text);
}
export const isBriefTool=(name:string)=>name==='ask_creative_brief'||name==='offer_choices';
