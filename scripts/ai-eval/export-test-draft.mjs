import {writeFile,mkdir} from 'node:fs/promises';
/** Export the real autosaved document, with image-store references resolved. */
export async function exportTestDraft(page,id,name){
 await page.waitForTimeout(3000);
 const draft=await page.evaluate(async()=>{
  const {listLocalProjects}=await import('/src/app/lib/localProjects.ts');
  const projects=await listLocalProjects();
  const current=new URL(location.href).searchParams.get('projectId');
  return projects.find(p=>p.id===current)??projects.sort((a,b)=>(b.updated_at??'').localeCompare(a.updated_at??''))[0];
 });
 if(!draft?.state?.productId)throw new Error('No complete native draft was autosaved for '+id);
 const source=JSON.stringify(draft.state);
 if(source.includes('ceriga-image:'))throw new Error('Unresolved image-store references in '+id);
 await mkdir('public/ai-test-studies/drafts',{recursive:true});
 const result={version:1,id,name,productId:draft.product_id,state:{...draft.state,studioArtwork:draft.state.studioArtwork??[],labelLayerSelectedId:null,packagingLayerSelectedId:null,printsLayerSelectedId:null}};
 await writeFile('public/ai-test-studies/drafts/'+id+'.json',JSON.stringify(result));
 console.log('EXPORTED',id,draft.product_id,'artwork:',draft.state.studioArtwork?.length??0);
 return result;
}
