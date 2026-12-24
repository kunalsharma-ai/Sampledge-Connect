import PDFDocument from 'pdfkit';
import { strToU8, zipSync } from 'fflate';
import {
  INSIGHT_DEFINITIONS,
  insightChange,
  rollupDays,
  defaultGranularity,
  type InsightContent,
  type InsightTotals,
  type InsightsDashboard,
} from '@sampledge/contracts';
import { bundledFont } from '../documents/fonts.js';

/**
 * Downloadable Analytics & Insights reports (PDF, Excel, CSV) built from the same dashboard
 * the screens show, so the numbers always match. Nothing is estimated.
 */

export type Row = (string | number | null)[];
export interface Sheet {
  name: string;
  rows: Row[];
}

const SUMMARY: [keyof InsightTotals, string][] = [
  ['followers', 'Followers (end of period)'],
  ['followersGained', 'New followers'],
  ['followersLost', 'Unfollows'],
  ['netFollowers', 'Net follower growth'],
  ['audienceGrowthPct', 'Audience growth %'],
  ['connectionsGained', 'New connections'],
  ['connectionRequests', 'Connection requests received'],
  ['profileVisits', 'Profile visits'],
  ['uniqueProfileVisitors', 'Unique profile visitors'],
  ['profileImpressions', 'Profile impressions (search appearances)'],
  ['profileLinkClicks', 'Profile link clicks'],
  ['followerConversion', 'Follower conversion %'],
  ['impressions', 'Impressions'],
  ['reach', 'Reach (unique people)'],
  ['contentViews', 'Content views'],
  ['engagements', 'Engagements'],
  ['engagementRate', 'Engagement rate %'],
  ['reachEngagementRate', 'Reach engagement rate %'],
  ['reactions', 'Likes & reactions'],
  ['comments', 'Comments'],
  ['replies', 'Replies'],
  ['commentsAndReplies', 'Comments & replies'],
  ['shares', 'Shares & reposts'],
  ['saves', 'Saves'],
  ['linkClicks', 'Link clicks'],
  ['postsPublished', 'Posts published'],
  ['postImpressions', 'Post impressions'],
  ['postReach', 'Post reach'],
  ['postViews', 'Post views'],
  ['videoWatchSeconds', 'Video watch time (seconds)'],
  ['statusesPublished', 'Statuses posted'],
  ['statusViews', 'Status views'],
  ['uniqueStatusViewers', 'Unique status viewers'],
  ['statusInteractions', 'Status interactions'],
];

const contentRow = (c: InsightContent): Row => [
  c.subjectType,
  c.deleted ? '(deleted)' : c.text || `(${c.format})`,
  c.format,
  c.createdAt ? c.createdAt.slice(0, 10) : '',
  c.impressions,
  c.reach,
  c.views,
  c.reactions,
  c.comments,
  c.shares,
  c.saves,
  c.engagements,
  c.engagementRate,
];
const CONTENT_HEAD: Row = [
  'Type',
  'Content',
  'Format',
  'Published',
  'Impressions',
  'Reach',
  'Views',
  'Reactions',
  'Comments',
  'Shares',
  'Saves',
  'Engagements',
  'Engagement rate %',
];

