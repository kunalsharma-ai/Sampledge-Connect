'use client';
import * as React from 'react';
import { printPage } from '@/lib/copy-protection';
import { createPortal } from 'react-dom';
import {
  Eye,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  Printer,
  Save,
  Table2,
  Trash2,
} from 'lucide-react';
import {
  hubDataSections,
  metricOnSide,
  MAX_SAVED_REPORTS,
  hubChange,
  hubMetric,
  hubSection,
  hubValueText,
  type HubAccess,
  type HubDataSectionId,
  type HubMetricId,
  type HubSide,
  type ReportConfig,
  type ReportFormat,
  type ReportPreview,
  type SavedReport,
} from '@sampledge/contracts';
import { Badge, Button, Card, Switch, cn, useToast } from '@sampledge/ui';
import {
  localZone,
  useHubAction,
  useReportRun,
  useSavedReports,
  type InsightsSelection,
} from '@/lib/insights';
import { isConnect } from '@/lib/connect-mode';
import { Panel, longDate } from './parts';
import { hubSections, sectionHere, sideMetrics } from './here';
import { PeriodPicker } from './period-picker';

/** Reports & exports: choose what goes in, look at it, download, print or keep the setup. */

const FORMATS: { id: ReportFormat; label: string; note: string; icon: typeof FileText }[] = [
  { id: 'pdf', label: 'PDF', note: 'With charts, to read or send', icon: FileText },
  { id: 'xlsx', label: 'Excel', note: 'A sheet per section', icon: FileSpreadsheet },
  { id: 'csv', label: 'CSV', note: 'Plain rows for any tool', icon: Table2 },
];
const input =
  'h-10 w-full rounded-md border border-border bg-surface-raised px-3 text-label text-text outline-none focus-visible:ring-2 focus-visible:ring-accent';

