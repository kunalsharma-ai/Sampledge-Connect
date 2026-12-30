'use client';
import * as React from 'react';
import {
  Bug,
  Check,
  Paperclip,
  Link2,
  LockKeyhole,
  RefreshCw,
  Save,
  Search,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import {
  LINK_ACTION_LABELS,
  SECURITY_ACTIONS,
  SECURITY_ACTION_LABELS,
  SECURITY_FINDINGS,
  SECURITY_INCIDENT_STATUSES,
  SECURITY_INCIDENT_STATUS_LABELS,
  SECURITY_LEVELS,
  SECURITY_LEVEL_INFO,
  SECURITY_RULES,
  THREAT_CATEGORIES,
  THREAT_CATEGORY_LABELS,
  type AntivirusState,
  isLinkRule,
  type SecurityAction,
  type SecurityIncidentQuery,
  type SecurityIncidentStatus,
  type SecurityLevel,
  type SecurityRule,
  type ThreatIncident,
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
import { useEngineChange } from '@/lib/engine';
import {
  useSecurityCenter,
  type Decision,
  type PlatformSecurityPolicy,
  type SecurityCenterApi,
  type WorkspaceSecurityRules,
} from '@/lib/security-center';
import { HBars, TrendChart } from '../insights/charts';
import { WarnShield } from '../safety/art';
import css from './security.module.css';

type Tone = 'neutral' | 'accent' | 'success' | 'warning' | 'danger';
export const LEVEL_TONE: Record<SecurityLevel, Tone> = {
  safe: 'success',
  low: 'warning',
  suspicious: 'warning',
  high: 'danger',
  critical: 'danger',
  pending: 'accent',
  unverified: 'warning',
};
const STATUS_TONE: Record<SecurityIncidentStatus, Tone> = {
  held: 'warning',
  escalated: 'accent',
  blocked: 'danger',
  confirmed: 'danger',
  released: 'success',
  cleared: 'success',
  warned: 'neutral',
};
const card = 'rounded-xl border border-border bg-surface p-4';
const select =
  'h-9 max-w-full rounded-md border border-border bg-surface px-2 text-label text-text focus:outline-none focus:ring-2 focus:ring-accent/40';
const when = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : '—';
const day = (d: string) =>
  new Date(`${d}T00:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
const size = (n: number) =>
  n < 1024
    ? `${n} B`
    : n < 1024 ** 2
      ? `${Math.round(n / 1024)} KB`
      : `${(n / 1024 ** 2).toFixed(1)} MB`;

function useLoad<T>(fn: () => Promise<T>, deps: unknown[]) {
  const [data, setData] = React.useState<T | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const load = React.useCallback(() => {
    fn().then(
      (d) => (setData(d), setError(null)),
      (e: Error) => setError(e.message),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  React.useEffect(load, [load]);
  useEngineChange(['security'], load);
  return { data, setData, error, load };
}
const Wait = ({ error }: { error: string | null }) =>
  error ? (
    <StateView state="error" description={error} />
  ) : (
    <StateView state="loading" title="Loading" />
  );

// ─── overview ───────────────────────────────────────────────────────────────

function Antivirus({ s, api }: { s: AntivirusState; api?: SecurityCenterApi }) {
  const { toast } = useToast();
  const [busy, setBusy] = React.useState(false);
  const bad = !s.online;
  return (
    <section
      className={cn(
        'flex flex-wrap items-center gap-4 rounded-xl border p-4',
        bad ? 'border-danger/50 bg-danger/10' : 'border-success/40 bg-success/10',
      )}
      data-testid="antivirus-state"
    >
      {bad ? (
        <ShieldAlert className="size-7 shrink-0 text-danger" aria-hidden />
      ) : (
        <ShieldCheck className="size-7 shrink-0 text-success" aria-hidden />
      )}
      <div className="min-w-0 flex-1 basis-56">
        <p className="text-label text-text">
          {s.online
            ? 'Virus scanner is running'
            : s.required
              ? 'Virus scanner is down'
              : 'Virus scanner is not running yet'}
        </p>
        <p className="text-meta text-text-muted">
          {s.message}
          {s.online ? ` ${s.version ?? ''}, signatures of ${when(s.signaturesAt)}.` : ''}
        </p>
      </div>
      {api ? (
        <Button
          size="sm"
          variant="secondary"
          disabled={busy}
          onClick={() => {
            setBusy(true);
            api
              .checkAntivirus()
              .then(
                (r) => toast({ title: r.message, tone: r.online ? 'success' : 'danger' }),
                (e: Error) => toast({ title: e.message, tone: 'danger' }),
              )
              .finally(() => setBusy(false));
          }}
        >
          <RefreshCw className={cn('size-4', busy && 'animate-spin')} /> Check now
        </Button>
      ) : null}
    </section>
  );
}

function Tile({
  icon: Icon,
  label,
  value,
  tone,
  onClick,
}: {
  icon: typeof Bug;
  label: string;
  value: number;
  tone?: 'danger' | 'warning';
  onClick?: () => void;
}) {
  const hot = value > 0 && tone;
  return (
    <button
      type="button"
      disabled={!onClick}
      onClick={onClick}
      className={cn(card, 'min-w-0 text-left enabled:hover:border-accent/60')}
    >
      <span className="flex items-center gap-2 text-meta text-text-muted">
        <Icon className="size-4 shrink-0" aria-hidden /> <span className="min-w-0">{label}</span>
      </span>
      <span
        className={cn(
          'mt-1 block text-2xl font-semibold tabular-nums text-text',
          hot === 'danger' && 'text-danger',
          hot === 'warning' && 'text-warning',
        )}
      >
        {value.toLocaleString()}
      </span>
    </button>
  );
}

const PERIODS = [7, 30, 90] as const;

export function SecurityOverviewView({
  where,
  onOpen,
}: {
  where: 'platform' | 'workspace';
  onOpen: (q: SecurityIncidentQuery) => void;
}) {
  const api = useSecurityCenter(where);
  const [days, setDays] = React.useState<number>(30);
  const { data: o, error } = useLoad(() => api.overview(days), [api, days]);
  if (!o) return <Wait error={error} />;
  const n = o.totals;
  const bars = (title: string, items: { key: string; label: React.ReactNode; value: number }[]) => (
    <section className={card}>
      <h3 className="mb-3 text-label text-text">{title}</h3>
      {items.length ? (
        <HBars items={items} color="var(--sc-viz-1)" />
      ) : (
        <p className="text-meta text-text-muted">Nothing in this period.</p>
      )}
    </section>
  );
  return (
    <div className="grid grid-cols-1 gap-4" data-testid="security-overview">
      <section className="relative isolate overflow-hidden rounded-2xl bg-gradient-to-br from-[#071c33] via-[#0b3157] to-[#04101f] p-5 text-white shadow-lg">
        <div className="flex flex-wrap items-center gap-5">
          <div className={cn('size-20 shrink-0', css.shield)}>
            <WarnShield tone={n.waiting ? 'amber' : 'blue'} sign={n.waiting ? 'warning' : 'scan'} />
          </div>
          <div className="min-w-0 flex-1 basis-56">
            <h2 className="text-h2 font-extrabold">
              {n.waiting === 1
                ? '1 item waits for your decision'
                : n.waiting
                  ? `${n.waiting} items wait for your decision`
                  : 'Nothing is waiting for you'}
            </h2>
            <p className="mt-1 text-meta text-white/80">
              Every file and link is checked on SampConnect’s own server before anyone gets it. No
              scanner knows every new threat, so a clean result means nothing known was found.
            </p>
          </div>
          {n.waiting ? (
            <Button onClick={() => onOpen({ status: 'held' })}>Review now</Button>
          ) : null}
        </div>
      </section>
      <Antivirus s={o.antivirus} api={where === 'platform' ? api : undefined} />
      <div
        className="flex w-fit rounded-md border border-border bg-surface p-0.5"
        role="group"
        aria-label="Period"
      >
        {PERIODS.map((d) => (
          <button
            key={d}
            type="button"
            aria-pressed={d === days}
            onClick={() => setDays(d)}
            className={cn(
              'rounded px-2.5 py-1.5 text-meta font-medium',
              d === days ? 'bg-accent text-accent-fg' : 'text-text-muted hover:text-text',
            )}
          >
            {d} days
          </button>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Tile icon={Paperclip} label="Files checked" value={n.files} />
        <Tile icon={Link2} label="Links checked" value={n.links} />
        <Tile
          icon={Bug}
          label="Malware stopped"
          value={n.malware}
          tone="danger"
          onClick={() => onOpen({ level: 'critical' })}
        />
        <Tile
          icon={Link2}
          label="Links stopped"
          value={n.linksBlocked}
          tone="danger"
          onClick={() => onOpen({ subject: 'link' })}
        />
        <Tile icon={LockKeyhole} label="In quarantine" value={n.quarantined} tone="warning" />
        <Tile icon={RefreshCw} label="Scans waiting" value={n.pending} tone="warning" />
        <Tile icon={ShieldAlert} label="Scans that failed" value={n.failed} tone="warning" />
        <Tile icon={ShieldCheck} label="Content violations" value={n.content} />
      </div>
      <section className={card}>
        <h3 className="mb-3 text-label text-text">Threats stopped per day</h3>
        <TrendChart
          labels={o.days.map((d) => d.day)}
          formatLabel={day}
          series={[
            { label: 'Threats', color: 'var(--sc-viz-1)', values: o.days.map((d) => d.threats) },
          ]}
          height={200}
        />
      </section>
      <div className="grid gap-4 lg:grid-cols-2">
        {bars(
          'What was found',
          o.categories.map((c) => ({
            key: c.category,
            label: THREAT_CATEGORY_LABELS[c.category],
            value: c.count,
          })),
        )}
        {where === 'platform'
          ? bars(
              'Workspaces with most findings',
              o.workspaces.map((w) => ({ key: w.id, label: w.name, value: w.count })),
            )
          : null}
        {bars(
          'People with most findings',
          o.people.map((p) => ({
            key: `${p.tenantId}${p.id}`,
            label: where === 'platform' ? `${p.name} · ${p.workspace}` : p.name,
            value: p.count,
          })),
        )}
      </div>
    </div>
  );
}

// ─── incidents ──────────────────────────────────────────────────────────────

export function IncidentRow({ i, onClick }: { i: ThreatIncident; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      data-testid="security-incident"
      className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-surface-raised"
    >
      {i.subject === 'file' ? (
        <Paperclip className="size-5 shrink-0 text-text-muted" aria-hidden />
      ) : (
        <Link2 className="size-5 shrink-0 text-text-muted" aria-hidden />
      )}
      <span className="min-w-0 flex-1">
        <span className="block truncate text-label text-text">{i.file?.name ?? i.link?.host}</span>
        <span className="block truncate text-meta text-text-muted">
          {[i.person?.name, i.workspace?.name, i.destination, when(i.at)]
            .filter(Boolean)
            .join(' · ')}
        </span>
      </span>
      <span className="flex shrink-0 flex-col items-end gap-1 sm:flex-row sm:items-center">
        <Badge tone={LEVEL_TONE[i.level]}>{SECURITY_LEVEL_INFO[i.level].label}</Badge>
        <Badge tone={STATUS_TONE[i.status]}>{SECURITY_INCIDENT_STATUS_LABELS[i.status]}</Badge>
      </span>
    </button>
  );
}

export function SecurityIncidentsView({
  where,
  start = {},
}: {
  where: 'platform' | 'workspace';
  start?: SecurityIncidentQuery;
}) {
  const api = useSecurityCenter(where);
  const [q, setQ] = React.useState<SecurityIncidentQuery>(start);
  const [text, setText] = React.useState('');
  const [open, setOpen] = React.useState<ThreatIncident | null>(null);
  const [busy, setBusy] = React.useState(false);
  const { data, setData, error, load } = useLoad(() => api.incidents(q), [api, q]);
  const pick = (k: keyof SecurityIncidentQuery, label: string, options: [string, string][]) => (
    <select
      aria-label={label}
      className={select}
      value={(q[k] as string | undefined) ?? ''}
      onChange={(e) => setQ({ ...q, [k]: e.target.value || undefined })}
    >
      <option value="">{label}</option>
      {options.map(([v, l]) => (
        <option key={v} value={v}>
          {l}
        </option>
      ))}
    </select>
  );
  const more = async () => {
    setBusy(true);
    try {
      const p = await api.incidents({ ...q, before: data!.next! });
      setData({ ...p, items: [...data!.items, ...p.items] });
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="grid grid-cols-1 gap-4" data-testid="security-incidents">
      <form
        className="flex flex-wrap items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          setQ({ ...q, q: text.trim() || undefined });
        }}
      >
        <div className="relative min-w-0 flex-1 basis-56">
          <Search className="absolute left-2.5 top-2.5 size-4 text-text-subtle" aria-hidden />
          <Input
            className="h-9 w-full pl-8"
            aria-label="Search incidents"
            placeholder="File, website or SEC- number"
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
        </div>
        {pick('subject', 'Files and links', [
          ['file', 'Files'],
          ['link', 'Links'],
        ])}
        {pick(
          'level',
          'Any severity',
          SECURITY_LEVELS.filter((l) => !['safe', 'low', 'pending'].includes(l)).map((l) => [
            l,
            SECURITY_LEVEL_INFO[l].label,
          ]),
        )}
        {pick(
          'category',
          'Any threat',
          THREAT_CATEGORIES.map((c) => [c, THREAT_CATEGORY_LABELS[c]]),
        )}
        {pick(
          'status',
          'Any status',
          SECURITY_INCIDENT_STATUSES.map((s) => [s, SECURITY_INCIDENT_STATUS_LABELS[s]]),
        )}
        <Input
          type="date"
          aria-label="From"
          className="h-9 w-36"
          value={q.from ?? ''}
          onChange={(e) => setQ({ ...q, from: e.target.value || undefined })}
        />
        <Input
          type="date"
          aria-label="To"
          className="h-9 w-36"
          value={q.to ?? ''}
          onChange={(e) => setQ({ ...q, to: e.target.value || undefined })}
        />
        <Input
          aria-label="File format"
          placeholder="Format, e.g. pdf"
          className="h-9 w-32"
          value={q.format ?? ''}
          onChange={(e) => setQ({ ...q, format: e.target.value || undefined })}
        />
      </form>
      {!data ? (
        <Wait error={error} />
      ) : data.items.length ? (
        <>
          <p className="text-meta text-text-muted">
            {data.total.toLocaleString()} {data.total === 1 ? 'incident' : 'incidents'}
          </p>
          <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-surface">
            {data.items.map((i) => (
              <li key={i.incidentId}>
                <IncidentRow i={i} onClick={() => setOpen(i)} />
              </li>
            ))}
          </ul>
          {data.next ? (
            <Button
              variant="secondary"
              disabled={busy}
              onClick={() => void more()}
              className="justify-self-center"
            >
              Show more
            </Button>
          ) : null}
        </>
      ) : (
        <StateView
          state="empty"
          title="Nothing here"
          description="No file or link was stopped with these filters."
        />
      )}
      {open ? (
        <IncidentDialog api={api} incident={open} onClose={() => setOpen(null)} onChanged={load} />
      ) : null}
    </div>
  );
}

const ACTIONS: { id: Decision; label: string; ask: string }[] = [
  {
    id: 'release',
    label: 'Release',
    ask: 'It was a false alarm. The sender hears that it can be sent now.',
  },
  {
    id: 'rescan',
    label: 'Scan again',
    ask: 'Checks the quarantined file with today’s signatures.',
  },
  { id: 'escalate', label: 'Escalate', ask: 'Passes it on to the people who can decide.' },
  {
    id: 'confirm',
    label: 'Confirm threat',
    ask: 'Blocks it for good and takes back every copy that was delivered.',
  },
];

export function IncidentDialog({
  api,
  incident,
  onClose,
  onChanged,
}: {
  api: SecurityCenterApi;
  incident: ThreatIncident;
  onClose: () => void;
  onChanged?: () => void;
}) {
  const { toast } = useToast();
  // Without `onChanged` it is the person's own record: nothing to load, nothing to decide.
  const [i, setI] = React.useState(incident);
  const [act, setAct] = React.useState<(typeof ACTIONS)[number] | null>(null);
  const [note, setNote] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  React.useEffect(() => {
    if (onChanged) void api.incident(incident.incidentId).then(setI, () => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api, incident.incidentId]);
  const go = async () => {
    setBusy(true);
    try {
      setI(await api.decide(i.incidentId, act!.id, note));
      setAct(null);
      setNote('');
      onChanged?.();
    } catch (e) {
      toast({ title: (e as Error).message, tone: 'danger' });
    } finally {
      setBusy(false);
    }
  };
  const facts: [string, React.ReactNode][] = [
    ['Reference', i.ref],
    [
      'Sent by',
      i.person
        ? [i.person.name, i.workspace?.name].filter(Boolean).join(' · ')
        : 'Someone without an account',
    ],
    ['Going to', i.destination],
    ['When', when(i.at)],
    ...(i.file
      ? ([
          ['Really is', `${i.file.format.toUpperCase()}, ${size(i.file.sizeBytes)}`],
          [
            'Fingerprint',
            <code key="f" className="break-all text-[11px]">
              {i.file.sha256}
            </code>,
          ],
        ] as [string, React.ReactNode][])
      : []),
    ...(i.link
      ? ([
          [
            'Address',
            <span key="a" className="break-all">
              {i.link.address}
            </span>,
          ],
        ] as [string, React.ReactNode][])
      : []),
    ...(i.link?.endsAt ? ([['Really opens', i.link.endsAt]] as [string, React.ReactNode][]) : []),
    ...(i.scanner ? ([[i.scanner.name, i.scanner.result]] as [string, React.ReactNode][]) : []),
    ...(i.quarantined
      ? ([['Quarantine', `Encrypted until ${when(i.quarantineUntil)}`]] as [
          string,
          React.ReactNode,
        ][])
      : []),
    ...(i.reportedBy ? ([['Reported by', i.reportedBy]] as [string, React.ReactNode][]) : []),
  ];
  const can = ACTIONS.filter((a) => i.can[a.id]);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent title={i.file?.name ?? i.link?.host ?? 'Incident'} className="max-w-xl">
        <div className="grid min-w-0 gap-4" data-testid="security-incident-dialog">
          <div className="flex flex-wrap gap-2">
            <Badge tone={LEVEL_TONE[i.level]}>{SECURITY_LEVEL_INFO[i.level].label}</Badge>
            <Badge tone={STATUS_TONE[i.status]}>{SECURITY_INCIDENT_STATUS_LABELS[i.status]}</Badge>
            <Badge tone="neutral">{THREAT_CATEGORY_LABELS[i.category]}</Badge>
          </div>
          <ul className="grid gap-1 text-label text-text">
            {i.findings.map((f) => (
              <li key={f}>• {SECURITY_FINDINGS[f].text}</li>
            ))}
          </ul>
          <dl className="divide-y divide-border rounded-xl border border-border text-meta">
            {facts.map(([k, v]) => (
              <div key={k} className="flex justify-between gap-4 px-3 py-2">
                <dt className="shrink-0 text-text-muted">{k}</dt>
                <dd className="min-w-0 break-words text-right text-text">{v}</dd>
              </div>
            ))}
          </dl>
          {i.history.length ? (
            <div>
              <h4 className="mb-2 text-label text-text">History</h4>
              <ol className="grid gap-2 border-l-2 border-border pl-3 text-meta">
                {i.history.map((h, k) => (
                  <li key={k}>
                    <span className="text-text">{h.action}</span>{' '}
                    <span className="text-text-muted">
                      {h.by} · {when(h.at)}
                    </span>
                    {h.note ? (
                      <span className="block break-words text-text-muted">{h.note}</span>
                    ) : null}
                  </li>
                ))}
              </ol>
            </div>
          ) : null}
          {act ? (
            <div className="grid gap-2 rounded-xl border border-border bg-surface-sunken p-3">
              <p className="text-meta text-text">{act.ask}</p>
              <Textarea
                aria-label="Note"
                placeholder="Why? (kept in the history)"
                value={note}
                maxLength={1000}
                onChange={(e) => setNote(e.target.value)}
              />
              <div className="flex justify-end gap-2">
                <Button variant="secondary" disabled={busy} onClick={() => setAct(null)}>
                  Cancel
                </Button>
                <Button
                  variant={act.id === 'confirm' ? 'danger' : 'primary'}
                  disabled={busy}
                  onClick={() => void go()}
                >
                  {act.label}
                </Button>
              </div>
            </div>
          ) : can.length ? (
            <div className="flex flex-wrap justify-end gap-2">
              {can.map((a) => (
                <Button
                  key={a.id}
                  size="sm"
                  variant={
                    a.id === 'confirm' ? 'danger' : a.id === 'release' ? 'primary' : 'secondary'
                  }
                  onClick={() => setAct(a)}
                >
                  {a.label}
                </Button>
              ))}
            </div>
          ) : onChanged && i.level === 'critical' ? (
            <p className="text-meta text-text-muted">Malware can’t be released by anyone.</p>
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ─── rules ──────────────────────────────────────────────────────────────────

const RULES = Object.keys(SECURITY_RULES) as SecurityRule[];
function RuleRows({
  value,
  least,
  disabled,
  onChange,
}: {
  value: (r: SecurityRule) => SecurityAction;
  least?: Record<SecurityRule, SecurityAction>;
  disabled: boolean;
  onChange: (r: SecurityRule, a: SecurityAction) => void;
}) {
  return (
    <ul className="divide-y divide-border">
      {RULES.map((r) => (
        <li key={r} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
          <span className="min-w-0 text-label text-text">{SECURITY_RULES[r].label}</span>
          <select
            aria-label={SECURITY_RULES[r].label}
            className={select}
            disabled={disabled}
            value={value(r)}
            onChange={(e) => onChange(r, e.target.value as SecurityAction)}
          >
            {SECURITY_ACTIONS.map((a, k) =>
              // A link is never held: the reader is asked, or the link goes.
              isLinkRule(r) && a === 'hold' && value(r) !== 'hold' ? null : (
                <option
                  key={a}
                  value={a}
                  disabled={!!least && k < SECURITY_ACTIONS.indexOf(least[r])}
                >
                  {(isLinkRule(r) ? LINK_ACTION_LABELS : SECURITY_ACTION_LABELS)[a]}
                </option>
              ),
            )}
          </select>
        </li>
      ))}
    </ul>
  );
}

const lines = (s: string) => s.split(/[\s,]+/).filter(Boolean);
function ListField({
  label,
  hint,
  value,
  disabled,
  onChange,
}: {
  label: string;
  hint: string;
  value: string[];
  disabled: boolean;
  onChange: (v: string[]) => void;
}) {
  const [text, setText] = React.useState(value.join('\n'));
  const id = React.useId();
  return (
    <div>
      <label htmlFor={id} className="text-label text-text">
        {label}
      </label>
      <p className="mb-1.5 text-meta text-text-muted">{hint}</p>
      <Textarea
        id={id}
        rows={4}
        disabled={disabled}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          onChange(lines(e.target.value));
        }}
      />
    </div>
  );
}
const NumberField = ({
  label,
  value,
  min,
  max,
  disabled,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  disabled: boolean;
  onChange: (n: number) => void;
}) => (
  <label className="grid gap-1 text-meta text-text-muted">
    {label}
    <Input
      type="number"
      min={min}
      max={max}
      disabled={disabled}
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
    />
  </label>
);

export function PlatformSecurityPolicyView() {
  const api = useSecurityCenter('platform');
  const { data, error, load } = useLoad(() => api.policy(), [api]);
  if (!data) return <Wait error={error} />;
  return <PlatformForm key={JSON.stringify(data.policy)} data={data} api={api} reload={load} />;
}

function PlatformForm({
  data,
  api,
  reload,
}: {
  data: PlatformSecurityPolicy;
  api: SecurityCenterApi;
  reload: () => void;
}) {
  const { toast } = useToast();
  const [p, setP] = React.useState(data.policy);
  const [busy, setBusy] = React.useState(false);
  const off = !data.canManage || busy;
  const dirty = JSON.stringify(p) !== JSON.stringify(data.policy);
  const run = async (job: () => Promise<unknown>, done: string) => {
    setBusy(true);
    try {
      await job();
      toast({ title: done, tone: 'success' });
      reload();
    } catch (e) {
      toast({ title: 'Couldn’t save', description: (e as Error).message, tone: 'danger' });
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="grid grid-cols-1 gap-4" data-testid="security-policy">
      <Antivirus s={data.antivirus} api={data.canManage ? api : undefined} />
      <section className={card}>
        <h3 className="text-label text-text">Virus scanner (ClamAV)</h3>
        <p className="mt-1 text-meta text-text-muted">
          Runs on your own server; files never leave it. From its first answer on, no file is
          delivered without its scan.
        </p>
        <div className="mt-3 grid gap-3 sm:grid-cols-[1fr_8rem]">
          <Input
            aria-label="ClamAV address"
            disabled={off}
            value={p.antivirus.host}
            onChange={(e) => setP({ ...p, antivirus: { ...p.antivirus, host: e.target.value } })}
          />
          <Input
            aria-label="ClamAV port"
            type="number"
            disabled={off}
            value={p.antivirus.port}
            onChange={(e) =>
              setP({ ...p, antivirus: { ...p.antivirus, port: Number(e.target.value) } })
            }
          />
        </div>
        <div className="mt-3 flex items-center gap-3">
          <Switch
            checked={data.antivirus.required}
            disabled={off}
            label="Files wait when the scanner is down"
            onChange={(on) => {
              if (
                !on &&
                !window.confirm(
                  'Files would be delivered without a virus scan while the scanner is down. Continue?',
                )
              )
                return;
              void run(() => api.requireAntivirus(on), 'Saved');
            }}
          />
          <span className="text-label text-text">Files wait when the scanner is down</span>
        </div>
      </section>
      <section className={card}>
        <h3 className="text-label text-text">What happens with uncertain files and links</h3>
        <p className="mt-1 text-meta text-text-muted">
          Programs, malware and known dangerous websites are always blocked. Workspaces can be
          stricter than this, never looser.
        </p>
        <RuleRows
          value={(r) => p.rules[r]}
          disabled={off}
          onChange={(r, a) => setP({ ...p, rules: { ...p.rules, [r]: a } })}
        />
      </section>
      <section className={cn(card, 'grid gap-4 md:grid-cols-2')}>
        <ListField
          label="Blocked websites"
          hint="One per line. Their subdomains count too."
          value={p.blockedDomains}
          disabled={off}
          onChange={(v) => setP({ ...p, blockedDomains: v })}
        />
        <ListField
          label="Trusted websites"
          hint="These open without a question. A single dangerous page on them is still removed."
          value={p.trustedDomains}
          disabled={off}
          onChange={(v) => setP({ ...p, trustedDomains: v })}
        />
        <ListField
          label="Known file types"
          hint="Extensions such as sav or psd that are normal for you. They are still scanned."
          value={p.trustedExtensions}
          disabled={off}
          onChange={(v) => setP({ ...p, trustedExtensions: v })}
        />
        <div>
          <p className="text-label text-text">Lists of dangerous websites</p>
          <p className="mb-1.5 text-meta text-text-muted">
            Text files with one address per line, loaded every few hours. Nothing is sent to them.
            Check that their licence allows company use.
          </p>
          <div className="grid gap-2">
            {p.feeds.map((f, k) => {
              const set = (x: Partial<typeof f>) =>
                setP({ ...p, feeds: p.feeds.map((y, j) => (j === k ? { ...y, ...x } : y)) });
              const st = data.feeds.find((s) => s.name === f.name);
              return (
                <div key={k} className="grid gap-1.5 rounded-lg border border-border p-2">
                  <Input
                    aria-label="List name"
                    disabled={off}
                    value={f.name}
                    onChange={(e) => set({ name: e.target.value })}
                  />
                  <Input
                    aria-label="List address"
                    disabled={off}
                    value={f.url}
                    onChange={(e) => set({ url: e.target.value })}
                  />
                  <div className="flex items-center justify-between gap-2 text-meta text-text-muted">
                    <span>
                      {st
                        ? (st.error ?? `${st.entries.toLocaleString()} entries`)
                        : 'Not loaded yet'}
                    </span>
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={off}
                      onClick={() => setP({ ...p, feeds: p.feeds.filter((_, j) => j !== k) })}
                    >
                      Remove
                    </Button>
                  </div>
                </div>
              );
            })}
            <Button
              size="sm"
              variant="secondary"
              disabled={off || p.feeds.length >= 10}
              onClick={() =>
                setP({
                  ...p,
                  feeds: [...p.feeds, { name: 'New list', url: 'https://', enabled: true }],
                })
              }
            >
              Add a list
            </Button>
          </div>
        </div>
      </section>
      <section className={card}>
        <h3 className="mb-3 text-label text-text">Limits</h3>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
          <NumberField
            label="Archives inside archives"
            min={1}
            max={8}
            disabled={off}
            value={p.limits.depth}
            onChange={(n) => setP({ ...p, limits: { ...p.limits, depth: n } })}
          />
          <NumberField
            label="Unpacked size (MB)"
            min={50}
            max={1000}
            disabled={off}
            value={p.limits.unpackedMb}
            onChange={(n) => setP({ ...p, limits: { ...p.limits, unpackedMb: n } })}
          />
          <NumberField
            label="Files in an archive"
            min={100}
            max={50000}
            disabled={off}
            value={p.limits.entries}
            onChange={(n) => setP({ ...p, limits: { ...p.limits, entries: n } })}
          />
          <NumberField
            label="Longest scan (seconds)"
            min={10}
            max={600}
            disabled={off}
            value={p.limits.scanSeconds}
            onChange={(n) => setP({ ...p, limits: { ...p.limits, scanSeconds: n } })}
          />
          <NumberField
            label="A website is new for (days)"
            min={1}
            max={365}
            disabled={off}
            value={p.limits.newDomainDays}
            onChange={(n) => setP({ ...p, limits: { ...p.limits, newDomainDays: n } })}
          />
          <NumberField
            label="Quarantine (days)"
            min={7}
            max={365}
            disabled={off}
            value={p.quarantineDays}
            onChange={(n) => setP({ ...p, quarantineDays: n })}
          />
        </div>
      </section>
      <section className={card}>
        <h3 className="text-label text-text">Outside services</h3>
        <p className="mt-1 text-meta text-text-muted">
          Google Web Risk, VirusTotal and website age are off. Turn them on in Integrations, where
          each one says what it receives. No file and no full address is ever sent. A sandbox that
          runs suspicious files is not connected.
        </p>
      </section>
      {data.canManage && dirty ? (
        <div className="sticky bottom-3 flex justify-end gap-2">
          <Button variant="secondary" disabled={busy} onClick={reload}>
            Undo changes
          </Button>
          <Button
            disabled={busy}
            onClick={() => void run(() => api.savePolicy(p), 'Security rules saved')}
          >
            <Save className="size-4" /> Save rules
          </Button>
        </div>
      ) : null}
    </div>
  );
}

function WorkspaceRules() {
  const api = useSecurityCenter('workspace');
  const { data, error, load } = useLoad(() => api.rules(), [api]);
  if (!data) return <Wait error={error} />;
  return <WorkspaceForm key={JSON.stringify(data.policy)} data={data} api={api} reload={load} />;
}
function WorkspaceForm({
  data,
  api,
  reload,
}: {
  data: WorkspaceSecurityRules;
  api: SecurityCenterApi;
  reload: () => void;
}) {
  const { toast } = useToast();
  const [p, setP] = React.useState(data.policy);
  const stricter = (r: SecurityRule) => {
    const own = p.rules[r];
    const least = data.platformRules[r];
    return own && SECURITY_ACTIONS.indexOf(own) > SECURITY_ACTIONS.indexOf(least) ? own : least;
  };
  return (
    <div className="grid grid-cols-1 gap-4" data-testid="security-rules">
      <section className={card}>
        <h3 className="text-label text-text">Stricter rules for this workspace</h3>
        <p className="mt-1 text-meta text-text-muted">
          SampConnect sets the minimum. You can be stricter; the checks can’t be switched off.
        </p>
        <RuleRows
          value={stricter}
          least={data.platformRules}
          disabled={!data.canManage}
          onChange={(r, a) => setP({ ...p, rules: { ...p.rules, [r]: a } })}
        />
      </section>
      <section className={card}>
        <ListField
          label="Blocked websites"
          hint="Links to these can’t be sent here. One per line."
          value={p.blockedDomains}
          disabled={!data.canManage}
          onChange={(v) => setP({ ...p, blockedDomains: v })}
        />
      </section>
      {data.canManage ? (
        <Button
          className="justify-self-end"
          disabled={JSON.stringify(p) === JSON.stringify(data.policy)}
          onClick={() =>
            void api.saveRules(p).then(
              () => (toast({ title: 'Security rules saved', tone: 'success' }), reload()),
              (e: Error) =>
                toast({ title: 'Couldn’t save', description: e.message, tone: 'danger' }),
            )
          }
        >
          <Save className="size-4" /> Save rules
        </Button>
      ) : null}
    </div>
  );
}

// ─── Settings → Threat protection ───────────────────────────────────────────

function MyIncidents() {
  const api = useSecurityCenter('workspace');
  const { data, error } = useLoad(() => api.mine(), [api]);
  const [open, setOpen] = React.useState<ThreatIncident | null>(null);
  if (!data) return <Wait error={error} />;
  return (
    <div className="grid grid-cols-1 gap-4" data-testid="security-mine">
      <section className={cn(card, 'flex items-start gap-3')}>
        <Check className="mt-0.5 size-5 shrink-0 text-success" aria-hidden />
        <p className="text-meta text-text-muted">
          Files and links are checked before anyone gets them, in chats, posts, meetings and
          everywhere else. What was held or blocked for you is listed here.
        </p>
      </section>
      {data.items.length ? (
        <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-surface">
          {data.items.map((i) => (
            <li key={i.incidentId}>
              <IncidentRow i={{ ...i, workspace: null, person: null }} onClick={() => setOpen(i)} />
            </li>
          ))}
        </ul>
      ) : (
        <StateView
          state="empty"
          title="Nothing was stopped"
          description="None of your files or links was held or blocked."
        />
      )}
      {open ? <IncidentDialog api={api} incident={open} onClose={() => setOpen(null)} /> : null}
    </div>
  );
}

export function ThreatProtectionPanel() {
  const api = useSecurityCenter('workspace');
  // The server knows who looks after security here; everyone else sees their own files and links.
  const rules = useLoad(() => api.rules(), [api]);
  const [tab, setTab] = React.useState('overview');
  const [start, setStart] = React.useState<SecurityIncidentQuery>({});
  if (!rules.data) return rules.error ? <MyIncidents /> : <Wait error={null} />;
  const tabs: [string, string][] = [
    ['overview', 'Overview'],
    ['incidents', 'Incidents'],
    ['rules', 'Rules'],
    ['mine', 'My files and links'],
  ];
  return (
    <div className="grid grid-cols-1 gap-4">
      <div
        role="tablist"
        className="flex w-fit max-w-full gap-1 overflow-x-auto rounded-lg border border-border bg-surface p-1"
      >
        {tabs.map(([id, label]) => (
          <button
            key={id}
            role="tab"
            aria-selected={tab === id}
            onClick={() => {
              setStart({});
              setTab(id);
            }}
            className={cn(
              'h-8 shrink-0 rounded-md px-3 text-label',
              tab === id
                ? 'bg-surface-raised text-text shadow-sm'
                : 'text-text-muted hover:text-text',
            )}
          >
            {label}
          </button>
        ))}
      </div>
      {tab === 'overview' ? (
        <SecurityOverviewView
          where="workspace"
          onOpen={(q) => {
            setStart(q);
            setTab('incidents');
          }}
        />
      ) : tab === 'incidents' ? (
        <SecurityIncidentsView where="workspace" start={start} />
      ) : tab === 'rules' ? (
        <WorkspaceRules />
      ) : (
        <MyIncidents />
      )}
    </div>
  );
}
