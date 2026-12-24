import PDFDocument from 'pdfkit';
import {
  HUB_SECTION_METRICS,
  defaultGranularity,
  hubChange,
  hubMetric,
  hubSection,
  hubValueText,
  insightChange,
  insightFormatLabel,
  rollupSeries,
  type HubContentRow,
  type HubMetricId,
  type HubSectionData,
  type ReportFormat,
  type ReportPreview,
} from '@sampledge/contracts';
import { bundledFont } from '../documents/fonts.js';
import { C, lineChart, table, toCsv, toXlsx, type Row, type Sheet } from './report.js';

/**
 * Custom report files (docs/insights.md → Reports): the same sections the screens show, so the
 * numbers always match, with the definition of every figure at the end.
 */
export interface ReportData {
  preview: ReportPreview;
  content: HubContentRow[];
  compare: boolean;
}

const entries = (d: HubSectionData) => {
  const first = HUB_SECTION_METRICS[d.section];
  const place = (id: HubMetricId) => {
    const i = first.indexOf(id);
    return i < 0 ? 999 : i;
  };
  return (
    Object.entries(d.metrics) as [HubMetricId, NonNullable<(typeof d.metrics)[HubMetricId]>][]
  )
    .toSorted((a, b) => place(a[0]) - place(b[0]))
    .map(([id, v]) => ({ id, info: hubMetric(id), v }));
};
/** Rates and averages compare by looking at them; only counts get a percentage. */
const dayText = (day: string) =>
  new Date(`${day}T12:00:00Z`).toLocaleDateString('en', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });

/** The PDF typeface has no emoji: a reaction gets its name, elsewhere emoji are left out. */
const REACTION_NAMES: Record<string, string> = {
  '👍': 'Thumbs up',
  '❤': 'Heart',
  '🔥': 'Fire',
  '😂': 'Laughing',
  '😮': 'Surprised',
  '😢': 'Sad',
  '🙏': 'Thanks',
  '👏': 'Applause',
  '🎉': 'Party',
  '💯': 'Hundred',
  '💡': 'Insightful',
  '🤝': 'Support',
};
const plain = (t: string) => {
  const bare = t
    .replace(/[\p{Extended_Pictographic}\p{Emoji_Modifier}\u{fe0f}\u{200d}]/gu, '')
    .trim();
  if (bare || !t) return bare;
  return REACTION_NAMES[t.replace(/\u{fe0f}/gu, '')] ?? 'Another emoji';
};

const change = (now: number | null, before: number | null, unit: string) =>
  now !== null && before !== null && unit !== 'percent' ? insightChange(now, before) : null;
const contentName = (c: HubContentRow) =>
  c.deleted ? '(deleted)' : c.text || insightFormatLabel(c.format);

export async function reportFile(
  format: ReportFormat,
  d: ReportData,
): Promise<{ name: string; body: Buffer }> {
  const r = d.preview.sections[0]!.range;
  const slug =
    d.preview.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || 'analytics-report';
  const name = `${slug}-${r.from}-to-${r.to}.${format}`;
  if (format === 'csv') return { name, body: toCsv(sheetsOf(d)) };
  if (format === 'xlsx') return { name, body: toXlsx(sheetsOf(d)) };
  return { name, body: await pdf(d) };
}