export function sheetsOf(d: InsightsDashboard, name: string): Sheet[] {
  const r = d.range;
  const g = defaultGranularity(r.days);
  return [
    {
      name: 'Summary',
      rows: [
        ['SampConnect Analytics & Insights'],
        ['Account', name],
        ['Period', `${r.label}: ${r.from} to ${r.to}`],
        ['Compared with', `${r.compareFrom} to ${r.compareTo}`],
        ['Time zone', d.tz],
        ['Generated', d.generatedAt],
        [],
        ['Metric', 'This period', 'Previous period', 'Change %'],
        ...SUMMARY.map(([k, label]): Row => {
          const now = d.totals[k];
          const before = d.previous[k];
          return [
            label,
            now,
            before,
            typeof now === 'number' && typeof before === 'number' && !String(k).endsWith('Pct')
              ? insightChange(now, before)
              : null,
          ];
        }),
      ],
    },
    {
      name: g === 'day' ? 'Daily' : `By ${g}`,
      rows: [
        [
          g === 'day' ? 'Date' : `${g[0]!.toUpperCase()}${g.slice(1)} starting`,
          'Followers',
          'New followers',
          'Unfollows',
          'Profile visits',
          'Profile impressions',
          'Impressions',
          'Post impressions',
          'Status views',
          'Post views',
          'Engagements',
          'Reactions',
          'Comments',
          'Shares',
          'Saves',
        ],
        ...rollupDays(d.daily, g).map((x): Row => [
          x.date,
          x.followers,
          x.followersGained,
          x.followersLost,
          x.profileVisits,
          x.profileImpressions,
          x.impressions,
          x.postImpressions,
          x.statusViews,
          x.postViews,
          x.engagements,
          x.reactions,
          x.comments,
          x.shares,
          x.saves,
        ]),
      ],
    },
    {
      name: 'Content',
      rows: [CONTENT_HEAD, ...d.topPosts.map(contentRow), ...d.topStatuses.map(contentRow)],
    },
    {
      name: 'Audience',
      rows: [
        ['Followers', d.audience.followers],
        ['Followers sharing a location', d.audience.withLocation],
        [],
        ['Country', 'Followers'],
        ...d.audience.countries.map((c): Row => [c.label, c.count]),
        [],
        ['City', 'Followers'],
        ...d.audience.cities.map((c): Row => [c.label, c.count]),
        [],
        ['Who engaged', 'People', 'Interactions'],
        ...d.audience.segments.map((s): Row => [s.label, s.count, s.interactions]),
      ],
    },
    {
      name: 'Achievements',
      rows: [
        ['Achievement', 'Description', 'Earned', 'Progress'],
        ...d.achievements.map((a): Row => [
          a.title,
          a.description,
          a.earnedAt ? a.earnedAt.slice(0, 10) : 'Not yet',
          a.progress ? `${a.progress.current} / ${a.progress.target}` : '',
        ]),
      ],
    },
    {
      name: 'How we count',
      rows: [
        ['Metric', 'Definition'],
        ...INSIGHT_DEFINITIONS.map((x): Row => [x.metric, x.definition]),
      ],
    },
  ];
}

// ─── CSV ─────────────────────────────────────────────────────────────────────

const csvCell = (v: string | number | null) => {
  if (v === null || v === undefined) return '';
  const s = String(v);
  // Formula injection: a cell starting with = + - @ is read as text.
  const safe = /^[=+\-@\t\r]/.test(s) && typeof v === 'string' ? `'${s}` : s;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

export function toCsv(sheets: Sheet[]): Buffer {
  const lines: string[] = [];
  for (const s of sheets) {
    lines.push(csvCell(`# ${s.name}`));
    for (const r of s.rows) lines.push(r.map(csvCell).join(','));
    lines.push('');
  }
  // BOM so Excel opens it as UTF-8.
  return Buffer.from(`﻿${lines.join('\r\n')}`, 'utf8');
}

// ─── Excel (.xlsx) ───────────────────────────────────────────────────────────

const esc = (s: string) =>
  s
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

function colName(i: number) {
  let s = '';
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26))
    s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}

