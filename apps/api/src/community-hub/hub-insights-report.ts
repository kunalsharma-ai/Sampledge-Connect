import PDFDocument from 'pdfkit';
import {
  HUB_FIGURES,
  HUB_POST_KIND_INFO,
  SOCIAL_PLATFORM_BY_ID,
  addDays,
  defaultGranularity,
  hubFigureChange,
  hubFigureText,
  rollupSeries,
  type HubInsightFile,
  type HubInsights,
  type SocialAnalytics,
} from '@sampledge/contracts';
import { bundledFont } from '../documents/fonts.js';
import { C, lineChart, table, toXlsx, type Row, type Sheet } from '../insights/report.js';

/**
 * Channel analytics as a file (docs/community-hub.md → Analytics): the numbers of the screen,
 * with what each one means. Social media stands apart and is never added to them.
 */
const GONE = 'Unavailable';
const day = (d: string) =>
  new Date(`${d}T12:00:00Z`).toLocaleDateString('en', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
/** The PDF typeface has no emoji. */
const plain = (t: string) =>
  t.replace(/[\p{Extended_Pictographic}\p{Emoji_Modifier}\u{fe0f}\u{200d}]/gu, '').trim();
const historyNote = (d: HubInsights) =>
  d.followersSince
    ? `Followers are recorded since ${day(d.followersSince.slice(0, 10))}. Earlier numbers are unavailable.`
    : 'Followers have not been recorded yet.';

export async function hubInsightsFile(
  format: HubInsightFile,
  company: string,
  d: HubInsights,
  social: SocialAnalytics | null,
): Promise<{ name: string; body: Buffer }> {
  const name = `channel-analytics-${d.range.from}-to-${d.range.to}.${format}`;
  const body =
    format === 'xlsx' ? toXlsx(sheets(company, d, social)) : await pdf(company, d, social);
  return { name, body };
}

function sheets(company: string, d: HubInsights, social: SocialAnalytics | null): Sheet[] {
  const r = d.range;
  const out: Sheet[] = [
    {
      name: 'Overview',
      rows: [
        ['Channel analytics', company],
        ['Channels', d.channel?.name ?? 'Every channel you run'],
        ['Period', `${r.from} to ${r.to}`],
        ['Compared with', `${r.compareFrom} to ${r.compareTo}`],
        ['Time zone', d.tz],
        ['Made', d.generatedAt],
        ['Note', historyNote(d)],
        [],
        ['Figure', 'This period', 'Period before', 'Change', 'What it means'],
        ...HUB_FIGURES.map((f): Row => {
          const v = d.figures[f.id];
          return [
            `${f.label}${'unit' in f ? ' (%)' : ''}`,
            v.value ?? GONE,
            v.previous ?? GONE,
            hubFigureChange(f.id, v)?.text ?? '',
            f.hint,
          ];
        }),
      ],
    },
    {
      name: 'Days',
      rows: [
        [
          'Day',
          'Followers',
          'New',
          'Lost',
          'Active people',
          'Posts',
          'Views',
          'Reactions',
          'Comments',
        ],
        ...d.followersDaily.map((n, i): Row => [
          addDays(r.from, i),
          n ?? GONE,
          n === null ? GONE : d.daily.gained[i]!,
          n === null ? GONE : d.daily.lost[i]!,
          d.daily.active[i]!,
          d.daily.posts[i]!,
          d.daily.views[i]!,
          d.daily.reactions[i]!,
          d.daily.comments[i]!,
        ]),
      ],
    },
    {
      name: 'Channels',
      rows: [
        [
          'Channel',
          'Followers',
          'New',
          'Lost',
          'Growth %',
          'Active followers',
          'Posts',
          'Views',
          'Reactions, comments, shares',
        ],
        ...d.channels.map((c): Row => [
          c.channel.name,
          c.followers ?? GONE,
          c.gained ?? GONE,
          c.lost ?? GONE,
          c.growth ?? GONE,
          c.active,
          c.posts,
          c.views,
          c.engagement,
        ]),
      ],
    },
    {
      name: 'Top posts',
      rows: [
        [
          'Post',
          'Kind',
          'Channel',
          'Author',
          'Published',
          'Views',
          'Reactions',
          'Comments',
          'Shares',
        ],
        ...d.topPosts.map((p): Row => [
          p.text || HUB_POST_KIND_INFO[p.kind].label,
          HUB_POST_KIND_INFO[p.kind].label,
          p.channel.name,
          p.author.name,
          p.publishedAt.slice(0, 10),
          p.views,
          p.reactions,
          p.comments,
          p.shares,
        ]),
      ],
    },
    {
      name: 'Departments',
      rows: [
        ['Department', 'People', 'Took part', 'Posts', 'Comments', 'Reactions'],
        ...d.departments.map((x): Row => [
          x.name,
          x.people,
          x.active,
          x.posts,
          x.comments,
          x.reactions,
        ]),
      ],
    },
  ];
  if (social)
    out.push({
      name: 'Social media',
      rows: [
        [`The company’s own accounts, last ${social.days} days, as each platform reports them`],
        [],
        ['Platform', 'Posts', 'Views', 'Likes', 'Comments', 'Shares', 'Saves'],
        ...social.byPlatform.map((p): Row => [
          SOCIAL_PLATFORM_BY_ID[p.platform].name,
          p.posts,
          p.views ?? GONE,
          p.likes ?? GONE,
          p.comments ?? GONE,
          p.shares ?? GONE,
          p.saves ?? GONE,
        ]),
      ],
    });
  return out;
}

async function pdf(company: string, d: HubInsights, social: SocialAnalytics | null) {
  const r = d.range;
  const title = d.channel ? `${d.channel.name}: channel analytics` : 'Channel analytics';
  const doc = new PDFDocument({
    size: 'A4',
    margins: { top: 48, bottom: 56, left: 44, right: 44 },
    info: { Title: title, Author: company, Creator: 'SampConnect', Producer: 'SampConnect' },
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
  const part = (name: string, head: string[], rows: string[][], frac: number[]) => {
    if (!rows.length) return;
    need(90);
    doc.moveDown(1);
    say(name, 13, C.ink, bold);
    doc.moveDown(0.3);
    table(
      doc,
      L,
      W,
      head,
      rows.map((x) => x.map(plain)),
      frac,
      regular,
      bold,
      need,
    );
  };
  const n = (v: number | null) => (v === null ? GONE : v.toLocaleString('en'));

  const band = doc.linearGradient(0, 0, doc.page.width, 0);
  band.stop(0, C.accent).stop(1, C.accent2);
  doc.rect(0, 0, doc.page.width, 104).fill(band);
  const line = { width: W, height: 28, ellipsis: true };
  doc.font(bold).fontSize(21).fillColor('#ffffff').text(plain(title), L, 24, line);
  doc
    .font(regular)
    .fontSize(10.5)
    .fillColor('#e0e7ff')
    .text(`${plain(company)} · ${day(r.from)} to ${day(r.to)} · days in ${d.tz}`, L, 56, line)
    .text(`Compared with ${day(r.compareFrom)} to ${day(r.compareTo)}`, L, 73, line);
  doc.y = 118;
  say(historyNote(d), 8.5, C.muted);

  const g = defaultGranularity(r.days);
  const chart = (name: string, values: number[], from: string, level: boolean) => {
    if (!values.some(Boolean)) return;
    const pts = rollupSeries(from, values, g, level);
    need(150);
    doc.moveDown(0.8);
    say(name, 10, C.ink, bold);
    const y = doc.y + 4;
    lineChart(
      doc,
      L,
      y,
      W,
      110,
      pts.map((p) => p.value),
      pts.map((p) => p.date),
      regular,
    );
    doc.y = y + 116;
    doc.x = L;
  };
  const known = d.followersDaily.findIndex((v) => v !== null);
  if (known >= 0)
    chart(
      'Followers',
      d.followersDaily.slice(known).map((v) => v ?? 0),
      addDays(r.from, known),
      true,
    );
  chart('Views', d.daily.views, r.from, false);

  part(
    'Figures',
    ['Figure', 'This period', 'Before', 'Change'],
    HUB_FIGURES.map((f) => {
      const v = d.figures[f.id];
      return [
        f.label,
        hubFigureText(f.id, v.value),
        hubFigureText(f.id, v.previous),
        hubFigureChange(f.id, v)?.text ?? '–',
      ];
    }),
    [0.4, 0.2, 0.2, 0.2],
  );
  part(
    'Channels',
    ['Channel', 'Followers', 'New', 'Lost', 'Posts', 'Views', 'Engagement'],
    d.channels
      .slice(0, 40)
      .map((c) => [
        c.channel.name,
        n(c.followers),
        n(c.gained),
        n(c.lost),
        n(c.posts),
        n(c.views),
        n(c.engagement),
      ]),
    [0.28, 0.13, 0.11, 0.11, 0.11, 0.11, 0.15],
  );
  part(
    'Most engaging posts',
    ['Post', 'Views', 'Reactions', 'Comments', 'Shares'],
    d.topPosts.map((p) => [
      `${p.text.slice(0, 90) || HUB_POST_KIND_INFO[p.kind].label} (${p.channel.name})`,
      n(p.views),
      n(p.reactions),
      n(p.comments),
      n(p.shares),
    ]),
    [0.48, 0.12, 0.14, 0.14, 0.12],
  );
  part(
    'Departments',
    ['Department', 'People', 'Took part', 'Posts', 'Comments', 'Reactions'],
    d.departments.map((x) => [
      x.name,
      n(x.people),
      n(x.active),
      n(x.posts),
      n(x.comments),
      n(x.reactions),
    ]),
    [0.3, 0.12, 0.15, 0.12, 0.15, 0.16],
  );
  if (social)
    part(
      `Social media, last ${social.days} days, as each platform reports it`,
      ['Platform', 'Posts', 'Views', 'Likes', 'Comments', 'Shares'],
      social.byPlatform.map((p) => [
        SOCIAL_PLATFORM_BY_ID[p.platform].name,
        n(p.posts),
        n(p.views),
        n(p.likes),
        n(p.comments),
        n(p.shares),
      ]),
      [0.25, 0.12, 0.16, 0.16, 0.16, 0.15],
    );
  need(120);
  doc.moveDown(1);
  say('What the figures mean', 11, C.ink, bold);
  for (const f of HUB_FIGURES) {
    need(26);
    say(`${f.label}: ${f.hint}`, 8.5, C.muted);
  }
  doc.end();
  return done;
}
