import { DomUtils, parseDocument } from 'htmlparser2';
import type { LearnBlock, LearnNewsSource } from '@sampledge/contracts';

/**
 * The whole article out of a feed, as paragraphs (docs/learning-hub.md → News → Whole articles).
 * Only for publishers whose licence allows it, and never what they themselves took from others:
 * a piece "republished with permission" stays a headline, some lines and a link. No network here.
 */
export interface FeedPicture {
  url: string;
  w: number;
  h: number;
  alt: string;
  credit: string;
  from: string | null;
}
export interface FeedBody {
  blocks: LearnBlock[];
  /** Null when its licence is not free, or not known. */
  cover: FeedPicture | null;
  pictures: { after: number; picture: FeedPicture }[];
}
type Node = ReturnType<typeof parseDocument>['children'][number];
type El = NonNullable<ReturnType<typeof DomUtils.findOne>>;
const isEl = (n: Node): n is El => 'name' in n && 'attribs' in n;

const BLOCKS_MOST = 400;
const PICTURES_MOST = 6;
const clean = (s: string) =>
  s
    .replace(/[\u0000-\u001f\u007f\u200b\u2028\u2029\ufeff]+/g, ' ')
    .replace(/\s+/g, ' ')
    // Some editors leave a space after the opening mark (German closes with it).
    .replace(/(^|[\s(])“ (?=\S)/g, (m, a: string) => (s.includes('„') ? m : `${a}“`));

/** Somebody else's text: their permission was for the publisher, not for us. */
const BORROWED =
  /\brepublish|\boriginally (published|appeared|posted) (by|on|in|at) (?!(the )?global voices)|partnership agreement|content[- ](partnership|sharing)|\bthis (article|story|post|piece|essay|interview) (was|is|has been) (first |originally )?(published|produced|written and)|cross-?posted|all rights reserved/i;
/** A free licence, by name, that also allows a company to show the picture and make it smaller. */
const FREE =
  /\bcc[- ]?0\b|\bcc[- ]by([- ]sa)?\b(?![- ]n[cd])|creative commons attribution(?![- ](non|no))|public domain|\b(pexels|unsplash|pixabay)\b/i;
const NOT_FREE =
  /\bfair (use|dealing)\b|permission|courtesy|\bcopyright\b|©|all rights|[- ]n[cd]\b|non-?commercial|no ?deriv|getty|shutterstock|reuters|associated press|\bafp\b|canva/i;
export const freePicture = (credit: string) => FREE.test(credit) && !NOT_FREE.test(credit);
/** A space agency's own pictures; not its badge, and not what a company or a photographer owns. */
const theirs = (p: FeedPicture) => /©|copyright|getty|courtesy|\blogo\b|meatball|insignia/i.test(`${p.credit} ${p.alt} ${p.url}`); // prettier-ignore

/** Words and italics in turn, as LearnBlock wants them. */
function run(el: El): string[] {
  const out = [''];
  const add = (t: string, italic: boolean) => {
    if ((out.length % 2 === 0) !== italic) out.push('');
    out[out.length - 1] += t;
  };
  const walk = (nodes: Node[], italic: boolean) => {
    for (const n of nodes)
      if (n.type === 'text') add(n.data, italic);
      else if (isEl(n) && n.name === 'br') add(' ', italic);
      else if (isEl(n) && !SKIP.test(n.name)) walk(n.children, italic || /^(em|i|cite)$/.test(n.name)); // prettier-ignore
  };
  walk(el.children, false);
  const s = out.map(clean);
  s[0] = s[0]!.trimStart();
  s[s.length - 1] = s[s.length - 1]!.trimEnd();
  return s;
}
const SKIP = /^(script|style|iframe|video|audio|form|button|svg|nav|table|noscript|object|embed|input|select)$/; // prettier-ignore
/** Menus, shares, related posts: a page's furniture. */
const FURNITURE = /secondary-nav|breadcrumb|related|share|newsletter|subscribe|footer|credits|originally-published|next-prev|card|promo|author|tags?\b|menu/i; // prettier-ignore
const STOP = /^(related|references|explore more|keep exploring|share|details|downloads|read more|learn more|discover more|about the author|you may also like)/i; // prettier-ignore

/** "3 min read", a bare address, a press contact. */
const NOISE = /^(\d+ min read|-+ ?end ?-+|https?:\/\/\S+|share this.*|click here.*|\[…\]|.*\b[\w.]+@nasa\.gov.*)$/i; // prettier-ignore

const inLink = (n: El): boolean => {
  for (let p = n.parent; p; p = p.parent) if ('name' in p && p.name === 'a') return true;
  return false;
};

function pictureOf(img: El, credit: string, from: string | null): FeedPicture | null {
  const set = (img.attribs.srcset ?? '')
    .split(/,\s+/)
    .map((x) => x.trim().split(/\s+/))
    .map(([url, w]) => ({ url: url ?? '', w: Number.parseInt(w ?? '', 10) || 0 }))
    .filter((x) => x.url && x.w >= 700 && !/[?&]resize=/.test(x.url));
  // Big enough for a wide screen, not the biggest there is.
  const best = set.sort((a, b) => a.w - b.w)[0]?.url ?? img.attribs.src ?? '';
  let url: URL;
  try {
    url = new URL(best.trim());
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' || !/\.(jpe?g|png|webp|avif)$/i.test(decodeURIComponent(url.pathname))) return null; // prettier-ignore
  const size = /-(\d{3,4})x(\d{2,4})\.\w+$/.exec(url.pathname);
  let w = Number(size?.[1] ?? img.attribs.width) || 0;
  let h = Number(size?.[2] ?? img.attribs.height) || 0;
  if (url.hostname.endsWith('nasa.gov')) {
    // Their server makes any size.
    const scale = w > 1200 ? 1200 / w : 1;
    // Without it the original comes, often several megabytes.
    url.search = 'w=1200';
    w = Math.round(w * scale);
    h = Math.round(h * scale);
  }
  if ((w && w < 480) || (h && h < 240)) return null;
  return { url: url.href, w: w || 1200, h: h || 675, alt: clean(img.attribs.alt ?? '').trim().slice(0, 300), credit: credit.slice(0, 400), from }; // prettier-ignore
}

export function readBody(html: string, s: Pick<LearnNewsSource, 'whole' | 'pictures'>): FeedBody {
  const none: FeedBody = { blocks: [], cover: null, pictures: [] };
  if (!html.includes('<') || (!s.whole && s.pictures === 'none')) return none;
  const doc = parseDocument(html);
  const blocks: LearnBlock[] = [];
  const found: { after: number; picture: FeedPicture }[] = [];
  let first = true;
  let cover: FeedPicture | null = null;
  let borrowed = false;
  let over = false;
  const push = (t: LearnBlock['t'], el: El, before = '') => {
    const words = run(el);
    if (before) words[0] = before + words[0];
    if (words.join('').trim().length > before.length) blocks.push({ t, s: words });
  };
  const picture = (box: El) => {
    const img = DomUtils.findOne((e) => e.name === 'img', [box]);
    if (!img || s.pictures === 'none') return;
    const cap = DomUtils.findOne((e) => e.name === 'figcaption' || /caption-text|figcaption/.test(e.attribs.class ?? ''), box.children); // prettier-ignore
    const credit = cap ? clean(DomUtils.textContent(cap)).trim() : '';
    const link = cap ? DomUtils.findOne((e) => e.name === 'a' && /^https:/.test(e.attribs.href ?? ''), cap.children)?.attribs.href : undefined; // prettier-ignore
    const p = pictureOf(img, credit, link ?? null);
    const lead = first;
    first = false;
    if (!p || !(s.pictures === 'all' ? !theirs(p) : freePicture(credit))) return;
    // The publisher's lead picture leads here too; without a free one the next one does.
    if (!cover && (lead || p.w >= 640)) cover = p;
    else if (
      found.length < PICTURES_MOST &&
      found.every((x) => x.picture.url !== p.url) &&
      cover?.url !== p.url
    )
      // prettier-ignore
      found.push({ after: blocks.length, picture: p });
  };
  const walk = (nodes: Node[]) => {
    for (const n of nodes) {
      if (over || blocks.length >= BLOCKS_MOST) return;
      if (!isEl(n) || SKIP.test(n.name)) continue;
      const cls = `${n.attribs.class ?? ''} ${n.attribs.id ?? ''}`;
      const text = clean(DomUtils.textContent(n)).trim();
      if (n.name === 'figure' || /wp-caption/.test(cls) || n.name === 'img') {
        picture(n);
        continue;
      }
      if (n.name === 'p' && BORROWED.test(text)) borrowed = true;
      if (FURNITURE.test(cls)) continue;
      if (/^h[1-6]$/.test(n.name)) {
        // A heading with a link to another page is an advertisement for it.
        if (DomUtils.findOne((e) => e.name === 'a', [n]) || inLink(n)) continue;
        if (STOP.test(text)) over = true;
        else push('h', n);
      } else if (n.name === 'p') {
        if (
          DomUtils.findOne(
            (e) => e.name === 'img' && !/smiley|emoji/.test(e.attribs.class ?? ''),
            n.children,
          )
        )
          picture(n); // prettier-ignore
        else if (
          text.length > 1 &&
          !NOISE.test(text) &&
          !/^The post .* appeared first on /s.test(text)
        )
          push('p', n);
      } else if (n.name === 'blockquote') {
        const ps = DomUtils.findAll((e) => e.name === 'p', n.children);
        for (const p of ps.length ? ps : [n]) push('q', p);
      } else if (n.name === 'ul' || n.name === 'ol')
        n.children.filter(isEl).filter((c) => c.name === 'li').forEach((li, i) => push('p', li, n.name === 'ol' ? `${i + 1}. ` : '• ')); // prettier-ignore
      else if (n.name === 'hr') blocks.push({ t: 'r', s: [] });
      else walk(n.children);
    }
  };
  walk(doc.children);
  // Reports and menus that lost their shape are not worth reading; the lines and the link are.
  const words = blocks.reduce((n, b) => n + b.s.join('').split(' ').length, 0);
  const good = s.whole && !borrowed && words >= 60;
  while (blocks.at(-1)?.t === 'h' || blocks.at(-1)?.t === 'r') blocks.pop();
  return { blocks: good ? blocks : [], cover, pictures: good ? found : [] };
}
