export const PORTFOLIO_IMAGE_LIMIT = 100;
export const isPortfolioImage = (file: File) => ['image/jpeg', 'image/png', 'image/webp'].includes(file.type);

const isFileEntry=(entry:FileSystemEntry):entry is FileSystemFileEntry=>entry.isFile;
const isDirectoryEntry=(entry:FileSystemEntry):entry is FileSystemDirectoryEntry=>entry.isDirectory;

// Directory readers return batches; keep reading until the browser returns an empty batch.
export async function droppedPortfolioFiles(transfer: DataTransfer): Promise<File[]> {
  const items = Array.from(transfer.items || []);
  const roots = items.map(item => item.webkitGetAsEntry?.()).filter((entry):entry is FileSystemEntry=>entry!=null);
  if (!roots.length) return Array.from(transfer.files);
  const files: File[] = [];
  async function walk(entry: FileSystemEntry) {
    if (isFileEntry(entry)) {
      const file = await new Promise<File>((resolve, reject) => entry.file(resolve, reject));
      if (isPortfolioImage(file)) files.push(file);
      if (files.length > PORTFOLIO_IMAGE_LIMIT) throw new Error(`Choose up to ${PORTFOLIO_IMAGE_LIMIT} images per example. Split larger folders into separate examples.`);
    } else if(isDirectoryEntry(entry)) {
      const reader = entry.createReader();
      while (true) {
        const batch = await new Promise<FileSystemEntry[]>((resolve, reject) => reader.readEntries(resolve, reject));
        if (!batch.length) break;
        for (const child of batch) await walk(child);
      }
    }
  }
  for (const root of roots) await walk(root);
  return files;
}

export function uniquePortfolioImages(files: File[]): File[] {
  const seen = new Set<string>();
  return files.filter(file => {
    const key = `${file.webkitRelativePath || file.name}:${file.size}:${file.lastModified}`;
    if (!isPortfolioImage(file) || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
