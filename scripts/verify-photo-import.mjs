/* A garment photo brings its print and its contrast thread over, and its measurements reshape the drawing. */
import assert from 'node:assert/strict';
import { build } from 'esbuild';
const made = await build({ stdin: { contents: "export * from './src/app/lib/photoGarment';export * from './src/app/lib/photoArtwork';export { readAsPhoto, shadedPanels } from './src/app/lib/designSource'", resolveDir: '.', loader: 'ts' }, bundle: true, format: 'esm', write: false });
const { photoGarmentMask, readPhotoArtwork, cutArtwork, alignPhotoGarment, centrePrint, onArtwork, readAsPhoto, shadedPanels } = await import('data:text/javascript;base64,' + Buffer.from(made.outputFiles[0].text).toString('base64'));

const W = 640, H = 560, blue = [42, 84, 160], orange = [208, 112, 58], wall = [168, 166, 162], white = [238, 238, 236];
let seed = 7; const noise = () => (seed = seed * 16807 % 2147483647) / 2147483647 - .5;
const within = (x, y, [x1, y1, x2, y2]) => x >= x1 && x < x2 && y >= y1 && y < y2;
/** A blue top on a rough wall, painted with whatever each test asks for. */
function photo(paint) {
  const px = new Uint8ClampedArray(W * H * 4), truth = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const hood = y >= 24 && y < 170 && Math.abs(x - 320) < 90 + (y - 24) * .4, on = hood || within(x, y, [190, 170, 450, 530]) || within(x, y, [90, 190, 190, 500]) || within(x, y, [450, 190, 550, 500]);
    const colour = on ? paint(x, y) ?? blue : wall, grain = noise() * (on ? 8 : 26), p = (y * W + x) * 4;
    truth[y * W + x] = on ? 1 : 0; for (let c = 0; c < 3; c++) px[p + c] = colour[c] + grain; px[p + 3] = 255;
  }
  return { px, truth };
}
const letters = [[232, 60, 268, 160], [286, 40, 322, 160], [340, 40, 376, 160], [392, 60, 440, 160]];
const print = (x, y) => letters.some(box => within(x, y, box)) ? orange : undefined;
const seam = (x, y) => within(x, y, [250, 350, 390, 353]) || within(x, y, [190, 500, 450, 503]) || within(x, y, [190, 190, 193, 340]) || within(x, y, [447, 190, 450, 340]) ? orange : undefined;
const near = (hex, colour, gap) => { const n = parseInt(hex.slice(1), 16); return Math.hypot((n >> 16) - colour[0], (n >> 8 & 255) - colour[1], (n & 255) - colour[2]) < gap; };

