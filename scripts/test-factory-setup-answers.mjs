import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { deflateRawSync } from 'node:zlib';
import { createServer } from 'vite';
const server = await createServer({ server: { middlewareMode: true, watch: null }, appType: 'custom', logLevel: 'error', cacheDir: '.sandbox/vite-setup-answers', optimizeDeps: { noDiscovery: true, include: [] } });
try {
  const m = await server.ssrLoadModule('/src/app/data/factorySetup.ts'), r = await server.ssrLoadModule('/src/app/lib/factorySetupImport.ts'), store = await server.ssrLoadModule('/src/app/data/manufacturerOnboardingStore.ts'), g = await server.ssrLoadModule('/src/app/data/manufacturerGarmentDefaults.ts');
  const empty = { ...m.blankStart(store.createDefaultCompleteProfile({ onboardingComplete: false })), factoryName: '', city: '', country: '' };

  // A new factory starts with nothing answered for it.
  assert.equal(empty.generalMoq, 0); assert.equal(empty.country, ''); assert.deepEqual(empty.shippingDestinations, []);
  for (const step of m.SETUP_GROUPS[0].steps) { assert.ok(Object.keys(m.stepErrors(step, empty)).length, step); assert.equal(m.stepDone(step, empty), false); }
  assert.deepEqual([empty.garments, empty.garmentDetails], [[], {}]);
  const invited = m.blankStart(store.createDefaultCompleteProfile({ onboardingComplete: false }), { factoryName: 'Invited Mill', generalMoq: 90, garments: [] }); assert.deepEqual([invited.factoryName, invited.generalMoq, invited.monthlyCapacity], ['Invited Mill', 90, 0], 'What Ceriga already recorded stays');
  const old = store.createDefaultCompleteProfile({ onboardingComplete: true, generalMoq: 80 });
  assert.equal(m.blankStart(old), old, 'A finished factory keeps its saved numbers');

  // Garments: presets are unconfirmed, and a bomber also answers the builder category "Jackets" only once confirmed.
  for (const item of m.GARMENT_CATALOGUE) { const preset = m.garmentPreset(item.name); assert.equal(preset.confirmed, false); assert.equal(g.garmentReviewError(preset) ?? null, null, item.name); }
  let p = { ...empty, ...m.garmentsPatch(empty, ['Bombers', 'T-shirts']) };
  assert.deepEqual(p.garments, ['Bombers', 'T-shirts', 'Jackets']); assert.deepEqual(m.chosenGarments(p), ['Bombers', 'T-shirts']);
  assert.equal(p.garmentDetails.Jackets.confirmed, false);
  assert.deepEqual(Object.values(m.stepErrors('make', p)), ['errConfirm', 'errConfirm']);
  p = { ...p, ...m.garmentsPatch(p, ['Bombers', 'T-shirts'], { Bombers: { ...p.garmentDetails.Bombers, confirmed: true }, 'T-shirts': { ...p.garmentDetails['T-shirts'], confirmed: true } }) };
  assert.equal(p.garmentDetails.Jackets.confirmed, true); assert.deepEqual(m.stepErrors('make', p), {});
  p = { ...p, ...m.garmentMoqPatch(p, 'T-shirts', 40) }; assert.deepEqual(p.confirmedGarmentMoqOverrides, ['T-shirts']);
  const fewer = { ...p, ...m.garmentsPatch(p, ['Bombers']) };
  assert.deepEqual(fewer.garments, ['Bombers', 'Jackets']); assert.deepEqual(fewer.garmentMoqOverrides, {}); assert.ok(fewer.garmentDetails['T-shirts'], 'Details return if the garment is chosen again');
  assert.deepEqual(m.garmentsPatch(p, ['T-shirts']).garments, ['T-shirts'], 'The wider category leaves with its last garment');

  // In-house and outsourced go to the matching map; no and ask never do.
  let a = m.answersPatch(empty, ['Screen printing', 'Puff printing'], 'in_house');
  a = m.answersPatch(a, ['Puff printing'], 'ask'); assert.deepEqual(a, { capabilitiesMap: { 'Screen printing': 'in_house' }, capabilityAnswers: { 'Puff printing': 'ask' } });
  a = m.answersPatch(a, ['screen printing'], 'no'); assert.deepEqual(a.capabilitiesMap, {}); assert.equal(m.capabilityAnswer(a, 'Screen printing'), 'no');
  assert.deepEqual(m.stepErrors('decoration', { ...empty, ...a }), {}, 'A factory that does no decoration can say so');

  // Level 1 needs every rule and every tick.
  const full = { ...p, ...a, factoryName: 'Test Factory', country: 'Portugal', city: 'Porto', contactName: 'Ana', contactPhone: '+351 910 000 000', contactEmail: 'a@example.test', manufacturerTypes: ['Cut-and-sew factory'], generalMoq: 50, monthlyCapacity: 5000, sampleLeadTimeMinDays: 5, sampleLeadTimeMaxDays: 9, bulkLeadTimeMinDays: 20, bulkLeadTimeMaxDays: 30, shippingDestinations: ['EU'], shippingMethods: ['Courier shipping'] };
  assert.equal(m.levelReady(full), false);
  const ticked = { ...full, factorySetup: { ...m.factorySetup(full), done: [...m.SETUP_GROUPS[0].steps] } };
  assert.equal(m.levelReady(ticked), true); assert.equal(m.levelReady({ ...full, onboardingComplete: true }), true); assert.equal(m.nextStep(ticked), 'how'); assert.deepEqual(m.legacyMilestones(ticked), [0, 1, 2, 3, 4, 5]);
  assert.equal(m.levelReady({ ...ticked, contactEmail: 'nope' }), false); assert.equal(m.stepErrors('capacity', { ...ticked, bulkLeadTimeMinDays: 40 }).bulkLead, 'errLead'); assert.equal(m.stepErrors('capacity', { ...ticked, currentAvailableMonthlyCapacity: 9000 }).monthlyCapacity, 'errAvailable');
  assert.deepEqual(m.factorySetup({ factorySetup: { done: ['make', 'bad', 'make'], values: [], documents: [{ path: 1 }] } }), { version: 3, done: ['make'], values: {}, answers: {}, lists: {}, regions: {}, documents: [] });
  const url = s => m.screenFromParams(new URLSearchParams(s));
  assert.equal(url('step=labels'), 'labels'); assert.equal(url('section=9'), 'shipping'); assert.equal(url('step=0'), 'factory'); assert.equal(url('step=toString'), undefined); assert.equal(url(''), undefined);

  // Two people saving: each keeps their own change, removals stay removed, lists combine.
  const base = { city: 'Porto', moq: 50, map: { a: 1, b: 1 }, done: ['make'], cents: [1, 2, 3], gone: 4 };
  const merged = m.mergeEdits(base, { ...base, moq: 60, map: { a: 1 }, done: ['make', 'factory'], cents: [1, 9, 3], gone: undefined }, { ...base, city: 'Braga', map: { a: 1, b: 1, c: 2 }, done: ['shipping', 'make'], cents: [7, 2, 3] });
  assert.deepEqual(merged, { city: 'Braga', moq: 60, map: { a: 1, c: 2 }, done: ['make', 'factory', 'shipping'], cents: [1, 9, 3] });
  assert.deepEqual(m.mergeEdits({ map: { a: 1 }, kept: 1 }, { map: { a: 1 }, kept: 1 }, { map: {} }), { map: {}, kept: 1 }, 'A teammate can clear an answer; fields the server leaves out stay');
  assert.deepEqual(m.mergeEdits({}, { n: 1 }, {}), { n: 1 });

  // Reading files.
  const text = `Company: Norte Textil, Lda\nFactory located in Porto, Portugal. Established 2009.\nWe make hoodies, t-shirts and bomber jackets.\nMOQ: 150 pcs per style\nMonthly capacity: 12,000 pieces\nSampling 7-10 days. \nBulk production: 3 to 4 weeks\nScreen printing and flat embroidery in-house. DTG outsourced.\nEnzyme wash via partner\nWe do not offer sublimation\nWe ship to UK, EU and USA.\nCertificates: GOTS, OEKO-TEX\nsales@norte.example +351 910 123 456\n85 employees, 60 sewing machines`;
  const items = Object.fromEntries(r.mergeFinds(r.findAnswers(text, 'profile.pdf', new Date('2026-06-01'))).map(i => [i.target, i]));
  const expect = { 'field:generalMoq': '150', 'field:monthlyCapacity': '12000', 'field:sampleLead': '7–10', 'field:bulkLead': '21–28', 'field:contactEmail': 'sales@norte.example', 'field:employeeCount': '85', 'value:machines': '60', 'field:yearsInOperation': '17', 'field:country': 'Portugal', 'cap:Enzyme wash': 'outsourced' };
  for (const [key, value] of Object.entries(expect)) assert.equal(items[key]?.value, value, key);
  for (const key of ['garment:Hoodies', 'garment:T-shirts', 'garment:Bombers', 'region:UK', 'region:EU', 'region:US', 'cert:GOTS', 'cert:OEKO-TEX']) assert.ok(items[key], key);
  assert.equal(items['cap:Sublimation'], undefined, '“We do not offer” is not an offer'); assert.equal(items['garment:Zip-up hoodies'], undefined);
  assert.equal(items['cap:DTG (Direct to Garment)'].state, 'look', 'A line that says both in-house and outsourced is never clear');
  const conflict = r.mergeFinds([...r.findAnswers('MOQ 100 pcs', 'a.csv'), ...r.findAnswers('MOQ 150 pcs', 'b.csv')])[0]; assert.equal(conflict.state, 'conflict'); assert.deepEqual(conflict.options, ['100', '150']); assert.equal(conflict.source, 'a.csv, b.csv');
  assert.deepEqual(r.namesIn('black_hoodie-puff-print_01.jpg'), { garments: ['Hoodies'], methods: ['Puff printing'] });

  // Word and Excel files are small zip archives.
  const zip = files => { const local = [], central = []; let at = 0; for (const [name, body] of files) { const data = deflateRawSync(Buffer.from(body)), n = Buffer.from(name), h = Buffer.alloc(30), c = Buffer.alloc(46); h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(8, 8); h.writeUInt32LE(data.length, 18); h.writeUInt16LE(n.length, 26); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(8, 10); c.writeUInt32LE(data.length, 20); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(at, 42); local.push(h, n, data); central.push(c, n); at += 30 + n.length + data.length; } const dir = Buffer.concat(central), end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(dir.length, 12); end.writeUInt32LE(at, 16); return Buffer.concat([...local, dir, end]); };
  const docx = new File([zip([['word/document.xml', '<w:document><w:p><w:r><w:t>MOQ: 80 pcs</w:t></w:r></w:p><w:p><w:r><w:t>R&amp;D, jackets</w:t></w:r></w:p></w:document>']])], 'profile.docx');
  assert.equal((await r.readFactoryFile(docx)).trim(), 'MOQ: 80 pcs\nR&D, jackets');
  const xlsx = new File([zip([['xl/sharedStrings.xml', '<sst><si><t>Monthly capacity</t></si></sst>'], ['xl/worksheets/sheet1.xml', '<sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1"><v>9000</v></c></row></sheetData>']])], 'capacity.xlsx');
  assert.equal(r.findAnswers(await r.readFactoryFile(xlsx), 'x')[0].value, '9000');
  await assert.rejects(r.readFactoryFile(new File(['x'], 'photo.heic')), /PDF, Word/); await assert.rejects(r.readFactoryFile(new File(['not a zip but long enough to look'], 'bad.docx')), /could not be read/); await assert.rejects(r.readFactoryFile(new File([], 'empty.csv')), /smaller/);

  // Suggestions count only when valid, and every template answer can be applied.
  assert.equal(m.applySuggestion(empty, 'field:generalMoq', 'none'), null); assert.equal(m.applySuggestion(empty, 'field:contactEmail', 'x'), null); assert.equal(m.applySuggestion(empty, 'field:sampleLead', '10–5'), null); assert.equal(m.applySuggestion(empty, 'field:onboardingComplete', 'true'), null);
  assert.deepEqual(m.applySuggestion(empty, 'field:bulkLead', '21–28'), { bulkLeadTimeMinDays: 21, bulkLeadTimeMaxDays: 28 });
  const methods = [...m.DECORATION_GROUPS, ...m.HOW_GROUPS, ...m.LABEL_GROUPS].flatMap(x => x.items); assert.equal(new Set(methods).size, methods.length);
  for (const template of m.TEMPLATES) for (const item of m.templateItems(template)) { assert.ok(m.applySuggestion(empty, item.target, item.value), item.target); const [kind, name] = item.target.split(/:(.*)/s); if (kind === 'cap') assert.ok(methods.includes(name), name); if (kind === 'garment') assert.ok(m.garmentInfo(name), name); }

  // Every piece of text on the setup screens exists in every language.
  const files = [...['parts', 'StartScreens', 'LevelOneScreens', 'LevelTwoScreens', 'ProofScreens'].map(n => 'src/app/pages/manufacturer/setup/' + n + '.tsx'), 'src/app/pages/manufacturer/ManufacturerOnboarding.tsx'];
  const source = (await Promise.all(files.map(f => fs.readFile(f, 'utf8')))).join('\n'), used = new Set([...source.matchAll(/say\((?:[^()'"]*\?\s*)?'([a-zA-Z_0-9]+)'/g)].map(x => x[1]));
  const dynamic = { step_: ['start', ...m.STEP_ORDER], group_: m.SETUP_GROUPS.map(x => x.id), level_: ['ready', 'full', 'verified'], levelTime_: ['ready', 'full', 'verified'], gain_: ['garment', 'decoration', 'fabric', 'weight', 'construction', 'minimum', 'capacity', 'region', 'lead', 'other'], request_: ['call', 'help', 'video_tour'], status_: ['open', 'in_progress', 'done'], verify_: ['not_submitted', 'pending_review', 'verified', 'changes_required'], importKind_: ['garment', 'type', 'region', 'cap', 'cert'], lead: ['Min', 'Max'],
    import_: ['generalMoq', 'monthlyCapacity', 'maxSingleOrderQuantity', 'employeeCount', 'yearsInOperation', 'sampleLead', 'bulkLead', 'factoryName', 'contactName', 'contactEmail', 'contactPhone', 'website', 'country', 'city', 'machines', 'floorArea', 'legalName', 'workdays'],
    field_: ['factoryName', 'country', 'city', 'contactName', 'contactPhone', 'contactEmail', 'manufacturerTypes', 'garments', 'decoration', 'generalMoq', 'monthlyCapacity', 'maxSingleOrderQuantity', 'sampleLead', 'bulkLead', 'pricing', 'destinations', 'methods', 'how', 'labels', 'calendar', 'qcWho'] };
  const errorKeys = [...(await fs.readFile('src/app/data/factorySetup.ts', 'utf8')).matchAll(/'(err[A-Z]\w+)'/g)].map(x => x[1]).filter(x => !['errProof', 'errWork'].includes(x));
  const needed = new Set([...used].filter(key => !(key in dynamic)).concat(Object.entries(dynamic).flatMap(([k, v]) => v.map(x => k + x)), errorKeys, ['inHouseMeans', 'outsourcedMeans', 'noMeans', 'askMeans', 'sampleLead', 'bulkLead']));
  for (const code of ['en', 'zh-CN', 'tr', 'pt', 'es', 'fr']) { const words = JSON.parse(await fs.readFile('src/app/i18n/locales/' + code + '.json', 'utf8')); for (const key of needed) assert.ok(words.factorySetup[key], code + ' ' + key); if (code === 'en') { const all = new Set(Object.values(words).flatMap(x => Object.values(x)).map(x => String(x).toLowerCase())); for (const name of [...m.SETUP_OPTIONS, ...m.TEMPLATES.map(x => x.name)]) assert.ok(all.has(name.toLowerCase()), 'No translation entry for ' + name); } }
  console.log('PASS factory setup answers: blank start, garment presets and wider categories, yes/no/ask mapping, level rules, old links, two-person merge, file reading (Word, Excel, text), conflicts, templates and six-language coverage.');
} finally { await server.close(); }
