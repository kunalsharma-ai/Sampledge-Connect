import {
  AlignmentType,
  BorderStyle,
  Document,
  ExternalHyperlink,
  Footer,
  HeadingLevel,
  ImageRun,
  LevelFormat,
  LineRuleType,
  Packer,
  PageNumber,
  PageOrientation,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableLayoutType,
  TableRow,
  TextRun,
  UnderlineType,
  VerticalMergeType,
  WidthType,
  type IRunOptions,
  type ParagraphChild,
} from 'docx';
import {
  KH_MARGIN,
  KH_PAPER,
  khEmbedUrl,
  khSafeHref,
  type KhLayout,
  type KhNode,
} from '@sampledge/contracts';
import { imageInfo, textIsRtl } from '../documents/model.js';
import type { KhPictures } from './knowledge-pdf.js';

const TW = 20; // twentieths of a point
const hex = (c: unknown): string | undefined =>
  typeof c === 'string' && /^#[0-9a-f]{6}/i.test(c)
    ? c.slice(1, 7).toUpperCase()
    : typeof c === 'string' && /^#[0-9a-f]{3}$/i.test(c)
      ? [...c.slice(1)]
          .map((x) => x + x)
          .join('')
          .toUpperCase()
      : undefined;
const halfPoints = (v: unknown): number | undefined => {
  const m = typeof v === 'string' ? /^([\d.]+)(px|pt|em|rem|%)$/.exec(v) : null;
  if (!m) return undefined;
  const n = Number(m[1]);
  const pt = m[2] === 'pt' ? n : m[2] === 'px' ? n * 0.75 : m[2] === '%' ? (11 * n) / 100 : n * 11;
  return Math.round(Math.min(200, Math.max(4, pt)) * 2);
};
const ALIGN = {
  left: AlignmentType.LEFT,
  center: AlignmentType.CENTER,
  right: AlignmentType.RIGHT,
  justify: AlignmentType.JUSTIFIED,
} as const;
const HEADINGS = [
  HeadingLevel.HEADING_1,
  HeadingLevel.HEADING_2,
  HeadingLevel.HEADING_3,
  HeadingLevel.HEADING_4,
  HeadingLevel.HEADING_5,
  HeadingLevel.HEADING_6,
];
const FORMATS = {
  '1': LevelFormat.DECIMAL,
  a: LevelFormat.LOWER_LETTER,
  A: LevelFormat.UPPER_LETTER,
  i: LevelFormat.LOWER_ROMAN,
  I: LevelFormat.UPPER_ROMAN,
} as const;
const line = (color: string, size = 4) => ({ style: BorderStyle.SINGLE, size, color });
const none = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' };

interface At {
  width: number; // twips
  indent: number; // twips
  run: Partial<IRunOptions>;
  quote?: boolean;
}

/**
 * A note as a Word file people can go on editing: real headings, lists, tables with merged
 * cells, pictures and links (docs/knowledge-hub.md → Download).
 */
