import PDFDocument from 'pdfkit';
import { khEmbedUrl, khPaper, khSafeHref, type KhLayout, type KhNode } from '@sampledge/contracts';
import { bundledFont, fontRuns, type FontFace, type TextRun } from '../documents/fonts.js';
import { imageInfo, textIsRtl } from '../documents/model.js';

/** Bytes of the pictures in a note, by file id (or web address). */
export type KhPictures = Map<string, Buffer>;

interface Style {
  bold: boolean;
  italic: boolean;
  underline: boolean;
  strike: boolean;
  mono: boolean;
  serif: boolean;
  size: number;
  color: string;
  back?: string;
  link?: string;
  /** Up (superscript) or down (subscript), in points. */
  rise: number;
}
interface Word {
  runs: TextRun[];
  text: string;
  width: number;
  style: Style;
  space: boolean;
  breakAfter?: boolean;
}
interface Line {
  words: Word[];
  width: number;
  height: number;
  /** The paragraph's last line (not stretched when justified). */
  last: boolean;
}
type Align = 'left' | 'center' | 'right' | 'justify';

const INK = '#111827';
const MUTED = '#4B5563';
const RULE = '#CBD5E1';
const HEADING = [0, 20, 16, 13.5, 12, 11.5, 11];
const BODY = 10.5;
/** px in the editor → points on paper. */
const PX = 0.75;
const COURIER = /^[\x20-\x7e\xa0-\xff\t]*$/;
const PICTOGRAPH =
  /\p{Extended_Pictographic}|[\u{1f1e6}-\u{1f1ff}\u{1f3fb}-\u{1f3ff}\u200d\ufe0f\u20e3]/u;

