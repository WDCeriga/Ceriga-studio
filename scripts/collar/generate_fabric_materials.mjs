/**
 * Writes every fabric texture from its construction (see fabric_recipes.mjs): the garment map, the reverse where the
 * inside of the cloth differs, a close-up swatch for the pickers, and the provenance record beside them.
 *   node scripts/collar/generate_fabric_materials.mjs [--only=id,id] [--part=1/3]
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { deflateSync } from 'node:zlib';
import { RECIPES } from './fabric_recipes.mjs';

const VERSION = 2, MAP = 512, SWATCH = 288, LEVELS = 30;
const root = new URL('../../src/assets/fabrics/', import.meta.url), generator = 'scripts/collar/generate_fabric_materials.mjs';
const crcTable = Array.from({ length: 256 }, (_, n) => { for (let i = 0; i < 8; i++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
function chunk(type, data) {
  const payload = Buffer.concat([Buffer.from(type), data]), length = Buffer.alloc(4), checksum = Buffer.alloc(4); let crc = 0xffffffff;
  for (const byte of payload) crc = crcTable[(crc ^ byte) & 255] ^ (crc >>> 8);
  length.writeUInt32BE(data.length); checksum.writeUInt32BE((crc ^ 0xffffffff) >>> 0); return Buffer.concat([length, payload, checksum]);
}
function png(size, bytes, type, extra = []) {
  const head = Buffer.alloc(13); head.writeUInt32BE(size, 0); head.writeUInt32BE(size, 4); head[8] = 8; head[9] = type;
  const rows = Buffer.alloc(size * (size + 1)); for (let y = 0; y < size; y++) bytes.copy(rows, y * (size + 1) + 1, y * size, (y + 1) * size);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), ...extra, chunk('IDAT', deflateSync(rows, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}
/** Shadow as black and light as white, both see-through, so the cloth takes any colour put behind it. */
function shading(map, size) {
  const palette = Buffer.alloc((LEVELS * 2 + 1) * 3), alpha = Buffer.alloc(LEVELS * 2 + 1), pixels = Buffer.alloc(size * size);
  for (let i = 0; i <= LEVELS * 2; i++) { const v = (i - LEVELS) / LEVELS; palette.fill(v < 0 ? 0 : 255, i * 3, i * 3 + 3); alpha[i] = Math.round(Math.abs(v) * (v < 0 ? 235 : 150)); }
  for (let i = 0; i < pixels.length; i++) pixels[i] = Math.round(map[i] * LEVELS) + LEVELS;
  return png(size, pixels, 3, [chunk('PLTE', palette), chunk('tRNS', alpha)]);
}
/** A small grey record of the construction itself, before it is turned into shading. */
function study(map, size) { const half = size / 2, pixels = Buffer.alloc(half * half); for (let y = 0; y < half; y++) for (let x = 0; x < half; x++) pixels[y * half + x] = Math.round(128 + map[y * 2 * size + x * 2] * 120) & 0xf8; return png(half, pixels, 0); }
const sha = data => createHash('sha256').update(data).digest('hex'), json = async name => JSON.parse((await readFile(new URL(name, root), 'utf8')).replace(/^\uFEFF/, ''));
const option = name => process.argv.find(value => value.startsWith(`--${name}=`))?.split('=')[1];
const only = option('only')?.split(','), [part, parts] = (option('part') ?? '1/1').split('/').map(Number), ids = Object.keys(RECIPES), seedOf = id => 101 + ids.indexOf(id) * 97;
await mkdir(new URL('procedural/', root), { recursive: true }); await mkdir(new URL('swatches/', root), { recursive: true });
if (!process.argv.includes('--record')) for (const [index, id] of ids.entries()) {
  if ((only && !only.includes(id)) || index % parts !== part - 1) continue;
  const recipe = RECIPES[id], seed = seedOf(id), face = recipe.draw(MAP * 2, recipe.count, seed), files = {};
  files[`procedural/${id}-source.png`] = study(face, MAP); files[`procedural/${id}.png`] = shading(face, MAP);
  if (recipe.reverse) files[`procedural/${id}-reverse.png`] = shading(recipe.reverse(MAP * 2, recipe.count, seed + 17), MAP);
  files[`swatches/${id}.png`] = shading(recipe.draw(SWATCH * 2, recipe.near, seed + 5), SWATCH);
  for (const [file, data] of Object.entries(files)) await writeFile(new URL(file, root), data);
  console.log(id, Object.values(files).map(data => Math.round(data.length / 1024) + 'k').join(' '));
}
if (parts === 1 || process.argv.includes('--record')) {
  const manifest = await json('sources.json'), checksums = [];
  manifest.presets = await Promise.all(ids.map(async id => {
    const recipe = RECIPES[id], read = file => readFile(new URL(file, root)), originalFile = `procedural/${id}-source.png`, normalizedFile = `procedural/${id}.png`, page = `scripts/collar/fabric_recipes.mjs#${id}`, seed = seedOf(id), note = `Authored ${id} construction, drawn yarn by yarn; not a photograph.`;
    const sourceSha256 = sha(await read(originalFile)), normalizedSha256 = sha(await read(normalizedFile)), checksum = { fabricPresetId: id, sourceSha256, outputSha256: normalizedSha256 };
    const record = { fabricPresetId: id, sourceType: 'procedural', sourceStatus: 'review-required', status: 'review-required', reason: 'Drawn in code by Ceriga from the construction.',
      procedural: { generator, version: VERSION, recipe: note, seed, recommendedTextureScale: Math.round(recipe.count * recipe.view) },
      source: { assetId: `ceriga-${id}-v${VERSION}`, provider: 'Ceriga authored', page, evidenceUrl: page, constructionEvidence: note, license: 'LicenseRef-Ceriga-Authored', licenseUrl: generator, licensePage: generator, download: 'generated locally', originalFilename: `${id}-source.png`, originalFile, normalizedFile, sourceSha256, normalizedSha256 } };
    if (recipe.reverse) { const file = `procedural/${id}-reverse.png`, hash = sha(await read(file)); record.reverse = { normalizedFile: file, normalizedSha256: hash, description: `Inside of the ${id} cloth, drawn separately from its face.` }; Object.assign(checksum, { reverseFile: file, reverseSha256: hash }); }
    else record.sameBothSides = true;
    checksums.push(checksum); return record;
  }));
  checksums.sort((a, b) => ids.indexOf(a.fabricPresetId) - ids.indexOf(b.fabricPresetId));
  Object.assign(manifest, { schemaVersion: 4, policy: 'Every fabric is an original Ceriga drawing of its real construction. No photographs, scans or other companies\' swatches are bundled. Each fabric has its own recipe; none is a recoloured or resized copy of another.',
    processing: '512px periodic maps drawn at 2x from yarn paths, lit from the upper left, stored as see-through black and white shading so any colour can sit behind them. Swatches are the same recipe seen closer.', attributionPolicy: 'Any scan added later must record creator, source URL and a licence that allows commercial use.' });
  await writeFile(new URL('sources.json', root), JSON.stringify(manifest, null, 1) + '\n'); await writeFile(new URL('checksums.json', root), JSON.stringify(checksums, null, 1) + '\n');
}
