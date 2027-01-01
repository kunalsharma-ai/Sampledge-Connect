'use client';
import * as React from 'react';
import { printPage } from '@/lib/copy-protection';
import {
  Check,
  Download,
  Eye,
  FileText,
  Mail,
  MessageCircleQuestion,
  Printer,
  Search,
  X,
} from 'lucide-react';
import {
  SAFETY_ACCOUNT_STATUSES,
  SAFETY_ACCOUNT_STATUS_LABELS,
  SAFETY_APPEAL_OPEN,
  SAFETY_APPEAL_STATUS_LABELS,
  SAFETY_CATEGORIES,
  SAFETY_CATEGORY_INFO,
  SAFETY_LANGUAGES,
  SAFETY_LANGUAGE_LABELS,
  SAFETY_SEVERITIES,
  SAFETY_SEVERITY_LABELS,
  SAFETY_SURFACES,
  SAFETY_SURFACE_LABELS,
  platformCan,
  type PlatformMe,
  type SafetyAccountPage,
  type SafetyAccountRow,
  type SafetyAppealDecision,
  type SafetyAppealFile,
  type SafetyAppealRow,
  type SafetyAppealStatus,
  type SafetyNotificationRow,
  type SafetyOverview,
  type SafetyReport,
  type SafetySettingsView,
  type SafetyTermPage,
  type SafetyViolationPage,
  type SafetyViolationRow,
} from '@sampledge/contracts';
import {
  Badge,
  Button,
  Dialog,
  DialogContent,
  Input,
  StateView,
  Switch,
  Textarea,
  cn,
  useToast,
} from '@sampledge/ui';
import { useSafetyApi } from '@/lib/safety';
import { HBars, TrendChart } from '../insights/charts';
import { LockShield } from '../safety/art';
import { errorText } from './api';
import {
  Loading,
  PersonLine,
  SEV_TONE,
  STATUS_TONE,
  SafetyRulesTab,
  SafetyTester,
  Stat,
  cat,
  selectCls,
  useLoad,
  when,
  type Tone,
} from './safety';
import { AccountDialog } from './safety-account';
import { DeactivateUser, QuickSwitch, UnblockUser, isBlocked } from './safety-switch';

/**
 * Console → Safety & Misconduct Control Center (docs/safety.md): the dashboard, histories, locked accounts,
 * appeals, notifications and reports. The library, rules and settings are in safety.tsx.
 */

type Filters = Record<
  'from' | 'to' | 'category' | 'language' | 'surface' | 'severity' | 'workspace' | 'status',
  string
>;
const DAY = 86_400_000;
const isoDay = (t: number) => new Date(t).toISOString().slice(0, 10);
const preset = (days: number) => ({
  from: isoDay(Date.now() - (days - 1) * DAY),
  to: isoDay(Date.now()),
});
const PRESETS = [7, 30, 90, 365] as const;
const card = 'rounded-xl border border-border bg-surface p-4';
const lang = (l: string | null) =>
  l ? (SAFETY_LANGUAGE_LABELS[l as keyof typeof SAFETY_LANGUAGE_LABELS] ?? l) : '—';

