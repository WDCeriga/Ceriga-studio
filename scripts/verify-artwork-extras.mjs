// Codes that scan, find and replace, typos, colour sets, ink overlap and brush files.
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { mkdir } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { deflateRawSync } from 'node:zlib';
const dir = 'node_modules/.cache/artwork-extras'; await mkdir(dir, { recursive: true });
const load = async name => { await build({ entryPoints: [`src/app/lib/${name}.ts`], outfile: `${dir}/${name}.mjs`, bundle: true, platform: 'node', format: 'esm', logLevel: 'silent' }); return import(pathToFileURL(`${process.cwd()}/${dir}/${name}.mjs`)); };
const [codes, words, palettes, films, brushes] = await Promise.all(['scanCodes', 'artworkWords', 'palettes', 'printSeparations', 'brushFiles'].map(load));

// Codes: right size, finder squares in three corners, a check digit that matches.
assert.deepEqual([10, 40, 120, 213].map(n => codes.qrModules('a'.repeat(n)).length), [21, 29, 45, 57]);
const qr = codes.qrModules('https://ceriga.co'); for (const [x, y] of [[0, 0], [18, 0], [0, 18]]) { assert.ok(qr[y][x] && qr[y + 3][x + 3]); assert.ok(!qr[y + 1][x + 1]); }
assert.throws(() => codes.qrModules('a'.repeat(300)));
assert.equal(codes.eanDigits('400638133393'), '4006381333931'); assert.equal(codes.eanDigits('4006381333932'), null);
assert.equal(1 + codes.eanPath('4006381333931').subpaths.length, 30);

// Words: capitals kept, styles moved along, locked layers and part words left alone.
const text = (id, content, extra = {}) => ({ id, type: 'text', content, x: 0, y: 0, width: 100, height: 20, rotation: 0, ...extra });
const art = [text('a', 'LOVE is Love'), text('b', 'glove', {}), text('c', 'love', { locked: true }), { ...text('g', ''), type: 'group', children: [text('d', 'all my love')] }];
const hits = words.findWords(art, 'love', { wholeWord: true }); assert.deepEqual(hits.map(h => h.id), ['a', 'a', 'c', 'd']);
const next = words.replaceWords(art, hits, 'peace'); assert.equal(next[0].content, 'PEACE is Peace'); assert.equal(next[1], art[1]); assert.equal(next[2].content, 'love'); assert.equal(next[3].children[0].content, 'all my peace');
const styled = words.replaceWords([text('s', 'my love now', { textCharacterStyles: [{ start: 8, end: 11, style: { color: '#ff0000' } }] })], words.findWords([text('s', 'my love now')], 'love'), 'peace')[0]; assert.deepEqual([styled.textCharacterStyles[0].start, styled.textCharacterStyles[0].end], [9, 12]);
const typos = content => words.likelyTypos([text('t', content)]).map(t => `${t.word}>${t.suggestion}`);
assert.deepEqual(typos('MACHNE WASH COLD'), ['MACHNE>MACHINE']); assert.deepEqual(typos('Recieve the the drop'), ['Recieve>Receive', 'the the>the']);
for (const fine of ['Ceriga Studio Dublin', 'World Tour 1998', 'Forever young', 'Bye bye baby', 'Rust and stardust', 'Colours of summer', 'Champion spirit', 'Racing hearts', 'Mountain goats', 'Original sinners', 'Friend of the court', 'Design manufacture repeat']) assert.deepEqual(typos(fine), [], fine);

