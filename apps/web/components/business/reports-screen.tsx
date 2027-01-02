'use client';
import * as React from 'react';
import { ChartColumn, Download, Mail, Pencil, Save, Send } from 'lucide-react';
import {
  BROADCAST_CHANNELS,
  CHANNEL_GUIDES,
  DAY_NAMES,
  REPORT_COMPARE,
  REPORT_COMPARE_LABELS,
  REPORT_METRICS,
  REPORT_PART_LABELS,
  REPORT_PERIODS,
  REPORT_PERIOD_LABELS,
  dayName,
  metricsOf,
  reportChangeText,
  reportTone,
  reportValue,
  type BroadcastChannel,
  type BusinessReport,
  type BusinessReportsHome,
  type BusinessSavedReport,
  type ReportCompare,
  type ReportMetric,
  type ReportMetricKey,
  type ReportPart,
  type ReportPeriod,
  type ReportQuery,
  type ReportSection,
} from '@sampledge/contracts';
import {
  Badge,
  Button,
  Dialog,
  DialogContent,
  Field,
  Input,
  StateView,
  cn,
  useToast,
} from '@sampledge/ui';
import { SERIES_COLORS, TrendChart } from '@/components/insights/charts';
import { useBusinessChange } from '@/lib/business';
import { useReportsApi, type ReportsApi } from '@/lib/business-reports';
import { ActivityLog } from './activity-log';
import { shopError } from '@/lib/shop';
import { selectClass } from './chatbot-screen';
import { SureButton } from './shop-parts';

type Tab = 'overview' | 'report' | 'saved' | 'activity';
const TABS: Record<Tab, string> = {
  overview: 'Overview',
  report: 'Reports',
  saved: 'Saved and by email',
  activity: 'Activity',
};
const START: ReportQuery = {
  period: '30',
  from: null,
  to: null,
  compare: 'before',
  parts: [],
  metrics: [],
  campaignId: null,
  channel: null,
};
const stamp = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
const shortDay = (d: string) => dayName(d, { day: 'numeric', month: 'short' });