export async function khDocx(
  title: string,
  doc: KhNode,
  layout: KhLayout,
  pictures: KhPictures,
): Promise<Buffer> {
  const page = layout.page === 'letter' || layout.page === 'legal' ? layout.page : 'a4';
  const [w, h] = KH_PAPER[page];
  const land = layout.orientation === 'landscape';
  const margin = KH_MARGIN[layout.margin] * TW;
  const r = new KhDocx(pictures);
  const width = Math.round((land ? h : w) * TW - margin * 2);
  const children = [
    new Paragraph({ heading: HeadingLevel.TITLE, children: [new TextRun(title)] }),
    ...r.blocks(doc.content ?? [], { width, indent: 0, run: {} }),
  ];
  const heading = (size: number) => ({
    run: { font: 'Calibri', size, bold: true, color: '111827' },
    paragraph: { spacing: { before: 240, after: 80 }, keepNext: true },
  });
  const file = new Document({
    title,
    creator: 'SampConnect',
    styles: {
      default: {
        document: {
          run: { font: 'Calibri', size: 22, color: '111827' },
          paragraph: { spacing: { after: 100, line: 288, lineRule: LineRuleType.AUTO } },
        },
        title: {
          run: { font: 'Calibri', size: 48, bold: true, color: '111827' },
          paragraph: { spacing: { after: 200 } },
        },
        heading1: heading(36),
        heading2: heading(30),
        heading3: heading(26),
        heading4: heading(24),
        heading5: heading(22),
        heading6: heading(22),
      },
    },
    numbering: { config: r.numbering() },
    sections: [
      {
        properties: {
          page: {
            size: {
              width: Math.round(w * TW),
              height: Math.round(h * TW),
              orientation: land ? PageOrientation.LANDSCAPE : PageOrientation.PORTRAIT,
            },
            margin: { top: margin, bottom: margin, left: margin, right: margin },
          },
        },
        footers: {
          default: new Footer({
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                children: [
                  new TextRun({ children: [PageNumber.CURRENT], size: 16, color: '6B7280' }),
                ],
              }),
            ],
          }),
        },
        children,
      },
    ],
  });
  return Packer.toBuffer(file);
}

class KhDocx {
  /** Each numbered list restarts, so each has its own numbering. */
  private lists: { ref: string; kind: keyof typeof FORMATS; start: number }[] = [];

  constructor(private readonly pictures: KhPictures) {}

  numbering() {
    const levels = (format: (l: number) => { format: string; text: string; start?: number }) =>
      Array.from({ length: 9 }, (_, level) => {
        const f = format(level);
        return {
          level,
          format: f.format as never,
          text: f.text,
          start: f.start,
          alignment: AlignmentType.LEFT,
          style: { paragraph: { indent: { left: 400 * (level + 1), hanging: 300 } } },
        };
      });
    return [
      {
        reference: 'bullets',
        levels: levels((l) => ({ format: LevelFormat.BULLET, text: ['•', '◦', '▪'][l % 3]! })),
      },
      ...this.lists.map((n) => ({
        reference: n.ref,
        levels: levels((l) => ({
          format: FORMATS[n.kind],
          text: `%${l + 1}.`,
          start: n.start,
        })),
      })),
    ];
  }

