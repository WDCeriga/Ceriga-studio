/** Phone photos are huge: keep the long side at 1600 px. Drawing it again also drops the place and phone details inside it. */
export async function shrinkPhoto(file: Blob): Promise<Blob> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const s = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(img.naturalWidth * s)); c.height = Math.max(1, Math.round(img.naturalHeight * s));
    c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
    return await new Promise((resolve, reject) => c.toBlob(blob => blob ? resolve(blob) : reject(new Error('That photo could not be read.')), 'image/jpeg', 0.84));
  } finally { URL.revokeObjectURL(url); }
}
