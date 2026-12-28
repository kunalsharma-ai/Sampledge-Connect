import { inflateRawSync, inflateSync } from 'node:zlib';

/**
 * Small readers for the container formats that carry hidden content: ZIP (also every modern
 * Office file), OLE (Office before 2007, embedded objects, MSI), PDF and compressed VBA. They only
 * read, never run anything, check every offset, and stop at a budget, so a broken or hostile
 * file can't make the server loop or run out of memory (docs/security.md → Files).
 */

/** How much may still be unpacked for one upload, over all levels. */
export interface Budget {
  bytes: number;
  entries: number;
}
export class BudgetError extends Error {}

// ─── ZIP ────────────────────────────────────────────────────────────────────

export interface ZipEntry {
  name: string;
  encrypted: boolean;
  method: number;
  packed: number;
  size: number;
  offset: number;
}

/** The end-of-directory record, searched from the end like every unzip program does. */
export function zipEnd(b: Buffer): number {
  const from = Math.max(0, b.length - 65_557);
  for (let i = b.length - 22; i >= from; i--)
    if (b.readUInt32LE(i) === 0x06054b50 && i + 22 + b.readUInt16LE(i + 20) <= b.length) return i;
  return -1;
}

/** The entries of a ZIP, or null when its directory is damaged. */
export function zipEntries(b: Buffer, max: number): ZipEntry[] | null {
  const end = zipEnd(b);
  if (end < 0) return null;
  const count = b.readUInt16LE(end + 10);
  const dirSize = b.readUInt32LE(end + 12);
  let p = b.readUInt32LE(end + 16);
  // ZIP64 and files with something in front: the directory sits right before its end record.
  if (p === 0xffffffff || p + dirSize > b.length || b.readUInt32LE(p) !== 0x02014b50)
    p = end - dirSize;
  const shift = p - b.readUInt32LE(end + 16);
  const out: ZipEntry[] = [];
  if (p < 0) return null;
  while (p + 46 <= b.length && b.readUInt32LE(p) === 0x02014b50) {
    if (out.length >= max) throw new BudgetError('Too many files inside');
    const n = b.readUInt16LE(p + 28);
    out.push({
      name: b.subarray(p + 46, p + 46 + n).toString('utf8'),
      encrypted: (b.readUInt16LE(p + 8) & 1) === 1,
      method: b.readUInt16LE(p + 10),
      packed: b.readUInt32LE(p + 20),
      size: b.readUInt32LE(p + 24),
      offset: b.readUInt32LE(p + 42) + (shift > 0 ? shift : 0),
    });
    p += 46 + n + b.readUInt16LE(p + 30) + b.readUInt16LE(p + 32);
  }
  return out.length || count === 0 ? out : null;
}

/** One entry's bytes; null when it can't be read (damaged, or a method Node doesn't know). */
export function zipRead(b: Buffer, e: ZipEntry, budget: Budget): Buffer | null {
  if (e.offset + 30 > b.length || b.readUInt32LE(e.offset) !== 0x04034b50) return null;
  const start = e.offset + 30 + b.readUInt16LE(e.offset + 26) + b.readUInt16LE(e.offset + 28);
  const raw = b.subarray(start, start + e.packed);
  if (e.method === 0) return spend(budget, raw);
  if (e.method !== 8) return null;
  // The size written in the directory is only a claim: what counts is what comes out.
  return unpack(() => inflateRawSync(raw, { maxOutputLength: Math.max(1, budget.bytes) }), budget);
}

function spend(budget: Budget, out: Buffer): Buffer {
  budget.bytes -= out.length;
  if (budget.bytes < 0) throw new BudgetError('Unpacks to too much');
  return out;
}

/** Runs a decompressor within the budget; null when the data is damaged. */
export function unpack(job: () => Buffer, budget: Budget): Buffer | null {
  try {
    return spend(budget, job());
  } catch (e) {
    if (e instanceof BudgetError) throw e;
    if ((e as { code?: string }).code === 'ERR_BUFFER_TOO_LARGE')
      throw new BudgetError('Unpacks to too much');
    return null;
  }
}

