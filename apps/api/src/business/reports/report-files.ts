import {
  REPORT_METRICS,
  reportChange,
  reportChangeText,
  reportValue,
  type BusinessReport,
  type ReportUnit,
} from '@sampledge/contracts';
import { renderPdf } from '../../documents/pdf.js';
import type { Block } from '../../documents/model.js';
import { toCsv, toXlsx, type Sheet } from '../../insights/report.js';

export const REPORT_FILES = {
  pdf: 'application/pdf',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  csv: 'text/csv; charset=utf-8',
} as const;
export type ReportFile = keyof typeof REPORT_FILES;

const UNIT_NOTE: Record<ReportUnit, string> = {
  count: '',
  percent: '%',
  minutes: 'minutes',
  money: '',
  score: '',
};
/** Sheet names: at most 31 letters, no []:*?/\ and each only once. */
function sheetName(text: string, used: Set<string>) {
  const base = text
    .replace(/[[\]:*?/\\]/g, ' ')
    .slice(0, 28)
    .trim();
  let name = base;
  for (let i = 2; used.has(name.toLowerCase()); i++) name = `${base} ${i}`;
  used.add(name.toLowerCase());
  return name;
}
const headOf = (label: string, unit: ReportUnit | null, currency: string) =>
  unit === 'money'
    ? `${label} (${currency})`
    : unit && UNIT_NOTE[unit]
      ? `${label} (${UNIT_NOTE[unit]})`
      : label;
const leftOut = (r: BusinessReport) =>
  r.leftOut.length ? `Money in ${r.leftOut.join(', ')} is not counted here` : null;

export function reportSheets(r: BusinessReport, business: string): Sheet[] {
  const used = new Set<string>();
  const note = leftOut(r);
  return [
    {
      name: sheetName('Summary', used),
      rows: [
        [r.name],
        ['Business', business],
        ['Period', `${r.from} to ${r.to}`],
        ['Compared with', `${r.compareFrom} to ${r.compareTo}`],
        ['Time zone', r.timeZone],
        ['Money in', r.currency],
        ...(note ? [['Note', note]] : []),
        ['Counted', r.generatedAt],
        ...r.sections.flatMap((s) => [
          [],
          [s.label, 'This period', 'Before', 'Change'],
          ...s.metrics.map((m) => [
            headOf(m.label, m.unit, r.currency),
            m.value,
            m.before,
            reportChangeText(m),
          ]),
        ]),
      ],
    },
    ...r.sections
      .filter((s) => s.series.length)
      .map((s) => ({
        name: sheetName(`${s.label} by day`, used),
        rows: [
          [
            'Date',
            ...s.series.flatMap((x) => [headOf(x.label, x.unit, r.currency), `${x.label}, before`]),
          ],
          ...r.days.map((d, i) => [d, ...s.series.flatMap((x) => [x.values[i]!, x.before[i]!])]),
        ],
      })),
    ...r.sections.flatMap((s) =>
      s.tables.map((t) => ({
        name: sheetName(t.title, used),
        rows: [t.head.map((h, i) => headOf(h, i ? t.units[i - 1]! : null, r.currency)), ...t.rows],
      })),
    ),
  ];
}

const UP = { up: 'better', down: 'worse' };
export async function reportFile(
  r: BusinessReport,
  business: string,
  format: ReportFile,
): Promise<{ name: string; type: string; body: Buffer }> {
  const name = `${r.name.replace(/[^\p{L}\p{N} _-]+/gu, ' ').trim() || 'Report'} ${r.from} to ${r.to}.${format}`;
  const type = REPORT_FILES[format];
  if (format !== 'pdf') {
    const sheets = reportSheets(r, business);
    return { name, type, body: format === 'xlsx' ? toXlsx(sheets) : toCsv(sheets) };
  }
  const note = leftOut(r);
  const show = (v: string | number | null, u: ReportUnit | null) =>
    typeof v === 'number' ? reportValue(v, u, r.currency) : (v ?? '–');
  const blocks = r.sections.flatMap((s): Block[] => [
    { kind: 'heading', text: s.label },
    {
      kind: 'table',
      columns: ['', 'This period', 'Before', 'Change'],
      widths: [46, 19, 19, 16],
      rows: s.metrics.map((m) => {
        const c = reportChange(m);
        const good = c ? c > 0 === (REPORT_METRICS[m.key][3] === 'up') : null;
        return [
          m.label,
          show(m.value, m.unit),
          show(m.before, m.unit),
          c === null ? '–' : `${reportChangeText(m)}${good === null ? '' : `, ${good ? UP.up : UP.down}`}`, // prettier-ignore
        ];
      }),
    },
    ...s.tables.flatMap((t): Block[] => {
      const rest = (100 - 34) / (t.head.length - 1);
      return [
        { kind: 'paragraph', text: t.hint ? `${t.title}. ${t.hint}.` : t.title, muted: true },
        {
          kind: 'table',
          columns: t.head,
          widths: t.head.map((_, i) => (i ? rest : 34)),
          rows: t.rows.map((row) => row.map((v, i) => show(v, i ? t.units[i - 1]! : null))),
        },
      ];
    }),
  ]);
  const body = await renderPdf(
    {
      title: r.name,
      subtitle: `${r.from} to ${r.to}`,
      eyebrow: 'Business report',
      orgName: business,
      appName: 'SampConnect',
      logo: null,
      brand: '#0F766E',
      language: 'en',
      facts: [
        ['Compared with', `${r.compareFrom} to ${r.compareTo}`],
        ['Time zone', r.timeZone],
        ...(note ? ([['Note', note]] as [string, string][]) : []),
      ],
      blocks,
      footer: `${business}. Counted from the records in SampConnect. For your team only.`,
      watermark: null,
      author: business,
      subject: 'Business report',
    },
    'modern',
  );
  return { name, type, body };
}