function sheetsOf(d: ReportData): Sheet[] {
  const { sections, title, person } = d.preview;
  const r = sections[0]!.range;
  const head: Row = [
    'Metric',
    'This period',
    ...(d.compare ? ['Previous period', 'Change %'] : []),
  ];
  const unit = (u: string) =>
    u === 'percent' ? ' (%)' : u === 'duration' ? ' (seconds)' : u === 'days' ? ' (days)' : '';
  const sheets: Sheet[] = [
    {
      name: 'About',
      rows: [
        [title],
        ['Account', person],
        ['Period', `${r.label}: ${r.from} to ${r.to}`],
        ...(d.compare ? [['Compared with', `${r.compareFrom} to ${r.compareTo}`] as Row] : []),
        ['Time zone', sections[0]!.tz],
        ['Generated', sections[0]!.generatedAt],
        ...[...new Set(sections.flatMap((s) => s.notes))].map((n): Row => ['Note', n]),
      ],
    },
  ];
  for (const s of sections) {
    const rows: Row[] = [];
    const list = entries(s);
    if (list.length) {
      rows.push(
        head,
        ...list.map(({ info, v }): Row => [
          `${info.label}${unit(info.unit)}`,
          v.value,
          ...(d.compare ? [v.previous, change(v.value, v.previous, info.unit)] : []),
        ]),
      );
    }
    for (const b of Object.values(s.breakdowns))
      if (b.items.length)
        rows.push([], [b.title, 'Count'], ...b.items.map((i): Row => [i.label, i.count]));
    if (s.groups?.length)
      rows.push(
        [],
        ['Group', 'Members', 'New members', 'Messages', 'Yours', 'Reactions'],
        ...s.groups.map((g): Row => [
          g.name,
          g.members,
          g.newMembers,
          g.messages,
          g.mine,
          g.reactions,
        ]),
      );
    if (s.meetings?.length)
      rows.push(
        [],
        ['Meeting', 'Starts (UTC)', 'Invited', 'Joined', 'Your time (seconds)', 'Attended'],
        ...s.meetings.map((x): Row => [
          x.title,
          x.startsAt.slice(0, 16).replace('T', ' '),
          x.invited,
          x.joined,
          x.seconds,
          x.attended ? 'Yes' : 'No',
        ]),
      );
    if (s.topics?.length)
      rows.push(
        [],
        ['Topic', 'Posts', 'Interactions', 'Average'],
        ...s.topics.map((t): Row => [`#${t.tag}`, t.posts, t.engagements, t.avgEngagements]),
      );
    if (s.streaks?.length)
      rows.push(
        [],
        ['Streak', 'Current', 'Longest', 'Days counted'],
        ...s.streaks.map((x): Row => [x.title, x.current, x.longest, x.totalDays]),
      );
    if (s.badges?.length)
      rows.push(
        [],
        ['Badge', 'What for', 'Earned'],
        ...s.badges.map((b): Row => [b.title, b.description, b.earnedAt?.slice(0, 10) ?? '']),
      );
    if (s.findings?.length)
      rows.push(
        [],
        ['Insight', 'Detail', 'Based on'],
        ...s.findings.map((f): Row => [
          f.title,
          f.detail,
          f.evidence.map((e) => `${e.label}: ${e.value}`).join('; '),
        ]),
      );
    if (s.section === 'content' && d.content.length)
      rows.push(
        [],
        [
          'Content',
          'Type',
          'Published',
          'Impressions',
          'Reach',
          'Reactions',
          'Comments',
          'Shares',
          'Saves',
          'Interactions',
          'Engagement rate %',
          'Followers brought',
        ],
        ...d.content.map((c): Row => [
          contentName(c),
          `${c.subjectType === 'status' ? 'Story' : 'Post'}: ${insightFormatLabel(c.format)}`,
          c.createdAt?.slice(0, 10) ?? '',
          c.impressions,
          c.reach,
          c.reactions,
          c.comments,
          c.shares,
          c.saves,
          c.engagements,
          c.engagementRate,
          c.follows,
        ]),
      );
    // A first empty row would make the sheet start blank.
    while (rows[0] && !rows[0].length) rows.shift();
    if (rows.length) sheets.push({ name: hubSection(s.section)!.short, rows });
  }
  // Every figure that has one, day by day.
  const series = new Map<HubMetricId, number[]>();
  for (const s of sections)
    for (const { id, v } of entries(s)) if (v.series) series.set(id, v.series);
  if (series.size) {
    const g = defaultGranularity(r.days);
    const cols = [...series].map(([id, xs]) => ({
      label: hubMetric(id).label,
      rows: rollupSeries(r.from, xs, g, hubMetric(id).level),
    }));
    sheets.push({
      name: g === 'day' ? 'By day' : `By ${g}`,
      rows: [
        ['Date', ...cols.map((c) => c.label)],
        ...cols[0]!.rows.map((x, i): Row => [x.date, ...cols.map((c) => c.rows[i]!.value)]),
      ],
    });
  }
  sheets.push({
    name: 'How we count',
    rows: [
      ['Metric', 'Definition'],
      ...definitions(sections).map(([label, how]): Row => [label, how]),
    ],
  });
  return sheets;
}

const definitions = (sections: HubSectionData[]) => [
  ...new Map(
    sections.flatMap((s) => entries(s)).map(({ info }) => [info.label, info.how] as const),
  ),
];

