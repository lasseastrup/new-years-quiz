// ─────────────────────────────────────────────────────────────────────────────
//  Many files in one: a zip without any squeezing (pictures don't get smaller
//  anyway), so that everything can be saved with a single press.
// ─────────────────────────────────────────────────────────────────────────────

const CRC = new Uint32Array(256).map((_, i) => {
  let c = i;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c;
});
function crc32(data: Uint8Array): number {
  let c = 0xffffffff;
  for (const b of data) c = CRC[(c ^ b) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

export interface ZipFile {
  /** With folders, if you like: "album/01.jpg". */
  name: string;
  data: Blob;
  at?: Date;
}

export async function zip(files: ZipFile[]): Promise<Blob> {
  const parts: BlobPart[] = [];
  const index: BlobPart[] = [];
  const names = new Set<string>();
  let offset = 0;
  let size = 0;
  let count = 0;
  for (const f of files) {
    const bytes = new Uint8Array(await f.data.arrayBuffer());
    let name = f.name;
    for (let i = 2; names.has(name); i++) name = f.name.replace(/(\.\w+)?$/, ` (${i})$1`);
    names.add(name);
    const label = new TextEncoder().encode(name);
    const d = f.at ?? new Date();
    const time = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
    const date = ((Math.max(1980, d.getFullYear()) - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
    // what both headers say: version, "names are in UTF-8", not compressed, when, checksum, sizes
    const about = new DataView(new ArrayBuffer(26));
    about.setUint16(0, 20, true);
    about.setUint16(2, 0x0800, true);
    about.setUint16(4, 0, true);
    about.setUint16(6, time, true);
    about.setUint16(8, date, true);
    about.setUint32(10, crc32(bytes), true);
    about.setUint32(14, bytes.length, true);
    about.setUint32(18, bytes.length, true);
    about.setUint16(22, label.length, true);
    about.setUint16(24, 0, true);
    parts.push(new Uint8Array([0x50, 0x4b, 3, 4]), about.buffer, label, bytes);
    const more = new DataView(new ArrayBuffer(14));
    more.setUint32(10, offset, true);
    index.push(new Uint8Array([0x50, 0x4b, 1, 2, 20, 0]), about.buffer, more.buffer, label);
    offset += 30 + label.length + bytes.length;
    size += 46 + label.length;
    count++;
  }
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, count, true);
  end.setUint16(10, count, true);
  end.setUint32(12, size, true);
  end.setUint32(16, offset, true);
  return new Blob([...parts, ...index, end.buffer], { type: 'application/zip' });
}

/** Hand the browser something to put in the downloads folder. */
export function download(data: Blob, name: string): void {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(data);
  a.download = name;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
}
