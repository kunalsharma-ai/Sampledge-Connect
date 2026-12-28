import { extensionOf } from '@sampledge/contracts';

/** What a file really is, read from its bytes. Its name and the type a client sends are only claims. */
export type Family =
  | 'image'
  | 'video'
  | 'audio'
  | 'document'
  | 'archive'
  | 'program'
  | 'shortcut'
  | 'disk'
  | 'html'
  | 'svg'
  | 'text'
  | 'data'
  | 'unknown';
export interface RealType {
  id: string;
  family: Family;
}

const T = (id: string, family: Family): RealType => ({ id, family });

/** [offset, bytes as latin1, type] */
const SIGNATURES: [number, string, RealType][] = [
  [0, '\x7fELF', T('elf', 'program')],
  [0, '\xfe\xed\xfa\xce', T('macho', 'program')],
  [0, '\xfe\xed\xfa\xcf', T('macho', 'program')],
  [0, '\xce\xfa\xed\xfe', T('macho', 'program')],
  [0, '\xcf\xfa\xed\xfe', T('macho', 'program')],
  [0, '\xca\xfe\xba\xbe', T('java', 'program')],
  [0, 'dex\n', T('dex', 'program')],
  [0, 'Cr24', T('crx', 'program')],
  [0, '!<arch>\ndebian', T('deb', 'program')],
  [0, '\xed\xab\xee\xdb', T('rpm', 'program')],
  [0, 'ITSF', T('chm', 'program')],
  [0, 'L\0\0\0\x01\x14\x02\0', T('lnk', 'shortcut')],
  [0, '%PDF-', T('pdf', 'document')],
  [0, '{\\rt', T('rtf', 'document')],
  [0, '\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1', T('ole', 'document')],
  [0, 'PK\x03\x04', T('zip', 'archive')],
  [0, 'PK\x05\x06', T('zip', 'archive')],
  [0, 'Rar!\x1a\x07', T('rar', 'archive')],
  [0, "7z\xbc\xaf'\x1c", T('7z', 'archive')],
  [0, '\x1f\x8b', T('gz', 'archive')],
  [0, 'BZh', T('bz2', 'archive')],
  [0, '\xfd7zXZ\0', T('xz', 'archive')],
  [0, '(\xb5/\xfd', T('zst', 'archive')],
  [0, 'MSCF', T('cab', 'archive')],
  [257, 'ustar', T('tar', 'archive')],
  [32769, 'CD001', T('iso', 'disk')],
  [0, 'vhdxfile', T('vhdx', 'disk')],
  [0, 'conectix', T('vhd', 'disk')],
  [0, 'KDMV', T('vmdk', 'disk')],
  [0, '\x89PNG\r\n\x1a\n', T('png', 'image')],
  [0, '\xff\xd8\xff', T('jpg', 'image')],
  [0, 'GIF8', T('gif', 'image')],
  [8, 'WEBP', T('webp', 'image')],
  [0, 'BM', T('bmp', 'image')],
  [0, 'II*\0', T('tif', 'image')],
  [0, 'MM\0*', T('tif', 'image')],
  [0, '8BPS', T('psd', 'image')],
  [0, '\0\0\x01\0', T('ico', 'image')],
  [0, '\0\0\0\x0cJXL ', T('jxl', 'image')],
  [0, '\0\0\0\x0cjP  ', T('jp2', 'image')],
  [8, 'AVI ', T('avi', 'video')],
  [0, '\x1aE\xdf\xa3', T('mkv', 'video')],
  [0, 'FLV', T('flv', 'video')],
  [0, '\0\0\x01\xba', T('mpg', 'video')],
  [0, '\0\0\x01\xb3', T('mpg', 'video')],
  [0, '0&\xb2u\x8ef\xcf\x11', T('wmv', 'video')],
  [8, 'WAVE', T('wav', 'audio')],
  [0, 'OggS', T('ogg', 'audio')],
  [0, 'ID3', T('mp3', 'audio')],
  [0, 'fLaC', T('flac', 'audio')],
  [0, '#!AMR', T('amr', 'audio')],
  [0, 'MThd', T('mid', 'audio')],
  [8, 'AIFF', T('aiff', 'audio')],
  // Files of research, design and office programs: data, nothing runs in them.
  [0, '$FL2', T('sav', 'data')],
  [0, '$FL3', T('zsav', 'data')],
  [0, '<stata_dta>', T('dta', 'data')],
  [0, 'SQLite format 3\0', T('sqlite', 'data')],
  [0, 'AC10', T('dwg', 'data')],
  [0, 'PAR1', T('parquet', 'data')],
  [0, 'OTTO', T('otf', 'data')],
  [0, '\0\x01\0\0\0', T('ttf', 'data')],
  [0, 'wOFF', T('woff', 'data')],
  [0, 'wOF2', T('woff2', 'data')],
  [0, '%!PS', T('ps', 'data')],
  [0, '!BDN', T('pst', 'data')],
];

const starts = (b: Buffer, at: number, s: string) =>
  b.length >= at + s.length && b.subarray(at, at + s.length).toString('latin1') === s;

/** Reads as text (the end may cut a letter in half). */
function isPlain(b: Buffer): boolean {
  if (b.includes(0)) return false;
  try {
    new TextDecoder('utf-8', { fatal: true }).decode(b, { stream: true });
    return true;
  } catch {
    return false;
  }
}