/** Business → Analytics & Reports (docs/business-reports.md). */
export function ReportsScreen({
  focusId,
  onFocusHandled,
  onOpenSection,
}: {
  /** A saved report to open. */
  focusId?: string | null;
  onFocusHandled?: () => void;
  /** Opens a Business section, when this person has it. */
  onOpenSection: (id: string) => (() => void) | undefined;
}) {
  const api = useReportsApi();
  const [home, setHome] = React.useState<BusinessReportsHome | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [tab, setTab] = React.useState<Tab>('overview');
  const [query, setQuery] = React.useState<ReportQuery>(START);
  const [from, setFrom] = React.useState<BusinessSavedReport | null>(null);
  const [saving, setSaving] = React.useState<BusinessSavedReport | 'new' | null>(null);
  const load = React.useCallback(() => {
    api.home().then(
      (h) => (setHome(h), setError(null)),
      (e) => setError(shopError(e)),
    );
  }, [api]);
  React.useEffect(load, [load]);
  useBusinessChange(['reports', 'orders', 'bookings', 'deals', 'activities', 'broadcasts'], load);
  const openSaved = React.useCallback((r: BusinessSavedReport) => {
    setQuery(queryOf(r));
    setFrom(r);
    setTab('report');
  }, []);
  React.useEffect(() => {
    if (!focusId || !home) return;
    const r = home.saved.find((x) => x.id === focusId);
    if (r) openSaved(r);
    onFocusHandled?.();
  }, [focusId, home, onFocusHandled, openSaved]);
  return (
    <main
      className="flex min-w-0 flex-1 flex-col pb-16 md:pb-0"
      aria-label="Analytics & Reports"
      data-testid="reports-screen"
    >
      <header className="flex flex-wrap items-center gap-3 border-b border-border px-4 py-3 md:px-6">
        <span className="grid size-9 place-items-center rounded-lg bg-[linear-gradient(135deg,var(--sec-from),var(--sec-via))] text-white shadow-sm">
          <ChartColumn className="size-5" />
        </span>
        <div className="min-w-0">
          <h1 className="font-display text-h3 text-text">Analytics & Reports</h1>
          <p className="text-meta text-text-subtle">
            Your Business in numbers, next to the period before
          </p>
        </div>
      </header>
      {!home ? (
        <StateView state={error ? 'error' : 'loading'} description={error ?? undefined} />
      ) : (
        <>
          <div
            className="flex flex-wrap gap-1.5 border-b border-border px-4 py-2 md:px-6"
            role="tablist"
            aria-label="Analytics & Reports"
          >
            {(Object.keys(TABS) as Tab[])
              .filter((t) => t !== 'activity' || home.canManage)
              .map((t) => (
                <button
                  key={t}
                  type="button"
                  role="tab"
                  aria-selected={tab === t}
                  onClick={() => setTab(t)}
                  className={cn(
                    'h-8 rounded-full border px-3 text-label',
                    tab === t
                      ? 'border-accent bg-accent-soft text-accent'
                      : 'border-border text-text-muted',
                  )}
                >
                  {TABS[t]}
                </button>
              ))}
          </div>
          <div className="min-h-0 flex-1 overflow-auto">
            {tab === 'activity' ? (
              <ActivityLog />
            ) : !home.parts.length ? (
              <StateView
                state="empty"
                title="Nothing to count yet"
                description="Numbers appear here once your workspace has the CRM, Orders, Bookings, Broadcasts or the Business Inbox."
              />
            ) : tab === 'overview' ? (
              <Overview
                home={home}
                onOpenSection={onOpenSection}
                onPart={(part) => {
                  setQuery({ ...START, parts: [part] });
                  setFrom(null);
                  setTab('report');
                }}
              />
            ) : tab === 'report' ? (
              <ReportView
                api={api}
                home={home}
                query={query}
                onQuery={setQuery}
                from={from}
                onSave={() => setSaving(from ?? 'new')}
              />
            ) : (
              <Saved
                api={api}
                home={home}
                onHome={setHome}
                onOpen={openSaved}
                onEdit={(r) => {
                  setQuery(queryOf(r));
                  setSaving(r);
                }}
                onNew={() => {
                  setFrom(null);
                  setTab('report');
                }}
              />
            )}
          </div>
        </>
      )}
      {home && saving ? (
        <SaveDialog
          api={api}
          home={home}
          query={query}
          saved={saving === 'new' ? null : saving}
          onClose={() => setSaving(null)}
          onDone={(h, id) => {
            setHome(h);
            setSaving(null);
            setFrom(h.saved.find((r) => r.id === id) ?? null);
          }}
        />
      ) : null}
    </main>
  );
}

const queryOf = (r: BusinessSavedReport): ReportQuery => ({
  period: r.period,
  from: r.from,
  to: r.to,
  compare: r.compare,
  parts: r.parts,
  metrics: r.metrics,
  campaignId: r.campaignId,
  channel: r.channel,
});

const TONE = { good: 'text-success', bad: 'text-danger', same: 'text-text-subtle' };
function MetricCard({ m, currency }: { m: ReportMetric; currency: string }) {
  const change = reportChangeText(m);
  const tone = reportTone(m);
  return (
    <div className="rounded-xl border border-border bg-surface p-4">
      <dt className="text-meta text-text-muted">{m.label}</dt>
      <dd className="mt-1 font-display text-h3 tabular-nums text-text">
        {reportValue(m.value, m.unit, currency)}
      </dd>
      <dd className="text-meta text-text-subtle">
        {change ? (
          <>
            <span className={cn('font-semibold', TONE[tone])}>
              {change}
              <span className="sr-only">
                {tone === 'good' ? ', better' : tone === 'bad' ? ', worse' : ''}
              </span>
            </span>{' '}
            from {reportValue(m.before, m.unit, currency)}
          </>
        ) : m.value === null ? (
          'Nothing to count'
        ) : m.before ? (
          `Before: ${reportValue(m.before, m.unit, currency)}`
        ) : (
          'Nothing before'
        )}
      </dd>
    </div>
  );
}

