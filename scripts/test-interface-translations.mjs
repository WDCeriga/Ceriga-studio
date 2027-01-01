import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {build} from 'esbuild';
import {createRequire} from 'node:module';
const {outputFiles}=await build({entryPoints:['src/app/i18n/i18n.ts'],bundle:true,platform:'node',format:'cjs',write:false,packages:'external'});
const module={exports:{}};new Function('require','module','exports',outputFiles[0].text)(createRequire(import.meta.url),module,module.exports);
const {i18n,prepareLanguage,translateInterface,translateInterfaceLabel,activeLocale,weekdayLabel}=module.exports;
const codes=['en','zh-CN','tr','pt','es','fr'];
const english=JSON.parse(await fs.readFile('src/app/i18n/locales/en.json','utf8'));
const keyFor=text=>Object.entries(english).flatMap(([section,values])=>Object.entries(values).map(([key,value])=>[value,section+'.'+key])).find(([value])=>value===text)?.[1];
const keysFor=text=>Object.entries(english).flatMap(([section,values])=>Object.entries(values).filter(([,value])=>value===text).map(([key])=>section+'.'+key));
const smallCopy=['Review requests, revisions and sent quotes.','Quotation due soonest','New and in-progress requests','Create order','Across the order workflow','New orders and reassignments','Ready for your decision','Multiple quotation options','Measurement','Fabric & Colour','Neck / Collar','Sleeves','Hem & Cuffs','Fading','Stitching','Labels','Packaging','Neckline','Full chat history','Email support','No monthly commitment'];
const sourceData={customer:'Taylor Çelik 王',product:'Customer-designed shirt',amount:12345,currency:'EUR',quantity:87,field:'sampleLeadTimeMinDays',message:'Original customer manufacturing instructions.'};
const snapshot=structuredClone(sourceData);
for(const code of codes){await prepareLanguage(code);await i18n.changeLanguage(code);for(const text of smallCopy){const key=keyFor(text);assert.ok(key,text);const translated=translateInterfaceLabel(text);assert.ok(keysFor(text).some(one=>translateInterface(one)===translated),code+' '+text+' → '+translated);if(code!=='en')assert.notEqual(translated,text,code+' '+text);}
 for(const name of ['Maya Chen','Euro Stitch Co','Urban Layer Ltd'])assert.equal(translateInterfaceLabel(name),name);assert.equal(weekdayLabel(0),new Intl.DateTimeFormat(activeLocale(),{weekday:'short',timeZone:'UTC'}).format(new Date(Date.UTC(2024,0,1))));assert.equal(translateInterfaceLabel(sourceData.customer),sourceData.customer);assert.equal(translateInterfaceLabel(sourceData.product),sourceData.product);assert.equal(translateInterfaceLabel(sourceData.message),sourceData.message);assert.equal(translateInterfaceLabel(sourceData.field),sourceData.field);
 for(const text of ['1 units','100 units','28d waiting']){const value=translateInterfaceLabel(text);assert.ok(!value.includes('{{'));if(code!=='en')assert.notEqual(value,text,code+' '+text);}
 const statusKey=keyFor('In production');assert.equal(translateInterfaceLabel('in_production'),translateInterface(statusKey));
 const templateKey=keyFor('Enter a valid {{value0}} lead-time range (1–3650 days).');assert.ok(templateKey);const formatted=translateInterfaceLabel('Enter a valid bulk lead-time range (1–3650 days).');assert.equal(formatted,translateInterface(templateKey,{value0:'bulk'}));
 assert.ok(!formatted.includes('{{'));assert.equal(new Intl.NumberFormat(activeLocale(),{style:'currency',currency:'EUR'}).format(sourceData.amount/100),new Intl.NumberFormat({en:'en-GB','zh-CN':'zh-CN',tr:'tr-TR',pt:'pt-PT',es:'es-ES',fr:'fr-FR'}[code],{style:'currency',currency:'EUR'}).format(123.45));assert.deepEqual(sourceData,snapshot);
}
const leadTimes=await fs.readFile('src/app/pages/manufacturer/onboarding/ProductionLeadTimes.tsx','utf8');assert.match(leadTimes,/kind === 'sample' \? "sampleLeadTimeMinDays" : "bulkLeadTimeMinDays"|kind === 'sample' \? 'sampleLeadTimeMinDays' : 'bulkLeadTimeMinDays'/);
const chart=await fs.readFile('src/app/components/ui/chart.tsx','utf8');assert.doesNotMatch(chart,/key = cerigaTranslate/);
console.log('PASS six-language microcopy, runtime system templates, status labels, locale formatting, source data preservation and protected field identifiers.');

// The Builder's own screens are English only for now: scripts/translation-known.json counts them.
for(const code of codes){await prepareLanguage(code);await i18n.changeLanguage(code);const name='Premium Cotton T-Shirt';assert.equal(module.exports.translateProjectTitle(name,name),translateInterfaceLabel(name));if(code!=='en')assert.notEqual(module.exports.translateProjectTitle(name,name),name);assert.equal(module.exports.translateProjectTitle('My summer tee',name),'My summer tee');assert.equal(module.exports.translateProjectTitle(name,'Another catalogue item'),name);}
console.log('PASS catalogue project headings translated without changing custom project names.');