// Colour sets: found by feeling, and dark stays dark.
assert.equal(palettes.findPalettes('sunset')[0].name, 'Sunset strip'); assert.ok(palettes.findPalettes('90s').length); assert.equal(palettes.findPalettes('qqqq').length, 0);
assert.ok(palettes.PALETTES.every(p => p.colours.every(c => /^#[0-9a-f]{6}$/.test(c)))); const swap = palettes.matchPalette(['#ffffff', '#000000'], ['#eeeeee', '#884400', '#111111']); assert.equal(swap.get('#000000'), '#111111'); assert.equal(swap.get('#ffffff'), '#eeeeee');

// Overlap: the lighter ink grows only under the darker one, and the darker ink never changes.
const w = 100, h = 20, half = left => Uint8Array.from({ length: w * h }, (_, i) => i % w < 50 === left && i % w > 4 && i % w < 95 ? 255 : 0), sheet = { width: w, height: h, widthMm: 10 }, light = { name: 'Light', colour: '#ffdd00', cover: half(true) }, dark = { name: 'Dark', colour: '#101010', cover: half(false) };
const [grown, same] = films.trapPlates([light, dark], sheet, .3), across = plate => plate.cover.slice(0, w).filter(v => v).length; assert.equal(across(grown), 48); assert.equal(across(same), 45); assert.equal(grown.cover[4], 0);
assert.equal(films.trapPlates([light, dark], sheet, 0)[0], light);
const big = { width: 3300, height: 4000, widthMm: 280 }, cover = side => Uint8Array.from({ length: 13.2e6 }, (_, i) => i % 3300 < 1650 === side ? 255 : 0), pair = [{ ...light, cover: cover(true) }, { ...dark, cover: cover(false) }], started = performance.now(); films.trapPlates(pair, big, .3); console.log(`Overlap at full size: ${Math.round(performance.now() - started)} ms`);

// Brush files, written the way Photoshop and Procreate store them.
const be = (size, value) => { const b = Buffer.alloc(size); if (size === 1) b.writeInt8(value); else if (size === 2) b.writeInt16BE(value); else b.writeInt32BE(value); return b; };
const mask = Buffer.from([0, 255, 255, 0, 9, 9, 9, 9]), bounds = Buffer.concat([be(4, 0), be(4, 0), be(4, 2), be(4, 4), be(2, 8)]), packed = Buffer.concat([be(2, 4), be(2, 2), Buffer.from([0, 0, 255, 255]).subarray(0, 0), Buffer.from([1, 0, 255, 0]), Buffer.from([253, 9])]);
const v6 = (sub, skip) => { const one = body => { const pad = Buffer.alloc((4 - body.length % 4) % 4); return Buffer.concat([be(4, body.length), body, pad]); }, raw = one(Buffer.concat([Buffer.alloc(skip), bounds, be(1, 0), mask])), samp = Buffer.concat([raw, raw]); return Buffer.concat([be(2, 6), be(2, sub), Buffer.from('8BIMsamp'), be(4, samp.length), samp, Buffer.from('8BIMdesc'), be(4, 0)]); };
const buffer = b => b.buffer.slice(b.byteOffset, b.byteOffset + b.length);
for (const [sub, skip] of [[1, 47], [2, 301]]) { const tips = brushes.readAbr(buffer(v6(sub, skip))); assert.equal(tips.length, 2); assert.deepEqual([...tips[1].mask], [...mask]); assert.equal(tips[0].width, 4); }
const name = Buffer.concat([be(4, 3), ...'Ink'.split('').map(c => be(2, c.charCodeAt(0)))]), body = Buffer.concat([be(4, 0), be(2, 25), name, Buffer.alloc(9), bounds, be(1, 1), packed]), v2 = brushes.readAbr(buffer(Buffer.concat([be(2, 2), be(2, 1), be(2, 2), be(4, body.length), body])));
assert.equal(v2[0].name, 'Ink'); assert.deepEqual([...v2[0].mask.slice(4)], [9, 9, 9, 9]);
assert.deepEqual(brushes.readAbr(buffer(v6(1, 47).subarray(0, 60))), []);
const zip = files => { const parts = [], list = []; let at = 0; for (const [path, data] of files) { const z = deflateRawSync(data), n = Buffer.from(path), head = Buffer.alloc(30); head.writeUInt32LE(0x04034b50); head.writeUInt16LE(8, 8); head.writeUInt32LE(z.length, 18); head.writeUInt32LE(data.length, 22); head.writeUInt16LE(n.length, 26); const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50); c.writeUInt16LE(8, 10); c.writeUInt32LE(z.length, 20); c.writeUInt32LE(data.length, 24); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(at, 42); parts.push(head, n, z); list.push(c, n); at += 30 + n.length + z.length; } const end = Buffer.alloc(22), dirs = Buffer.concat(list); end.writeUInt32LE(0x06054b50); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(dirs.length, 12); end.writeUInt32LE(at, 16); return Buffer.concat([...parts, dirs, end]); };
const shapes = await brushes.readProcreate(buffer(zip([['AAA/Shape.png', Buffer.from('one')], ['AAA/Grain.png', Buffer.from('no')], ['BBB/Shape.png', Buffer.from('two')], ['BBB/Reset/Shape.png', Buffer.from('no')]])));
assert.deepEqual(await Promise.all(shapes.map(s => s.text())), ['one', 'two']);
console.log('Artwork extras passed.');
