import { strFromU8, unzipSync } from 'fflate';
import { parse, type DefaultTreeAdapterTypes as Tree } from 'parse5';
import {
  CREATIVE_IMAGE_MAX_BYTES,
  CREATIVE_IMAGE_TYPES,
  CREATIVE_MEDIA_PATTERN,
} from './creative.js';

export * from './html-templates.js';

/**
 * The HTML greeting studio (docs/creative-studio.md → HTML cards): cleaning, editing without
 * code, and reading uploaded files. Loaded only when needed; it brings an HTML parser along.
 *
 * Cleaning works by allowing: the HTML is parsed the way browsers do it, and only the known
 * safe tags, attributes and styles are written out again. Nothing of the original text is
 * copied over as it was.
 */

const el = (s: string) => new Set(s.split(' '));
const TAGS = el(
  'a abbr address article aside b bdi bdo big blockquote br button caption center cite code col colgroup dd del details dfn div dl dt em figcaption figure font footer h1 h2 h3 h4 h5 h6 header hgroup hr i img input ins kbd label li main mark nav ol p picture pre q s samp section small span strike strong sub summary sup table tbody td tfoot th thead time tr tt u ul var wbr',
);
const VOID = el('br col hr img input wbr');
/** Left out with everything inside. Other unknown tags only lose the tag, not their words. */
const DROP = el(
  'script noscript template iframe frame frameset object embed applet svg math canvas audio video source track param base link meta title select datalist textarea output progress meter dialog portal xmp plaintext noembed noframes',
);
const ATTRS = el(
  'class id style title dir lang align valign width height bgcolor border cellpadding cellspacing colspan rowspan role alt color face size start type open hidden',
);
const PICTURE = new RegExp(
  `^(?:${CREATIVE_MEDIA_PATTERN}|/creative/emoji/(?:3d|anim)/[\\da-f-]+\\.webp)$`,
);

/** What was left out, in words for the person who uploaded the file. */
export type Removed =
  | 'scripts'
  | 'links'
  | 'forms'
  | 'embedded pages, video or sound'
  | 'drawings (SVG)'
  | 'pictures from other places'
  | 'fonts from other places'
  | 'unsafe styles';

type Resolve = (address: string) => string | null;
interface Clean {
  pictures: Resolve;
  removed: Set<Removed>;
}

// ─── styles ─────────────────────────────────────────────────────────────────────────────────

