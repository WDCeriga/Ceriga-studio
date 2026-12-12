/** Read every selected original without rasterising or resizing its bytes. */
export async function readArtworkUploads(files: File[]): Promise<string[]> {
 return Promise.all(files.map(file => new Promise<string>((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error('Artwork could not be read.'));
  reader.onerror = reader.onabort = () => reject(new Error('Artwork could not be read.'));
  reader.readAsDataURL(file);
 })));
}