// ─── TAR ────────────────────────────────────────────────────────────────────

export function tarEntries(b: Buffer, max: number): { name: string; data: Buffer }[] {
  const out: { name: string; data: Buffer }[] = [];
  for (let p = 0; p + 512 <= b.length;) {
    const text = (a: number, n: number) =>
      b
        .subarray(p + a, p + a + n)
        .toString('utf8')
        .replace(/\0.*$/s, '');
    const name = text(0, 100);
    const size = parseInt(text(124, 12).trim() || '0', 8);
    if (!name || !Number.isFinite(size) || size < 0) break;
    if (out.length >= max) throw new BudgetError('Too many files inside');
    if (/[0\0]/.test(String.fromCharCode(b[p + 156]!)))
      out.push({ name, data: b.subarray(p + 512, p + 512 + size) });
    p += 512 + Math.ceil(size / 512) * 512;
  }
  return out;
}

// ─── OLE compound files ─────────────────────────────────────────────────────

export interface OleStream {
  name: string;
  read(): Buffer;
}
export interface OleFile {
  streams: OleStream[];
  /** Class id of the root, lower-case hex. */
  classId: string;
}

export function readOle(b: Buffer): OleFile | null {
  if (b.length < 512 || b.readUInt32BE(0) !== 0xd0cf11e0) return null;
  const size = 1 << b.readUInt16LE(30);
  const mini = 1 << b.readUInt16LE(32);
  if (![512, 4096].includes(size) || mini !== 64) return null;
  const at = (n: number) => b.subarray((n + 1) * size, (n + 2) * size);
  const sectors = Math.ceil(b.length / size);
  // Sector numbers of the allocation table: 109 in the header, the rest in a chain.
  const fatSectors: number[] = [];
  for (let i = 0; i < 109; i++) fatSectors.push(b.readUInt32LE(76 + i * 4));
  let next = b.readUInt32LE(68);
  for (let i = 0; next < sectors && i < 256; i++) {
    const s = at(next);
    if (s.length < size) break;
    for (let j = 0; j < size / 4 - 1; j++) fatSectors.push(s.readUInt32LE(j * 4));
    next = s.readUInt32LE(size - 4);
  }
  const fat: number[] = [];
  for (const n of fatSectors) {
    if (n >= sectors) continue;
    const s = at(n);
    for (let j = 0; j + 4 <= s.length; j += 4) fat.push(s.readUInt32LE(j));
  }
  const chain = (start: number, table: number[], get: (n: number) => Buffer): Buffer => {
    const parts: Buffer[] = [];
    const seen = new Set<number>();
    for (let n = start; n < table.length && !seen.has(n); n = table[n]!) {
      seen.add(n);
      parts.push(get(n));
    }
    return Buffer.concat(parts);
  };
  const dir = chain(b.readUInt32LE(48), fat, at);
  const miniTable: number[] = [];
  const miniFat = chain(b.readUInt32LE(60), fat, at);
  for (let j = 0; j + 4 <= miniFat.length; j += 4) miniTable.push(miniFat.readUInt32LE(j));
  let miniData: Buffer | null = null;
  const streams: OleStream[] = [];
  let classId = '';
  let rootStart = 0xffffffff;
  for (let p = 0; p + 128 <= dir.length && streams.length < 5000; p += 128) {
    const type = dir[p + 66];
    const len = Math.max(0, dir.readUInt16LE(p + 64) - 2);
    const name = dir.subarray(p, p + Math.min(len, 62)).toString('utf16le');
    const start = dir.readUInt32LE(p + 116);
    const bytes = dir.readUInt32LE(p + 120);
    if (type === 5) {
      classId = dir.subarray(p + 80, p + 96).toString('hex');
      rootStart = start;
    } else if (type === 1) streams.push({ name, read: () => Buffer.alloc(0) });
    else if (type === 2)
      streams.push({
        name,
        read: () => {
          if (bytes >= b.readUInt32LE(56)) return chain(start, fat, at).subarray(0, bytes);
          miniData ??= chain(rootStart, fat, at);
          const m = miniData;
          return chain(start, miniTable, (n) => m.subarray(n * 64, n * 64 + 64)).subarray(0, bytes);
        },
      });
  }
  return { streams, classId };
}