{ // Lettering on the hood, thread on the seams.
  const { px, truth } = photo((x, y) => print(x, y) ?? seam(x, y)), mask = photoGarmentMask(px, W, H);
  assert.ok(mask, 'the garment is found on a rough wall');
  let lost = 0, all = 0; for (let y = 60; y < 160; y++) for (let x = 0; x < W; x++) if (print(x, y) && truth[y * W + x]) { all++; if (!mask[y * W + x]) lost++; }
  assert.ok(lost / all < .03, `lettering is not cut away with the background (${lost} of ${all})`);
  const read = readPhotoArtwork(px, truth, W, H, blue, {});
  assert.equal(read.groups.length, 1, 'the letters are one print');
  const [group] = read.groups;
  assert.ok(group.x0 < 240 && group.x1 > 430 && group.y0 < 50 && group.y1 > 150 && group.y1 < 190, 'the print is the whole word and nothing else');
  assert.ok(read.thread && near(read.thread.colour, orange, 45), `the thread is orange: ${read.thread?.colour}`);
  const cut = cutArtwork({ data: px, width: W, height: H }, group, 1, W, H, blue); let solid = 0, stained = 0;
  for (let p = 0; p < cut.data.length; p += 4) if (cut.data[p + 3] > 200) { solid++; if (cut.data[p + 2] > cut.data[p]) stained++; }
  assert.ok(solid > 9000 && stained / solid < .01, 'the cut print is its own ink, with the fabric gone');
}
{ // A plain garment has neither.
  const { px, truth } = photo(() => undefined), read = readPhotoArtwork(px, truth, W, H, blue, {});
  assert.equal(read.groups.length, 0, 'a plain garment has no print'); assert.equal(read.thread, undefined, 'and no contrast thread');
}
{ // A white sleeve is a colour panel, not a print.
  const { px, truth } = photo((x, y) => within(x, y, [90, 190, 190, 500]) ? white : undefined), read = readPhotoArtwork(px, truth, W, H, blue, {});
  assert.equal(read.groups.length, 0, 'a contrast sleeve is not a print');
}
{ // A cropped photo: the drawing shows a little more of the garment than the photo did, and the print keeps its place.
  const { truth } = photo(() => undefined), top = 80, cropped = new Uint8Array(W * (H - top));
  for (let y = top; y < H; y++) cropped.set(truth.subarray(y * W, y * W + W), (y - top) * W);
  const drawing = { data: truth, width: W, height: H }, box = { x: 90 / W, y: 24 / H, width: 460 / W, height: 506 / H }, shot = { data: cropped, width: W, height: H - top };
  const extent = { x: 90 / W, y: 0, width: 460 / W, height: (530 - top) / (H - top) }, word = { x: 232 / W, y: 0, width: 208 / W, height: (160 - top) / (H - top) };
  const place = garment => ({ x: (word.x - garment.x) / garment.width * box.width + box.x, y: (word.y + word.height - garment.y) / garment.height * box.height + box.y, width: word.width / garment.width * box.width });
  const placed = place(centrePrint(shot, drawing, alignPhotoGarment(shot, drawing, extent, box), box, word)), squashed = place(extent);
  assert.ok(Math.abs(placed.y - 160 / H) < .035 && Math.abs(placed.x + placed.width / 2 - 336 / W) < .025, `the print lands where it was: ${JSON.stringify(placed)}`);
  assert.ok(Math.abs(placed.y - 160 / H) < Math.abs(squashed.y - 160 / H), 'and better than stretching the crop would');
}
{ // A hoodie photographed on white: a fold's shadow is not a print, and the panel under the snap flap is not darker cloth.
  const part = (id, semanticType, bounds, sourceColor) => ({ id, semanticType, bounds, sourceColor, color: sourceColor, view: 'front' });
  const parts = [part('chest', 'yoke', [.324, .191, .452, .295], '#6a6a68'), part('centre', 'body', [.365, .195, .672, .89], '#bbbab4'), part('inside', 'lining', [.355, .092, .646, .163], '#5a5a56'), part('zip', 'zip', [.35, .295, .4375, .944], '#4d4e48')];
  const colour = list => Object.fromEntries(list.map(item => [item.id, item.color]));
  assert.deepEqual(colour(shadedPanels(parts, 'front')), { chest: '#bbbab4', centre: '#bbbab4', inside: '#5a5a56', zip: '#4d4e48' }, 'only the shaded panel changes');
  const contrast = parts.map(item => item.id === 'chest' ? { ...item, sourceColor: '#8a1c1c', color: '#8a1c1c' } : item);
  assert.equal(colour(shadedPanels(contrast, 'front')).chest, '#8a1c1c', 'a panel in another colour keeps it');
  const black = parts.map(item => item.id === 'chest' ? { ...item, sourceColor: '#141414', color: '#141414' } : item);
  assert.equal(colour(shadedPanels(black, 'front')).chest, '#141414', 'a black panel stays black');
  const garment = texturedSurface => ({ manifest: {}, inputDetection: { mode: 'photo', indicators: { texturedSurface } } });
  assert.ok(readAsPhoto(garment(true), 'front') && !readAsPhoto(garment(false), 'front'), 'a flat drawing is not taken for a photo');
  const shadow = { x: .7, y: .586, width: .043, height: .102 };
  assert.ok(!onArtwork(shadow, []) && !onArtwork(shadow, [[.3, .3, .5, .5]]) && onArtwork(shadow, [[.65, .5, .8, .7]]), 'only what the reader saw as artwork is kept');
}
console.log('Photo import verified: prints, thread, panels and placement.');