function sheetXml(s: Sheet) {
  const widths = new Map<number, number>();
  const rows = s.rows
    .map((r, ri) => {
      const cells = r
        .map((v, ci) => {
          if (v === null || v === undefined || v === '') return '';
          const ref = `${colName(ci)}${ri + 1}`;
          widths.set(ci, Math.min(60, Math.max(widths.get(ci) ?? 8, String(v).length + 2)));
          // Header rows (first row, or rows after a blank) are bold: style 1.
          const head = ri === 0 || (ri > 0 && s.rows[ri - 1]!.length === 0);
          const style = head ? ' s="1"' : '';
          if (typeof v === 'number') return `<c r="${ref}"${style}><v>${v}</v></c>`;
          return `<c r="${ref}" t="inlineStr"${style}><is><t xml:space="preserve">${esc(v)}</t></is></c>`;
        })
        .join('');
      return `<row r="${ri + 1}">${cells}</row>`;
    })
    .join('');
  const cols = [...widths]
    .sort((a, b) => a[0] - b[0])
    .map(([i, w]) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`)
    .join('');
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>${cols ? `<cols>${cols}</cols>` : ''}<sheetData>${rows}</sheetData></worksheet>`;
}

export function toXlsx(sheets: Sheet[]): Buffer {
  const files: Record<string, Uint8Array> = {
    '[Content_Types].xml': strToU8(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets
        .map(
          (_, i) =>
            `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`,
        )
        .join('')}</Types>`,
    ),
    '_rels/.rels': strToU8(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    ),
    'xl/workbook.xml': strToU8(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${sheets
        .map(
          (s, i) =>
            `<sheet name="${esc(s.name.slice(0, 31))}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`,
        )
        .join('')}</sheets></workbook>`,
    ),
    'xl/_rels/workbook.xml.rels': strToU8(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets
        .map(
          (_, i) =>
            `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`,
        )
        .join(
          '',
        )}<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
    ),
    'xl/styles.xml': strToU8(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="2"><xf fontId="0"/><xf fontId="1" applyFont="1"/></cellXfs></styleSheet>`,
    ),
  };
  sheets.forEach((s, i) => (files[`xl/worksheets/sheet${i + 1}.xml`] = strToU8(sheetXml(s))));
  return Buffer.from(zipSync(files, { level: 6 }));
}

// ─── PDF ─────────────────────────────────────────────────────────────────────

export const C = {
  ink: '#0f172a',
  muted: '#64748b',
  line: '#e2e8f0',
  card: '#f8fafc',
  accent: '#4f46e5',
  accent2: '#06b6d4',
  up: '#059669',
  down: '#dc2626',
  gold: '#d97706',
};

export const nf = (n: number) => n.toLocaleString('en');
const fmt = (v: number | null, suffix = '') => (v === null ? '–' : `${nf(v)}${suffix}`);