  private runs(nodes: KhNode[], at: At): ParagraphChild[] {
    return nodes.flatMap((n): ParagraphChild[] => {
      if (n.type === 'hardBreak') return [new TextRun({ break: 1 })];
      const text = n.type === 'emoji' ? String(n.attrs?.['emoji'] ?? '') : (n.text ?? '');
      if (!text) return [];
      const o: Record<string, unknown> = { ...at.run };
      let link: string | null = null;
      for (const m of n.marks ?? []) {
        const a = m.attrs ?? {};
        if (m.type === 'bold') o['bold'] = true;
        else if (m.type === 'italic') o['italics'] = true;
        else if (m.type === 'underline') o['underline'] = { type: UnderlineType.SINGLE };
        else if (m.type === 'strike') o['strike'] = true;
        else if (m.type === 'subscript') o['subScript'] = true;
        else if (m.type === 'superscript') o['superScript'] = true;
        else if (m.type === 'code') {
          o['font'] = 'Consolas';
          o['shading'] = { type: ShadingType.CLEAR, fill: 'F3F4F6' };
        } else if (m.type === 'highlight')
          o['shading'] = { type: ShadingType.CLEAR, fill: hex(a['color']) ?? 'FEF08A' };
        else if (m.type === 'link') link = khSafeHref(a['href']);
        else if (m.type === 'textStyle') {
          if (hex(a['color'])) o['color'] = hex(a['color']);
          if (hex(a['backgroundColor']))
            o['shading'] = { type: ShadingType.CLEAR, fill: hex(a['backgroundColor']) };
          const size = halfPoints(a['fontSize']);
          if (size) o['size'] = size;
          const font = String(a['fontFamily'] ?? '')
            .split(',')[0]!
            .replace(/["']/g, '')
            .trim();
          if (font) o['font'] = font;
        }
      }
      if (textIsRtl(text)) o['rightToLeft'] = true;
      if (link && /^(https?:|mailto:|tel:)/i.test(link)) {
        o['color'] ??= '1D4ED8';
        o['underline'] = { type: UnderlineType.SINGLE };
        return [new ExternalHyperlink({ link, children: this.text(text, o) })];
      }
      return this.text(text, o);
    });
  }
  /** Line breaks inside a text (code) become Word line breaks. */
  private text(text: string, o: object): TextRun[] {
    return text
      .split('\n')
      .map((t, i) => new TextRun({ ...o, text: t, ...(i ? { break: 1 } : {}) } as IRunOptions));
  }

  private para(n: KhNode, at: At, more: object = {}): Paragraph {
    const a = n.attrs ?? {};
    const text = (n.content ?? []).map((c) => c.text ?? '').join('');
    const indent = at.indent + Number(a['indent'] ?? 0) * 400;
    return new Paragraph({
      children: this.runs(n.content ?? [], at),
      alignment: ALIGN[a['textAlign'] as keyof typeof ALIGN],
      ...(textIsRtl(text) ? { bidirectional: true } : {}),
      ...(indent ? { indent: { left: indent } } : {}),
      ...(a['lineHeight']
        ? { spacing: { line: Math.round(Number(a['lineHeight']) * 240), after: 100 } }
        : {}),
      ...(at.quote ? { border: { left: { ...line('6366F1', 18), space: 10 } } } : {}),
      ...more,
    });
  }

  blocks(nodes: KhNode[], at: At): (Paragraph | Table)[] {
    return nodes.flatMap((n) => this.block(n, at));
  }

  private block(n: KhNode, at: At): (Paragraph | Table)[] {
    const a = n.attrs ?? {};
    switch (n.type) {
      case 'paragraph':
        return [this.para(n, at)];
      case 'heading':
        return [
          this.para(n, at, {
            heading: HEADINGS[Math.min(6, Math.max(1, Number(a['level']) || 2)) - 1],
          }),
        ];
      case 'bulletList':
      case 'orderedList':
      case 'taskList':
        return this.list(n, at, 0);
      case 'blockquote':
        return this.blocks(n.content ?? [], {
          ...at,
          indent: at.indent + 280,
          quote: true,
          run: { ...at.run, italics: true, color: '4B5563' },
        });
      case 'codeBlock':
        return [
          new Paragraph({
            children: this.text((n.content ?? []).map((c) => c.text ?? '').join(''), {
              font: 'Consolas',
              size: 19,
            }),
            shading: { type: ShadingType.CLEAR, fill: 'F3F4F6' },
            ...(at.indent ? { indent: { left: at.indent } } : {}),
          }),
        ];
      case 'horizontalRule':
        return [
          new Paragraph({ children: [], border: { bottom: { ...line('CBD5E1', 6), space: 4 } } }),
        ];
      case 'image':
        return [this.image(n, at)];
      case 'fileAttachment':
        return [this.note(`📎 ${String(a['name'] ?? 'File')}`, at)];
      case 'embed': {
        const e = khEmbedUrl(a['url']);
        return e ? [this.note(`${e.label}: ${String(a['url'])}`, at, String(a['url']))] : [];
      }
      case 'columns': {
        const cols = n.content ?? [];
        const w = Math.floor((at.width - at.indent) / Math.max(1, cols.length));
        return [
          new Table({
            width: { size: w * cols.length, type: WidthType.DXA },
            columnWidths: cols.map(() => w),
            layout: TableLayoutType.FIXED,
            borders: {
              top: none,
              bottom: none,
              left: none,
              right: none,
              insideHorizontal: none,
              insideVertical: none,
            },
            rows: [
              new TableRow({
                children: cols.map(
                  (c) =>
                    new TableCell({
                      width: { size: w, type: WidthType.DXA },
                      margins: { right: 200 },
                      children: this.filled(c.content ?? [], { ...at, indent: 0, width: w - 200 }),
                    }),
                ),
              }),
            ],
          }),
          new Paragraph({ children: [] }),
        ];
      }
      case 'table':
        return [this.table(n, at), new Paragraph({ children: [] })];
    }
    return n.content ? this.blocks(n.content, at) : [];
  }

  /** Word wants at least one paragraph in every cell, last. */
  private filled(nodes: KhNode[], at: At) {
    const out = this.blocks(nodes, at);
    if (!(out.at(-1) instanceof Paragraph)) out.push(new Paragraph({ children: [] }));
    return out;
  }

  private note(text: string, at: At, link?: string) {
    return this.para(
      {
        type: 'paragraph',
        content: [
          {
            type: 'text',
            text,
            ...(link ? { marks: [{ type: 'link', attrs: { href: link } }] } : {}),
          },
        ],
      },
      at,
      { shading: { type: ShadingType.CLEAR, fill: 'F9FAFB' } },
    );
  }

  private list(n: KhNode, at: At, level: number): (Paragraph | Table)[] {
    let ref = 'bullets';
    if (n.type === 'orderedList') {
      ref = `n${this.lists.length + 1}`;
      const kind = String(n.attrs?.['type'] ?? '1');
      this.lists.push({
        ref,
        kind: (kind in FORMATS ? kind : '1') as keyof typeof FORMATS,
        start: Number(n.attrs?.['start'] ?? 1),
      });
    }
    const lv = Math.min(8, level);
    return (n.content ?? []).flatMap((item) => {
      const done = item.attrs?.['checked'] === true;
      const run = done ? { ...at.run, strike: true, color: '6B7280' } : at.run;
      const inner = { ...at, run };
      const [first, ...rest] = item.content ?? [];
      const head = first?.type === 'paragraph' ? first : { type: 'paragraph' };
      const after = first?.type === 'paragraph' ? rest : (item.content ?? []);
      const under = at.indent + 400 * (lv + 1);
      const out: (Paragraph | Table)[] = [];
      if (n.type === 'taskList')
        out.push(
          new Paragraph({
            children: [
              new TextRun({ text: done ? '☑' : '☐', font: 'Segoe UI Symbol' }),
              new TextRun({ text: '  ' }),
              ...this.runs(head.content ?? [], inner),
            ],
            indent: { left: under, hanging: 340 },
            spacing: { after: 60 },
          }),
        );
      else
        out.push(
          this.para(
            { ...head, attrs: { ...head.attrs, indent: 0 } },
            { ...inner, indent: 0 },
            {
              numbering: { reference: ref, level: lv },
              ...(at.indent ? { indent: { left: under, hanging: 300 } } : {}),
              spacing: { after: 60 },
            },
          ),
        );
      for (const c of after)
        if (['bulletList', 'orderedList', 'taskList'].includes(c.type))
          out.push(...this.list(c, inner, level + 1));
        else out.push(...this.block(c, { ...inner, indent: under }));
      return out;
    });
  }

  private image(n: KhNode, at: At): Paragraph {
    const a = n.attrs ?? {};
    const data = this.pictures.get(String(a['fileId'] ?? a['src'] ?? ''));
    const gif = data && data.length > 10 && data.toString('latin1', 0, 3) === 'GIF';
    const info = !data
      ? null
      : gif
        ? { type: 'gif' as const, width: data.readUInt16LE(6), height: data.readUInt16LE(8) }
        : imageInfo(data);
    if (!data || !info?.width || !info.height)
      return this.note(`🖼 Picture${a['alt'] ? `: ${String(a['alt'])}` : ''}`, at);
    const max = (at.width - at.indent) / TW / 0.75; // px
    const width = Math.round(Math.min(max, Number(a['width']) || info.width));
    return new Paragraph({
      alignment: ALIGN[a['align'] as keyof typeof ALIGN],
      ...(at.indent ? { indent: { left: at.indent } } : {}),
      children: [
        new ImageRun({
          type: info.type,
          data,
          transformation: { width, height: Math.round((width * info.height) / info.width) },
          altText: {
            name: 'Picture',
            title: String(a['title'] ?? ''),
            description: String(a['alt'] ?? ''),
          },
        }),
      ],
    });
  }

  private table(n: KhNode, at: At): Table {
    const rows = n.content ?? [];
    const px: number[] = [];
    let cols = 1;
    // Merged cells below another: Word wants an empty cell that continues it.
    const down = new Map<string, number>();
    const grid = rows.map((r, ri) => {
      const out: { n: KhNode | null; cs: number; rs: number }[] = [];
      let c = 0;
      const skip = () => {
        while (down.has(`${ri}:${c}`)) {
          const cs = down.get(`${ri}:${c}`)!;
          out.push({ n: null, cs, rs: 1 });
          c += cs;
        }
      };
      for (const cell of r.content ?? []) {
        skip();
        const cs = Number(cell.attrs?.['colspan'] ?? 1);
        const rs = Math.min(rows.length - ri, Number(cell.attrs?.['rowspan'] ?? 1));
        for (let i = 1; i < rs; i++) down.set(`${ri + i}:${c}`, cs);
        const cw = cell.attrs?.['colwidth'];
        if (Array.isArray(cw)) cw.forEach((v, j) => (px[c + j] ??= Number(v) || 0));
        out.push({ n: cell, cs, rs });
        c += cs;
      }
      skip();
      cols = Math.max(cols, c);
      return out;
    });
    const total = at.width - at.indent;
    const set = px.filter(Boolean);
    const mean = set.length ? set.reduce((s, v) => s + v, 0) / set.length : 1;
    const raw = Array.from({ length: cols }, (_, i) => px[i] || mean);
    const sum = raw.reduce((s, v) => s + v, 0);
    const widths = raw.map((v) => Math.floor((v / sum) * total));
    return new Table({
      width: { size: widths.reduce((s, v) => s + v, 0), type: WidthType.DXA },
      ...(at.indent ? { indent: { size: at.indent, type: WidthType.DXA } } : {}),
      columnWidths: widths,
      layout: TableLayoutType.FIXED,
      rows: grid.map((cells, ri) => {
        let c = 0;
        return new TableRow({
          tableHeader: ri === 0 && cells.every((x) => x.n?.type === 'tableHeader'),
          cantSplit: false,
          children: cells.map((x) => {
            const w = widths.slice(c, c + x.cs).reduce((s, v) => s + v, 0);
            c += x.cs;
            const head = x.n?.type === 'tableHeader';
            const fill = hex(x.n?.attrs?.['backgroundColor']) ?? (head ? 'EEF2FF' : undefined);
            const b = line('CBD5E1');
            return new TableCell({
              width: { size: w, type: WidthType.DXA },
              columnSpan: x.cs > 1 ? x.cs : undefined,
              verticalMerge: !x.n
                ? VerticalMergeType.CONTINUE
                : x.rs > 1
                  ? VerticalMergeType.RESTART
                  : undefined,
              margins: { top: 60, bottom: 20, left: 100, right: 100 },
              borders: { top: b, bottom: b, left: b, right: b },
              ...(fill ? { shading: { type: ShadingType.CLEAR, fill } } : {}),
              children: this.filled(x.n?.content ?? [], {
                width: w - 200,
                indent: 0,
                run: head ? { ...at.run, bold: true } : at.run,
              }),
            });
          }),
        });
      }),
    });
  }
}
