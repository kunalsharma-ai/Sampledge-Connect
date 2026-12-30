import { DomUtils, parseDocument } from 'htmlparser2';
import { strFromU8, unzipSync } from 'fflate';
import { BookTextError, readPages, type BookText } from './book-text.js';

/** The files admins upload (docs/learning-hub.md → Digital library): checked by their bytes, never by their name. */

export const LIBRARY_FORMATS = ['epub', 'html'] as const;
export type LibraryFormat = (typeof LIBRARY_FORMATS)[number];
const UNPACKED_MOST = 120_000_000;
const FILES_MOST = 5000;

export interface BookFile extends BookText {
  /** What the file says about itself; the form offers it, a person decides. */
  about: { title: string; authors: string[]; lang: string; publisher: string };
  cover: Buffer | null;
  /** Pictures in the text are not shown by the reader; the admin is told. */
  pictures: number;
}

const attr = (e: { attribs: Record<string, string> } | null | undefined, k: string) =>
  e?.attribs[k] ?? '';
const all = (doc: ReturnType<typeof parseDocument>, name: string) =>
  DomUtils.findAll((e) => e.name === name || e.name.endsWith(`:${name}`), doc.children);
const xml = (s: string) => parseDocument(s, { xmlMode: true });
/** A path inside the archive, from the folder of the file that names it. */
function join(base: string, href: string): string {
  const out: string[] = [];
  let path = href.split('#')[0]!;
  try {
    path = decodeURIComponent(path);
  } catch {
    // Not encoded.
  }
  for (const p of [...base.split('/').slice(0, -1), ...path.split('/')])
    if (p === '..') out.pop();
    else if (p && p !== '.') out.push(p);
  return out.join('/');
}

export function readEpub(bytes: Buffer, lang: string, name = ''): BookFile {
  if (bytes.length < 4 || bytes.readUInt32LE(0) !== 0x04034b50)
    throw new BookTextError('This is not an EPUB file');
  let total = 0;
  let n = 0;
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(bytes, {
      filter: (f) => {
        total += f.originalSize;
        if (++n > FILES_MOST || total > UNPACKED_MOST)
          throw new BookTextError('The file is too large when it is opened');
        return /\.(x?html?|xml|opf|ncx|jpe?g|png|webp)$/i.test(f.name) || f.name === 'mimetype';
      },
    });
  } catch (e) {
    if (e instanceof BookTextError) throw e;
    throw new BookTextError('The EPUB file is damaged');
  }
  const text = (p: string) => (files[p] ? strFromU8(files[p]) : '');
  if (files['META-INF/encryption.xml'] && /EncryptedData/.test(text('META-INF/encryption.xml')) && !/font/i.test(text('META-INF/encryption.xml')))
    throw new BookTextError('This EPUB is locked by its publisher and can’t be used'); // prettier-ignore
  const opfPath = attr(all(xml(text('META-INF/container.xml')), 'rootfile')[0], 'full-path');
  if (!files[opfPath]) throw new BookTextError('This is not a complete EPUB file');
  const opf = xml(text(opfPath));
  const items = new Map(
    all(opf, 'item').map((e) => [
      attr(e, 'id'),
      { path: join(opfPath, attr(e, 'href')), type: attr(e, 'media-type'), props: attr(e, 'properties') }, // prettier-ignore
    ]),
  );
  // Names of chapters, from the table of contents of either version.
  const names = new Map<string, string>();
  const nav = [...items.values()].find((i) => /\bnav\b/.test(i.props));
  const ncx = [...items.values()].find((i) => /ncx/.test(i.type));
  if (ncx)
    for (const p of all(xml(text(ncx.path)), 'navPoint')) {
      const to = join(ncx.path, attr(all({ children: p.children } as never, 'content')[0], 'src'));
      const label = all({ children: p.children } as never, 'text')[0];
      if (label && !names.has(to)) names.set(to, DomUtils.textContent(label).trim());
    }
  if (nav)
    for (const a of all(parseDocument(text(nav.path)), 'a')) {
      const to = join(nav.path, attr(a, 'href'));
      if (!names.has(to)) names.set(to, DomUtils.textContent(a).trim());
    }
  const pages: { html: string; title?: string }[] = [];
  let pictures = 0;
  for (const r of all(opf, 'itemref')) {
    const it = items.get(attr(r, 'idref'));
    if (!it || !/html/.test(it.type) || it === nav) continue;
    const html = text(it.path);
    pictures += html.match(/<(img|image)\b/gi)?.length ?? 0;
    const title = names.get(it.path)?.slice(0, 140);
    pages.push({ html, ...(title ? { title } : {}) });
  }
  const said = (k: string) => all(opf, k).map((e) => DomUtils.textContent(e).replace(/\s+/g, ' ').trim()).filter(Boolean); // prettier-ignore
  const coverId = attr(all(opf, 'meta').find((m) => attr(m, 'name') === 'cover'), 'content'); // prettier-ignore
  const coverAt =
    [...items.values()].find((i) => /cover-image/.test(i.props)) ?? items.get(coverId);
  const cover = coverAt && files[coverAt.path] ? Buffer.from(files[coverAt.path]!) : null;
  return {
    ...readPages(pages, lang, name),
    about: {
      title: said('title')[0] ?? '',
      authors: said('creator').slice(0, 12),
      lang: said('language')[0] ?? '',
      publisher: said('publisher')[0] ?? '',
    },
    cover,
    pictures,
  };
}

export function readHtml(bytes: Buffer, lang: string, name = ''): BookFile {
  const html = new TextDecoder('utf-8').decode(bytes);
  if (!/<(html|body|p|h[1-6]|div)\b/i.test(html)) throw new BookTextError('This is not an HTML file'); // prettier-ignore
  const doc = parseDocument(html);
  const title = DomUtils.findOne((e) => e.name === 'title', doc.children);
  return {
    ...readPages([{ html }], lang, name),
    about: { title: title ? DomUtils.textContent(title).trim() : '', authors: [], lang: '', publisher: '' }, // prettier-ignore
    cover: null,
    pictures: html.match(/<img\b/gi)?.length ?? 0,
  };
}

/** Type and size of a picture, from its first bytes. Null: not a picture we show. */
export function pictureOf(b: Buffer): { type: string; w: number; h: number } | null {
  if (b.length > 24 && b.readUInt32BE(0) === 0x89504e47)
    return { type: 'image/png', w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
  if (b.length > 30 && b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') {
    const kind = b.toString('latin1', 12, 16);
    const size =
      kind === 'VP8X'
        ? { w: 1 + b.readUIntLE(24, 3), h: 1 + b.readUIntLE(27, 3) }
        : kind === 'VP8L'
          ? { w: 1 + (b.readUInt32LE(21) & 0x3fff), h: 1 + ((b.readUInt32LE(21) >>> 14) & 0x3fff) }
          : { w: b.readUInt16LE(26) & 0x3fff, h: b.readUInt16LE(28) & 0x3fff };
    return { type: 'image/webp', ...size };
  } // prettier-ignore
  if (b.length > 4 && b[0] === 0xff && b[1] === 0xd8) {
    let i = 2;
    while (i + 9 < b.length) {
      if (b[i] !== 0xff) return null;
      const m = b[i + 1]!;
      if (m === 0xff) {
        i++;
        continue;
      }
      // Start of frame, all kinds but the tables that share its numbers.
      if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc)
        return { type: 'image/jpeg', w: b.readUInt16BE(i + 7), h: b.readUInt16BE(i + 5) };
      i += 2 + b.readUInt16BE(i + 2);
    }
  }
  return null;
}