/** Comments go, and escapes such as `\75rl(` become what they stand for, so checks see them. */
const plainCss = (css: string): string =>
  css
    .replace(/\/\*[\s\S]*?(?:\*\/|$)/g, ' ')
    .replace(/\\(?:([\da-f]{1,6})\s?|([\s\S]))/gi, (_, hex?: string, other?: string) => {
      const c = hex ? Number.parseInt(hex, 16) : 0;
      const out = hex ? (c > 31 && c < 0x110000 ? String.fromCodePoint(c) : '') : (other ?? '');
      return /[<>\\"'{};@\n]/.test(out) ? '' : out;
    })
    .replace(/[<\\\0]/g, '');

const LOADS = /(?:image-set|image|src|cross-fade|element|paint|expression|attr|env)\s*\(/i;
function cleanValue(value: string, ctx: Clean): string | null {
  let ok = true;
  const out = value.replace(
    /url\(\s*(?:"([^"]*)"|'([^']*)'|([^)"']*))\s*\)/gi,
    (_, a?: string, b?: string, c?: string) => {
      const to = ctx.pictures((a ?? b ?? c ?? '').trim());
      if (!to || !PICTURE.test(to)) {
        ok = false;
        ctx.removed.add('pictures from other places');
        return '';
      }
      return `url(${to})`;
    },
  );
  if (!ok) return null;
  const rest = out.replaceAll(/url\(\/[\w./-]+\)/g, '');
  if (
    /url\s*\(/i.test(rest) ||
    // `repeating-linear-gradient(` and friends are fine; names must match from their start.
    rest.split(/(?<![\w-])/).some((w) => LOADS.test(w) && w.search(LOADS) === 0) ||
    /javascript:|vbscript:|-moz-binding|https?:|\/\//i.test(rest)
  ) {
    ctx.removed.add('unsafe styles');
    return null;
  }
  return out.trim();
}

/** Splits at a character, leaving strings and brackets whole. */
function pieces(css: string, at: string): string[] {
  const out: string[] = [];
  let from = 0;
  let depth = 0;
  let quote = '';
  for (let i = 0; i < css.length; i++) {
    const c = css[i]!;
    if (quote) {
      if (c === quote || c === '\n') quote = '';
    } else if (c === '"' || c === "'") quote = c;
    else if (c === '(') depth++;
    else if (c === ')') depth = Math.max(0, depth - 1);
    else if (c === at && !depth) {
      out.push(css.slice(from, i));
      from = i + 1;
    }
  }
  out.push(css.slice(from));
  return out;
}
const evenQuotes = (s: string) => {
  const left = s.replace(/"[^"\n]*"|'[^'\n]*'/g, '');
  return !/["']/.test(left) && left.split('(').length === left.split(')').length;
};

function cleanDeclarations(css: string, ctx: Clean): string {
  const out: string[] = [];
  for (const line of pieces(css, ';')) {
    const i = line.indexOf(':');
    if (i < 1) continue;
    const name = line.slice(0, i).trim().toLowerCase();
    if (!/^-?-?[a-z][a-z\d-]*$/.test(name) || /^(?:behavior|-moz-binding)$/.test(name)) continue;
    const raw = line.slice(i + 1).trim();
    if (!raw || /[{}]/.test(raw) || !evenQuotes(raw)) continue;
    const value = cleanValue(raw, ctx);
    if (value) out.push(`${name}:${value}`);
  }
  return out.join(';');
}

function cleanSheet(css: string, ctx: Clean, depth = 0): string {
  let out = '';
  let i = 0;
  while (i < css.length) {
    // The start of the next rule: up to `{`, or a rule without a block such as @import.
    let quote = '';
    let j = i;
    for (; j < css.length; j++) {
      const c = css[j]!;
      if (quote) quote = c === quote || c === '\n' ? '' : quote;
      else if (c === '"' || c === "'") quote = c;
      else if (c === '{' || c === ';' || c === '}') break;
    }
    const head = css.slice(i, j).trim().replace(/\s+/g, ' ');
    if (css[j] !== '{') {
      if (/^@import/i.test(head)) ctx.removed.add('fonts from other places');
      i = j + 1;
      continue;
    }
    // Its block, with everything nested in it.
    let level = 1;
    let k = j + 1;
    quote = '';
    for (; k < css.length && level; k++) {
      const c = css[k]!;
      if (quote) quote = c === quote || c === '\n' ? '' : quote;
      else if (c === '"' || c === "'") quote = c;
      else if (c === '{') level++;
      else if (c === '}') level--;
    }
    const body = css.slice(j + 1, level ? k : k - 1);
    i = k;
    if (/^@font-face/i.test(head)) ctx.removed.add('fonts from other places');
    if (!head || !evenQuotes(head)) continue;
    if (head[0] === '@') {
      if (
        depth > 3 ||
        !/^@(?:media|supports|container|layer|(?:-webkit-)?keyframes)\b[\w\s().:,<>=/%-]*$/i.test(
          head,
        )
      )
        continue;
      const inner = cleanSheet(body, ctx, depth + 1);
      if (inner) out += `${head}{${inner}}`;
      continue;
    }
    if (/[@{}]/.test(head)) continue;
    // Rules inside rules are not read; the plain lines before them are.
    const inner = cleanDeclarations(
      body.includes('{') ? body.slice(0, body.indexOf('{')) : body,
      ctx,
    );
    if (inner) out += `${head}{${inner}}`;
  }
  return out;
}

// ─── markup ─────────────────────────────────────────────────────────────────────────────────

const text = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const attr = (s: string) => text(s).replace(/"/g, '&quot;').replace(/'/g, '&#39;');
type Node = Tree.ChildNode;
type Element = Tree.Element;
const isElement = (n: Node | Tree.Template): n is Element => 'tagName' in n;
const isText = (n: Node): n is Tree.TextNode => n.nodeName === '#text';

/** Hooks for `htmlParts` and the edits, which number words and pictures in reading order. */
interface Edit {
  text?: (value: string) => string;
  image?: (src: string, alt: string) => string;
}

function writeAttrs(node: Element, ctx: Clean, edit: Edit): string | null {
  const tag = node.tagName;
  let out = '';
  const get = (n: string) => node.attrs.find((a) => a.name === n)?.value;
  if (tag === 'input') {
    // Only the switches that open a card without scripts; nothing a person could type into.
    const type = get('type')?.toLowerCase();
    if (type !== 'checkbox' && type !== 'radio') {
      ctx.removed.add('forms');
      return null;
    }
    out += ` type="${type}"`;
  }
  if (tag === 'img') {
    const asked = (get('src') ?? '').trim();
    let src = ctx.pictures(asked);
    if (!src || !PICTURE.test(src)) {
      ctx.removed.add('pictures from other places');
      return null;
    }
    src = edit.image?.(src, get('alt') ?? '') ?? src;
    out += ` src="${attr(src)}"`;
  }
  for (const a of node.attrs) {
    const name = a.name.toLowerCase();
    if (name.startsWith('on')) {
      ctx.removed.add('scripts');
      continue;
    }
    if (name === 'href') ctx.removed.add('links');
    if (name === 'type' && tag !== 'ol' && tag !== 'ul') continue;
    const more =
      (tag === 'label' && name === 'for') ||
      (tag === 'input' && (name === 'name' || name === 'checked')) ||
      (tag === 'details' && name === 'name') ||
      /^aria-[a-z]+$/.test(name);
    if (!ATTRS.has(name) && !more) continue;
    if (name === 'style') {
      const style = cleanDeclarations(plainCss(a.value), ctx);
      if (style) out += ` style="${attr(style)}"`;
    } else out += ` ${name}="${attr(a.value.slice(0, 500))}"`;
  }
  return out;
}

function write(nodes: Node[], ctx: Clean, sheets: string[], edit: Edit, depth = 0): string {
  let out = '';
  // Deeper than any real card: a page made to choke the reader.
  if (depth > 120) return out;
  for (const n of nodes) {
    if (isText(n)) {
      out += text(edit.text && n.value.trim() ? edit.text(n.value) : n.value);
      continue;
    }
    if (!isElement(n)) continue;
    const tag = n.tagName;
    if (tag === 'style') {
      sheets.push(
        n.childNodes
          .filter(isText)
          .map((x) => x.value)
          .join(''),
      );
      continue;
    }
    if (DROP.has(tag) || !n.namespaceURI.endsWith('/xhtml')) {
      if (tag === 'script') ctx.removed.add('scripts');
      else if (tag === 'svg') ctx.removed.add('drawings (SVG)');
      else if (/^(?:select|textarea)$/.test(tag)) ctx.removed.add('forms');
      else if (/^(?:iframe|object|embed|video|audio)$/.test(tag))
        ctx.removed.add('embedded pages, video or sound');
      continue;
    }
    if (!TAGS.has(tag)) {
      if (tag === 'form') ctx.removed.add('forms');
      out += write(n.childNodes, ctx, sheets, edit, depth + 1);
      continue;
    }
    const attrs = writeAttrs(n, ctx, edit);
    if (attrs === null) continue;
    out += VOID.has(tag)
      ? `<${tag}${attrs}>`
      : `<${tag}${attrs}>${write(n.childNodes, ctx, sheets, edit, depth + 1)}</${tag}>`;
  }
  return out;
}

function run(source: string, ctx: Clean, edit: Edit = {}): { html: string; title: string } {
  const doc = parse(source);
  const root = doc.childNodes.find(
    (n): n is Element => isElement(n as Node) && (n as Element).tagName === 'html',
  );
  const kids = root?.childNodes.filter(isElement) ?? [];
  const head = kids.find((n) => n.tagName === 'head');
  const body = kids.find((n) => n.tagName === 'body');
  const sheets: string[] = [];
  let title = '';
  for (const n of head?.childNodes ?? []) {
    if (!isElement(n)) continue;
    const words = n.childNodes
      .filter(isText)
      .map((x) => x.value)
      .join('');
    if (n.tagName === 'style') sheets.push(words);
    else if (n.tagName === 'title') title = words.trim();
    else if (n.tagName === 'script') ctx.removed.add('scripts');
  }
  let inner = write(body?.childNodes ?? [], ctx, sheets, edit).trim();
  // The page's own look (colours on <body>) lives on in a box around the card.
  const own = body && writeAttrs(body, ctx, {});
  if (own) inner = `<div${own}>${inner}</div>`;
  const css = cleanSheet(plainCss(sheets.join('\n')), ctx);
  return { html: `${css ? `<style>${css}</style>` : ''}${inner}`, title };
}

const own: Resolve = (a) => (PICTURE.test(a) ? a : null);

/** The safe version of any HTML. Cleaning something clean changes nothing. */
export function cleanHtml(
  source: string,
  pictures: Resolve = own,
): { html: string; title: string; removed: Removed[] } {
  const removed = new Set<Removed>();
  // Parsing its own output once settles what browsers would move around, such as loose table rows.
  const first = run(source, { pictures, removed });
  const settled = run(first.html, { pictures: own, removed: new Set() });
  return { html: settled.html, title: first.title.slice(0, 80), removed: [...removed] };
}

// ─── editing without code ───────────────────────────────────────────────────────────────────

export interface HtmlParts {
  texts: string[];
  images: { src: string; alt: string }[];
  /** Every colour used, most used first, as `#rrggbb`. */
  colors: string[];
}
const quiet = (): Clean => ({ pictures: own, removed: new Set() });

const COLOR = /#[\da-f]{6}\b|#[\da-f]{3}\b|rgb\(\s*\d+\s*,\s*\d+\s*,\s*\d+\s*\)/gi;
const hex = (c: string): string =>
  c[0] !== '#'
    ? `#${(c.match(/\d+/g) ?? []).map((n) => Math.min(255, Number(n)).toString(16).padStart(2, '0')).join('')}`
    : (c.length === 4 ? `#${[...c.slice(1)].map((x) => x + x).join('')}` : c).toLowerCase();
/** Runs over the places that hold colours: style sheet, `style`, `bgcolor` and `color`. */
const eachColor = (html: string, fn: (c: string) => string): string =>
  html.replace(
    /^<style>[\s\S]*?<\/style>|(?<=\s(?:style|bgcolor|color)=")[^"]*/g,
    // `&#39;` in a style is a quote, not a colour.
    (part) => part.replace(COLOR, (c: string, at: number) => (part[at - 1] === '&' ? c : fn(c))),
  );

/** What someone can change without touching the code. */
export function htmlParts(html: string): HtmlParts {
  const texts: string[] = [];
  const images: HtmlParts['images'] = [];
  run(html, quiet(), {
    text: (v) => (texts.push(v.replace(/\s+/g, ' ').trim()), v),
    image: (src, alt) => (images.push({ src, alt }), src),
  });
  const count = new Map<string, number>();
  eachColor(html, (c) => (count.set(hex(c), (count.get(hex(c)) ?? 0) + 1), c));
  return {
    texts,
    images,
    colors: [...count].sort((a, b) => b[1] - a[1]).map(([c]) => c),
  };
}
export function setHtmlText(html: string, index: number, words: string): string {
  let i = 0;
  return run(html, quiet(), {
    // A space keeps the piece in place, so the next key goes to the same one.
    text: (v) => (i++ === index ? words || '\u200b' : v),
  }).html;
}
export function setHtmlImage(html: string, index: number, src: string): string {
  let i = 0;
  return run(html, quiet(), { image: (was) => (i++ === index ? src : was) }).html;
}
export const setHtmlColor = (html: string, from: string, to: string): string =>
  eachColor(html, (c) => (hex(c) === from ? to : c));

// ─── uploaded files ─────────────────────────────────────────────────────────────────────────

export interface HtmlFile {
  name: string;
  bytes: Uint8Array;
}
export const HTML_UPLOAD_MAX_BYTES = 20 * 1024 * 1024;
const FILES_MAX = 80;
const PICTURES_MAX = 20;
const TYPES: Record<string, (typeof CREATIVE_IMAGE_TYPES)[number]> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
};
const ending = (n: string) => n.slice(n.lastIndexOf('.') + 1).toLowerCase();
/** `../img/a.png?v=2` as the last part of a path. */
const tidy = (p: string) => {
  const cut = p.split(/[?#]/)[0]!;
  let out = cut;
  try {
    out = decodeURIComponent(cut);
  } catch {
    // Not written as an address: take it as it stands.
  }
  return out.replaceAll('\\', '/').replace(/^(?:\.{0,2}\/)+/, '');
};

function unpack(files: HtmlFile[]): HtmlFile[] {
  const out: HtmlFile[] = [];
  let total = 0;
  const count = (n: number) => {
    total += n;
    if (total > HTML_UPLOAD_MAX_BYTES) throw new Error('These files are more than 20 MB together.');
  };
  for (const f of files) {
    if (ending(f.name) !== 'zip') {
      count(f.bytes.length);
      out.push(f);
      continue;
    }
    let inside: Record<string, Uint8Array>;
    let n = 0;
    try {
      inside = unzipSync(f.bytes, {
        // The size is checked before unpacking, so a tiny file can't unfold into gigabytes.
        filter: (x) => {
          if (x.name.endsWith('/') || /(^|\/)(__MACOSX|\.)/.test(x.name)) return false;
          if (!/\.(?:html?|css|png|jpe?g|webp|gif)$/i.test(x.name) || ++n > FILES_MAX) return false;
          count(x.originalSize);
          return true;
        },
      });
    } catch (e) {
      if (e instanceof Error && /20 MB/.test(e.message)) throw e;
      throw new Error('That ZIP file can’t be opened.', { cause: e });
    }
    for (const [name, bytes] of Object.entries(inside)) out.push({ name, bytes });
  }
  return out;
}

function fromDataUri(uri: string): { type: string; bytes: Uint8Array } | null {
  const m = /^data:(image\/[a-z]+);base64,([\w+/=\s]+)$/i.exec(uri);
  if (!m) return null;
  try {
    const raw = atob(m[2]!.replace(/\s/g, ''));
    return { type: m[1]!.toLowerCase(), bytes: Uint8Array.from(raw, (c) => c.charCodeAt(0)) };
  } catch {
    return null;
  }
}

/**
 * Turns uploaded files (an HTML page with its CSS and pictures, loose or in a ZIP) into a clean
 * card. `store` keeps one picture in the studio and gives back its link.
 */
export async function importHtml(
  uploaded: HtmlFile[],
  store: (picture: { bytes: Uint8Array; type: string; name: string }) => Promise<string>,
): Promise<{ html: string; title: string; removed: Removed[] }> {
  const files = unpack(uploaded).map((f) => ({ ...f, name: tidy(f.name) }));
  const pages = files
    .filter((f) => /^html?$/.test(ending(f.name)))
    .sort(
      (a, b) =>
        Number(/(^|\/)index\.html?$/i.test(b.name)) - Number(/(^|\/)index\.html?$/i.test(a.name)) ||
        a.name.split('/').length - b.name.split('/').length,
    );
  const page = pages[0];
  if (!page) throw new Error('Choose an HTML file, or a ZIP file with one in it.');
  const find = (address: string) => {
    const p = tidy(address);
    const file = p.slice(p.lastIndexOf('/') + 1);
    return p
      ? (files.find((f) => f.name === p || f.name.endsWith(`/${p}`)) ??
          files.find((f) => f.name.slice(f.name.lastIndexOf('/') + 1) === file))
      : undefined;
  };
  // Style sheets go in before the page's own styles, as a browser would read them.
  const css = files
    .filter((f) => ending(f.name) === 'css')
    .map((f) => strFromU8(f.bytes).replace(/<\/style/gi, ''))
    .join('\n');
  const source = `${css ? `<style>${css}</style>` : ''}${strFromU8(page.bytes).replace(/^\uFEFF/, '')}`;

  const wanted = new Set<string>();
  cleanHtml(source, (a) => {
    if (!PICTURE.test(a) && a) wanted.add(a);
    return null;
  });
  const links = new Map<string, string>();
  const stored = new Map<HtmlFile, string>();
  let left = PICTURES_MAX;
  for (const address of wanted) {
    const inline = fromDataUri(address);
    const file = inline
      ? undefined
      : /^(?:[a-z]+:|\/\/)/i.test(address)
        ? undefined
        : find(address);
    const type = inline?.type ?? (file && TYPES[ending(file.name)]);
    const bytes = inline?.bytes ?? file?.bytes;
    if (!type || !bytes || !(CREATIVE_IMAGE_TYPES as readonly string[]).includes(type)) continue;
    const had = file && stored.get(file);
    if (had) {
      links.set(address, had);
      continue;
    }
    if (left-- <= 0) throw new Error(`A card can hold up to ${PICTURES_MAX} pictures.`);
    if (bytes.length > CREATIVE_IMAGE_MAX_BYTES)
      throw new Error(`${file?.name ?? 'A picture'} is more than 5 MB.`);
    const url = await store({ bytes, type, name: file?.name.split('/').pop() ?? 'picture' });
    links.set(address, url);
    if (file) stored.set(file, url);
  }
  return cleanHtml(source, (a) => links.get(a) ?? own(a));
}