function Overview({
  home,
  onOpenSection,
  onPart,
}: {
  home: BusinessReportsHome;
  onOpenSection: (id: string) => (() => void) | undefined;
  onPart: (p: ReportPart) => void;
}) {
  const r = home.overview;
  const all = r.sections.flatMap((s) => s.metrics);
  return (
    <div className="mx-auto max-w-6xl space-y-6 p-4 md:p-6" data-testid="reports-overview">
      <section aria-labelledby="waiting-title" className="space-y-3">
        <h2 id="waiting-title" className="text-h3 text-text">
          Waiting for you
        </h2>
        {home.waiting.length ? (
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {home.waiting.map((w) => {
              const open = onOpenSection(w.section);
              const body = (
                <>
                  <span
                    className={cn(
                      'font-display text-h3 tabular-nums',
                      w.urgent ? 'text-danger' : 'text-text',
                    )}
                  >
                    {w.count}
                  </span>
                  <span className="block text-label text-text">{w.label}</span>
                </>
              );
              const look = cn(
                'block w-full rounded-xl border bg-surface p-4 text-start',
                w.urgent ? 'border-danger/40' : 'border-border',
              );
              return (
                <li key={w.key}>
                  {open ? (
                    <button type="button" onClick={open} className={cn(look, 'hover:bg-surface-2')}>
                      {body}
                    </button>
                  ) : (
                    <div className={look}>{body}</div>
                  )}
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="rounded-xl border border-border bg-surface p-4 text-label text-text-muted">
            Nothing is waiting. Every conversation, order and booking is taken care of.
          </p>
        )}
      </section>
      <section aria-labelledby="month-title" className="space-y-3">
        <h2 id="month-title" className="text-h3 text-text">
          The last 30 days
        </h2>
        <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {all.map((m) => (
            <MetricCard key={m.key} m={m} currency={r.currency} />
          ))}
        </dl>
        <div className="grid gap-4 lg:grid-cols-2">
          {r.sections
            .filter((s) => s.series.length)
            .map((s) => (
              <SeriesCard key={s.part} s={{ ...s, series: s.series.slice(0, 1) }} r={r}>
                <Button size="sm" variant="ghost" onClick={() => onPart(s.part)}>
                  Whole report
                </Button>
              </SeriesCard>
            ))}
        </div>
      </section>
      <p className="text-meta text-text-subtle">
        Counted at {stamp(r.generatedAt)}, in days of {r.timeZone}
      </p>
    </div>
  );
}

function SeriesCard({
  s,
  r,
  children,
}: {
  s: ReportSection;
  r: BusinessReport;
  children?: React.ReactNode;
}) {
  const [key, setKey] = React.useState(s.series[0]?.key ?? '');
  const x = s.series.find((y) => y.key === key) ?? s.series[0];
  if (!x) return null;
  return (
    <div className="rounded-xl border border-border bg-surface p-4">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <h3 className="flex-1 text-label font-semibold text-text">
          {s.series.length > 1 ? `${s.label} by day` : `${x.label} by day`}
        </h3>
        {s.series.length > 1 ? (
          <select
            aria-label="What the chart shows"
            className={cn(selectClass, 'w-auto')}
            value={x.key}
            onChange={(e) => setKey(e.target.value)}
          >
            {s.series.map((y) => (
              <option key={y.key} value={y.key}>
                {y.label}
              </option>
            ))}
          </select>
        ) : null}
        {children}
      </div>
      <TrendChart
        labels={r.days}
        formatLabel={shortDay}
        formatValue={(n) => reportValue(n, x.unit, r.currency)}
        height={200}
        series={[
          { label: x.label, values: x.values, color: SERIES_COLORS[0], area: true },
          { label: 'Before', values: x.before, color: SERIES_COLORS[1], dashed: true },
        ]}
      />
    </div>
  );
}

function ReportView({
  api,
  home,
  query,
  onQuery,
  from,
  onSave,
}: {
  api: ReportsApi;
  home: BusinessReportsHome;
  query: ReportQuery;
  onQuery: (q: ReportQuery) => void;
  from: BusinessSavedReport | null;
  onSave: () => void;
}) {
  const { toast } = useToast();
  const [r, setR] = React.useState<BusinessReport | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [choose, setChoose] = React.useState(false);
  const [busy, setBusy] = React.useState<string | null>(null);
  const asked = React.useRef(0);
  const set = (p: Partial<ReportQuery>) => onQuery({ ...query, ...p });
  const incomplete =
    query.period === 'custom' && (!query.from || !query.to || query.from > query.to);
  const load = React.useCallback(() => {
    if (incomplete) return;
    const n = ++asked.current;
    api.report(query).then(
      (x) => n === asked.current && (setR(x), setError(null)),
      (e) => n === asked.current && setError(shopError(e)),
    );
  }, [api, query, incomplete]);
  React.useEffect(load, [load]);
  const download = async (format: 'pdf' | 'xlsx' | 'csv') => {
    setBusy(format);
    try {
      await api.download(format, query, from?.name ?? 'Business report');
    } catch (e) {
      toast({ title: 'Not downloaded', description: shopError(e), tone: 'danger' });
    }
    setBusy(null);
  };
  const messages = !query.parts.length || query.parts.includes('messages');
  return (
    <div className="mx-auto max-w-6xl space-y-5 p-4 md:p-6" data-testid="report-view">
      <div className="flex flex-wrap items-end gap-3">
        <Field label="Period" htmlFor="rep-period">
          <select
            id="rep-period"
            className={selectClass}
            value={query.period}
            onChange={(e) => {
              const period = e.target.value as ReportPeriod;
              set({
                period,
                from: period === 'custom' ? (r?.from ?? null) : null,
                to: period === 'custom' ? (r?.to ?? null) : null,
              });
            }}
          >
            {REPORT_PERIODS.map((p) => (
              <option key={p} value={p}>
                {REPORT_PERIOD_LABELS[p]}
              </option>
            ))}
          </select>
        </Field>
        {query.period === 'custom' ? (
          <>
            <Field label="From" htmlFor="rep-from">
              <Input
                id="rep-from"
                type="date"
                value={query.from ?? ''}
                max={query.to ?? undefined}
                onChange={(e) => set({ from: e.target.value || null })}
              />
            </Field>
            <Field label="To" htmlFor="rep-to">
              <Input
                id="rep-to"
                type="date"
                value={query.to ?? ''}
                min={query.from ?? undefined}
                onChange={(e) => set({ to: e.target.value || null })}
              />
            </Field>
          </>
        ) : null}
        <Field label="Compared with" htmlFor="rep-compare">
          <select
            id="rep-compare"
            className={selectClass}
            value={query.compare}
            onChange={(e) => set({ compare: e.target.value as ReportCompare })}
          >
            {REPORT_COMPARE.map((c) => (
              <option key={c} value={c}>
                {REPORT_COMPARE_LABELS[c]}
              </option>
            ))}
          </select>
        </Field>
        {messages && home.parts.includes('messages') ? (
          <>
            {home.campaigns.length ? (
              <Field label="Campaign" htmlFor="rep-campaign">
                <select
                  id="rep-campaign"
                  className={selectClass}
                  value={query.campaignId ?? ''}
                  onChange={(e) => set({ campaignId: e.target.value || null })}
                >
                  <option value="">All</option>
                  {home.campaigns.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </Field>
            ) : null}
            <Field label="Channel" htmlFor="rep-channel">
              <select
                id="rep-channel"
                className={selectClass}
                value={query.channel ?? ''}
                onChange={(e) =>
                  set({ channel: (e.target.value || null) as BroadcastChannel | null })
                }
              >
                <option value="">All</option>
                {BROADCAST_CHANNELS.map((c) => (
                  <option key={c} value={c}>
                    {CHANNEL_GUIDES[c].label}
                  </option>
                ))}
              </select>
            </Field>
          </>
        ) : null}
        <span className="flex-1" />
        <Button size="sm" variant="secondary" onClick={() => setChoose(true)}>
          <Pencil /> Choose numbers
        </Button>
        {home.canManage ? (
          <Button size="sm" onClick={onSave} disabled={incomplete}>
            <Save /> {from ? 'Save changes' : 'Save report'}
          </Button>
        ) : null}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="min-w-0 flex-1 text-h3 text-text">
          {from?.name ?? 'Report'}
          {r ? (
            <span className="block text-meta font-normal text-text-subtle">
              {dayName(r.from, { day: 'numeric', month: 'long', year: 'numeric' })} to{' '}
              {dayName(r.to, { day: 'numeric', month: 'long', year: 'numeric' })}, compared with{' '}
              {dayName(r.compareFrom, { day: 'numeric', month: 'short', year: 'numeric' })} to{' '}
              {dayName(r.compareTo, { day: 'numeric', month: 'short', year: 'numeric' })}
            </span>
          ) : null}
        </h2>
        {(['xlsx', 'pdf', 'csv'] as const).map((f) => (
          <Button
            key={f}
            size="sm"
            variant="secondary"
            disabled={!r || incomplete || !!busy}
            loading={busy === f}
            onClick={() => void download(f)}
          >
            <Download /> {{ xlsx: 'Excel', pdf: 'PDF', csv: 'CSV' }[f]}
          </Button>
        ))}
      </div>
      {incomplete ? (
        <StateView
          state="empty"
          title="Choose the days"
          description="A first and a last day, one year at most."
        />
      ) : error ? (
        <StateView state="error" description={error} />
      ) : !r ? (
        <StateView state="loading" title="Counting" />
      ) : (
        <>
          {r.leftOut.length ? (
            <p className="rounded-xl border border-border bg-surface-raised p-3 text-label text-text-muted">
              Money is shown in {r.currency}. What came in as {r.leftOut.join(' and ')} is not
              included.
            </p>
          ) : null}
          {r.sections.map((s) => (
            <section key={s.part} aria-label={s.label} className="space-y-3">
              <h3 className="text-label font-semibold uppercase tracking-wide text-text-muted">
                {s.label}
              </h3>
              <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                {s.metrics.map((m) => (
                  <MetricCard key={m.key} m={m} currency={r.currency} />
                ))}
              </dl>
              <SeriesCard s={s} r={r} />
              <div className="grid gap-4 xl:grid-cols-2">
                {s.tables.map((t) => (
                  <div key={t.key} className="rounded-xl border border-border bg-surface p-4">
                    <h4 className="text-label font-semibold text-text">{t.title}</h4>
                    {t.hint ? <p className="text-meta text-text-subtle">{t.hint}</p> : null}
                    <div
                      className="mt-2 overflow-x-auto"
                      tabIndex={0}
                      role="group"
                      aria-label={t.title}
                    >
                      <table className="w-full text-label">
                        <thead className="text-meta text-text-subtle">
                          <tr>
                            {t.head.map((h, i) => (
                              <th
                                key={h}
                                scope="col"
                                className={cn(
                                  'py-1.5 pe-3 font-medium',
                                  i ? 'text-end' : 'text-start',
                                )}
                              >
                                {h}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {t.rows.map((row, i) => (
                            <tr key={i} className="border-t border-border/70">
                              {row.map((v, j) => (
                                <td
                                  key={j}
                                  className={cn(
                                    'py-2 pe-3',
                                    j ? 'text-end tabular-nums text-text-muted' : 'text-text',
                                  )}
                                >
                                  {typeof v === 'number'
                                    ? reportValue(v, t.units[j - 1] ?? null, r.currency)
                                    : (v ?? '–')}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          ))}
        </>
      )}
      {choose ? (
        <ChooseDialog
          home={home}
          query={query}
          onClose={() => setChoose(false)}
          onDone={(p) => {
            set(p);
            setChoose(false);
          }}
        />
      ) : null}
    </div>
  );
}

/** The report builder: which parts, and which numbers of them. */
function ChooseDialog({
  home,
  query,
  onClose,
  onDone,
}: {
  home: BusinessReportsHome;
  query: ReportQuery;
  onClose: () => void;
  onDone: (p: Pick<ReportQuery, 'parts' | 'metrics'>) => void;
}) {
  const keys = (p: ReportPart) => metricsOf(p);
  const [on, setOn] = React.useState<Set<ReportMetricKey>>(() => {
    const parts = query.parts.length ? query.parts : home.parts;
    const all = parts.flatMap(keys);
    return new Set(query.metrics.length ? all.filter((k) => query.metrics.includes(k)) : all);
  });
  const flip = (list: ReportMetricKey[], to: boolean) => {
    const next = new Set(on);
    for (const k of list)
      if (to) next.add(k);
      else next.delete(k);
    setOn(next);
  };
  const done = () => {
    const parts = home.parts.filter((p) => keys(p).some((k) => on.has(k)));
    const whole = parts.every((p) => keys(p).every((k) => on.has(k)));
    onDone({
      parts: parts.length === home.parts.length ? [] : parts,
      metrics: whole ? [] : parts.flatMap((p) => keys(p).filter((k) => on.has(k))),
    });
  };
  return (
    <Dialog open onOpenChange={(o) => (!o ? onClose() : undefined)}>
      <DialogContent
        title="Which numbers?"
        description="The report shows them in this order."
        className="max-w-2xl"
        bodyClassName="max-h-[65vh] overflow-y-auto pe-1"
      >
        <div className="space-y-4" data-testid="report-choose">
          {home.parts.map((p) => {
            const all = keys(p);
            const n = all.filter((k) => on.has(k)).length;
            return (
              <fieldset key={p} className="rounded-xl border border-border p-3">
                <legend className="px-1">
                  <label className="flex items-center gap-2 text-label font-semibold text-text">
                    <input
                      type="checkbox"
                      checked={n === all.length}
                      ref={(el) => {
                        if (el) el.indeterminate = n > 0 && n < all.length;
                      }}
                      onChange={(e) => flip(all, e.target.checked)}
                    />
                    {REPORT_PART_LABELS[p]}
                  </label>
                </legend>
                <div className="grid gap-1.5 sm:grid-cols-2">
                  {all.map((k) => (
                    <label key={k} className="flex items-center gap-2 text-label text-text-muted">
                      <input
                        type="checkbox"
                        checked={on.has(k)}
                        onChange={(e) => flip([k], e.target.checked)}
                      />
                      {REPORT_METRICS[k][1]}
                    </label>
                  ))}
                </div>
              </fieldset>
            );
          })}
        </div>
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={!on.size} onClick={done}>
            Show {on.size} {on.size === 1 ? 'number' : 'numbers'}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

const sendText = (r: BusinessSavedReport, home: BusinessReportsHome) => {
  if (!r.send) return 'Not sent by email';
  const when = {
    day: 'Every day',
    week: `Every ${DAY_NAMES[r.send.weekday]}`,
    month: `On day ${r.send.monthDay} of each month`,
  }[r.send.every];
  const names = r.send.to.map((id) => home.people.find((p) => p.userId === id)?.name);
  const known = names.filter(Boolean);
  return `${when} at ${r.send.time} to ${
    known.length > 2 || known.length < names.length
      ? `${names.length} ${names.length === 1 ? 'person' : 'people'}`
      : known.join(' and ')
  }`;
};

function Saved({
  api,
  home,
  onHome,
  onOpen,
  onEdit,
  onNew,
}: {
  api: ReportsApi;
  home: BusinessReportsHome;
  onHome: (h: BusinessReportsHome) => void;
  onOpen: (r: BusinessSavedReport) => void;
  onEdit: (r: BusinessSavedReport) => void;
  onNew: () => void;
}) {
  const { toast } = useToast();
  const [busy, setBusy] = React.useState<string | null>(null);
  const run = async (id: string, what: () => Promise<BusinessReportsHome>, title: string) => {
    setBusy(id);
    try {
      const h = await what();
      onHome(h);
      const problem = h.saved.find((r) => r.id === id)?.problem;
      toast(
        problem
          ? { title: 'Not everything went out', description: problem, tone: 'info' }
          : { title, tone: 'success' },
      );
    } catch (e) {
      toast({ title: 'That did not work', description: shopError(e), tone: 'danger' });
    }
    setBusy(null);
  };
  if (!home.saved.length)
    return (
      <StateView
        state="empty"
        title="No saved reports"
        description={
          home.canManage
            ? 'Set up a report the way you want it, save it, and have it sent to your team by email.'
            : 'A Business manager can save reports here for everybody.'
        }
        action={home.canManage ? <Button onClick={onNew}>Set up a report</Button> : undefined}
      />
    );
  return (
    <ul className="mx-auto max-w-4xl space-y-3 p-4 md:p-6" data-testid="reports-saved">
      {home.saved.map((r) => (
        <li key={r.id} className="rounded-xl border border-border bg-surface p-4">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="min-w-0 flex-1 text-label font-semibold text-text">
              <button type="button" className="hover:underline" onClick={() => onOpen(r)}>
                {r.name}
              </button>
              <span className="ms-2 text-meta font-normal text-text-subtle">
                {REPORT_PERIOD_LABELS[r.period]}
              </span>
            </h3>
            {r.send ? (
              <Badge tone="accent">
                <Mail className="size-3" /> By email
              </Badge>
            ) : null}
          </div>
          <p className="mt-1 text-label text-text-muted">{sendText(r, home)}</p>
          <p className="text-meta text-text-subtle">
            Saved by {r.createdByName}
            {r.nextAt ? ` · next ${stamp(r.nextAt)}` : ''}
            {r.lastSentAt ? ` · last sent ${stamp(r.lastSentAt)}` : ''}
          </p>
          {r.problem ? (
            <p role="alert" className="mt-1 text-label text-danger">
              {r.problem}
            </p>
          ) : null}
          <div className="mt-3 flex flex-wrap gap-2">
            <Button size="sm" variant="secondary" onClick={() => onOpen(r)}>
              Open
            </Button>
            {home.canManage ? (
              <>
                <Button size="sm" variant="secondary" onClick={() => onEdit(r)}>
                  <Pencil /> Name and email
                </Button>
                {r.send ? (
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={!!busy}
                    loading={busy === r.id}
                    onClick={() => void run(r.id, () => api.sendNow(r.id), 'Report sent')}
                  >
                    <Send /> Send now
                  </Button>
                ) : null}
                <SureButton
                  sure="Delete this report?"
                  onSure={() => void run(r.id, () => api.remove(r.id), 'Report deleted')}
                >
                  Delete
                </SureButton>
              </>
            ) : null}
          </div>
        </li>
      ))}
    </ul>
  );
}

function SaveDialog({
  api,
  home,
  query,
  saved,
  onClose,
  onDone,
}: {
  api: ReportsApi;
  home: BusinessReportsHome;
  query: ReportQuery;
  saved: BusinessSavedReport | null;
  onClose: () => void;
  onDone: (h: BusinessReportsHome, id: string) => void;
}) {
  const [name, setName] = React.useState(saved?.name ?? '');
  const [on, setOn] = React.useState(!!saved?.send);
  const [send, setSend] = React.useState(
    saved?.send ?? { every: 'week' as const, time: '09:00', weekday: 1, monthDay: 1, to: [] },
  );
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const custom = query.period === 'custom';
  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      const h = await api.save(saved?.id ?? null, {
        ...query,
        name,
        send: on && !custom ? send : null,
      });
      const old = new Set(home.saved.map((r) => r.id));
      onDone(h, saved?.id ?? h.saved.find((r) => !old.has(r.id))?.id ?? '');
    } catch (e) {
      setError(shopError(e));
      setBusy(false);
    }
  };
  return (
    <Dialog open onOpenChange={(o) => (!o ? onClose() : undefined)}>
      <DialogContent
        title={saved ? 'Change the report' : 'Save this report'}
        description="Everybody who has Analytics & Reports can open it."
        className="max-w-lg"
      >
        <div className="space-y-4" data-testid="report-save">
          <Field label="Name" htmlFor="rep-name">
            <Input
              id="rep-name"
              value={name}
              maxLength={80}
              placeholder="Monday numbers"
              onChange={(e) => setName(e.target.value)}
            />
          </Field>
          <label className="flex items-center gap-2 text-label text-text">
            <input
              type="checkbox"
              checked={on && !custom}
              disabled={custom}
              onChange={(e) => setOn(e.target.checked)}
            />
            Send it by email again and again
          </label>
          {custom ? (
            <p className="text-meta text-text-subtle">
              For this the report needs a moving period, like the last 7 days.
            </p>
          ) : null}
          {on && !custom ? (
            <>
              <div className="flex flex-wrap gap-3">
                <Field label="How often" htmlFor="rep-every">
                  <select
                    id="rep-every"
                    className={selectClass}
                    value={send.every}
                    onChange={(e) =>
                      setSend({ ...send, every: e.target.value as typeof send.every })
                    }
                  >
                    <option value="day">Every day</option>
                    <option value="week">Every week</option>
                    <option value="month">Every month</option>
                  </select>
                </Field>
                {send.every === 'week' ? (
                  <Field label="Day" htmlFor="rep-weekday">
                    <select
                      id="rep-weekday"
                      className={selectClass}
                      value={send.weekday}
                      onChange={(e) => setSend({ ...send, weekday: Number(e.target.value) })}
                    >
                      {DAY_NAMES.map((d, i) => (
                        <option key={d} value={i}>
                          {d}
                        </option>
                      ))}
                    </select>
                  </Field>
                ) : send.every === 'month' ? (
                  <Field label="Day of the month" htmlFor="rep-monthday">
                    <select
                      id="rep-monthday"
                      className={selectClass}
                      value={send.monthDay}
                      onChange={(e) => setSend({ ...send, monthDay: Number(e.target.value) })}
                    >
                      {Array.from({ length: 28 }, (_, i) => (
                        <option key={i} value={i + 1}>
                          {i + 1}
                        </option>
                      ))}
                    </select>
                  </Field>
                ) : null}
                <Field label="Time" htmlFor="rep-time" hint={home.timeZone}>
                  <Input
                    id="rep-time"
                    type="time"
                    value={send.time}
                    onChange={(e) => e.target.value && setSend({ ...send, time: e.target.value })}
                  />
                </Field>
              </div>
              <fieldset>
                <legend className="mb-1 text-label font-semibold text-text">Who gets it</legend>
                <div className="grid max-h-48 gap-1.5 overflow-y-auto">
                  {home.people.map((p) => (
                    <label key={p.userId} className="flex items-center gap-2 text-label text-text">
                      <input
                        type="checkbox"
                        checked={send.to.includes(p.userId)}
                        onChange={(e) =>
                          setSend({
                            ...send,
                            to: e.target.checked
                              ? [...send.to, p.userId]
                              : send.to.filter((x) => x !== p.userId),
                          })
                        }
                      />
                      {p.name}
                    </label>
                  ))}
                </div>
                <p className="mt-1 text-meta text-text-subtle">
                  Only people who have Analytics & Reports. The email has the main numbers and a
                  link; the whole report opens after signing in.
                </p>
              </fieldset>
            </>
          ) : null}
          {error ? (
            <p role="alert" className="text-label text-danger">
              {error}
            </p>
          ) : null}
        </div>
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            loading={busy}
            disabled={busy || !name.trim() || (on && !custom && !send.to.length)}
            onClick={() => void save()}
          >
            Save
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