export function toPdf(d: InsightsDashboard, name: string): Promise<Buffer> {
  const doc = new PDFDocument({
    size: 'A4',
    margins: { top: 48, bottom: 56, left: 44, right: 44 },
    bufferPages: true,
    info: {
      Title: `Analytics & Insights: ${d.range.label}`,
      Author: name,
      Creator: 'SampConnect',
      Producer: 'SampConnect',
    },
  });
  const regular = bundledFont('sans').path;
  const bold = bundledFont('sansBold').path;
  const chunks: Buffer[] = [];
  doc.on('data', (c: Buffer) => chunks.push(c));
  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
  });
  const L = doc.page.margins.left;
  const W = doc.page.width - L - doc.page.margins.right;
  const bottom = () => doc.page.height - doc.page.margins.bottom;
  const need = (h: number) => {
    if (doc.y + h > bottom()) doc.addPage();
  };
  const h2 = (t: string) => {
    need(60);
    doc.moveDown(0.8);
    doc.font(bold).fontSize(13).fillColor(C.ink).text(t, L, doc.y, { width: W });
    doc.moveDown(0.3);
  };

  // Header band.
  const grad = doc.linearGradient(0, 0, doc.page.width, 0);
  grad.stop(0, C.accent).stop(1, C.accent2);
  doc.rect(0, 0, doc.page.width, 118).fill(grad);
  doc.font(bold).fontSize(22).fillColor('#ffffff').text('Analytics & Insights', L, 34);
  doc
    .font(regular)
    .fontSize(10.5)
    .fillColor('#e0e7ff')
    .text(
      `${name} · ${d.range.label}: ${d.range.from} to ${d.range.to} · compared with ${d.range.compareFrom} to ${d.range.compareTo}`,
      L,
      66,
      { width: W },
    )
    .text(
      `Time zone ${d.tz} · generated ${d.generatedAt.replace('T', ' ').slice(0, 16)} UTC`,
      L,
      84,
    );
  doc.y = 140;

  // KPI cards.
  const kpis: [string, keyof InsightTotals, string?][] = [
    ['Followers', 'followers'],
    ['New followers', 'followersGained'],
    ['Profile visits', 'profileVisits'],
    ['Impressions', 'impressions'],
    ['Reach', 'reach'],
    ['Engagements', 'engagements'],
    ['Engagement rate', 'engagementRate', '%'],
    ['Content views', 'contentViews'],
  ];
  const cw = (W - 3 * 10) / 4;
  const ch = 64;
  kpis.forEach(([label, k, suffix], i) => {
    const x = L + (i % 4) * (cw + 10);
    const y = doc.y + Math.floor(i / 4) * (ch + 10);
    doc.roundedRect(x, y, cw, ch, 8).fill(C.card);
    doc
      .font(regular)
      .fontSize(8.5)
      .fillColor(C.muted)
      .text(label.toUpperCase(), x + 10, y + 9, {
        width: cw - 20,
      });
    const now = d.totals[k] as number | null;
    doc
      .font(bold)
      .fontSize(17)
      .fillColor(C.ink)
      .text(fmt(now, suffix), x + 10, y + 22, {
        width: cw - 20,
      });
    const before = d.previous[k] as number | null;
    const ch2 = now !== null && before !== null ? insightChange(now, before) : null;
    doc
      .font(regular)
      .fontSize(8.5)
      .fillColor(ch2 === null ? C.muted : ch2 >= 0 ? C.up : C.down)
      .text(
        ch2 === null ? 'no earlier data' : `${ch2 >= 0 ? '▲' : '▼'} ${Math.abs(ch2)}% vs previous`,
        x + 10,
        y + 45,
        { width: cw - 20 },
      );
  });
  doc.y += 2 * (ch + 10);

  // Follower growth line.
  h2('Follower growth');
  const g = defaultGranularity(d.range.days);
  const series = rollupDays(d.daily, g);
  lineChart(
    doc,
    L,
    doc.y,
    W,
    130,
    series.map((x) => x.followers),
    series.map((x) => x.date),
    regular,
  );
  doc.y += 140;

  // Engagement bars.
  h2('Impressions and engagements');
  barChart(
    doc,
    L,
    doc.y,
    W,
    120,
    series.map((x) => [x.impressions, x.engagements]),
    series.map((x) => x.date),
    regular,
  );
  doc.y += 128;
  legend(
    doc,
    L,
    doc.y,
    [
      ['Impressions', C.accent2],
      ['Engagements', C.accent],
    ],
    regular,
  );
  doc.y += 16;

  // Comparison table.
  h2('This period vs previous');
  table(
    doc,
    L,
    W,
    ['Metric', 'This period', 'Previous', 'Change'],
    SUMMARY.filter(([k]) => typeof d.totals[k] === 'number' || d.totals[k] === null).map(
      ([k, label]) => {
        const now = d.totals[k];
        const before = d.previous[k];
        const c =
          typeof now === 'number' && typeof before === 'number' && !String(k).endsWith('Pct')
            ? insightChange(now, before)
            : null;
        return [
          label,
          fmt(now as number | null),
          fmt(before as number | null),
          c === null ? '–' : `${c > 0 ? '+' : ''}${c}%`,
        ];
      },
    ),
    [0.52, 0.16, 0.16, 0.16],
    regular,
    bold,
    need,
  );

  const top = [...d.topPosts, ...d.topStatuses];
  if (top.length) {
    h2('Best-performing content');
    table(
      doc,
      L,
      W,
      ['Content', 'Impr.', 'Reach', 'Eng.', 'Rate'],
      top
        .slice(0, 12)
        .map((c) => [
          `${c.subjectType === 'post' ? 'Post' : 'Status'} · ${c.deleted ? '(deleted)' : (c.text || c.format).slice(0, 70)}`,
          nf(c.impressions),
          nf(c.reach),
          nf(c.engagements),
          c.engagementRate === null ? '–' : `${c.engagementRate}%`,
        ]),
      [0.52, 0.12, 0.12, 0.12, 0.12],
      regular,
      bold,
      need,
    );
  }

  if (d.audience.countries.length) {
    h2('Audience by country');
    table(
      doc,
      L,
      W,
      ['Country', 'Followers', 'Share'],
      d.audience.countries
        .slice(0, 12)
        .map((c) => [
          c.label,
          nf(c.count),
          `${Math.round((c.count / Math.max(1, d.audience.withLocation)) * 100)}%`,
        ]),
      [0.6, 0.2, 0.2],
      regular,
      bold,
      need,
    );
  }

  const earned = d.achievements.filter((a) => a.earnedAt);
  if (earned.length) {
    h2('Achievements');
    for (const a of earned.slice(0, 12)) {
      need(30);
      const y = doc.y;
      doc.circle(L + 8, y + 7, 7).fill(C.gold);
      doc
        .font(bold)
        .fontSize(10)
        .fillColor(C.ink)
        .text(a.title, L + 22, y, { width: W - 22 });
      doc
        .font(regular)
        .fontSize(9)
        .fillColor(C.muted)
        .text(`${a.description} · ${a.earnedAt!.slice(0, 10)}`, L + 22, doc.y, { width: W - 22 });
      doc.moveDown(0.4);
    }
  }

  h2('How we count');
  for (const x of INSIGHT_DEFINITIONS) {
    need(28);
    doc.font(bold).fontSize(9).fillColor(C.ink).text(x.metric, L, doc.y, { continued: true });
    doc.font(regular).fillColor(C.muted).text(`  ${x.definition}`, { width: W });
    doc.moveDown(0.2);
  }

  // Footer on every page.
  const range = doc.bufferedPageRange();
  for (let i = range.start; i < range.start + range.count; i++) {
    doc.switchToPage(i);
    doc
      .font(regular)
      .fontSize(8)
      .fillColor(C.muted)
      .text(
        `SampConnect Analytics & Insights · page ${i + 1} of ${range.count}`,
        L,
        doc.page.height - 36,
        { width: W, align: 'center', lineBreak: false },
      );
  }
  doc.end();
  return done;
}