export function ReportsSection({
  side,
  access,
  sel,
  first,
  online,
}: {
  side: HubSide;
  access: HubAccess | undefined;
  sel: InsightsSelection;
  /** The section the person came from. */
  first: HubDataSectionId;
  online: boolean;
}) {
  const [sections, setSections] = React.useState<HubDataSectionId[]>([first]);
  const [metrics, setMetrics] = React.useState<HubMetricId[]>([]);
  const [period, setPeriod] = React.useState<InsightsSelection>(sel);
  const [compare, setCompare] = React.useState(true);
  const [title, setTitle] = React.useState('');
  const [loaded, setLoaded] = React.useState<SavedReport | null>(null);
  const [busy, setBusy] = React.useState<string | null>(null);
  const [preview, setPreview] = React.useState<ReportPreview | null>(null);
  const saved = useSavedReports(side);
  const act = useHubAction(side);
  const make = useReportRun(side);
  const { toast } = useToast();

  const every = hubDataSections(side).filter(sectionHere);
  const labelOf = (id: HubDataSectionId) => hubSections(side).find((s) => s.id === id)!.label;
  const available = [...new Set(sections.flatMap((s) => [...sideMetrics(s, side)]))];
  const config: ReportConfig = {
    side,
    period: period.period,
    ...(period.period === 'custom' ? { from: period.from, to: period.to } : {}),
    tz: localZone(),
    weekStartsOn: 1,
    sections,
    // None chosen means all of them: here, all that exist on this page.
    metrics: !metrics.length && isConnect() ? available : metrics,
    compare,
  };
  const name =
    title.trim() || (sections.length === 1 ? labelOf(sections[0]!) : 'Analytics & Insights');
  const blocked = !online || !access?.canExport || !sections.length;
  // Any change makes the shown preview out of date.
  const changed =
    <T,>(set: (v: T) => void) =>
    (v: T) => {
      set(v);
      setPreview(null);
    };

  const run = async (id: string, fn: () => Promise<void>) => {
    setBusy(id);
    try {
      await fn();
    } catch (e) {
      toast({ title: 'That didn’t work', description: (e as Error).message, tone: 'danger' });
    } finally {
      setBusy(null);
    }
  };
  const show = async () => {
    const p = await act<ReportPreview>('POST', 'preview', { ...config, title: name });
    const out = { ...p, title: name };
    setPreview(out);
    return out;
  };
  const save = (asNew: boolean) =>
    run('save', async () => {
      const body = { name, config };
      const r =
        loaded && !asNew
          ? await act<SavedReport>('PUT', `reports/${loaded.reportId}`, body, ['reports'])
          : await act<SavedReport>('POST', 'reports', body, ['reports']);
      setLoaded(r);
      setTitle(r.name);
      toast({ title: 'Report saved', description: r.name, tone: 'success' });
    });
  const load = (r: SavedReport) => {
    setLoaded(r);
    setTitle(r.name);
    setSections(r.config.sections.filter((id) => every.includes(id)));
    setMetrics(r.config.metrics.filter((id) => metricOnSide(id, side)));
    setPeriod({ period: r.config.period, from: r.config.from, to: r.config.to });
    setCompare(r.config.compare);
    setPreview(null);
  };

  return (
    <div
      className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_320px]"
      data-testid="reports"
    >
      <div className="min-w-0 space-y-4">
        <Panel
          title={loaded ? `Editing “${loaded.name}”` : 'Build a report'}
          subtitle="Only your own activity goes in. No message, visitor or caller is ever named."
        >
          <div className="space-y-5">
            <label className="block space-y-1">
              <span className="text-label text-text">Title</span>
              <input
                className={input}
                maxLength={60}
                value={title}
                placeholder={name}
                onChange={(e) => changed(setTitle)(e.target.value)}
              />
            </label>
            <div className="space-y-1">
              <p className="text-label text-text">Period</p>
              <div className="flex flex-wrap items-center gap-2">
                <PeriodPicker sel={period} onChange={changed(setPeriod)} id="report-period" />
              </div>
            </div>
            <fieldset>
              <legend className="mb-1.5 flex w-full items-center justify-between text-label text-text">
                What to include
                <button
                  type="button"
                  className="text-meta text-accent hover:underline"
                  onClick={() => {
                    changed(setSections)(sections.length === every.length ? [first] : every);
                    setMetrics([]);
                  }}
                >
                  {sections.length === every.length ? 'Only one' : 'Everything'}
                </button>
              </legend>
              <div className="flex flex-wrap gap-2">
                {every.map((id) => (
                  <Choice
                    key={id}
                    on={sections.includes(id)}
                    onClick={() => {
                      const next = sections.includes(id)
                        ? sections.filter((x) => x !== id)
                        : every.filter((x) => x === id || sections.includes(x));
                      changed(setSections)(next);
                      setMetrics((m) =>
                        m.filter((x) => next.some((s) => sideMetrics(s, side).includes(x))),
                      );
                    }}
                  >
                    {labelOf(id)}
                  </Choice>
                ))}
              </div>
            </fieldset>
            {available.length ? (
              <details className="rounded-xl border border-border px-4 py-3">
                <summary className="cursor-pointer text-label text-text">
                  Figures:{' '}
                  <span className="text-text-muted">
                    {metrics.length ? `${metrics.length} chosen` : `all ${available.length}`}
                  </span>
                </summary>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {available.map((m) => (
                    <Choice
                      key={m}
                      small
                      on={metrics.includes(m)}
                      onClick={() =>
                        changed(setMetrics)(
                          metrics.includes(m) ? metrics.filter((x) => x !== m) : [...metrics, m],
                        )
                      }
                    >
                      {hubMetric(m).label}
                    </Choice>
                  ))}
                </div>
                {metrics.length ? (
                  <Button
                    variant="link"
                    size="sm"
                    className="mt-2"
                    onClick={() => changed(setMetrics)([])}
                  >
                    Use all of them
                  </Button>
                ) : null}
              </details>
            ) : null}
            <div className="flex items-center gap-3 text-label text-text">
              <Switch
                checked={compare}
                onChange={changed(setCompare)}
                label="Compare with the period before"
              />
              Compare with the period before
            </div>
          </div>
        </Panel>
        {preview ? <Preview p={preview} compare={compare} /> : null}
        {preview ? <PrintSheet p={preview} compare={compare} /> : null}
      </div>
      <div className="space-y-4 xl:sticky xl:top-40">
        <Panel title="Get it">
          {access && !access.canExport ? (
            <p className="mb-3 rounded-lg bg-warning/15 p-3 text-meta text-text">
              {access.exportReason}
            </p>
          ) : null}
          <div className="space-y-2">
            {FORMATS.map((f) => (
              <button
                key={f.id}
                disabled={blocked || !!busy}
                onClick={() => void run(f.id, () => make(config, f.id, name))}
                className="flex w-full items-center gap-3 rounded-xl border border-border p-3 text-left transition enabled:hover:border-accent enabled:hover:bg-accent-soft disabled:opacity-50"
              >
                <f.icon className="size-5 shrink-0 text-accent" />
                <span className="min-w-0">
                  <span className="block text-label text-text">
                    {busy === f.id ? 'Making it…' : `Download ${f.label}`}
                  </span>
                  <span className="text-meta text-text-subtle">{f.note}</span>
                </span>
              </button>
            ))}
            <div className="grid grid-cols-2 gap-2 pt-1">
              <Button
                variant="secondary"
                disabled={blocked || !!busy}
                loading={busy === 'preview'}
                onClick={() => void run('preview', async () => void (await show()))}
              >
                <Eye className="size-4" /> Preview
              </Button>
              <Button
                variant="secondary"
                disabled={blocked || !!busy}
                loading={busy === 'print'}
                onClick={() =>
                  void run('print', async () => {
                    if (!preview) await show();
                    // The sheet has to be on the page before the print window opens.
                    await new Promise((r) => setTimeout(r, 120));
                    printPage();
                  })
                }
              >
                <Printer className="size-4" /> Print
              </Button>
            </div>
          </div>
        </Panel>
        <Panel
          title="Saved reports"
          subtitle="The setup is kept, the numbers are always new"
          action={
            loaded ? (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setLoaded(null);
                  setTitle('');
                }}
              >
                New
              </Button>
            ) : null
          }
        >
          <div className="space-y-3">
            <div className="flex gap-2">
              <Button
                size="sm"
                disabled={!online || !sections.length || !!busy}
                loading={busy === 'save'}
                onClick={() => void save(false)}
              >
                <Save className="size-4" /> {loaded ? 'Save changes' : 'Save this setup'}
              </Button>
              {loaded ? (
                <Button size="sm" variant="ghost" disabled={!!busy} onClick={() => void save(true)}>
                  Save as new
                </Button>
              ) : null}
            </div>
            {saved.data?.items.length ? (
              <ul className="divide-y divide-border">
                {saved.data.items.map((r) => (
                  <li key={r.reportId} className="flex items-center gap-1 py-1.5">
                    <button
                      onClick={() => load(r)}
                      className={cn(
                        'flex min-w-0 flex-1 items-center gap-2 rounded-md px-2 py-1 text-left text-label hover:bg-surface-raised',
                        loaded?.reportId === r.reportId ? 'text-accent' : 'text-text',
                      )}
                    >
                      <FolderOpen className="size-4 shrink-0" />
                      <span className="truncate">{r.name}</span>
                      <Badge tone="neutral">{r.config.sections.length}</Badge>
                    </button>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`Delete ${r.name}`}
                      disabled={!online || !!busy}
                      onClick={() =>
                        void run('delete', async () => {
                          await act('DELETE', `reports/${r.reportId}`, undefined, ['reports']);
                          if (loaded?.reportId === r.reportId) setLoaded(null);
                        })
                      }
                    >
                      <Trash2 className="size-4" />
                    </Button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-meta text-text-muted">
                Nothing saved yet. You can keep up to {MAX_SAVED_REPORTS}.
              </p>
            )}
          </div>
        </Panel>
      </div>
    </div>
  );
}

