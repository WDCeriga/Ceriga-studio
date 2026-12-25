import {readFile,writeFile} from 'node:fs/promises';
const source=(await readFile(new URL('../shared/assistant/skills/artwork-studio/SKILL.md',import.meta.url),'utf8')).replace(/\r\n/g,'\n');
const body=source.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/,'').trim();
const output='// Generated from skills/artwork-studio/SKILL.md. Run node scripts/sync-artwork-studio-skill.mjs.\nexport const ARTWORK_STUDIO_SKILL = '+JSON.stringify(body)+';\n';
const target=new URL('../shared/assistant/artworkStudioSkill.ts',import.meta.url);
if(process.argv.includes('--check')){if((await readFile(target,'utf8')).replace(/\r\n/g,'\n')!==output)throw Error('Artwork Studio skill is out of sync. Run node scripts/sync-artwork-studio-skill.mjs.');}else await writeFile(target,output);