// ─── VBA ────────────────────────────────────────────────────────────────────

/** Macro source is stored compressed (MS-OVBA 2.4.1). Reads every module it finds in a stream. */
export function vbaSource(b: Buffer): string {
  // Every module starts with "Attribute VB_Name", whose first letters are never compressed.
  const mark = Buffer.from('\0Attribut', 'latin1');
  let out = '';
  for (let i = b.indexOf(mark); i >= 3 && out.length < 2_000_000; i = b.indexOf(mark, i + 1))
    if (b[i - 3] === 1) out += `${decompressVba(b, i - 3)}\n`;
  return out;
}

function decompressVba(b: Buffer, start: number): string {
  const out: number[] = [];
  let p = start + 1;
  while (p + 2 <= b.length && out.length < 1_000_000) {
    const head = b.readUInt16LE(p);
    if (((head >> 12) & 7) !== 3) break;
    const end = Math.min(b.length, p + (head & 0xfff) + 3);
    const chunk = out.length;
    p += 2;
    if (!(head & 0x8000)) {
      while (p < end) out.push(b[p++]!);
      continue;
    }
    while (p < end) {
      const flags = b[p++]!;
      for (let bit = 0; bit < 8 && p < end; bit++) {
        if (!((flags >> bit) & 1)) {
          out.push(b[p++]!);
          continue;
        }
        if (p + 2 > end) return Buffer.from(out).toString('latin1');
        const token = b.readUInt16LE(p);
        p += 2;
        const bits = Math.max(4, Math.ceil(Math.log2(Math.max(1, out.length - chunk))));
        const length = (token & (0xffff >> bits)) + 3;
        const back = (token >> (16 - bits)) + 1;
        if (back > out.length) return Buffer.from(out).toString('latin1');
        for (let k = 0; k < length; k++) out.push(out[out.length - back]!);
      }
    }
  }
  return Buffer.from(out).toString('latin1');
}

// ─── PDF ────────────────────────────────────────────────────────────────────

export interface PdfParts {
  /** Every object dictionary, also those packed in object streams; names written plainly. */
  structure: string;
  /** Files attached inside. */
  files: Buffer[];
}

/** `/J#61vaScript` is the same name as `/JavaScript`. */
const plainNames = (s: string) =>
  s.replace(/#([0-9a-fA-F]{2})/g, (_, h: string) => String.fromCharCode(parseInt(h, 16)));

export function readPdf(b: Buffer, budget: Budget): PdfParts {
  let structure = '';
  const files: Buffer[] = [];
  let last = 0;
  const word = Buffer.from('stream');
  const endWord = Buffer.from('endstream');
  for (let i = b.indexOf(word); i >= 0; i = b.indexOf(word, last)) {
    const dict = plainNames(b.subarray(last, i).toString('latin1'));
    structure += dict;
    let start = i + 6;
    if (b[start] === 0x0d) start++;
    if (b[start] === 0x0a) start++;
    const end = b.indexOf(endWord, start);
    if (end < 0) {
      last = i + 6;
      break;
    }
    last = end + 9;
    const own = dict.slice(Math.max(0, dict.lastIndexOf(' obj')));
    const packed = /\/ObjStm\b/.test(own);
    const file = /\/EmbeddedFile\b/.test(own);
    const script = /\/JavaScript\b|\/JS\b/.test(own);
    if (!packed && !file && !script) continue;
    const raw = b.subarray(start, end);
    const data = /\/(FlateDecode|Fl)\b/.test(own)
      ? unpack(() => inflateSync(raw, { maxOutputLength: Math.max(1, budget.bytes) }), budget)
      : raw;
    if (!data) continue;
    if (file) files.push(data);
    else structure += `\n${plainNames(data.toString('latin1'))}\n`;
  }
  structure += plainNames(b.subarray(last).toString('latin1'));
  return { structure, files };
}