function Choice({
  on,
  small,
  onClick,
  children,
}: {
  on: boolean;
  small?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={cn(
        'rounded-full border transition',
        small ? 'px-2.5 py-0.5 text-meta' : 'px-3 py-1.5 text-label',
        on
          ? 'border-accent bg-accent-soft text-accent'
          : 'border-border text-text-muted hover:border-border-strong hover:text-text',
      )}
    >
      {children}
    </button>
  );
}

function ReportTables({ p, compare }: { p: ReportPreview; compare: boolean }) {
  return (
    <>
      {p.sections.map((s) => (
        <section key={s.section} className="break-inside-avoid-page">
          <h3 className="mb-1 mt-4 font-display text-h4">{hubSection(s.section)!.label}</h3>
          {Object.keys(s.metrics).length ? (
            <table className="w-full text-label">
              <thead>
                <tr className="text-left text-meta opacity-70">
                  <th className="py-1 font-normal">Figure</th>
                  <th className="py-1 text-right font-normal">This period</th>
                  {compare ? (
                    <>
                      <th className="py-1 text-right font-normal">Before</th>
                      <th className="py-1 text-right font-normal">Change</th>
                    </>
                  ) : null}
                </tr>
              </thead>
              <tbody>
                {(Object.keys(s.metrics) as HubMetricId[]).map((id) => {
                  const v = s.metrics[id]!;
                  const unit = hubMetric(id).unit;
                  return (
                    <tr key={id} className="border-t border-border">
                      <td className="py-1.5">{hubMetric(id).label}</td>
                      <td className="py-1.5 text-right tabular-nums">
                        {hubValueText(v.value, unit)}
                      </td>
                      {compare ? (
                        <>
                          <td className="py-1.5 text-right tabular-nums opacity-70">
                            {hubValueText(v.previous, unit)}
                          </td>
                          <td className="py-1.5 text-right tabular-nums">
                            {hubChange(id, v)?.text ?? '–'}
                          </td>
                        </>
                      ) : null}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          ) : null}
          {s.findings?.length ? (
            <ul className="space-y-2">
              {s.findings.map((f) => (
                <li key={f.id}>
                  <p className="text-label">{f.title}</p>
                  <p className="text-meta opacity-70">
                    {f.evidence.map((e) => `${e.label}: ${e.value}`).join(' · ')}
                  </p>
                </li>
              ))}
            </ul>
          ) : null}
          {!Object.keys(s.metrics).length && !s.findings?.length ? (
            <p className="text-meta opacity-70">Nothing recorded for this section.</p>
          ) : null}
        </section>
      ))}
    </>
  );
}

const rangeText = (p: ReportPreview) => {
  const r = p.sections[0]?.range;
  return r ? `${longDate(r.from)} to ${longDate(r.to)}` : '';
};

function Preview({ p, compare }: { p: ReportPreview; compare: boolean }) {
  return (
    <Card className="p-6 text-text" data-testid="report-preview">
      <h2 className="font-display text-h3">{p.title}</h2>
      <p className="text-meta text-text-muted">
        {p.person}, {rangeText(p)}
      </p>
      <ReportTables p={p} compare={compare} />
    </Card>
  );
}

/** What the printer gets: only the report, dark on white. Hidden on screen. */
function PrintSheet({ p, compare }: { p: ReportPreview; compare: boolean }) {
  return createPortal(
    <div className="sc-print-root bg-white p-8 text-black">
      <h1 className="font-display text-h2">{p.title}</h1>
      <p className="text-meta">
        {p.person}, {rangeText(p)}. Made with SampConnect from recorded activity.
      </p>
      <ReportTables p={p} compare={compare} />
    </div>,
    document.body,
  );
}
