/** Turning part of an image into a pattern swatch: crop a square, optionally blend its edges so it repeats without seams. */

const load = (src: string) => new Promise<HTMLImageElement>((resolve, reject) => {
  const image = new Image();
  image.onload = () => resolve(image);
  image.onerror = () => reject(new Error('This image could not be loaded.'));
  image.src = src;
});
const canvasOf = (size: number) => { const canvas = document.createElement('canvas'); canvas.width = canvas.height = size; const ctx = canvas.getContext('2d'); if (!ctx) throw new Error('Image editing is not available here.'); return { canvas, ctx }; };

/** The square at (x, y, size) in the image's own pixels, scaled to `out` pixels. */
export async function cropSwatch(src: string, box: { x: number; y: number; size: number }, out = 768) {
  const image = await load(src), size = Math.round(Math.min(out, Math.max(64, box.size * 2)));
  const { canvas, ctx } = canvasOf(size);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(image, box.x, box.y, box.size, box.size, 0, 0, size, size);
  return canvas.toDataURL('image/png');
}

/**
 * Seamless: the tile shifted by half wraps cleanly at its edges but has a cross in the middle;
 * the original is laid over that cross, fading out towards the edges, so neither seam shows.
 */
export async function makeSeamless(src: string) {
  const image = await load(src), size = image.naturalWidth, half = size / 2;
  const { canvas, ctx } = canvasOf(size);
  for (const [dx, dy] of [[-half, -half], [half, -half], [-half, half], [half, half]]) ctx.drawImage(image, dx, dy, size, size);
  const { canvas: top, ctx: topCtx } = canvasOf(size);
  topCtx.drawImage(image, 0, 0, size, size);
  topCtx.globalCompositeOperation = 'destination-in';
  const fade = size * 0.22;
  const across = topCtx.createLinearGradient(0, 0, size, 0), down = topCtx.createLinearGradient(0, 0, 0, size);
  for (const gradient of [across, down]) { gradient.addColorStop(0, 'rgba(0,0,0,0)'); gradient.addColorStop(fade / size, 'rgba(0,0,0,1)'); gradient.addColorStop(1 - fade / size, 'rgba(0,0,0,1)'); gradient.addColorStop(1, 'rgba(0,0,0,0)'); }
  topCtx.fillStyle = across; topCtx.fillRect(0, 0, size, size);
  topCtx.fillStyle = down; topCtx.fillRect(0, 0, size, size);
  ctx.drawImage(top, 0, 0);
  return canvas.toDataURL('image/png');
}
