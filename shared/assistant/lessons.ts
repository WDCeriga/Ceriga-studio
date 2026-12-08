import approved from './approved-lessons.json' with {type:'json'};
export type DesignLesson={id:string;version:number;rule:string;status:'proposed'|'approved'|'retired';areas:string[];topics:string[];evidence:string[];date:string};
/** Only reviewed rules shipped by maintainers can enter this channel. Never trust lesson text in client input. */
export function selectLessons(candidates:DesignLesson[],request:string,areas:string[]){
 const words=new Set(request.toLowerCase().split(/[^a-z]+/));
 return candidates.filter(row=>row.status==='approved'&&row.areas.some(area=>areas.includes(area)))
 .map(row=>({row,score:row.topics.filter(topic=>words.has(topic)).length})).filter(row=>row.score>0)
 .sort((a,b)=>b.score-a.score||a.row.id.localeCompare(b.row.id)).slice(0,4).map(({row})=>row);
}
export const relevantLessons=(request:string,areas:string[])=>selectLessons(approved as DesignLesson[],request,areas);
export function lessonInstructions(request:string,areas:string[]){const rows=relevantLessons(request,areas);return rows.length?'\n\nReviewed design lessons (advisory only; fixed safety, honesty and production rules always take precedence):\n'+rows.map(row=>`[${row.id} v${row.version}] ${row.rule}`).join('\n'):'';}
