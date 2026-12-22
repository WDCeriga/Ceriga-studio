/**
 * A plain ZIP (stored, no compression) for the tech pack download: the PDF plus a folder of PNG files.
 * PNG and PDF are already compressed, so storing them keeps this small and fast.
 */
export type ZipEntry = { path: string; data: Uint8Array };

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

export function crc32(data: Uint8Array) {
  let crc = 0xFFFFFFFF;
  for (let i = 0; i < data.length; i++) crc = CRC_TABLE[(crc ^ data[i]) & 0xFF] ^ (crc >>> 8);
  return (crc ^ 0xFFFFFFFF) >>> 0;
}

/** Date and time in the format ZIP stores (local time). */
function dosTime(date: Date) {
  const time = (date.getHours() << 11) | (date.getMinutes() << 5) | Math.floor(date.getSeconds() / 2);
  const day = ((date.getFullYear() - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate();
  return { time, day };
}

export function makeZip(entries: ZipEntry[], date = new Date()): Blob {
  const encoder = new TextEncoder();
  const { time, day } = dosTime(date);
  const parts: BlobPart[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  for (const entry of entries) {
    const name = encoder.encode(entry.path);
    const crc = crc32(entry.data), size = entry.data.length;
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034B50, true); local.setUint16(4, 20, true); local.setUint16(6, 0x0800, true); local.setUint16(8, 0, true);
    local.setUint16(10, time, true); local.setUint16(12, day, true); local.setUint32(14, crc, true);
    local.setUint32(18, size, true); local.setUint32(22, size, true); local.setUint16(26, name.length, true); local.setUint16(28, 0, true);
    parts.push(local.buffer, name, entry.data as unknown as BlobPart);
    const record = new DataView(new ArrayBuffer(46));
    record.setUint32(0, 0x02014B50, true); record.setUint16(4, 20, true); record.setUint16(6, 20, true); record.setUint16(8, 0x0800, true);
    record.setUint16(10, 0, true); record.setUint16(12, time, true); record.setUint16(14, day, true); record.setUint32(16, crc, true);
    record.setUint32(20, size, true); record.setUint32(24, size, true); record.setUint16(28, name.length, true);
    record.setUint32(42, offset, true);
    const header = new Uint8Array(46 + name.length); header.set(new Uint8Array(record.buffer)); header.set(name, 46);
    central.push(header);
    offset += 30 + name.length + size;
  }
  const centralSize = central.reduce((sum, item) => sum + item.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054B50, true); end.setUint16(8, entries.length, true); end.setUint16(10, entries.length, true);
  end.setUint32(12, centralSize, true); end.setUint32(16, offset, true);
  return new Blob([...parts, ...central as unknown as BlobPart[], end.buffer], { type: 'application/zip' });
}

/** A data URL (or an http/blob URL) as bytes for the zip. */
export async function bytesOf(url: string): Promise<Uint8Array | undefined> {
  try { return new Uint8Array(await (await fetch(url)).arrayBuffer()); } catch { return undefined; }
}

/** A name that works as a file name everywhere. */
export const fileSafe = (value: string, fallback = 'file') => value.replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60) || fallback;