/** A Windows program: "MZ" and a real PE header where it points to ("MZ" alone can be text). */
export function isPe(b: Buffer, at = 0): boolean {
  if (b.length < at + 64 || b[at] !== 0x4d || b[at + 1] !== 0x5a) return false;
  const pe = at + b.readUInt32LE(at + 60);
  return pe + 4 <= b.length && starts(b, pe, 'PE\0\0');
}

const MP4_AUDIO = /^(M4A |M4B |M4P )/;
const MP4_IMAGE = /^(avif|avis|heic|heix|hevc|mif1|msf1|heim|heis)/;

export function realType(b: Buffer): RealType {
  // DOS programs and cut-off Windows ones have no PE header; text doesn't have zero bytes here.
  if (isPe(b) || (starts(b, 0, 'MZ') && !isPlain(b.subarray(0, 64)))) return T('exe', 'program');
  if (starts(b, 4, 'ftyp')) {
    const brand = b.subarray(8, 12).toString('latin1');
    return MP4_IMAGE.test(brand)
      ? T('heif', 'image')
      : MP4_AUDIO.test(brand)
        ? T('m4a', 'audio')
        : T('mp4', 'video');
  }
  for (const [at, sig, type] of SIGNATURES) if (starts(b, at, sig)) return type;
  // MP3 and AAC without a header start straight with a frame.
  if (b.length > 2 && b[0] === 0xff && (b[1]! & 0xe0) === 0xe0 && b[1] !== 0xff && b[1] !== 0xfe)
    return T('mp3', 'audio');
  const text = asText(b);
  if (text === null) return T('unknown', 'unknown');
  const head = text.trimStart().slice(0, 2000);
  if (/^(<\?xml[^>]*>\s*)?(<!--[\s\S]*?-->\s*)*(<!doctype svg[^>]*>\s*)?<svg[\s>]/i.test(head))
    return T('svg', 'svg');
  if (
    /^(<!--[\s\S]*?-->\s*)*<(!doctype html|html|head|body|script|iframe|meta|title)\b/i.test(head)
  )
    return T('html', 'html');
  if (/^\[InternetShortcut\]/i.test(head)) return T('url', 'shortcut');
  return T('txt', 'text');
}

/** The text of a file, or null when it isn't text. UTF-16 with a mark counts. */
export function asText(b: Buffer): string | null {
  if (b.length >= 2 && b[0] === 0xff && b[1] === 0xfe) return b.toString('utf16le');
  if (b.length >= 2 && b[0] === 0xfe && b[1] === 0xff && b.length % 2 === 0)
    return Buffer.from(b).swap16().toString('utf16le');
  const head = b.subarray(0, 64 * 1024);
  if (head.includes(0)) return null;
  let odd = 0;
  for (const c of head)
    if (c < 32 && c !== 9 && c !== 10 && c !== 12 && c !== 13 && c !== 27) odd++;
  return odd > head.length / 100 ? null : b.toString('utf8');
}

export const PROGRAM_EXT = new Set(
  'exe msi msix msp mst dll com scr cpl sys drv ocx pif jar jnlp class apk aab xapk ipa app dmg pkg deb rpm appimage bat cmd ps1 psm1 psd1 vbs vbe vb wsf wsh ws hta js jse mjs sh bash csh ksh command run scpt applescript reg inf gadget chm crx xpi msc sct shb diagcab appref-ms application'.split(
    ' ',
  ),
);
export const SHORTCUT_EXT = new Set('lnk url desktop scf library-ms search-ms webloc'.split(' '));
const DISK_EXT = new Set('iso img vhd vhdx vmdk'.split(' '));
/** Script types that start with a double click on Windows. */
export const CLICK_SCRIPT_EXT = new Set(
  'bat cmd ps1 vbs vbe wsf wsh ws hta js jse scr pif com cpl reg sct'.split(' '),
);

/** Families a name may promise. Extensions not listed promise nothing. */
const PROMISES: Record<string, Family[]> = {};
const promise = (exts: string, ...f: Family[]) => exts.split(' ').forEach((e) => (PROMISES[e] = f));
promise('jpg jpeg png webp gif avif heic heif bmp tif tiff psd ico jxl jp2', 'image');
promise(
  'mp4 m4v mov webm mkv avi 3gp wmv flv mpg mpeg m4a aac mp3 wav ogg oga ogv opus flac amr weba aiff mid',
  'video',
  'audio',
);
promise('pdf rtf doc dot xls xlt ppt pps pot msg', 'document');
promise(
  'docx docm dotx dotm xlsx xlsm xlsb xltx xltm pptx pptm ppsx ppsm potx odt ods odp odg',
  'document',
);
promise('zip rar 7z tar gz tgz bz2 tbz xz txz zst cab', 'archive');
promise('txt csv tsv md json xml log srt vtt ini yml yaml eml ics vcf css sql', 'text');
promise('html htm xhtml mht mhtml', 'html', 'text');
promise('svg', 'svg');

export const promisedFamilies = (name: string): Family[] | null =>
  PROMISES[extensionOf(name)] ?? null;
export const isDiskName = (name: string) => DISK_EXT.has(extensionOf(name));

const TRICKY = new Set('exe scr bat cmd ps1 vbs vbe hta lnk jse wsf pif msi jar'.split(' '));
/** Names like "invoice.pdf.exe" and names that use a right-to-left mark to hide their end. */
export function trickyName(name: string): boolean {
  if (/[\u202a-\u202e\u2066-\u2069]/.test(name)) return true;
  const parts = name
    .toLowerCase()
    .split('.')
    .slice(1)
    .map((p) => p.trim());
  return parts.length > 1 && parts.some((p) => TRICKY.has(p));
}