function save(blob: Blob, name: string) {
  const href = URL.createObjectURL(blob);
  Object.assign(document.createElement('a'), { href, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(href), 10_000);
}

function useFilters() {
  return React.useState<Filters>(() => ({
    ...preset(30),
    category: '',
    language: '',
    surface: '',
    severity: '',
    workspace: '',
    status: '',
  }));
}

/** One row of filters over everything below it. */
function FilterBar({
  f,
  set,
  children,
}: {
  f: Filters;
  set: (f: Filters) => void;
  children?: React.ReactNode;
}) {
  const today = isoDay(Date.now());
  return (
    <div className="flex flex-wrap items-center gap-2 print:hidden" data-testid="safety-filters">
      <div className="flex rounded-md border border-border bg-surface p-0.5" role="group">
        {PRESETS.map((d) => {
          const p = preset(d);
          const on = f.from === p.from && f.to === p.to;
          return (
            <button
              key={d}
              type="button"
              aria-pressed={on}
              onClick={() => set({ ...f, ...p })}
              className={cn(
                'rounded px-2.5 py-1.5 text-meta font-medium',
                on ? 'bg-accent text-accent-fg' : 'text-text-muted hover:text-text',
              )}
            >
              {d === 365 ? '1 year' : `${d} days`}
            </button>
          );
        })}
      </div>
      <Input
        type="date"
        aria-label="From"
        className="h-9 w-36"
        max={f.to}
        value={f.from}
        onChange={(e) => e.target.value && set({ ...f, from: e.target.value })}
      />
      <Input
        type="date"
        aria-label="To"
        className="h-9 w-36"
        min={f.from}
        max={today}
        value={f.to}
        onChange={(e) => e.target.value && set({ ...f, to: e.target.value })}
      />
      <select
        className={selectCls}
        aria-label="Category"
        value={f.category}
        onChange={(e) => set({ ...f, category: e.target.value })}
      >
        <option value="">All categories</option>
        {SAFETY_CATEGORIES.map((c) => (
          <option key={c} value={c}>
            {cat(c)}
          </option>
        ))}
      </select>
      <select
        className={selectCls}
        aria-label="Language"
        value={f.language}
        onChange={(e) => set({ ...f, language: e.target.value })}
      >
        <option value="">All languages</option>
        {SAFETY_LANGUAGES.map((l) => (
          <option key={l} value={l}>
            {SAFETY_LANGUAGE_LABELS[l]}
          </option>
        ))}
      </select>
      <select
        className={selectCls}
        aria-label="Where"
        value={f.surface}
        onChange={(e) => set({ ...f, surface: e.target.value })}
      >
        <option value="">Everywhere</option>
        {SAFETY_SURFACES.map((l) => (
          <option key={l} value={l}>
            {SAFETY_SURFACE_LABELS[l]}
          </option>
        ))}
      </select>
      <select
        className={selectCls}
        aria-label="Severity"
        value={f.severity}
        onChange={(e) => set({ ...f, severity: e.target.value })}
      >
        <option value="">Any severity</option>
        {SAFETY_SEVERITIES.map((s) => (
          <option key={s} value={s}>
            {SAFETY_SEVERITY_LABELS[s]}
          </option>
        ))}
      </select>
      <select
        className={selectCls}
        aria-label="Account status"
        value={f.status}
        onChange={(e) => set({ ...f, status: e.target.value })}
      >
        <option value="">Any account status</option>
        {SAFETY_ACCOUNT_STATUSES.map((s) => (
          <option key={s} value={s}>
            {SAFETY_ACCOUNT_STATUS_LABELS[s]}
          </option>
        ))}
      </select>
      <WorkspaceFilter f={f} set={set} />
      {children}
    </div>
  );
}

/** Workspaces with violations in the chosen days. */
function WorkspaceFilter({ f, set }: { f: Filters; set: (f: Filters) => void }) {
  const api = useSafetyApi();
  const { data } = useLoad<SafetyReport>(
    () => api.periodReport({ from: f.from, to: f.to }),
    [api, f.from, f.to],
  );
  return (
    <select
      className={selectCls}
      aria-label="Workspace"
      value={f.workspace}
      onChange={(e) => set({ ...f, workspace: e.target.value })}
    >
      <option value="">All workspaces</option>
      {(data?.byWorkspace ?? []).map((w) => (
        <option key={w.tenantId} value={w.tenantId}>
          {w.name}
        </option>
      ))}
    </select>
  );
}

const count = (n: number, one: string, many = `${one}s`) =>
  `${n.toLocaleString()} ${n === 1 ? one : many}`;
const shortDay = (d: string) =>
  new Date(`${d}T00:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });

function Bars({
  title,
  items,
}: {
  title: string;
  items: { key: string; label: string; value: number }[];
}) {
  return (
    <section className={card}>
      <h3 className="mb-3 text-label text-text">{title}</h3>
      {items.length ? (
        <HBars items={items.slice(0, 8)} color="var(--sc-viz-1)" />
      ) : (
        <p className="text-meta text-text-muted">Nothing in this period.</p>
      )}
    </section>
  );
}

// ─── dashboard ──────────────────────────────────────────────────────────────

export function SafetyDashboardTab({
  me,
  online,
  onOpen,
}: {
  me: PlatformMe;
  online: boolean;
  onOpen: (tab: string, filter?: string) => void;
}) {
  const [person, setPerson] = React.useState<{ tenantId: string; userId: string } | null>(null);
  const api = useSafetyApi();
  const [f, setF] = useFilters();
  const o = useLoad<SafetyOverview>(() => api.overview(), [api]);
  const r = useLoad<SafetyReport>(() => api.periodReport(f), [api, f]);
  if (!o.data) return <Loading error={o.error} />;
  const { locks, openCases, held, dictionary, engine, pendingAppeals, people } = o.data;
  const todo = [
    {
      n: locks.due,
      text: locks.due === 1 ? 'account waits for your decision' : 'accounts wait for your decision',
      tab: 'safety-suspended',
    },
    {
      n: pendingAppeals,
      text: pendingAppeals === 1 ? 'appeal to answer' : 'appeals to answer',
      tab: 'safety-appeals',
    },
    {
      n: held,
      text: held === 1 ? 'message held for a decision' : 'messages held for a decision',
      tab: 'safety-cases',
    },
    {
      n: openCases.urgent,
      text: openCases.urgent === 1 ? 'urgent case' : 'urgent cases',
      tab: 'safety-cases',
    },
  ].filter((x) => x.n);
  return (
    <div className="grid gap-5" data-testid="safety-overview">
      <section className="relative isolate overflow-hidden rounded-2xl bg-gradient-to-br from-[#3b0a18] via-[#5b1023] to-[#1b0710] p-5 text-white shadow-lg sm:p-6">
        <div
          aria-hidden
          className="absolute -right-10 -top-24 -z-10 size-80 rounded-full bg-[#ff4860] opacity-30 blur-3xl"
        />
        <div className="flex flex-wrap items-center gap-5">
          <div className="size-24 shrink-0 drop-shadow-2xl">
            <LockShield open={!todo.length} />
          </div>
          <div className="min-w-0 flex-1 basis-64">
            <h2 className="text-h2 font-extrabold">
              {todo.length ? 'These need a Console Admin' : 'Nothing is waiting for you'}
            </h2>
            <p className="mt-1 text-meta text-white/80">
              {dictionary.terms.toLocaleString()} words and phrases in {dictionary.languages}{' '}
              languages · {dictionary.rules} rules · policy version {engine.policyVersion}. Checked
              on SampConnect’s own server, including the words in pictures, videos and documents.
            </p>
          </div>
          {todo.length ? (
            <ul className="grid w-full gap-2 sm:w-auto">
              {todo.map((x) => (
                <li key={x.text}>
                  <button
                    onClick={() => onOpen(x.tab)}
                    className="flex w-full items-center gap-3 rounded-xl bg-white/12 px-4 py-2 text-left text-label ring-1 ring-white/20 hover:bg-white/20"
                  >
                    <b className="min-w-6 text-lg">{x.n}</b> {x.text}
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      </section>
      <QuickSwitch me={me} online={online} onOpen={setPerson} onDone={o.reload} />
      {person ? (
        <AccountDialog who={person} me={me} online={online} onClose={() => setPerson(null)} />
      ) : null}
      <section className="grid gap-3">
        <h3 className="text-label text-text">Right now</h3>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
          {(
            [
              ['Active users', people.total, 'safety-suspended', 'all'],
              ['Users with warnings', people.warned, 'safety-suspended', 'strikes'],
              ['Under suspension', locks.active, 'safety-suspended', 'locked'],
              ['Suspensions ending in 24 hours', people.endingSoon, 'safety-suspended', 'ending'],
              ['Permanently disabled', locks.permanent, 'safety-banned', undefined],
              ['Repeat offenders', people.repeat, 'safety-suspended', 'repeat'],
              ['Reported incidents', people.reports, 'safety-cases', undefined],
              ['Pending reviews', openCases.total, 'safety-cases', undefined],
              ['Violations in 7 days', people.violations7Days, 'safety-violations', undefined],
              ['Appeals waiting', pendingAppeals, 'safety-appeals', undefined],
            ] as const
          ).map(([label, value, tab, filter]) => (
            <button
              key={label}
              onClick={() => onOpen(tab, filter)}
              className="rounded-xl text-left transition hover:ring-2 hover:ring-accent/40 focus-visible:ring-2 focus-visible:ring-accent [&>*]:h-full"
            >
              <Stat label={label} value={value.toLocaleString()} />
            </button>
          ))}
        </div>
      </section>
      <FilterBar f={f} set={setF} />
      {!r.data ? (
        <Loading error={r.error} />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
            <Stat label="Violations detected" value={r.data.totals.violations.toLocaleString()} />
            <Stat label="First warnings" value={r.data.totals.firstWarnings} />
            <Stat label="Suspensions" value={r.data.totals.suspensions} />
            <Stat label="Accounts reinstated" value={r.data.totals.reinstated} />
            <Stat
              label="Critical incidents"
              value={r.data.totals.critical}
              tone={r.data.totals.critical ? 'danger' : undefined}
            />
            <Stat label="Appeals received" value={r.data.totals.appeals} />
            <Stat label="Appeals approved" value={r.data.totals.appealsApproved} />
            <Stat label="Appeals rejected" value={r.data.totals.appealsRejected} />
            <Stat label="Held for review" value={r.data.totals.held} />
            <Stat
              label="Excused by context"
              value={r.data.totals.excused}
              hint="News, medical, education"
            />
          </div>
          <section className="grid gap-3" data-testid="safety-protection-stats">
            <h3 className="text-label text-text">Protecting the people it was meant for</h3>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              <Stat label="People protected by a notice" value={r.data.totals.protectedPeople} />
              <Stat label="People reported" value={r.data.totals.reportedPeople} />
              <Stat
                label="Personal blocks"
                value={r.data.totals.personalBlocks}
                hint="Made by users, not suspensions"
              />
              <Stat label="Cases waiting" value={r.data.totals.pendingCases} />
              <Stat label="Pictures held or blocked" value={r.data.totals.images} />
              <Stat label="Videos held or blocked" value={r.data.totals.videos} />
              <Stat label="Voice held or blocked" value={r.data.totals.audio} />
              <Stat label="Documents held or blocked" value={r.data.totals.documents} />
            </div>
          </section>
          <Trend daily={r.data.daily} />
          <div className="grid gap-3 lg:grid-cols-2">
            <Bars
              title="Most violated categories"
              items={r.data.byCategory.map((c) => ({
                key: c.category,
                label: cat(c.category),
                value: c.count,
              }))}
            />
            <Bars
              title="Languages"
              items={r.data.byLanguage.map((c) => ({
                key: c.language,
                label: lang(c.language),
                value: c.count,
              }))}
            />
            <Bars
              title="Where"
              items={r.data.bySurface.map((c) => ({
                key: c.surface,
                label: SAFETY_SURFACE_LABELS[c.surface],
                value: c.count,
              }))}
            />
            <Bars
              title="Workspaces"
              items={r.data.byWorkspace.map((w) => ({
                key: w.tenantId,
                label: w.name,
                value: w.count,
              }))}
            />
            <Offenders rows={r.data.repeatOffenders} />
          </div>
        </>
      )}
    </div>
  );
}

const STEPS = { day: 'Per day', week: 'Per week', month: 'Per month' } as const;

function Trend({ daily }: { daily: SafetyReport['daily'] }) {
  const [step, setStep] = React.useState<keyof typeof STEPS>('day');
  const rows = React.useMemo(() => {
    const out = new Map<string, SafetyReport['daily'][number]>();
    for (const d of daily) {
      const at = new Date(`${d.day}T00:00:00Z`);
      // Weeks start on Monday.
      if (step === 'week') at.setUTCDate(at.getUTCDate() - ((at.getUTCDay() + 6) % 7));
      if (step === 'month') at.setUTCDate(1);
      const key = at.toISOString().slice(0, 10);
      const x = out.get(key) ?? { day: key, blocked: 0, strikes: 0, suspensions: 0 };
      out.set(key, {
        day: key,
        blocked: x.blocked + d.blocked,
        strikes: x.strikes + d.strikes,
        suspensions: x.suspensions + d.suspensions,
      });
    }
    return [...out.values()];
  }, [daily, step]);
  return (
    <section className={card}>
      <div className="mb-3 flex gap-1" role="group" aria-label="Group by">
        {(Object.keys(STEPS) as (keyof typeof STEPS)[]).map((k) => (
          <button
            key={k}
            type="button"
            aria-pressed={step === k}
            onClick={() => setStep(k)}
            className={cn(
              'rounded px-2.5 py-1 text-label',
              step === k ? 'bg-accent-soft text-text' : 'text-text-muted hover:text-text',
            )}
          >
            {STEPS[k]}
          </button>
        ))}
      </div>
      <TrendChart
        labels={rows.map((d) => d.day)}
        formatLabel={shortDay}
        series={[
          { label: 'Blocked', values: rows.map((d) => d.blocked), area: true },
          { label: 'Counted violations', values: rows.map((d) => d.strikes) },
          { label: 'Suspensions', values: rows.map((d) => d.suspensions) },
        ]}
      />
    </section>
  );
}

function Offenders({ rows }: { rows: SafetyReport['repeatOffenders'] }) {
  return (
    <section className={card}>
      <h3 className="mb-3 text-label text-text">Repeat offenders</h3>
      {rows.length ? (
        <ul className="grid gap-2">
          {rows.slice(0, 8).map((x) => (
            <li
              key={`${x.person.tenantId}:${x.person.userId}`}
              className="flex flex-wrap items-center justify-between gap-2"
            >
              <PersonLine p={x.person} />
              <span className="text-meta text-text-muted">
                {count(x.strikes, 'violation')} · {count(x.suspensions, 'suspension')}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-meta text-text-muted">No one broke the rules twice in this period.</p>
      )}
    </section>
  );
}

// ─── reports ────────────────────────────────────────────────────────────────

export function SafetyReportsTab() {
  const api = useSafetyApi();
  const { toast } = useToast();
  const [f, setF] = useFilters();
  const { data: r, error } = useLoad<SafetyReport>(() => api.periodReport(f), [api, f]);
  const get = (kind: 'summary' | 'violations') =>
    api.exportReport(kind, f).then(
      (b) => save(b, `sampconnect-safety-${kind}-${f.from}-to-${f.to}.csv`),
      (e) => toast({ title: errorText(e), tone: 'danger' }),
    );
  const table = (title: string, rows: [string, number][]) => (
    <section className={card}>
      <h3 className="mb-2 text-label text-text">{title}</h3>
      <table className="w-full text-meta">
        <tbody>
          {rows.map(([k, v]) => (
            <tr key={k} className="border-b border-border last:border-0">
              <td className="py-1.5 text-text">{k}</td>
              <td className="py-1.5 text-right tabular-nums text-text-muted">
                {v.toLocaleString()}
              </td>
            </tr>
          ))}
          {rows.length ? null : (
            <tr>
              <td className="text-text-muted">Nothing in this period.</td>
            </tr>
          )}
        </tbody>
      </table>
    </section>
  );
  return (
    <div className="grid gap-4" data-testid="safety-reports">
      <FilterBar f={f} set={setF}>
        <span className="ml-auto flex gap-2">
          <Button size="sm" onClick={() => void get('summary')}>
            <Download className="size-4" /> Summary (CSV)
          </Button>
          <Button size="sm" variant="secondary" onClick={() => void get('violations')}>
            <Download className="size-4" /> Violations (CSV)
          </Button>
          <Button size="sm" variant="secondary" onClick={() => printPage()}>
            <Printer className="size-4" /> Print or PDF
          </Button>
        </span>
      </FilterBar>
      <p className="text-meta text-text-muted">
        Downloads never contain what people wrote. Every download is in the audit log.
      </p>
      {!r ? (
        <Loading error={error} />
      ) : (
        <div className="grid gap-3 lg:grid-cols-2">
          {table(`Totals, ${shortDay(r.from)} to ${shortDay(r.to)}`, [
            ['Violations detected', r.totals.violations],
            ['Counted violations', r.totals.strikes],
            ['First warnings', r.totals.firstWarnings],
            ['Suspensions', r.totals.suspensions],
            ['Accounts reinstated', r.totals.reinstated],
            ['Permanent restrictions', r.totals.permanent],
            ['Appeals received', r.totals.appeals],
            ['Appeals approved', r.totals.appealsApproved],
            ['Appeals rejected', r.totals.appealsRejected],
            ['Critical incidents', r.totals.critical],
            ['Held for review', r.totals.held],
            ['Excused by context', r.totals.excused],
            ['Pictures held or blocked', r.totals.images],
            ['Videos held or blocked', r.totals.videos],
            ['Voice messages held or blocked', r.totals.audio],
            ['Documents held or blocked', r.totals.documents],
            ['People protected by a notice', r.totals.protectedPeople],
            ['People reported', r.totals.reportedPeople],
            ['Personal blocks by users', r.totals.personalBlocks],
            ['Cases waiting now', r.totals.pendingCases],
          ])}
          {table(
            'By category',
            r.byCategory.map((x) => [cat(x.category), x.count]),
          )}
          {table(
            'By language',
            r.byLanguage.map((x) => [lang(x.language), x.count]),
          )}
          {table(
            'By severity',
            r.bySeverity.map((x) => [SAFETY_SEVERITY_LABELS[x.severity], x.count]),
          )}
          {table(
            'By place',
            r.bySurface.map((x) => [SAFETY_SURFACE_LABELS[x.surface], x.count]),
          )}
          {table(
            'By workspace',
            r.byWorkspace.map((x) => [x.name, x.count]),
          )}
          <Offenders rows={r.repeatOffenders} />
        </div>
      )}
    </div>
  );
}

// ─── violation history ──────────────────────────────────────────────────────

function Pager({
  page,
  total,
  size,
  set,
}: {
  page: number;
  total: number;
  size: number;
  set: (p: number) => void;
}) {
  return (
    <div className="flex items-center justify-between text-meta text-text-muted">
      <span>
        {total.toLocaleString()} in total · page {page} of {Math.max(1, Math.ceil(total / size))}
      </span>
      <span className="flex gap-2">
        <Button size="sm" variant="secondary" disabled={page <= 1} onClick={() => set(page - 1)}>
          Previous
        </Button>
        <Button
          size="sm"
          variant="secondary"
          disabled={page * size >= total}
          onClick={() => set(page + 1)}
        >
          Next
        </Button>
      </span>
    </div>
  );
}

function SearchBox({
  q,
  set,
  hint,
  wide,
}: {
  q: string;
  set: (q: string) => void;
  hint: string;
  wide?: boolean;
}) {
  return (
    <div className="relative">
      <Search className="absolute left-2.5 top-2.5 size-4 text-text-subtle" aria-hidden />
      <Input
        className={cn('h-9 pl-8', wide ? 'w-[26rem] max-w-full' : 'w-64')}
        placeholder={hint}
        aria-label={hint}
        value={q}
        onChange={(e) => set(e.target.value)}
      />
    </div>
  );
}

export function SafetyViolationsTab() {
  const api = useSafetyApi();
  const { toast } = useToast();
  const [f, setF] = useFilters();
  const [kind, setKind] = React.useState('all');
  const [q, setQ] = React.useState('');
  const [page, setPage] = React.useState(1);
  const [seen, setSeen] = React.useState<{ row: SafetyViolationRow; text: string } | null>(null);
  const { data, error } = useLoad<SafetyViolationPage>(
    () => api.violations({ ...f, kind, q, page }),
    [api, f, kind, q, page],
  );
  return (
    <div className="grid gap-4" data-testid="safety-violations">
      <FilterBar f={f} set={(x) => (setF(x), setPage(1))}>
        <select
          className={selectCls}
          aria-label="Kind"
          value={kind}
          onChange={(e) => (setKind(e.target.value), setPage(1))}
        >
          <option value="all">Everything</option>
          <option value="strike">Counted violations</option>
          <option value="blocked">Blocked</option>
          <option value="held">Held for review</option>
          <option value="excused">Excused by context</option>
          <option value="reported">Reported by people</option>
        </select>
        <SearchBox q={q} set={(x) => (setQ(x), setPage(1))} hint="Case number or person" />
      </FilterBar>
      {!data ? (
        <Loading error={error} />
      ) : !data.items.length ? (
        <StateView state="empty" title="No violations in this period" />
      ) : (
        <>
          <div className="overflow-x-auto rounded-xl border border-border">
            <table className="w-full min-w-[820px] bg-surface text-left text-meta">
              <thead className="bg-surface-raised text-text-muted">
                <tr>
                  {['When', 'Person', 'Category', 'Where', 'Language', 'Result', ''].map((h) => (
                    <th key={h} className="px-3 py-2 font-medium">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.items.map((v) => (
                  <tr key={v.id} className="border-t border-border">
                    <td className="whitespace-nowrap px-3 py-2 text-text-muted">{when(v.at)}</td>
                    <td className="px-3 py-2">
                      <PersonLine p={v.person} />
                    </td>
                    <td className="px-3 py-2">
                      <Badge tone={SEV_TONE[v.severity]}>{cat(v.category)}</Badge>
                    </td>
                    <td className="px-3 py-2 text-text-muted">
                      {SAFETY_SURFACE_LABELS[v.surface]}
                    </td>
                    <td className="px-3 py-2 text-text-muted">{lang(v.language)}</td>
                    <td className="px-3 py-2 text-text">
                      {v.action.replaceAll('_', ' ')}
                      {v.strike ? ' · counted' : ''}
                      {v.caseNo ? <span className="font-mono"> · {v.caseNo}</span> : null}
                    </td>
                    <td className="px-3 py-2">
                      {v.evidenceKept ? (
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() =>
                            api.violationText(v.id).then(
                              (r) => setSeen({ row: v, text: r.text }),
                              (e) => toast({ title: errorText(e), tone: 'danger' }),
                            )
                          }
                        >
                          <Eye className="size-4" /> Read
                        </Button>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pager page={data.page} total={data.total} size={data.pageSize} set={setPage} />
          <p className="text-meta text-text-subtle">
            Reading what someone wrote is recorded in the audit log.
          </p>
        </>
      )}
      {seen ? (
        <Dialog open onOpenChange={() => setSeen(null)}>
          <DialogContent
            title={cat(seen.row.category)}
            description={`${seen.row.person.name} · ${when(seen.row.at)}`}
          >
            <pre className="max-h-[50vh] overflow-auto whitespace-pre-wrap rounded bg-surface-raised p-3 text-body text-text">
              {seen.text}
            </pre>
          </DialogContent>
        </Dialog>
      ) : null}
    </div>
  );
}

// ─── suspended and permanently restricted accounts ──────────────────────────

const VIEWS = {
  suspended: [
    ['locked', 'Suspended now'],
    ['ending', 'Suspension ends within 24 hours'],
    ['strikes', 'With warnings that count'],
    ['repeat', 'Suspended more than once'],
    ['due', 'Waiting for your decision'],
    ['extended', 'Extended suspensions'],
    ['restricted', 'Limited accounts'],
    ['warned', 'Warned'],
    ['reactivated', 'Reinstated'],
    ['all', 'Everyone'],
  ],
  banned: [['banned', 'Permanently disabled']],
} as const;

function lockText(a: SafetyAccountRow): { text: string; tone: Tone } {
  if (a.bannedAt) return { text: `Permanent since ${when(a.bannedAt)}`, tone: 'danger' };
  if (!a.lock) return { text: SAFETY_ACCOUNT_STATUS_LABELS[a.person.status], tone: 'neutral' };
  if (!a.lock.until) return { text: 'Until a Console Admin decides', tone: 'danger' };
  return Date.parse(a.lock.until) <= Date.now()
    ? { text: 'Time is up: waiting for approval', tone: 'warning' }
    : { text: `Until ${when(a.lock.until)}`, tone: 'danger' };
}

export function SafetyLockedTab({
  view,
  filter,
  me,
  online,
}: {
  view: 'suspended' | 'banned';
  /** Opened from a number on the dashboard. */
  filter?: string;
  me: PlatformMe;
  online: boolean;
}) {
  const api = useSafetyApi();
  const [status, setStatus] = React.useState<string>(filter ?? VIEWS[view][0][0]);
  const [q, setQ] = React.useState('');
  const [page, setPage] = React.useState(1);
  const [open, setOpen] = React.useState<{ tenantId: string; userId: string } | null>(null);
  const canBan = platformCan(me.role, 'safety.ban');
  const { data, error, reload } = useLoad<SafetyAccountPage>(
    () => api.accounts({ status, q, page }),
    [api, status, q, page],
  );
  return (
    <div className="grid gap-4" data-testid={`safety-${view}`}>
      <div className="flex flex-wrap items-center gap-2">
        {VIEWS[view].length > 1 ? (
          <select
            className={selectCls}
            aria-label="Status"
            value={status}
            onChange={(e) => (setStatus(e.target.value), setPage(1))}
          >
            {VIEWS[view].map(([k, l]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
          </select>
        ) : null}
        <SearchBox
          wide
          q={q}
          // A search looks at everyone, not only at the list that happens to be open.
          set={(x) => (
            setQ(x),
            setPage(1),
            view === 'suspended' && x && !q ? setStatus('all') : undefined
          )}
          hint="Name, email, user ID, workspace or department"
        />
      </div>
      {!data ? (
        <Loading error={error} />
      ) : !data.items.length ? (
        <StateView
          state="empty"
          title="No one here"
          description="Search for anyone by name, email, user ID, workspace or department."
        />
      ) : (
        <>
          <div className="grid gap-2">
            {data.items.map((a) => {
              const l = lockText(a);
              return (
                <div
                  key={`${a.person.tenantId}:${a.person.userId}`}
                  data-testid="safety-account-row"
                  className="relative grid gap-2 rounded-xl border border-border bg-surface p-4 text-left hover:bg-surface-raised md:grid-cols-[1.5fr_1fr_auto_auto] md:items-center"
                >
                  <button
                    onClick={() => setOpen(a.person)}
                    className="text-left after:absolute after:inset-0"
                  >
                    <PersonLine p={a.person} />
                    {a.department ? (
                      <span className="block text-meta text-text-subtle">{a.department}</span>
                    ) : null}
                  </button>
                  <span className="text-meta text-text-muted">
                    {a.lock ? `${cat(a.lock.category)} · since ${when(a.lock.at)}` : ''}
                    {a.lock?.caseNo ? ` · ${a.lock.caseNo}` : ''}
                    <br />
                    {count(a.violations, 'violation')} · {count(a.suspensions, 'suspension')} ·{' '}
                    {count(a.openCases, 'open case')}
                  </span>
                  <Badge tone={l.tone} className="w-fit">
                    {l.text}
                  </Badge>
                  <span className="relative z-10">
                    {!isBlocked(a) ? (
                      <DeactivateUser a={a} online={online} onDone={reload} />
                    ) : canBan ? (
                      <UnblockUser a={a} online={online} onDone={reload} />
                    ) : null}
                  </span>
                </div>
              );
            })}
          </div>
          <Pager page={data.page} total={data.total} size={data.pageSize} set={setPage} />
        </>
      )}
      {open ? (
        <AccountDialog who={open} me={me} online={online} onClose={() => setOpen(null)} />
      ) : null}
    </div>
  );
}

// ─── appeals ────────────────────────────────────────────────────────────────

const APPEAL_TONE: Record<SafetyAppealStatus, Tone> = {
  submitted: 'warning',
  under_review: 'accent',
  info_required: 'accent',
  approved: 'success',
  rejected: 'danger',
  closed: 'neutral',
};

export function SafetyAppealsTab({ me, online }: { me: PlatformMe; online: boolean }) {
  const api = useSafetyApi();
  const [status, setStatus] = React.useState('open');
  const [open, setOpen] = React.useState<string | null>(null);
  const { data, error, reload } = useLoad<SafetyAppealRow[]>(
    () => api.appeals(status),
    [api, status],
  );
  const current = data?.find((a) => a.appealId === open);
  return (
    <div className="grid gap-4" data-testid="safety-appeals">
      <select
        className={cn(selectCls, 'w-48')}
        value={status}
        onChange={(e) => setStatus(e.target.value)}
        aria-label="Status"
      >
        <option value="open">Waiting</option>
        <option value="decided">Decided</option>
        <option value="all">All appeals</option>
      </select>
      {!data ? (
        <Loading error={error} />
      ) : !data.length ? (
        <StateView
          state="empty"
          title="No appeals here"
          description="Suspended people appeal from the suspension screen or the link in their email."
        />
      ) : (
        <div className="grid gap-2">
          {data.map((a) => (
            <button
              key={a.appealId}
              onClick={() => setOpen(a.appealId)}
              data-testid="safety-appeal"
              className="grid gap-2 rounded-xl border border-border bg-surface p-4 text-left hover:bg-surface-raised"
            >
              <span className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-meta text-text">{a.appealNo}</span>
                <Badge tone={APPEAL_TONE[a.status]}>{SAFETY_APPEAL_STATUS_LABELS[a.status]}</Badge>
                <PersonLine p={a.person} />
                <span className="ml-auto text-meta text-text-subtle">{when(a.updatedAt)}</span>
              </span>
              <span className="line-clamp-2 text-body text-text-muted">{a.message}</span>
            </button>
          ))}
        </div>
      )}
      {current ? (
        <AppealDialog
          a={current}
          me={me}
          online={online}
          onClose={() => setOpen(null)}
          onDone={(closed) => {
            reload();
            if (closed) setOpen(null);
          }}
        />
      ) : null}
    </div>
  );
}

function AppealDialog({
  a,
  me,
  online,
  onClose,
  onDone,
}: {
  a: SafetyAppealRow;
  me: PlatformMe;
  online: boolean;
  onClose: () => void;
  onDone: (closed: boolean) => void;
}) {
  const api = useSafetyApi();
  const { toast } = useToast();
  const [note, setNote] = React.useState('');
  const [clear, setClear] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [account, setAccount] = React.useState(false);
  const canDecide = platformCan(me.role, 'safety.ban');
  const waiting = SAFETY_APPEAL_OPEN.includes(a.status);
  const ready = online && !busy && note.trim().length >= 3;
  const fail = (e: unknown) => toast({ title: errorText(e), tone: 'danger' });
  const decide = async (decision: SafetyAppealDecision['decision'], done: string) => {
    setBusy(true);
    try {
      await api.decide(a.appealId, { decision, note, clearRecord: decision === 'accept' && clear });
      toast({ title: done, tone: 'success' });
      setNote('');
      onDone(decision !== 'review' && decision !== 'ask');
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  };
  const file = (x: SafetyAppealFile) => api.appealFile(x.fileId).then((b) => save(b, x.name), fail);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent title={`Appeal ${a.appealNo}`} className="max-w-2xl">
        <div className="grid max-h-[72vh] gap-4 overflow-y-auto pr-1" data-testid="appeal-dialog">
          <div className="flex flex-wrap items-center gap-2 text-meta">
            <Badge tone={APPEAL_TONE[a.status]}>{SAFETY_APPEAL_STATUS_LABELS[a.status]}</Badge>
            <Badge tone={STATUS_TONE[a.enforcement]}>
              {SAFETY_ACCOUNT_STATUS_LABELS[a.enforcement]}
            </Badge>
            {a.category ? <Badge>{cat(a.category)}</Badge> : null}
            {a.caseNo ? <span className="font-mono text-text-muted">{a.caseNo}</span> : null}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <PersonLine p={a.person} />
            {a.person ? (
              <Button size="sm" variant="secondary" onClick={() => setAccount(true)}>
                Account and history
              </Button>
            ) : null}
          </div>
          <ol className="grid gap-2">
            {a.thread.map((m, i) => (
              <li
                key={i}
                className={cn(
                  'rounded-lg p-3 text-body text-text',
                  m.from === 'console' ? 'ml-8 bg-accent/10' : 'mr-8 bg-surface-raised',
                )}
              >
                <p className="mb-1 text-meta text-text-muted">
                  {m.from === 'console' ? 'Console Admin' : (a.person?.name ?? 'The person')} ·{' '}
                  {when(m.at)}
                </p>
                <p className="whitespace-pre-wrap break-words">{m.text}</p>
                {m.files.length ? (
                  <div className="mt-2 flex flex-wrap gap-2">
                    {m.files.map((x) => (
                      <Button
                        key={x.fileId}
                        size="sm"
                        variant="secondary"
                        onClick={() => void file(x)}
                      >
                        <FileText className="size-4" />
                        <span className="max-w-48 truncate">{x.name}</span>
                      </Button>
                    ))}
                  </div>
                ) : null}
              </li>
            ))}
          </ol>
          {waiting ? (
            <div className="grid gap-3 border-t border-border pt-4">
              <Textarea
                rows={3}
                placeholder="Your answer. The person reads this on their screen and by email."
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
              {canDecide ? (
                <label className="flex items-center gap-2 text-meta text-text">
                  <Switch size="sm" checked={clear} onChange={setClear} label="It was a mistake" />
                  It was a mistake: also clear the violations behind it
                </label>
              ) : (
                <p className="text-meta text-text-muted">
                  You can review and ask. Only a Console Admin with the ban permission decides.
                </p>
              )}
              <div className="flex flex-wrap gap-2">
                {canDecide ? (
                  <Button disabled={!ready} onClick={() => decide('accept', 'Account reinstated')}>
                    <Check className="size-4" /> Approve and reinstate
                  </Button>
                ) : null}
                <Button
                  variant="secondary"
                  disabled={!ready}
                  onClick={() => decide('ask', 'Question sent')}
                >
                  <MessageCircleQuestion className="size-4" /> Ask for more
                </Button>
                {canDecide ? (
                  <>
                    <Button
                      variant="danger"
                      disabled={!ready}
                      onClick={() => decide('reject', 'Appeal rejected')}
                    >
                      <X className="size-4" /> Reject
                    </Button>
                    <Button
                      variant="secondary"
                      disabled={!ready}
                      onClick={() => decide('close', 'Appeal closed')}
                    >
                      Close
                    </Button>
                  </>
                ) : null}
                {a.status === 'submitted' ? (
                  <Button
                    variant="secondary"
                    disabled={!online || busy}
                    onClick={() => decide('review', 'Marked as under review')}
                  >
                    Start review
                  </Button>
                ) : null}
              </div>
            </div>
          ) : (
            <p className="text-meta text-text-muted">
              {SAFETY_APPEAL_STATUS_LABELS[a.status]} {when(a.decidedAt)}
              {a.decidedBy ? ` by ${a.decidedBy}` : ''}
              {a.decisionNote ? `: ${a.decisionNote}` : ''}
            </p>
          )}
        </div>
        {account && a.person ? (
          <AccountDialog who={a.person} me={me} online={online} onClose={() => setAccount(false)} />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

// ─── languages and categories ───────────────────────────────────────────────

export function SafetyLanguagesTab({ me, online }: { me: PlatformMe; online: boolean }) {
  const api = useSafetyApi();
  const terms = useLoad<SafetyTermPage>(() => api.terms({ pageSize: 10 }), [api]);
  const report = useLoad<SafetyReport>(() => api.periodReport(preset(30)), [api]);
  const found = new Map(report.data?.byLanguage.map((x) => [x.language as string, x.count]));
  const rows = Object.entries(terms.data?.byLanguage ?? {}).sort((a, b) => b[1] - a[1]);
  return (
    <div className="grid gap-6" data-testid="safety-languages">
      <SafetyTester />
      <section className="grid gap-3">
        <div>
          <h3 className="text-label text-text">Languages in the library</h3>
          <p className="text-meta text-text-muted">
            Mixed languages, English letters for Hindi and others (Hinglish), look-alike letters and
            split words are read automatically. The lists are starters: ask a native speaker to
            check the ones you rely on.
          </p>
        </div>
        {!terms.data ? (
          <Loading error={terms.error} />
        ) : (
          <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
            {rows.map(([l, n]) => (
              <div key={l} className="rounded-xl border border-border bg-surface p-3">
                <p className="text-label text-text">{lang(l)}</p>
                <p className="text-meta text-text-muted">
                  {n.toLocaleString()} words · {found.get(l) ?? 0} found in 30 days
                </p>
              </div>
            ))}
          </div>
        )}
      </section>
      <SafetyRulesTab me={me} online={online} />
    </div>
  );
}

export function SafetyCategoriesTab({ me, online }: { me: PlatformMe; online: boolean }) {
  const api = useSafetyApi();
  const { toast } = useToast();
  const canEdit = online && platformCan(me.role, 'safety.manage');
  const settings = useLoad<SafetySettingsView>(() => api.settings(), [api]);
  const terms = useLoad<SafetyTermPage>(() => api.terms({ pageSize: 10 }), [api]);
  const report = useLoad<SafetyReport>(() => api.periodReport(preset(30)), [api]);
  const found = new Map(report.data?.byCategory.map((x) => [x.category, x.count]));
  const s = settings.data?.settings;
  if (!s) return <Loading error={settings.error} />;
  const put = (c: (typeof SAFETY_CATEGORIES)[number], p: object) => {
    const old = s.categories[c] ?? { enabled: true, alwaysReview: false };
    api
      .saveSettings({ ...s, categories: { ...s.categories, [c]: { ...old, ...p } } })
      .then(settings.reload, (e) => toast({ title: errorText(e), tone: 'danger' }));
  };
  return (
    <div className="grid gap-3 lg:grid-cols-2" data-testid="safety-categories">
      {SAFETY_CATEGORIES.map((c) => {
        const v = s.categories[c] ?? { enabled: true, alwaysReview: false };
        return (
          <section key={c} className={cn(card, 'grid gap-3', !v.enabled && 'opacity-70')}>
            <div className="flex items-start gap-3">
              <div className="min-w-0 flex-1">
                <h3 className="text-label text-text">{cat(c)}</h3>
                <p className="text-meta text-text-muted">{SAFETY_CATEGORY_INFO[c].description}</p>
              </div>
              <Switch
                checked={v.enabled}
                disabled={!canEdit || c === 'child_safety'}
                onChange={(on) => put(c, { enabled: on })}
                label={`Check for ${cat(c)}`}
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-meta text-text-muted">
              <span>
                {(terms.data?.byCategory[c] ?? 0).toLocaleString()} words · {found.get(c) ?? 0}{' '}
                found in 30 days
              </span>
              <label className="flex items-center gap-2">
                <Switch
                  size="sm"
                  checked={v.alwaysReview}
                  disabled={!canEdit}
                  onChange={(on) => put(c, { alwaysReview: on })}
                  label={`Always send ${cat(c)} to a person`}
                />
                Always send to a person
              </label>
            </div>
          </section>
        );
      })}
    </div>
  );
}

// ─── notifications ──────────────────────────────────────────────────────────

const MAIL_TONE: Record<string, Tone> = { sent: 'success', failed: 'danger' };

export function SafetyNotificationsTab({ onOpen }: { onOpen: (tab: string) => void }) {
  const api = useSafetyApi();
  const { data, error } = useLoad<SafetyNotificationRow[]>(() => api.notifications(), [api]);
  return (
    <div className="grid gap-4" data-testid="safety-notifications">
      <div className="flex flex-wrap items-center gap-3">
        <p className="min-w-0 flex-1 text-meta text-text-muted">
          Every safety email: warnings, suspensions, appeals and alerts to Console Admins. “Sent”
          means your mail server accepted it.
        </p>
        <Button size="sm" variant="secondary" onClick={() => onOpen('safety-settings')}>
          Who gets the alerts
        </Button>
      </div>
      {!data ? (
        <Loading error={error} />
      ) : !data.length ? (
        <StateView state="empty" title="No safety emails yet" />
      ) : (
        <div className="overflow-hidden rounded-xl border border-border">
          {data.map((m) => (
            <div
              key={m.id}
              className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-border bg-surface px-4 py-3 text-meta last:border-0"
            >
              <Mail className="size-4 text-text-subtle" aria-hidden />
              <span className="min-w-0 flex-1 basis-64">
                <span className="block text-label text-text">{m.subject}</span>
                <span className="text-text-muted">{m.to}</span>
                {m.failureReason ? (
                  <span className="block text-danger">{m.failureReason}</span>
                ) : null}
              </span>
              <Badge tone={MAIL_TONE[m.status] ?? 'neutral'}>{m.status}</Badge>
              <span className="text-text-subtle">{when(m.at)}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