function pdf(d: ReportData): Promise<Buffer> {
  const { sections, title, person } = d.preview;
  const r = sections[0]!.range;
  const doc = new PDFDocument({
    size: 'A4',
    margins: { top: 48, bottom: 56, left: 44, right: 44 },
    bufferPages: true,
    info: { Title: title, Author: person, Creator: 'SampConnect', Producer: 'SampConnect' },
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
  const need = (h: number) => {
    if (doc.y + h > doc.page.height - doc.page.margins.bottom) doc.addPage();
  };
  const say = (t: string, size: number, color: string, font = regular) =>
    doc.font(font).fontSize(size).fillColor(color).text(plain(t), L, doc.y, { width: W });

  const band = doc.linearGradient(0, 0, doc.page.width, 0);
  band.stop(0, C.accent).stop(1, C.accent2);
  doc.rect(0, 0, doc.page.width, 118).fill(band);
  doc
    .font(bold)
    .fontSize(22)
    .fillColor('#ffffff')
    .text(plain(title), L, 26, { width: W, height: 28, ellipsis: true });
  doc
    .font(regular)
    .fontSize(10.5)
    .fillColor('#e0e7ff')
    .text(`${plain(person)} · ${r.label}: ${dayText(r.from)} to ${dayText(r.to)}`, L, 58, {
      width: W,
      height: 14,
      ellipsis: true,
    })
    .text(
      `${d.compare ? `Compared with ${dayText(r.compareFrom)} to ${dayText(r.compareTo)} · ` : ''}days in ${sections[0]!.tz}`,
      L,
      75,
    )
    .text(
      `Made ${dayText(sections[0]!.generatedAt.slice(0, 10))}, ${sections[0]!.generatedAt.slice(11, 16)} UTC`,
      L,
      92,
    );
  doc.y = 132;
  for (const n of new Set(sections.flatMap((s) => s.notes))) say(n, 8.5, C.muted);

  const g = defaultGranularity(r.days);
  const small = (head: string[], rows: string[][], frac: number[]) => {
    doc.moveDown(0.6);
    table(
      doc,
      L,
      W,
      head,
      rows.map((r) => r.map(plain)),
      frac,
      regular,
      bold,
      need,
    );
  };
  for (const s of sections) {
    const list = entries(s);
    need(120);
    doc.moveDown(1);
    say(hubSection(s.section)!.label, 15, C.ink, bold);
    say(hubSection(s.section)!.blurb, 9, C.muted);
    doc.moveDown(0.5);
    // The first figure with a daily history leads as a chart.
    const lead = list.find(({ v }) => v.series?.some((x) => x > 0));
    if (lead) {
      need(160);
      say(lead.info.label, 9, C.muted);
      const pts = rollupSeries(r.from, lead.v.series!, g, lead.info.level);
      const y = doc.y + 4;
      lineChart(
        doc,
        L,
        y,
        W,
        120,
        pts.map((p) => p.value),
        pts.map((p) => p.date),
        regular,
      );
      doc.y = y + 128;
      doc.x = L;
    }
    if (list.length)
      small(
        ['Metric', 'This period', ...(d.compare ? ['Previous', 'Change'] : [])],
        list.map(({ id, info, v }) => [
          info.label,
          hubValueText(v.value, info.unit),
          ...(d.compare
            ? [hubValueText(v.previous, info.unit), hubChange(id, v)?.text ?? '–']
            : []),
        ]),
        d.compare ? [0.52, 0.16, 0.16, 0.16] : [0.7, 0.3],
      );
    for (const b of Object.values(s.breakdowns)) {
      if (!b.items.length) continue;
      const total = b.items.reduce((n, i) => n + i.count, 0);
      small(
        [b.title, 'Count', 'Share'],
        b.items
          .slice(0, 12)
          .map((i) => [
            i.label,
            hubValueText(i.count, 'count'),
            total && !b.title.startsWith('Average')
              ? `${Math.round((i.count / total) * 100)}%`
              : '–',
          ]),
        [0.6, 0.2, 0.2],
      );
    }
    if (s.findings?.length)
      for (const f of s.findings) {
        need(44);
        doc.moveDown(0.5);
        say(f.title, 10.5, C.ink, bold);
        say(f.detail, 9, C.muted);
      }
    if (s.section === 'content' && d.content.length)
      small(
        ['Best performing', 'Impressions', 'Reach', 'Interactions', 'Rate'],
        d.content
          .slice(0, 15)
          .map((c) => [
            contentName(c).slice(0, 80),
            hubValueText(c.impressions, 'count'),
            hubValueText(c.reach, 'count'),
            hubValueText(c.engagements, 'count'),
            hubValueText(c.engagementRate, 'percent'),
          ]),
        [0.44, 0.14, 0.14, 0.14, 0.14],
      );
    if (s.groups?.length)
      small(
        ['Group', 'Members', 'Messages', 'Yours'],
        s.groups
          .slice(0, 15)
          .map((x) => [
            x.name.slice(0, 60),
            String(x.members),
            hubValueText(x.messages, 'count'),
            hubValueText(x.mine, 'count'),
          ]),
        [0.55, 0.15, 0.15, 0.15],
      );
    if (s.streaks?.length)
      small(
        ['Streak', 'Current', 'Longest', 'Days'],
        s.streaks.map((x) => [x.title, String(x.current), String(x.longest), String(x.totalDays)]),
        [0.55, 0.15, 0.15, 0.15],
      );
  }

  need(80);
  doc.moveDown(1);
  say('How we count', 13, C.ink, bold);
  doc.moveDown(0.3);
  for (const [label, how] of definitions(sections)) {
    need(26);
    doc.font(bold).fontSize(8.5).fillColor(C.ink).text(label, L, doc.y, { continued: true });
    doc.font(regular).fillColor(C.muted).text(`  ${how}`, { width: W });
    doc.moveDown(0.15);
  }

  const pages = doc.bufferedPageRange();
  for (let i = pages.start; i < pages.start + pages.count; i++) {
    doc.switchToPage(i);
    // The footer sits in the margin: without this, writing there adds a page.
    doc.page.margins.bottom = 0;
    doc
      .font(regular)
      .fontSize(8)
      .fillColor(C.muted)
      .text(`SampConnect · ${title} · page ${i + 1} of ${pages.count}`, L, doc.page.height - 36, {
        width: W,
        align: 'center',
        lineBreak: false,
      });
  }
  doc.end();
  return done;
}