export type Doc = PDFKit.PDFDocument;

function axisLabels(doc: Doc, x: number, y: number, w: number, labels: string[], font: string) {
  if (!labels.length) return;
  const idx =
    labels.length <= 2
      ? labels.map((_, i) => i)
      : [0, Math.floor(labels.length / 2), labels.length - 1];
  doc.font(font).fontSize(7.5).fillColor(C.muted);
  for (const i of idx) {
    const lx = labels.length === 1 ? x : x + (i / (labels.length - 1)) * w;
    doc.text(labels[i]!, Math.min(lx - 25, x + w - 50), y, {
      width: 50,
      align: 'center',
      lineBreak: false,
    });
  }
}

export function lineChart(
  doc: Doc,
  x: number,
  y: number,
  w: number,
  h: number,
  values: number[],
  labels: string[],
  font: string,
) {
  doc.roundedRect(x, y, w, h, 8).fill(C.card);
  const pad = 14;
  const iw = w - pad * 2;
  const ih = h - pad * 2 - 12;
  const max = Math.max(1, ...values);
  const min = Math.min(...values, max);
  const span = Math.max(1, max - min);
  const pt = (v: number, i: number): [number, number] => [
    x + pad + (values.length === 1 ? iw / 2 : (i / (values.length - 1)) * iw),
    y + pad + ih - ((v - min) / span) * ih,
  ];
  if (values.length) {
    const area = doc.linearGradient(0, y + pad, 0, y + pad + ih);
    area.stop(0, C.accent, 0.25).stop(1, C.accent, 0);
    const pts = values.map(pt);
    doc.moveTo(pts[0]![0], y + pad + ih);
    for (const p of pts) doc.lineTo(p[0], p[1]);
    doc
      .lineTo(pts.at(-1)![0], y + pad + ih)
      .closePath()
      .fill(area);
    doc.moveTo(pts[0]![0], pts[0]![1]);
    for (const p of pts.slice(1)) doc.lineTo(p[0], p[1]);
    doc.lineWidth(2).strokeColor(C.accent).stroke();
  }
  doc
    .font(font)
    .fontSize(7.5)
    .fillColor(C.muted)
    .text(`${max.toLocaleString('en')}`, x + 6, y + 4, { lineBreak: false });
  axisLabels(doc, x + pad, y + h - 14, iw, labels, font);
}

