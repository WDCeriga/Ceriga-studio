import {saveLocalProject} from './localProjects';

/** Explicit development-test allowlist. No connection to customer generations. */
export const AI_TEST_DRAFTS:Record<string,string>={
 'navy-red-raglan-live-test.jpg':'navy-red-original',
 'colourblock-live-test.jpg':'colourblock-original',
 'colourblock-corrected-replay.png':'colourblock-corrected',
 'trousers-live-test-20261211.jpg':'trousers-original',
 'trousers-corrected-replay.jpg':'trousers-corrected',
 '1974-ai-test.png':'1974-original',
 '1974-corrected-replay.jpg':'1974-corrected',
 '1974-corrected-replay-dark.jpg':'1974-corrected',
 'testgpt-result.jpg':'plum-original',
 'testgpt-remade.png':'plum-remade',
 'earlier-hoodie-test.png':'earlier-hoodie-original',
};
type TestDraft={version:1;id:string;name:string;productId:string;state:Record<string,unknown>};
export async function openAiTestDraft(id:string):Promise<string>{
 if(!Object.values(AI_TEST_DRAFTS).includes(id))throw new Error('This test does not have an editable garment draft.');
 const response=await fetch('/ai-test-studies/drafts/'+id+'.json');
 if(!response.ok)throw new Error('The saved test draft could not be loaded. Please try again.');
 const draft=await response.json() as TestDraft;
 if(draft.version!==1||draft.id!==id||!['ts-001','hd-001','tr-001','tk-001'].includes(draft.productId)||!draft.state||draft.state.productId!==draft.productId||!Array.isArray(draft.state.studioArtwork))throw new Error('This saved test draft is incomplete.');
 const projectId='local-'+crypto.randomUUID();
 // Always create an independent copy; neither the example nor another draft is overwritten.
 await saveLocalProject({id:projectId,name:draft.name,product_id:draft.productId,current_step:9,state:structuredClone(draft.state)});
 return `/builder/${draft.productId}?builder=redesign&section=artwork&projectId=${projectId}`;
}