/** Colours the PDF writer understands (#rgb and #rrggbb; anything else is left out). */
const color = (c: unknown): string | undefined => {
  if (typeof c !== 'string') return undefined;
  if (/^#[0-9a-f]{6}$/i.test(c)) return c;
  if (/^#[0-9a-f]{3}$/i.test(c)) return `#${[...c.slice(1)].map((x) => x + x).join('')}`;
  if (/^#[0-9a-f]{8}$/i.test(c)) return c.slice(0, 7);
  return undefined;
};
const sizeOf = (v: unknown, base: number): number => {
  const m = typeof v === 'string' ? /^([\d.]+)(px|pt|em|rem|%)$/.exec(v) : null;
  if (!m) return base;
  const n = Number(m[1]);
  const s = m[2] === 'pt' ? n : m[2] === 'px' ? n * PX : m[2] === '%' ? (base * n) / 100 : n * base;
  return Math.min(120, Math.max(4, s));
};

/**
 * A note as a PDF with real, selectable text: styles, lists, tables, pictures, links and
 * columns, on the paper size chosen in the note's page layout (docs/knowledge-hub.md → Download).
 */
export function khPdf(
  title: string,
  doc: KhNode,
  layout: KhLayout,
  pictures: KhPictures,
): Promise<Buffer> {
  const paper = khPaper(layout);
  const pdf = new PDFDocument({
    size: [paper.width, paper.height],
    margins: {
      top: paper.margin,
      bottom: paper.margin,
      left: paper.margin,
      right: paper.margin,
    },
    bufferPages: true,
    autoFirstPage: true,
    displayTitle: true,
    info: { Title: title, Creator: 'SampConnect', Producer: 'SampConnect' },
  });
  const chunks: Buffer[] = [];
  pdf.on('data', (c: Buffer) => chunks.push(c));
  const done = new Promise<Buffer>((resolve, reject) => {
    pdf.on('end', () => resolve(Buffer.concat(chunks)));
    pdf.on('error', reject);
  });
  const r = new KhPdf(pdf, pictures, paper);
  r.title(title);
  r.blocks(doc.content ?? [], paper.margin, paper.width - paper.margin * 2);
  r.pageNumbers();
  pdf.end();
  return done;
}

class KhPdf {
  private page = 0;
  private pages = 1;
  private y: number;
  /** Measuring: moves `y` without drawing or changing page. */
  private dry = false;
  private base: Partial<Style> = {};

  constructor(
    private readonly pdf: PDFKit.PDFDocument,
    private readonly pictures: KhPictures,
    private readonly paper: { width: number; height: number; margin: number },
  ) {
    this.y = paper.margin;
  }

  private get top() {
    return this.paper.margin;
  }
  private get bottom() {
    return this.paper.height - this.paper.margin;
  }

  private goTo(page: number) {
    while (this.pages <= page) {
      this.pdf.switchToPage(this.pages - 1);
      this.pdf.addPage();
      this.pages++;
    }
    this.page = page;
    this.pdf.switchToPage(page);
  }
  /** Next page when `h` doesn't fit under what is already on this one. */
  private ensure(h: number) {
    if (this.dry || this.y + h <= this.bottom || this.y <= this.top) return;
    this.goTo(this.page + 1);
    this.y = this.top;
  }

  private measure(fn: () => void): number {
    const was = { y: this.y, dry: this.dry };
    this.y = 0;
    this.dry = true;
    fn();
    const h = this.y;
    this.y = was.y;
    this.dry = was.dry;
    return h;
  }

  title(text: string) {
    this.base = { bold: true };
    this.paragraph([{ type: 'text', text }], this.paper.margin, this.contentWidth, { size: 22 });
    this.base = {};
    this.y += 10;
  }
  private get contentWidth() {
    return this.paper.width - this.paper.margin * 2;
  }

  pageNumbers() {
    if (this.pages < 2) return;
    for (let i = 0; i < this.pages; i++) {
      this.pdf.switchToPage(i);
      this.font({ path: bundledFont('ui').path });
      const s = `${i + 1} / ${this.pages}`;
      this.pdf.fontSize(8).fillColor(MUTED);
      const w = this.pdf.widthOfString(s);
      this.pdf.text(s, (this.paper.width - w) / 2, this.paper.height - this.paper.margin / 2 - 6, {
        lineBreak: false,
      });
    }
  }

  private font(f: { path: string; family?: string }) {
    if (f.family) this.pdf.font(f.path, f.family);
    else this.pdf.font(f.path);
  }

  // ── Text ──

  private style(n: KhNode, size: number): Style {
    const s: Style = {
      bold: false,
      italic: false,
      underline: false,
      strike: false,
      mono: false,
      serif: false,
      size,
      color: INK,
      rise: 0,
      ...this.base,
    };
    for (const m of n.marks ?? []) {
      const a = m.attrs ?? {};
      if (m.type === 'bold') s.bold = true;
      else if (m.type === 'italic') s.italic = true;
      else if (m.type === 'underline') s.underline = true;
      else if (m.type === 'strike') s.strike = true;
      else if (m.type === 'code') {
        s.mono = true;
        s.back ??= '#F3F4F6';
      } else if (m.type === 'highlight') s.back = color(a['color']) ?? '#FEF08A';
      else if (m.type === 'link') {
        const href = khSafeHref(a['href']);
        if (href && /^(https?:|mailto:|tel:)/i.test(href)) {
          s.link = href;
          s.underline = true;
          s.color = '#1D4ED8';
        }
      } else if (m.type === 'textStyle') {
        s.color = color(a['color']) ?? s.color;
        s.back = color(a['backgroundColor']) ?? s.back;
        s.size = sizeOf(a['fontSize'], size);
        const f = String(a['fontFamily'] ?? '');
        if (/mono|courier|consol/i.test(f)) s.mono = true;
        else if (/serif|times|georgia|garamond|merriweather|playfair|cambria|lora/i.test(f))
          s.serif = !/sans/i.test(f);
      }
    }
    for (const m of n.marks ?? []) {
      if (m.type === 'superscript') s.rise = s.size * 0.35;
      if (m.type === 'subscript') s.rise = -s.size * 0.15;
    }
    if (s.rise) s.size *= 0.7;
    return s;
  }

  private runsFor(text: string, s: Style): TextRun[] {
    if (s.mono && COURIER.test(text)) {
      const path = s.bold ? 'Courier-Bold' : 'Courier';
      return [{ text, font: { path, has: () => true } }];
    }
    const face: FontFace = s.serif ? (s.bold ? 'serifBold' : 'serif') : s.bold ? 'uiBold' : 'ui';
    const fallback = bundledFont(s.bold ? 'sansBold' : 'sans');
    const runs = fontRuns(text, bundledFont(face), fallback);
    // PDF fonts have no colour emoji: ones no font can draw are left out rather than boxed.
    return runs
      .map((r) => ({
        ...r,
        text: PICTOGRAPH.test(r.text)
          ? [...r.text].filter((c) => !PICTOGRAPH.test(c) || r.font.has(c.codePointAt(0)!)).join('')
          : r.text,
      }))
      .filter((r) => r.text);
  }

  private word(text: string, style: Style): Word {
    const runs = this.runsFor(text, style);
    let width = 0;
    for (const r of runs) {
      this.font(r.font);
      width += this.pdf.fontSize(style.size).widthOfString(r.text);
    }
    return { runs, text, width, style, space: /^\s+$/.test(text) };
  }

  private words(nodes: KhNode[], size: number): Word[] {
    const out: Word[] = [];
    for (const n of nodes) {
      if (n.type === 'hardBreak') {
        const w = this.word('', this.style(n, size));
        out.push({ ...w, breakAfter: true });
        continue;
      }
      const text = n.type === 'emoji' ? String(n.attrs?.['emoji'] ?? '') : (n.text ?? '');
      const style = this.style(n, size);
      // Scripts written without spaces may break between any two characters.
      for (const part of text.split(/(\n)|(\s+)|(?=[\u3040-\u30ff\u3400-\u9fff\uf900-\ufaff])/)) {
        if (!part) continue;
        if (part === '\n') out.push({ ...this.word('', style), breakAfter: true });
        else out.push(this.word(part.replace(/\t/g, '    '), style));
      }
    }
    return out;
  }

  /** Cuts a word that is wider than the line (long links, codes). */
  private fit(w: Word, width: number): Word[] {
    if (w.width <= width) return [w];
    const out: Word[] = [];
    let part = '';
    for (const ch of w.text) {
      if (part && this.word(part + ch, w.style).width > width) {
        out.push(this.word(part, w.style));
        part = ch;
      } else part += ch;
    }
    if (part) out.push(this.word(part, w.style));
    return out;
  }

  private lines(words: Word[], width: number, size: number, leading: number): Line[] {
    const lines: Line[] = [];
    let cur: Word[] = [];
    let w = 0;
    const push = (last: boolean) => {
      while (cur.length && cur.at(-1)!.space) w -= cur.pop()!.width;
      const tall = Math.max(size, ...cur.map((x) => x.style.size + Math.abs(x.style.rise)));
      lines.push({ words: cur, width: w, height: tall * leading, last });
      cur = [];
      w = 0;
    };
    for (const word of words.flatMap((x) => this.fit(x, width))) {
      if (!word.space && cur.length && w + word.width > width + 0.01) push(false);
      if (word.space && !cur.length && lines.length && !lines.at(-1)!.last) continue;
      cur.push(word);
      w += word.width;
      if (word.breakAfter) push(true);
    }
    push(true);
    return lines;
  }

  private paragraph(
    nodes: KhNode[],
    x: number,
    width: number,
    o: { size?: number; align?: Align; leading?: number; keep?: number } = {},
  ) {
    const size = o.size ?? BODY;
    const words = this.words(nodes, size);
    const rtl = textIsRtl(words.map((w) => w.text).join(''));
    const align = o.align ?? (rtl ? 'right' : 'left');
    const lines = this.lines(words, width, size, o.leading ?? 1.5);
    // A heading stays with the first lines under it.
    this.ensure((lines[0]?.height ?? 0) + (o.keep ?? 0));
    for (const l of lines) {
      this.ensure(l.height);
      if (!this.dry) this.line(l, x, width, align, rtl);
      this.y += l.height;
    }
  }

  private line(l: Line, x: number, width: number, align: Align, rtl: boolean) {
    const spare = Math.max(0, width - l.width);
    const gaps = l.words.filter((w) => w.space).length;
    const stretch = align === 'justify' && !l.last && gaps ? spare / gaps : 0;
    let at =
      align === 'center'
        ? x + spare / 2
        : align === 'right' || (rtl && align === 'justify' && !stretch)
          ? x + spare
          : x;
    // Right-to-left text runs from the right; numbers and Latin words inside keep their order.
    const order = rtl ? this.visualOrder(l.words) : l.words;
    const tall = Math.max(BODY * 0.4, ...l.words.map((w) => w.style.size));
    const baseline = this.y + (l.height - tall) / 2 + tall * 0.8;
    for (const w of order) {
      const s = w.style;
      const full = w.width + (w.space ? stretch : 0);
      if (s.back && w.width)
        this.pdf.rect(at, baseline - s.size * 0.95, full + 0.3, s.size * 1.25).fill(s.back);
      let rx = at;
      for (const r of w.runs) {
        this.font(r.font);
        this.pdf.fontSize(s.size).fillColor(s.color);
        const rw = this.pdf.widthOfString(r.text);
        if (!w.space)
          this.pdf.text(r.text, rx, baseline - s.rise, {
            lineBreak: false,
            baseline: 'alphabetic',
            ...(s.italic ? { oblique: true } : {}),
          } as PDFKit.Mixins.TextOptions);
        rx += rw;
      }
      if ((s.underline || s.strike) && w.width) {
        this.pdf.lineWidth(Math.max(0.5, s.size / 18)).strokeColor(s.color);
        const uy = s.strike ? baseline - s.size * 0.28 : baseline + s.size * 0.13;
        this.pdf
          .moveTo(at, uy)
          .lineTo(at + full, uy)
          .stroke();
        if (s.underline && s.strike)
          this.pdf
            .moveTo(at, baseline + s.size * 0.13)
            .lineTo(at + full, baseline + s.size * 0.13)
            .stroke();
      }
      if (s.link && w.width) this.pdf.link(at, baseline - s.size * 0.9, full, s.size * 1.2, s.link);
      at += full;
    }
  }

  private visualOrder(words: Word[]): Word[] {
    const out: Word[] = [];
    let ltr: Word[] = [];
    const flush = () => {
      const tail: Word[] = [];
      while (ltr.length && ltr.at(-1)!.space) tail.push(ltr.pop()!);
      out.unshift(...ltr);
      out.unshift(...tail);
      ltr = [];
    };
    for (const w of words) {
      if (w.space ? ltr.length > 0 : !textIsRtl(w.text) && /[\p{L}\p{N}]/u.test(w.text))
        ltr.push(w);
      else {
        flush();
        out.unshift(w);
      }
    }
    flush();
    return out;
  }

  // ── Blocks ──

  blocks(nodes: KhNode[], x: number, width: number) {
    for (const n of nodes) this.block(n, x, width);
  }

  private block(n: KhNode, x: number, width: number) {
    const a = n.attrs ?? {};
    const pad = Math.min(width / 2, Number(a['indent'] ?? 0) * 20);
    const align = a['textAlign'] as Align | undefined;
    const leading = a['lineHeight'] ? Math.max(1.1, Number(a['lineHeight'])) : undefined;
    switch (n.type) {
      case 'paragraph':
        this.paragraph(n.content ?? [], x + pad, width - pad, { align, leading });
        this.y += 4;
        return;
      case 'heading': {
        const level = Math.min(6, Math.max(1, Number(a['level']) || 2));
        const was = this.base;
        this.base = { ...was, bold: true };
        if (this.y > this.top + 1 || this.dry) this.y += 8;
        this.paragraph(n.content ?? [], x + pad, width - pad, {
          size: HEADING[level],
          align,
          leading: leading ?? 1.3,
          keep: 24,
        });
        this.base = was;
        this.y += 4;
        return;
      }
      case 'bulletList':
      case 'orderedList':
      case 'taskList':
        return this.list(n, x, width);
      case 'blockquote': {
        const was = this.base;
        this.base = { ...was, italic: true, color: MUTED };
        this.beside(x, () => this.blocks(n.content ?? [], x + 14, width - 14), '#6366F1', 2.5);
        this.base = was;
        this.y += 4;
        return;
      }
      case 'codeBlock': {
        const was = this.base;
        this.base = { ...was, mono: true, size: undefined } as Partial<Style>;
        delete this.base.size;
        const text = (n.content ?? []).map((c) => c.text ?? '').join('');
        this.y += 4;
        this.beside(
          x,
          () =>
            this.paragraph([{ type: 'text', text: text || ' ' }], x + 12, width - 16, {
              size: 9,
              leading: 1.45,
            }),
          RULE,
          2.5,
        );
        this.base = was;
        this.y += 8;
        return;
      }
      case 'horizontalRule':
        this.ensure(18);
        if (!this.dry)
          this.pdf
            .moveTo(x, this.y + 9)
            .lineTo(x + width, this.y + 9)
            .lineWidth(1)
            .strokeColor('#D1D5DB')
            .stroke();
        this.y += 18;
        return;
      case 'image':
        return this.image(n, x, width);
      case 'fileAttachment':
        return this.card(`File: ${String(a['name'] ?? 'File')}`, x, width);
      case 'embed': {
        const e = khEmbedUrl(a['url']);
        if (e) this.card(`${e.label}: ${String(a['url'])}`, x, width, String(a['url']));
        return;
      }
      case 'columns': {
        const cols = n.content ?? [];
        const gap = 16;
        const w = (width - gap * (cols.length - 1)) / Math.max(1, cols.length);
        this.side(cols.map((c, i) => () => this.blocks(c.content ?? [], x + i * (w + gap), w)));
        this.y += 4;
        return;
      }
      case 'table':
        return this.table(n, x, width);
      default:
        if (n.content) this.blocks(n.content, x, width);
    }
  }

  /** Draws parts next to each other, each free to run on to later pages. */
  private side(parts: (() => void)[]) {
    const from = { page: this.page, y: this.y };
    let end = { ...from };
    for (const p of parts) {
      if (!this.dry) this.goTo(from.page);
      this.y = from.y;
      p();
      if (this.page > end.page || (this.page === end.page && this.y > end.y))
        end = { page: this.page, y: this.y };
    }
    if (!this.dry) this.goTo(end.page);
    this.y = end.y;
  }

  /** Content with a line down its left side, on every page it covers. */
  private beside(x: number, fn: () => void, stroke: string, w: number) {
    this.ensure(BODY * 1.5);
    const from = { page: this.page, y: this.y };
    fn();
    if (this.dry) return;
    const end = { page: this.page, y: this.y };
    for (let p = from.page; p <= end.page; p++) {
      this.goTo(p);
      const y0 = p === from.page ? from.y : this.top;
      const y1 = p === end.page ? end.y : this.bottom;
      this.pdf.rect(x, y0, w, Math.max(0, y1 - y0)).fill(stroke);
    }
    this.goTo(end.page);
  }

  private list(n: KhNode, x: number, width: number, level = 0) {
    const a = n.attrs ?? {};
    const start = Number(a['start'] ?? 1);
    const kind = String(a['type'] ?? '1');
    (n.content ?? []).forEach((item, i) => {
      this.ensure(BODY * 1.5);
      if (!this.dry) {
        const mid = this.y + BODY * 0.75;
        if (n.type === 'taskList') {
          const done = item.attrs?.['checked'] === true;
          this.pdf.roundedRect(x + 2, mid - 4.5, 9, 9, 2).lineWidth(0.9);
          if (done) {
            this.pdf.fillAndStroke('#10B981', '#10B981');
            this.pdf
              .moveTo(x + 4, mid)
              .lineTo(x + 6, mid + 2.2)
              .lineTo(x + 9.3, mid - 2.2)
              .lineWidth(1.2)
              .strokeColor('#FFFFFF')
              .stroke();
          } else this.pdf.strokeColor('#6B7280').stroke();
        } else if (n.type === 'bulletList') {
          if (level % 2)
            this.pdf
              .circle(x + 8, mid, 1.8)
              .lineWidth(0.8)
              .strokeColor(INK)
              .stroke();
          else this.pdf.circle(x + 8, mid, 1.9).fill(INK);
        } else {
          const label = `${ordinal(start + i, kind)}.`;
          this.font(bundledFont('ui'));
          this.pdf.fontSize(BODY).fillColor(INK);
          const w = this.pdf.widthOfString(label);
          this.pdf.text(label, x + Math.max(0, 15 - w), mid + BODY * 0.3, {
            lineBreak: false,
            baseline: 'alphabetic',
          } as PDFKit.Mixins.TextOptions);
        }
      }
      const was = this.base;
      if (item.attrs?.['checked'] === true) this.base = { ...was, strike: true, color: '#6B7280' };
      for (const c of item.content ?? []) {
        if (['bulletList', 'orderedList', 'taskList'].includes(c.type))
          this.list(c, x + 19, width - 19, level + 1);
        else if (c.type === 'paragraph') {
          this.paragraph(c.content ?? [], x + 19, width - 19, {
            align: c.attrs?.['textAlign'] as Align | undefined,
          });
          this.y += 1.5;
        } else this.block(c, x + 19, width - 19);
      }
      if (!item.content?.length) this.y += BODY * 1.5;
      this.base = was;
    });
    if (!level) this.y += 4;
  }

  private card(text: string, x: number, width: number, link?: string) {
    const node: KhNode = {
      type: 'text',
      text,
      ...(link ? { marks: [{ type: 'link', attrs: { href: link } }] } : {}),
    };
    const h = this.measure(() => this.paragraph([node], x + 10, width - 20)) + 10;
    this.ensure(h + 6);
    if (!this.dry)
      this.pdf
        .roundedRect(x, this.y, width, h, 5)
        .lineWidth(0.8)
        .fillAndStroke('#F9FAFB', '#E5E7EB');
    this.y += 5;
    this.paragraph([node], x + 10, width - 20);
    this.y += 11;
  }

  private image(n: KhNode, x: number, width: number) {
    const a = n.attrs ?? {};
    const data = this.pictures.get(String(a['fileId'] ?? a['src'] ?? ''));
    const info = data ? imageInfo(data) : null;
    if (!data || !info?.width || !info.height)
      return this.card(`Picture${a['alt'] ? `: ${String(a['alt'])}` : ''}`, x, width);
    let w = Math.min(width, (Number(a['width']) || info.width) * PX);
    let h = (w * info.height) / info.width;
    const room = this.bottom - this.top - 8;
    if (h > room) {
      w *= room / h;
      h = room;
    }
    this.ensure(h + 8);
    if (!this.dry) {
      const at =
        a['align'] === 'center' ? x + (width - w) / 2 : a['align'] === 'right' ? x + width - w : x;
      try {
        this.pdf.image(data, at, this.y + 4, { width: w, height: h });
      } catch {
        // A damaged picture must not stop the whole note from downloading.
        return this.card('Picture', x, width);
      }
    }
    this.y += h + 10;
  }

  private table(n: KhNode, x: number, width: number) {
    const rows = n.content ?? [];
    interface Cell {
      n: KhNode;
      row: number;
      col: number;
      cs: number;
      rs: number;
    }
    const cells: Cell[] = [];
    const taken = new Set<string>();
    let cols = 0;
    const px: number[] = [];
    rows.forEach((r, ri) => {
      let c = 0;
      for (const cell of r.content ?? []) {
        while (taken.has(`${ri}:${c}`)) c++;
        const cs = Number(cell.attrs?.['colspan'] ?? 1);
        const rs = Math.min(rows.length - ri, Number(cell.attrs?.['rowspan'] ?? 1));
        for (let i = 0; i < rs; i++) for (let j = 0; j < cs; j++) taken.add(`${ri + i}:${c + j}`);
        const cw = cell.attrs?.['colwidth'];
        if (Array.isArray(cw)) cw.forEach((v, j) => (px[c + j] ??= Number(v) || 0));
        cells.push({ n: cell, row: ri, col: c, cs, rs });
        c += cs;
        cols = Math.max(cols, c);
      }
    });
    if (!cols) return;
    const set = px.filter(Boolean);
    const mean = set.length ? set.reduce((s, v) => s + v, 0) / set.length : 1;
    const raw = Array.from({ length: cols }, (_, i) => px[i] || mean);
    const total = raw.reduce((s, v) => s + v, 0);
    const widths = raw.map((v) => (v / total) * width);
    const lefts = widths.map((_, i) => x + widths.slice(0, i).reduce((s, v) => s + v, 0));
    const widthOf = (c: Cell) => widths.slice(c.col, c.col + c.cs).reduce((s, v) => s + v, 0);
    const pad = 5;
    const fill = (c: Cell) => () => {
      const was = this.base;
      if (c.n.type === 'tableHeader') this.base = { ...was, bold: true };
      this.y += pad;
      this.blocks(
        c.n.content ?? [],
        lefts[c.col]! + pad + 1,
        Math.max(10, widthOf(c) - pad * 2 - 2),
      );
      this.y += pad - 4;
      this.base = was;
    };
    const heights = rows.map(() => BODY * 1.5 + pad * 2);
    const tall = new Map(cells.map((c) => [c, this.measure(fill(c))]));
    for (const c of cells) if (c.rs === 1) heights[c.row] = Math.max(heights[c.row]!, tall.get(c)!);
    for (const c of cells)
      if (c.rs > 1) {
        const have = heights.slice(c.row, c.row + c.rs).reduce((s, v) => s + v, 0);
        if (tall.get(c)! > have) heights[c.row + c.rs - 1]! += tall.get(c)! - have;
      }
    this.y += 4;
    for (let r = 0; r < rows.length;) {
      // Rows joined by a tall cell stay together.
      let end = r + 1;
      for (let i = r; i < end; i++)
        for (const c of cells) if (c.row === i) end = Math.max(end, i + c.rs);
      const group = cells.filter((c) => c.row >= r && c.row < end);
      const h = heights.slice(r, end).reduce((s, v) => s + v, 0);
      this.ensure(h <= this.bottom - this.top ? h : BODY * 4);
      const y0 = this.y;
      const whole = this.dry || y0 + h <= this.bottom + 0.5;
      const topOf = (row: number) => y0 + heights.slice(r, row).reduce((s, v) => s + v, 0);
      if (whole) {
        for (const c of group) {
          const cy = topOf(c.row);
          const ch = heights.slice(c.row, c.row + c.rs).reduce((s, v) => s + v, 0);
          if (!this.dry) {
            const back =
              color(c.n.attrs?.['backgroundColor']) ??
              (c.n.type === 'tableHeader' ? '#EEF2FF' : null);
            this.pdf.lineWidth(0.6);
            if (back) this.pdf.rect(lefts[c.col]!, cy, widthOf(c), ch).fillAndStroke(back, RULE);
            else this.pdf.rect(lefts[c.col]!, cy, widthOf(c), ch).strokeColor(RULE).stroke();
          }
          this.y = cy;
          fill(c)();
        }
        this.y = y0 + h;
      } else {
        // A row taller than a page runs on: borders are drawn on every page it covers.
        const from = { page: this.page, y: y0 };
        this.side(
          group.map((c) => () => {
            this.y = from.y;
            fill(c)();
          }),
        );
        const to = { page: this.page, y: this.y };
        for (let p = from.page; p <= to.page; p++) {
          this.goTo(p);
          const a0 = p === from.page ? from.y : this.top - 3;
          const a1 = p === to.page ? to.y : this.bottom + 3;
          for (const c of group)
            this.pdf
              .rect(lefts[c.col]!, a0, widthOf(c), a1 - a0)
              .lineWidth(0.6)
              .strokeColor(RULE)
              .stroke();
        }
        this.goTo(to.page);
        this.y = to.y;
      }
      r = end;
    }
    this.y += 8;
  }
}

/** 3 → "3", "c", "C", "iii" or "III". */
export function ordinal(n: number, kind: string): string {
  if (kind === 'a' || kind === 'A') {
    let s = '';
    for (let v = n; v > 0; v = Math.floor((v - 1) / 26))
      s = String.fromCharCode(97 + ((v - 1) % 26)) + s;
    return kind === 'A' ? s.toUpperCase() : s || String(n);
  }
  if ((kind === 'i' || kind === 'I') && n > 0 && n < 4000) {
    const map: [number, string][] = [
      [1000, 'm'],
      [900, 'cm'],
      [500, 'd'],
      [400, 'cd'],
      [100, 'c'],
      [90, 'xc'],
      [50, 'l'],
      [40, 'xl'],
      [10, 'x'],
      [9, 'ix'],
      [5, 'v'],
      [4, 'iv'],
      [1, 'i'],
    ];
    let s = '';
    let v = n;
    for (const [k, r] of map)
      while (v >= k) {
        s += r;
        v -= k;
      }
    return kind === 'I' ? s.toUpperCase() : s;
  }
  return String(n);
}