function barChart(
  doc: Doc,
  x: number,
  y: number,
  w: number,
  h: number,
  values: [number, number][],
  labels: string[],
  font: string,
) {
  doc.roundedRect(x, y, w, h, 8).fill(C.card);
  const pad = 14;
  const iw = w - pad * 2;
  const ih = h - pad * 2 - 12;
  const max = Math.max(1, ...values.flat());
  const slot = iw / Math.max(1, values.length);
  const bw = Math.max(1, Math.min(14, slot / 2 - 1));
  values.forEach(([a, b], i) => {
    const bx = x + pad + i * slot + (slot - bw * 2) / 2;
    const ha = (a / max) * ih;
    const hb = (b / max) * ih;
    if (ha) doc.rect(bx, y + pad + ih - ha, bw, ha).fill(C.accent2);
    if (hb) doc.rect(bx + bw, y + pad + ih - hb, bw, hb).fill(C.accent);
  });
  doc
    .font(font)
    .fontSize(7.5)
    .fillColor(C.muted)
    .text(`${max.toLocaleString('en')}`, x + 6, y + 4, { lineBreak: false });
  axisLabels(doc, x + pad, y + h - 14, iw, labels, font);
}

function legend(doc: Doc, x: number, y: number, items: [string, string][], font: string) {
  let lx = x;
  for (const [label, color] of items) {
    doc.rect(lx, y + 2, 8, 8).fill(color);
    doc
      .font(font)
      .fontSize(8.5)
      .fillColor(C.muted)
      .text(label, lx + 12, y, { lineBreak: false });
    lx += 20 + doc.widthOfString(label) + 12;
  }
}

export function table(
  doc: Doc,
  x: number,
  w: number,
  head: string[],
  rows: string[][],
  frac: number[],
  font: string,
  bold: string,
  need: (h: number) => void,
) {
  const cols = frac.map((f) => f * w);
  const row = (cells: string[], isHead: boolean, zebra: boolean) => {
    doc.font(isHead ? bold : font).fontSize(9);
    const hgt =
      Math.max(...cells.map((c, i) => doc.heightOfString(c, { width: cols[i]! - 12 }))) + 10;
    need(hgt);
    const y = doc.y;
    if (zebra) doc.rect(x, y, w, hgt).fill(C.card);
    let cx = x;
    cells.forEach((c, i) => {
      doc
        .font(isHead ? bold : font)
        .fontSize(9)
        .fillColor(isHead ? C.muted : C.ink)
        .text(c, cx + 6, y + 5, { width: cols[i]! - 12, align: i === 0 ? 'left' : 'right' });
      cx += cols[i]!;
    });
    doc.y = y + hgt;
    if (isHead)
      doc
        .moveTo(x, doc.y)
        .lineTo(x + w, doc.y)
        .lineWidth(0.6)
        .strokeColor(C.line)
        .stroke();
  };
  row(head, true, false);
  rows.forEach((r, i) => row(r, false, i % 2 === 1));
  doc.x = x;
}
