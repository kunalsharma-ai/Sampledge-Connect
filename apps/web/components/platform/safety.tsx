'use client';
import * as React from 'react';
import {
  AlertTriangle,
  Ban,
  BookOpen,
  Check,
  Download,
  Eye,
  FlaskConical,
  Pencil,
  Languages,
  Plus,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  SAFETY_ACCOUNT_STATUS_LABELS,
  SAFETY_CATEGORIES,
  SAFETY_CATEGORY_INFO,
  SAFETY_CONTEXT_LABELS,
  SAFETY_LANGUAGES,
  SAFETY_LANGUAGE_LABELS,
  SAFETY_SEVERITY_LABELS,
  SAFETY_SURFACES,
  SAFETY_SURFACE_LABELS,
  platformCan,
  type PlatformMe,
  type SafetyAccountDetail,
  type SafetyAccountPage,
  type SafetyAccountStatus,
  type SafetyAllowEntry,
  type SafetyAppealRow,
  type SafetyAuditPage,
  type SafetyCaseDetail,
  type SafetyCasePage,
  type SafetyCategory,
  type SafetyLanguage,
  type SafetyCheckResult,
  type SafetyOverview,
  type SafetyPerson,
  type SafetyPolicyVersion,
  type SafetyRule,
  type SafetySettings,
  type SafetySettingsView,
  type SafetySeverity,
  type SafetyTermPage,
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
import { errorText, usePlatformChange } from './api';
import { EnforcementSections } from './safety-enforcement';

/**
 * Console → Trust & Safety Management (docs/safety.md). A native, rule-based engine: dictionaries,
 * combination rules and context rules kept in the database and edited here. No AI and no
 * outside moderation service; every check runs on SampConnect's own server.
 */

export type Tone = 'neutral' | 'accent' | 'success' | 'warning' | 'danger';
export const when = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : '—';
export const SEV_TONE: Record<number, Tone> = {
  1: 'neutral',
  2: 'accent',
  3: 'warning',
  4: 'danger',
  5: 'danger',
};
export const STATUS_TONE: Record<SafetyAccountStatus, Tone> = {
  active: 'success',
  warned: 'warning',
  restricted: 'warning',
  suspended: 'danger',
  banned: 'danger',
  under_review: 'accent',
  appeal_pending: 'accent',
  reactivated: 'success',
};
const PRIORITY_TONE: Record<string, Tone> = {
  low: 'neutral',
  normal: 'accent',
  high: 'warning',
  urgent: 'danger',
};
export const cat = (c: SafetyCategory | null | undefined) =>
  c ? SAFETY_CATEGORY_INFO[c].label : '—';
export const selectCls =
  'h-9 rounded-md border border-border bg-surface px-2 text-label text-text focus:outline-none focus:ring-2 focus:ring-accent/40';

export function useLoad<T>(fn: () => Promise<T>, deps: unknown[]) {
  const [data, setData] = React.useState<T | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const load = React.useCallback(() => {
    fn().then(
      (d) => (setData(d), setError(null)),
      (e) => setError(errorText(e)),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  React.useEffect(load, [load]);
  usePlatformChange(['safety'], () => load());
  return { data, error, reload: load };
}

export function Loading({ error }: { error: string | null }) {
  return error ? (
    <StateView state="error" description={error} />
  ) : (
    <StateView state="loading" title="Loading" />
  );
}

export function Stat({
  label,
  value,
  tone,
  hint,
}: {
  label: string;
  value: React.ReactNode;
  tone?: Tone;
  hint?: string;
}) {
  return (
    <div className="rounded-xl border border-border bg-surface p-4">
      <p className="text-meta text-text-muted">{label}</p>
      <p
        className={cn(
          'mt-1 text-2xl font-semibold text-text',
          tone === 'danger' && 'text-danger',
          tone === 'warning' && 'text-warning',
          tone === 'success' && 'text-success',
        )}
      >
        {value}
      </p>
      {hint ? <p className="mt-1 text-meta text-text-subtle">{hint}</p> : null}
    </div>
  );
}

export function PersonLine({ p }: { p: SafetyPerson | null }) {
  if (!p) return <span className="text-text-subtle">—</span>;
  return (
    <span className="min-w-0">
      <span className="text-label text-text">{p.name}</span>{' '}
      <span className="text-meta text-text-muted">
        {p.email} · {p.workspace}
      </span>
    </span>
  );
}

// ─── Cases ──────────────────────────────────────────────────────────────────

export function SafetyCasesTab({ me, online }: { me: PlatformMe; online: boolean }) {
  const api = useSafetyApi();
  const [status, setStatus] = React.useState('open');
  const [category, setCategory] = React.useState('');
  const [q, setQ] = React.useState('');
  const [open, setOpen] = React.useState<string | null>(null);
  const { data, error } = useLoad<SafetyCasePage>(
    () => api.cases({ status, category: category || undefined, q: q || undefined }),
    [api, status, category, q],
  );
  return (
    <div className="grid gap-4" data-testid="safety-cases">
      <div className="flex flex-wrap items-center gap-2">
        <select
          className={selectCls}
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          aria-label="Status"
        >
          {['open', 'in_review', 'escalated', 'actioned', 'dismissed', 'all'].map((s) => (
            <option key={s} value={s}>
              {s === 'all'
                ? 'All cases'
                : s.replace('_', ' ').replace(/^./, (c) => c.toUpperCase())}
            </option>
          ))}
        </select>
        <select
          className={selectCls}
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          aria-label="Category"
        >
          <option value="">All categories</option>
          {SAFETY_CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {cat(c)}
            </option>
          ))}
        </select>
        <div className="relative">
          <Search className="absolute left-2.5 top-2.5 size-4 text-text-subtle" />
          <Input
            className="h-9 w-64 pl-8"
            placeholder="Case number or person"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>
      </div>
      {!data ? (
        <Loading error={error} />
      ) : !data.items.length ? (
        <StateView
          state="empty"
          title="No cases here"
          description="Blocked content that needs a person, and every report, lands here."
        />
      ) : (
        <div className="overflow-hidden rounded-xl border border-border">
          {data.items.map((c) => (
            <button
              key={c.caseId}
              onClick={() => setOpen(c.caseId)}
              className="flex w-full flex-wrap items-center gap-3 border-b border-border bg-surface p-3 text-left last:border-0 hover:bg-surface-raised"
              data-testid="safety-case-row"
            >
              <span className="font-mono text-meta text-text">{c.caseNo}</span>
              <Badge tone={PRIORITY_TONE[c.priority]}>{c.priority}</Badge>
              <Badge tone={SEV_TONE[c.severity]}>{cat(c.category)}</Badge>
              <span className="text-meta text-text-muted">
                {c.source === 'report'
                  ? `${c.reports} report${c.reports === 1 ? '' : 's'}`
                  : c.source.replace('_', ' ')}
                {c.surface ? ` · ${SAFETY_SURFACE_LABELS[c.surface]}` : ''}
              </span>
              <span className="ml-auto min-w-0 truncate">
                <PersonLine p={c.subject} />
              </span>
              <span className="text-meta text-text-subtle">{when(c.createdAt)}</span>
            </button>
          ))}
        </div>
      )}
      {open ? <CaseDialog id={open} me={me} online={online} onClose={() => setOpen(null)} /> : null}
    </div>
  );
}

function CaseDialog({
  id,
  me,
  online,
  onClose,
}: {
  id: string;
  me: PlatformMe;
  online: boolean;
  onClose: () => void;
}) {
  const api = useSafetyApi();
  const { toast } = useToast();
  const { data: c, error, reload } = useLoad<SafetyCaseDetail>(() => api.case(id), [api, id]);
  const [note, setNote] = React.useState('');
  const [hours, setHours] = React.useState(24);
  const [evidence, setEvidence] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const canBan = platformCan(me.role, 'safety.ban');
  // Someone asking for help is never punished: only follow-up actions (docs/safety.md).
  const support = c?.source === 'support';
  const act = async (action: string) => {
    setBusy(true);
    try {
      await api.actOnCase(
        id,
        action,
        note,
        ['restrict_publishing', 'restrict_messaging', 'suspend'].includes(action)
          ? hours
          : undefined,
      );
      toast({ title: 'Done', tone: 'success' });
      setNote('');
      reload();
    } catch (e) {
      toast({ title: errorText(e), tone: 'danger' });
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent title={c ? `Case ${c.caseNo}` : 'Case'} className="max-w-2xl">
        {!c ? (
          <Loading error={error} />
        ) : (
          <div className="grid max-h-[70vh] gap-4 overflow-y-auto pr-1" data-testid="safety-case">
            <div className="flex flex-wrap gap-2">
              <Badge tone={PRIORITY_TONE[c.priority]}>{c.priority}</Badge>
              <Badge tone={SEV_TONE[c.severity]}>
                {cat(c.category)} · {SAFETY_SEVERITY_LABELS[c.severity]}
              </Badge>
              <Badge>{c.status.replace('_', ' ')}</Badge>
              {c.legalHold ? <Badge tone="warning">Legal hold</Badge> : null}
            </div>
            <div className="grid gap-1 text-meta">
              <p>
                <span className="text-text-muted">Person: </span>
                <PersonLine p={c.subject} />
                {c.subjectStanding ? (
                  <Badge className="ml-2" tone={STATUS_TONE[c.subjectStanding.status]}>
                    {SAFETY_ACCOUNT_STATUS_LABELS[c.subjectStanding.status]}
                  </Badge>
                ) : null}
              </p>
              {c.reporter ? (
                <p>
                  <span className="text-text-muted">Reported by: </span>
                  <PersonLine p={c.reporter} />
                </p>
              ) : null}
              {c.surface ? (
                <p className="text-text-muted">Where: {SAFETY_SURFACE_LABELS[c.surface]}</p>
              ) : null}
              {c.details ? <p className="text-text">“{c.details}”</p> : null}
            </div>
            {c.matches.length ? (
              <div className="rounded-lg border border-border p-3">
                <p className="mb-1 text-label text-text">What matched</p>
                {c.matches.map((m, i) => (
                  <p key={i} className="text-meta text-text-muted">
                    <span className="text-text">{m.label}</span> · {cat(m.category)} · {m.language}{' '}
                    · {m.via.join(', ')}
                    {m.excused ? ` · excused (${SAFETY_CONTEXT_LABELS[m.excused]})` : ''}
                  </p>
                ))}
              </div>
            ) : null}
            {c.files.length ? (
              <p className="text-meta text-text-muted">
                Files: {c.files.map((f) => `${f.name} (${f.type})`).join(', ')}
              </p>
            ) : null}
            <div className="rounded-lg border border-border p-3">
              <div className="flex items-center gap-2">
                <p className="flex-1 text-label text-text">Preserved evidence</p>
                {c.evidenceKept && !evidence ? (
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() =>
                      api.evidence(id).then(
                        (r) => setEvidence(r.text),
                        (e) => toast({ title: errorText(e), tone: 'danger' }),
                      )
                    }
                  >
                    <Eye className="size-4" /> Reveal (logged)
                  </Button>
                ) : null}
              </div>
              <p className="text-meta text-text-muted">
                {c.evidenceKept
                  ? 'Encrypted. Revealing it is recorded in the audit log.'
                  : 'No text kept (removed after the retention period or never needed).'}
                {c.evidenceHash ? ` SHA-256 ${c.evidenceHash.slice(0, 16)}…` : ''}
              </p>
              {evidence !== null ? (
                <pre className="mt-2 whitespace-pre-wrap rounded bg-surface-raised p-2 text-meta text-text">
                  {evidence}
                </pre>
              ) : null}
            </div>
            <div className="grid gap-2">
              <Textarea
                placeholder="Review note (required for a ban)"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                rows={2}
              />
              <div className="flex flex-wrap items-center gap-2">
                <label className="text-meta text-text-muted">
                  Hours{' '}
                  <Input
                    type="number"
                    min={1}
                    max={8760}
                    className="inline-block h-8 w-20"
                    value={hours}
                    onChange={(e) => setHours(Number(e.target.value) || 24)}
                  />
                </label>
                {c.source === 'held' && ['open', 'in_review', 'escalated'].includes(c.status) ? (
                  <Button
                    size="sm"
                    disabled={!online || busy}
                    onClick={() => act('approve_content')}
                  >
                    <Check className="size-4" /> Allow it
                  </Button>
                ) : null}
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={!online || busy}
                  onClick={() => act('dismiss')}
                >
                  {c.source === 'held' ? 'Keep it blocked' : 'Dismiss'}
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={!online || busy || !c.subject || support}
                  onClick={() => act('warn')}
                >
                  Warn
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={!online || busy || !c.subject || support}
                  onClick={() => act('restrict_messaging')}
                >
                  Restrict
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={!online || busy || !c.subject || support}
                  onClick={() => act('suspend')}
                >
                  Suspend
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={!online || busy || c.target.type !== 'message'}
                  onClick={() => act('remove_content')}
                >
                  Remove message
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={!online || busy}
                  onClick={() => act('legal_hold')}
                >
                  Legal hold
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={!online || busy}
                  onClick={() => act('escalate')}
                >
                  Escalate
                </Button>
                {canBan && !support ? (
                  <Button
                    size="sm"
                    variant="danger"
                    disabled={!online || busy || !c.subject || note.trim().length < 3}
                    onClick={() => act('ban')}
                  >
                    <Ban className="size-4" /> Permanent ban
                  </Button>
                ) : null}
              </div>
              <p className="text-meta text-text-subtle">
                A permanent ban signs the person out on every device and blocks sign-in. Only a
                Console Admin with the ban permission can ban or reactivate; workspace admins can’t
                undo it.
              </p>
            </div>
            <div>
              <p className="mb-1 text-label text-text">History</p>
              {c.history.map((h, i) => (
                <p key={i} className="text-meta text-text-muted">
                  {when(h.at)} · {h.by} · {h.action}
                  {h.note ? ` · ${h.note}` : ''}
                </p>
              ))}
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

// ─── Accounts ───────────────────────────────────────────────────────────────

export function AccountDialog({
  who,
  me,
  online,
  onClose,
}: {
  who: { tenantId: string; userId: string };
  me: PlatformMe;
  online: boolean;
  onClose: () => void;
}) {
  const api = useSafetyApi();
  const { toast } = useToast();
  const {
    data: a,
    error,
    reload,
  } = useLoad<SafetyAccountDetail>(
    () => api.account(who.tenantId, who.userId),
    [api, who.tenantId, who.userId],
  );
  const [note, setNote] = React.useState('');
  const [hours, setHours] = React.useState(48);
  const [clear, setClear] = React.useState(false);
  const canBan = platformCan(me.role, 'safety.ban');
  const act = (action: string) =>
    api
      .actOnAccount(
        who.tenantId,
        who.userId,
        action,
        note,
        ['restrict_publishing', 'restrict_messaging', 'suspend'].includes(action)
          ? hours
          : undefined,
        clear,
      )
      .then(() => (toast({ title: 'Done', tone: 'success' }), setNote(''), reload()))
      .catch((e) => toast({ title: errorText(e), tone: 'danger' }));
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent title={a ? a.person.name : 'Account'} className="max-w-2xl">
        {!a ? (
          <Loading error={error} />
        ) : (
          <div
            className="grid max-h-[70vh] gap-4 overflow-y-auto pr-1"
            data-testid="safety-account"
          >
            <div className="flex flex-wrap items-center gap-2">
              <PersonLine p={a.person} />
              <Badge tone={STATUS_TONE[a.person.status]}>
                {SAFETY_ACCOUNT_STATUS_LABELS[a.person.status]}
              </Badge>
              <Badge>
                {a.points} counted · {a.suspensions} suspension{a.suspensions === 1 ? '' : 's'}
              </Badge>
            </div>
            {a.lock ? (
              <div className="rounded-lg border border-danger/40 bg-danger/10 p-3 text-meta text-text">
                <p className="text-label">
                  Locked since {when(a.lock.at)} for {cat(a.lock.category)}
                  {a.lock.caseNo ? ` · ${a.lock.caseNo}` : ''}
                </p>
                <p className="text-text-muted">
                  {a.lock.until
                    ? Date.parse(a.lock.until) <= Date.now()
                      ? `The time ended ${when(a.lock.until)}. It stays locked until you give it back.`
                      : `Until ${when(a.lock.until)}${a.lock.needsApproval ? ', then it waits for your approval' : ''}.`
                    : 'No end date: a Console Admin decides.'}{' '}
                  By {a.lock.by}.
                </p>
              </div>
            ) : null}
            {a.restrictions.length ? (
              <p className="text-meta text-warning">
                {a.restrictions
                  .map((r) => `${r.kind}${r.until ? ` until ${when(r.until)}` : ''}`)
                  .join(' · ')}
              </p>
            ) : null}
            <div className="grid gap-2">
              <Textarea
                placeholder="Review note (needed to suspend, ban or give the account back)"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                rows={2}
              />
              <div className="flex flex-wrap items-center gap-2">
                <label className="text-meta text-text-muted">
                  Hours{' '}
                  <Input
                    type="number"
                    min={1}
                    max={8760}
                    className="inline-block h-8 w-20"
                    value={hours}
                    onChange={(e) => setHours(Number(e.target.value) || 48)}
                  />
                </label>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={!online}
                  onClick={() => act('warn')}
                >
                  Warn
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={!online}
                  onClick={() => act('restrict_publishing')}
                >
                  Stop publishing
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={!online}
                  onClick={() => act('restrict_messaging')}
                >
                  Stop messaging
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={!online || note.trim().length < 3}
                  onClick={() => act('suspend')}
                >
                  {a.lock ? 'Extend by these hours' : 'Suspend'}
                </Button>
                {canBan && a.person.status !== 'banned' ? (
                  <Button
                    size="sm"
                    disabled={!online || note.trim().length < 3}
                    onClick={() => act('lift')}
                  >
                    <RotateCcw className="size-4" /> {a.lock ? 'Reinstate account' : 'Lift limits'}
                  </Button>
                ) : null}
                {canBan && a.person.status !== 'banned' ? (
                  <Button
                    size="sm"
                    variant="danger"
                    disabled={!online || note.trim().length < 3}
                    onClick={() => act('ban')}
                  >
                    <Ban className="size-4" /> Permanent ban
                  </Button>
                ) : null}
                {canBan && a.person.status === 'banned' ? (
                  <Button
                    size="sm"
                    disabled={!online || note.trim().length < 3}
                    onClick={() => act('reactivate')}
                  >
                    Reactivate
                  </Button>
                ) : null}
              </div>
              {canBan ? (
                <label className="flex items-center gap-2 text-meta text-text">
                  <Switch size="sm" checked={clear} onChange={setClear} label="It was a mistake" />
                  When giving it back: it was a mistake, so clear the violations too
                </label>
              ) : (
                <p className="text-meta text-text-subtle">
                  Only a Console Admin with the ban permission can reinstate an account.
                </p>
              )}
            </div>
            <div>
              <p className="mb-1 text-label text-text">Enforcement history</p>
              {a.history.length ? (
                a.history.map((h, i) => (
                  <p key={i} className="text-meta text-text-muted">
                    {when(h.at)} · {h.by} · {h.action.replace('safety.', '')}
                    {h.prevStatus || h.newStatus
                      ? ` · ${h.prevStatus || '—'} → ${h.newStatus || '—'}`
                      : ''}
                    {h.note ? ` · ${h.note}` : ''}
                    {h.caseNo ? ` · ${h.caseNo}` : ''}
                  </p>
                ))
              ) : (
                <p className="text-meta text-text-muted">Nothing yet.</p>
              )}
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

// ─── Dictionaries ───────────────────────────────────────────────────────────

const EMPTY_TERM = {
  term: '',
  language: 'en' as SafetyLanguage,
  category: 'profanity' as SafetyCategory,
  severity: 2 as SafetySeverity,
  contextSensitive: false,
  targeted: false,
  exact: false,
  support: false,
  ambiguous: false,
  variants: [] as string[],
  enabled: true,
  note: '',
};

export function SafetyDictionaryTab({ me, online }: { me: PlatformMe; online: boolean }) {
  const api = useSafetyApi();
  const { toast } = useToast();
  const canEdit = online && platformCan(me.role, 'safety.manage');
  const [language, setLanguage] = React.useState('');
  const [category, setCategory] = React.useState('');
  const [q, setQ] = React.useState('');
  const [page, setPage] = React.useState(1);
  const [adding, setAdding] = React.useState<(typeof EMPTY_TERM & { id?: string }) | null>(null);
  const [severity, setSeverity] = React.useState('');
  const [importing, setImporting] = React.useState(false);
  const { data, error, reload } = useLoad<SafetyTermPage>(
    () =>
      api.terms({
        language: language || undefined,
        category: category || undefined,
        severity: severity || undefined,
        q: q || undefined,
        page,
        pageSize: 50,
      }),
    [api, language, category, severity, q, page],
  );
  const download = async (format: 'csv' | 'json') => {
    try {
      const blob = await api.exportTerms(format);
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `sampconnect-safety-terms.${format}`;
      a.click();
      URL.revokeObjectURL(a.href);
    } catch (e) {
      toast({ title: errorText(e), tone: 'danger' });
    }
  };
  const save = async () => {
    if (!adding) return;
    try {
      const { id, ...term } = adding;
      await (id ? api.editTerm(id, term) : api.addTerm(term));
      toast({
        title: `${id ? 'Saved' : 'Added'} “${adding.term}”`,
        description: 'Live everywhere within seconds.',
        tone: 'success',
      });
      setAdding(null);
      reload();
    } catch (e) {
      toast({ title: errorText(e), tone: 'danger' });
    }
  };
  const toggle = (id: string, enabled: boolean) =>
    api
      .editTerm(id, { enabled })
      .then(reload, (e) => toast({ title: errorText(e), tone: 'danger' }));
  const remove = (id: string) =>
    api.deleteTerm(id).then(reload, (e) => toast({ title: errorText(e), tone: 'danger' }));
  return (
    <div className="grid gap-4" data-testid="safety-dictionary">
      <div className="flex flex-wrap items-start gap-3 rounded-xl border border-border bg-surface p-4 text-meta text-text-muted">
        <Languages className="mt-0.5 size-5 text-accent" />
        <div className="min-w-0 flex-1">
          <p className="text-label text-text">
            {data ? `${data.total.toLocaleString()} words and phrases` : 'Dictionaries'} in{' '}
            {data ? Object.keys(data.byLanguage).length : '…'} languages
          </p>
          Spellings with numbers, symbols, spaces, repeated letters, accents, look-alike letters
          (Cyrillic, Greek, full-width) and words split over several messages are matched
          automatically. The starter lists are a base for review by native speakers: add, switch off
          or remove words here.
        </div>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="secondary" onClick={() => download('csv')}>
            <Download className="size-4" /> CSV
          </Button>
          <Button size="sm" variant="secondary" onClick={() => download('json')}>
            <Download className="size-4" /> JSON
          </Button>
          {canEdit ? (
            <>
              <Button size="sm" variant="secondary" onClick={() => setImporting(true)}>
                <Upload className="size-4" /> Import
              </Button>
              <Button
                size="sm"
                onClick={() =>
                  setAdding({
                    ...EMPTY_TERM,
                    language: (language || 'en') as SafetyLanguage,
                    category: (category || 'profanity') as SafetyCategory,
                  })
                }
              >
                <Plus className="size-4" /> Add word
              </Button>
            </>
          ) : null}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <select
          className={selectCls}
          value={language}
          onChange={(e) => (setLanguage(e.target.value), setPage(1))}
          aria-label="Language"
        >
          <option value="">All languages</option>
          {SAFETY_LANGUAGES.map((l) => (
            <option key={l} value={l}>
              {SAFETY_LANGUAGE_LABELS[l]}
              {data?.byLanguage[l] ? ` (${data.byLanguage[l]})` : ''}
            </option>
          ))}
        </select>
        <select
          className={selectCls}
          value={category}
          onChange={(e) => (setCategory(e.target.value), setPage(1))}
          aria-label="Category"
        >
          <option value="">All categories</option>
          {SAFETY_CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {cat(c)}
              {data?.byCategory[c] ? ` (${data.byCategory[c]})` : ''}
            </option>
          ))}
        </select>
        <Input
          className="h-9 w-56"
          placeholder="Search words"
          value={q}
          onChange={(e) => (setQ(e.target.value), setPage(1))}
        />
        <select
          className={selectCls}
          value={severity}
          onChange={(e) => (setSeverity(e.target.value), setPage(1))}
          aria-label="Severity"
        >
          <option value="">All severities</option>
          {[1, 2, 3, 4, 5].map((v) => (
            <option key={v} value={v}>
              {SAFETY_SEVERITY_LABELS[v as SafetySeverity]}
            </option>
          ))}
        </select>
      </div>
      {!data ? (
        <Loading error={error} />
      ) : (
        <>
          <div className="overflow-x-auto rounded-xl border border-border [&>div]:min-w-[720px]">
            <div className="grid grid-cols-[1.4fr_0.8fr_1.4fr_0.8fr_1fr_112px] gap-2 border-b border-border bg-surface-raised px-3 py-2 text-meta text-text-muted">
              <span>Word or phrase</span>
              <span>Language</span>
              <span>Category</span>
              <span>Severity</span>
              <span>Handling</span>
              <span />
            </div>
            {data.items.map((t) => (
              <div
                key={t.id}
                className={cn(
                  'grid grid-cols-[1.4fr_0.8fr_1.4fr_0.8fr_1fr_112px] items-center gap-2 border-b border-border bg-surface px-3 py-2 text-meta last:border-0',
                  !t.enabled && 'opacity-50',
                )}
              >
                <span className="truncate text-label text-text" title={t.term}>
                  <span className="blur-[3px] transition hover:blur-0">{t.term}</span>
                </span>
                <span className="text-text-muted">
                  {SAFETY_LANGUAGE_LABELS[t.language as keyof typeof SAFETY_LANGUAGE_LABELS] ??
                    t.language}
                </span>
                <span className="truncate text-text-muted">{cat(t.category)}</span>
                <Badge tone={SEV_TONE[t.severity]} className="w-fit">
                  {SAFETY_SEVERITY_LABELS[t.severity]}
                </Badge>
                <span className="truncate text-text-subtle">
                  {[
                    t.exact && 'whole word',
                    t.contextSensitive && 'context',
                    t.targeted && 'aimed at someone',
                    t.support && 'help',
                    t.ambiguous && 'double meaning',
                    t.source !== 'seed' && t.source,
                  ]
                    .filter(Boolean)
                    .join(' · ') || '—'}
                </span>
                <span className="flex items-center gap-1">
                  {canEdit ? (
                    <>
                      <Switch
                        checked={t.enabled}
                        onChange={(v) => toggle(t.id, v)}
                        label={`Use “${t.term}”`}
                        size="sm"
                      />
                      <Button
                        size="icon-sm"
                        variant="ghost"
                        aria-label="Edit"
                        onClick={() =>
                          setAdding({
                            id: t.id,
                            term: t.term,
                            language: t.language,
                            category: t.category,
                            severity: t.severity,
                            contextSensitive: t.contextSensitive,
                            targeted: t.targeted,
                            exact: t.exact,
                            support: t.support,
                            ambiguous: t.ambiguous,
                            variants: t.variants,
                            enabled: t.enabled,
                            note: t.note,
                          })
                        }
                      >
                        <Pencil className="size-4" />
                      </Button>
                      <Button
                        size="icon-sm"
                        variant="ghost"
                        aria-label="Remove"
                        onClick={() => remove(t.id)}
                      >
                        <Trash2 className="size-4" />
                      </Button>
                    </>
                  ) : null}
                </span>
              </div>
            ))}
          </div>
          <div className="flex items-center justify-between text-meta text-text-muted">
            <span>
              Page {data.page} of {Math.max(1, Math.ceil(data.total / data.pageSize))} · hover a
              word to see it
            </span>
            <span className="flex gap-2">
              <Button
                size="sm"
                variant="secondary"
                disabled={page <= 1}
                onClick={() => setPage(page - 1)}
              >
                Previous
              </Button>
              <Button
                size="sm"
                variant="secondary"
                disabled={page * data.pageSize >= data.total}
                onClick={() => setPage(page + 1)}
              >
                Next
              </Button>
            </span>
          </div>
        </>
      )}
      {adding ? (
        <Dialog open onOpenChange={(o) => !o && setAdding(null)}>
          <DialogContent title={adding.id ? 'Edit word or phrase' : 'Add a word or phrase'}>
            <div className="grid gap-3">
              <Input
                autoFocus
                placeholder="Word or phrase"
                value={adding.term}
                onChange={(e) => setAdding({ ...adding, term: e.target.value })}
              />
              <div className="grid grid-cols-3 gap-2">
                <select
                  className={selectCls}
                  value={adding.language}
                  onChange={(e) =>
                    setAdding({ ...adding, language: e.target.value as SafetyLanguage })
                  }
                  aria-label="Language"
                >
                  {SAFETY_LANGUAGES.map((l) => (
                    <option key={l} value={l}>
                      {SAFETY_LANGUAGE_LABELS[l]}
                    </option>
                  ))}
                </select>
                <select
                  className={selectCls}
                  value={adding.category}
                  onChange={(e) =>
                    setAdding({ ...adding, category: e.target.value as SafetyCategory })
                  }
                  aria-label="Category"
                >
                  {SAFETY_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {cat(c)}
                    </option>
                  ))}
                </select>
                <select
                  className={selectCls}
                  value={adding.severity}
                  onChange={(e) =>
                    setAdding({ ...adding, severity: Number(e.target.value) as SafetySeverity })
                  }
                  aria-label="Severity"
                >
                  {[1, 2, 3, 4, 5].map((s) => (
                    <option key={s} value={s}>
                      {SAFETY_SEVERITY_LABELS[s as SafetySeverity]}
                    </option>
                  ))}
                </select>
              </div>
              {(
                [
                  ['exact', 'Whole word only (not inside longer words)'],
                  ['contextSensitive', 'Allowed in news, medical, academic or reporting context'],
                  ['targeted', 'Only when aimed at someone (“you …”, @mention)'],
                  ['ambiguous', 'Also an everyday word: hold for a person when it isn’t clear'],
                  ['support', 'Someone asking for help: show support, never punish'],
                ] as const
              ).map(([k, label]) => (
                <label key={k} className="flex items-center gap-2 text-meta text-text">
                  <Switch
                    checked={adding[k]}
                    onChange={(v) => setAdding({ ...adding, [k]: v })}
                    label={label}
                    size="sm"
                  />
                  {label}
                </label>
              ))}
              <Input
                placeholder="Other spellings, comma separated (optional)"
                value={adding.variants.join(', ')}
                onChange={(e) =>
                  setAdding({
                    ...adding,
                    variants: e.target.value
                      .split(',')
                      .map((v) => v.trim())
                      .filter(Boolean),
                  })
                }
              />
              <Button disabled={!adding.term.trim()} onClick={save}>
                {adding.id ? 'Save' : 'Add to library'}
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      ) : null}
      {importing ? <ImportDialog onClose={() => setImporting(false)} onDone={reload} /> : null}
    </div>
  );
}

function ImportDialog({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const api = useSafetyApi();
  const { toast } = useToast();
  const [data, setData] = React.useState('');
  const [mode, setMode] = React.useState<'merge' | 'skip_existing'>('merge');
  const [result, setResult] = React.useState<Awaited<ReturnType<typeof api.importTerms>> | null>(
    null,
  );
  const run = async () => {
    const format = data.trim().startsWith('[') ? 'json' : 'csv';
    try {
      const r = await api.importTerms(format, data, mode);
      setResult(r);
      onDone();
    } catch (e) {
      toast({ title: errorText(e), tone: 'danger' });
    }
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title="Import words"
        description="CSV with a header row (term,language,category,severity,exact,contextSensitive,targeted,support,variants,enabled,note) or a JSON array."
      >
        <div className="grid gap-3">
          <input
            type="file"
            accept=".csv,.json,text/csv,application/json"
            onChange={(e) => e.target.files?.[0]?.text().then(setData)}
            className="text-meta"
          />
          <Textarea
            rows={6}
            placeholder="…or paste here"
            value={data}
            onChange={(e) => setData(e.target.value)}
          />
          <select
            className={selectCls}
            value={mode}
            onChange={(e) => setMode(e.target.value as typeof mode)}
            aria-label="Existing words"
          >
            <option value="merge">Update words already in the dictionary</option>
            <option value="skip_existing">Keep words already in the dictionary</option>
          </select>
          {result ? (
            <p className="text-meta text-text">
              Added {result.added}, updated {result.updated}, skipped {result.skipped}
              {result.errors.length
                ? `, ${result.errors.length} lines with problems (first: line ${result.errors[0]!.line}: ${result.errors[0]!.message})`
                : ''}
              .
            </p>
          ) : null}
          <Button disabled={!data.trim()} onClick={run}>
            Import
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ─── Rules, always-allowed and the tester ───────────────────────────────────

export function SafetyRulesTab({ me, online }: { me: PlatformMe; online: boolean }) {
  const api = useSafetyApi();
  const { toast } = useToast();
  const canEdit = online && platformCan(me.role, 'safety.manage');
  const rules = useLoad<SafetyRule[]>(() => api.rules(), [api]);
  const allow = useLoad<SafetyAllowEntry[]>(() => api.allow(), [api]);
  const [phrase, setPhrase] = React.useState('');
  const fail = (e: unknown) => toast({ title: errorText(e), tone: 'danger' });
  return (
    <div className="grid gap-6" data-testid="safety-rules">
      <section className="grid gap-2">
        <p className="text-label text-text">Combination rules</p>
        <p className="text-meta text-text-muted">
          A rule fires when one word from every group appears together (optionally within a few
          words), so “I will” + “kill” + “you” is a threat while each word alone is ordinary.
        </p>
        {!rules.data ? (
          <Loading error={rules.error} />
        ) : (
          <div className="overflow-hidden rounded-xl border border-border">
            {rules.data.map((r) => (
              <div
                key={r.id}
                className={cn(
                  'flex flex-wrap items-center gap-2 border-b border-border bg-surface p-3 last:border-0',
                  !r.enabled && 'opacity-50',
                )}
              >
                <BookOpen className="size-4 text-accent" />
                <span className="text-label text-text">{r.name}</span>
                <Badge tone={SEV_TONE[r.severity]}>{cat(r.category)}</Badge>
                <span className="min-w-0 flex-1 truncate text-meta text-text-muted">
                  {r.kind === 'combo'
                    ? r.groups
                        .map((g) => `[${g.slice(0, 4).join(' | ')}${g.length > 4 ? ' …' : ''}]`)
                        .join(' + ')
                    : r.pattern}
                  {r.within ? ` within ${r.within} words` : ''}
                </span>
                {canEdit ? (
                  <Switch
                    checked={r.enabled}
                    onChange={(v) => api.editRule(r.id, { enabled: v }).then(rules.reload, fail)}
                    label={`Use ${r.name}`}
                    size="sm"
                  />
                ) : null}
              </div>
            ))}
          </div>
        )}
      </section>
      <section className="grid gap-2">
        <p className="text-label text-text">Always allowed</p>
        <p className="text-meta text-text-muted">
          Place names, medical terms and product names that contain a listed word (Scunthorpe,
          Essex, analysis…) are allowed automatically; add your own here.
        </p>
        {canEdit ? (
          <div className="flex gap-2">
            <Input
              className="h-9 w-72"
              placeholder="Phrase to always allow"
              value={phrase}
              onChange={(e) => setPhrase(e.target.value)}
            />
            <Button
              size="sm"
              disabled={!phrase.trim()}
              onClick={() =>
                api
                  .addAllow({ phrase, language: 'any', note: '' })
                  .then(() => (setPhrase(''), allow.reload()), fail)
              }
            >
              Add
            </Button>
          </div>
        ) : null}
        <div className="flex flex-wrap gap-2">
          {allow.data?.map((a) => (
            <Badge key={a.id} className="gap-1">
              {a.phrase}
              {canEdit ? (
                <button
                  aria-label={`Remove ${a.phrase}`}
                  onClick={() => api.deleteAllow(a.id).then(allow.reload, fail)}
                >
                  ×
                </button>
              ) : null}
            </Badge>
          ))}
          {allow.data && !allow.data.length ? (
            <p className="text-meta text-text-subtle">None yet.</p>
          ) : null}
        </div>
      </section>
    </div>
  );
}

export function SafetyTester() {
  const api = useSafetyApi();
  const [text, setText] = React.useState('');
  const [surface, setSurface] = React.useState('chat_direct');
  const [r, setR] = React.useState<SafetyCheckResult | null>(null);
  const tone: Record<string, Tone> = {
    allow: 'success',
    allow_flag: 'warning',
    support: 'accent',
    hold: 'warning',
    block: 'danger',
    block_review: 'danger',
  };
  const label: Record<string, string> = {
    allow: 'Allowed',
    allow_flag: 'Allowed, sent for review',
    support: 'Allowed, support shown',
    hold: 'Held: not delivered until a person allows it',
    block: 'Blocked',
    block_review: 'Blocked and sent for review',
  };
  return (
    <section
      className="grid gap-2 rounded-xl border border-border bg-surface p-4"
      data-testid="safety-tester"
    >
      <p className="flex items-center gap-2 text-label text-text">
        <FlaskConical className="size-4 text-accent" /> Try the engine
      </p>
      <Textarea
        rows={2}
        placeholder="Type a message to see what the engine decides (nothing is saved)"
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      <div className="flex gap-2">
        <select
          className={selectCls}
          value={surface}
          onChange={(e) => setSurface(e.target.value)}
          aria-label="Where"
        >
          {SAFETY_SURFACES.map((s) => (
            <option key={s} value={s}>
              {SAFETY_SURFACE_LABELS[s]}
            </option>
          ))}
        </select>
        <Button
          size="sm"
          disabled={!text.trim()}
          onClick={() => api.test(text, surface).then(setR)}
        >
          Check
        </Button>
      </div>
      {r ? (
        <div className="grid gap-1 text-meta">
          <p>
            <Badge tone={tone[r.decision]}>{label[r.decision]}</Badge>{' '}
            {r.category
              ? `${cat(r.category)} · ${SAFETY_SEVERITY_LABELS[r.severity!]} · ${r.strike ? 'counts as a violation' : 'not counted'}`
              : ''}
            {r.contexts.length
              ? ` · context: ${r.contexts.map((c) => SAFETY_CONTEXT_LABELS[c]).join(', ')}`
              : ''}
          </p>
          {r.matches
            .filter(
              (m, i, all) =>
                all.findIndex((x) => x.label === m.label && x.category === m.category) === i,
            )
            .map((m, i) => (
              <p key={i} className="text-text-muted">
                {m.label} · {cat(m.category)} · {m.language} · found by {m.via.join(', ')}
                {m.excused ? ` · excused (${SAFETY_CONTEXT_LABELS[m.excused]})` : ''}
              </p>
            ))}
          {r.explanation ? <p className="text-text">{r.explanation}</p> : null}
          {r.normalized ? <p className="text-text-subtle">Read as: {r.normalized}</p> : null}
        </div>
      ) : null}
    </section>
  );
}

// ─── Enforcement settings ───────────────────────────────────────────────────

export function SafetySettingsTab({ me, online }: { me: PlatformMe; online: boolean }) {
  const api = useSafetyApi();
  const { toast } = useToast();
  const canEdit = online && platformCan(me.role, 'safety.manage');
  const { data, error, reload } = useLoad<SafetySettingsView>(() => api.settings(), [api]);
  const versions = useLoad<SafetyPolicyVersion[]>(() => api.versions(), [api]);
  const [s, setS] = React.useState<SafetySettings | null>(null);
  React.useEffect(() => setS(data?.settings ?? null), [data]);
  if (!s || !data) return <Loading error={error} />;
  const save = () =>
    api.saveSettings(s).then(
      () => (
        toast({ title: 'Saved · applies everywhere at once', tone: 'success' }),
        reload(),
        versions.reload()
      ),
      (e) => toast({ title: errorText(e), tone: 'danger' }),
    );
  const num = (v: string, min: number) => Math.max(min, Number(v) || min);
  return (
    <div className="grid gap-6" data-testid="safety-settings">
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-border bg-surface p-4">
        <Switch
          checked={s.enabled}
          onChange={(v) => setS({ ...s, enabled: v })}
          label="Safety checks on"
          disabled={!canEdit}
        />
        <div className="min-w-0 flex-1">
          <p className="text-label text-text">Safety checks {s.enabled ? 'on' : 'off'}</p>
          <p className="text-meta text-text-muted">
            Policy version {data.version} · last changed {when(data.updatedAt)}
            {data.updatedBy ? ` by ${data.updatedBy}` : ''}
          </p>
        </div>
        {canEdit ? <Button onClick={save}>Save changes</Button> : null}
      </div>

      <section className="grid gap-2">
        <p className="text-label text-text">Where content is checked</p>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {SAFETY_SURFACES.map((k) => (
            <label
              key={k}
              className="flex items-center gap-2 rounded-lg border border-border bg-surface p-2 text-meta text-text"
            >
              <Switch
                size="sm"
                checked={s.surfaces[k] !== false}
                disabled={!canEdit}
                onChange={(v) => setS({ ...s, surfaces: { ...s.surfaces, [k]: v } })}
                label={SAFETY_SURFACE_LABELS[k]}
              />
              {SAFETY_SURFACE_LABELS[k]}
            </label>
          ))}
        </div>
      </section>

      <section className="grid gap-2">
        <p className="text-label text-text">What each severity does</p>
        <div className="overflow-hidden rounded-xl border border-border">
          {(['1', '2', '3', '4', '5'] as const).map((k) => (
            <div
              key={k}
              className="flex flex-wrap items-center gap-3 border-b border-border bg-surface p-3 last:border-0"
            >
              <Badge tone={SEV_TONE[Number(k)]} className="w-24 justify-center">
                {SAFETY_SEVERITY_LABELS[Number(k) as SafetySeverity]}
              </Badge>
              <select
                className={selectCls}
                disabled={!canEdit || k === '5'}
                value={s.severity[k].action}
                onChange={(e) =>
                  setS({
                    ...s,
                    severity: {
                      ...s.severity,
                      [k]: {
                        ...s.severity[k],
                        action: e.target.value as SafetySettings['severity']['1']['action'],
                      },
                    },
                  })
                }
                aria-label={`Severity ${k} action`}
              >
                <option value="allow_log">Allow and log</option>
                <option value="block">Block</option>
                <option value="block_review">Block and send for review</option>
              </select>
            </div>
          ))}
        </div>
      </section>

      <EnforcementSections s={s} set={setS} canEdit={canEdit} />

      <section className="grid gap-3 lg:grid-cols-2">
        <div className="grid gap-2 rounded-xl border border-border bg-surface p-4">
          <p className="text-label text-text">Context and bypass tricks</p>
          <label className="flex items-center gap-2 text-meta text-text">
            <Switch
              size="sm"
              disabled={!canEdit}
              checked={s.context.enabled}
              onChange={(v) => setS({ ...s, context: { ...s.context, enabled: v } })}
              label="Context rules"
            />
            Don’t block news, medical, academic, reporting or quoting
          </label>
          <label className="flex items-center gap-2 text-meta text-text">
            <Switch
              size="sm"
              disabled={!canEdit}
              checked={s.splitMessages.enabled}
              onChange={(v) => setS({ ...s, splitMessages: { ...s.splitMessages, enabled: v } })}
              label="Split messages"
            />
            Catch words split over several messages
          </label>
          <label className="flex items-center gap-2 text-meta text-text">
            <Switch
              size="sm"
              disabled={!canEdit}
              checked={s.duplicates.enabled}
              onChange={(v) => setS({ ...s, duplicates: { ...s.duplicates, enabled: v } })}
              label="Duplicates"
            />
            Same text to {s.duplicates.maxChats}+ chats in {s.duplicates.windowMinutes} min counts
            as spam
          </label>
          <label className="flex items-center gap-2 text-meta text-text">
            <Switch
              size="sm"
              disabled={!canEdit}
              checked={s.links.blockLookalikeDomains}
              onChange={(v) => setS({ ...s, links: { ...s.links, blockLookalikeDomains: v } })}
              label="Look-alike links"
            />
            Block look-alike web addresses and bare IP links
          </label>
          <Textarea
            rows={2}
            disabled={!canEdit}
            placeholder="Blocked web addresses, one per line"
            value={s.links.blockedDomains.join('\n')}
            onChange={(e) =>
              setS({
                ...s,
                links: {
                  ...s.links,
                  blockedDomains: e.target.value
                    .split('\n')
                    .map((x) => x.trim())
                    .filter(Boolean),
                },
              })
            }
          />
          <Input
            disabled={!canEdit}
            placeholder="File types that can’t be shared"
            value={s.files.blockedExtensions.join(', ')}
            onChange={(e) =>
              setS({
                ...s,
                files: {
                  ...s.files,
                  blockedExtensions: e.target.value
                    .split(',')
                    .map((x) => x.trim().replace(/^\./, ''))
                    .filter(Boolean),
                },
              })
            }
          />
        </div>
        <div className="grid gap-2 rounded-xl border border-border bg-surface p-4">
          <p className="text-label text-text">Retention and support</p>
          <label className="text-meta text-text-muted">
            Keep evidence of closed cases for{' '}
            <Input
              type="number"
              disabled={!canEdit}
              className="inline-block h-8 w-24"
              value={s.retention.evidenceDays}
              onChange={(e) =>
                setS({ ...s, retention: { ...s.retention, evidenceDays: num(e.target.value, 7) } })
              }
            />{' '}
            days
          </label>
          <label className="text-meta text-text-muted">
            Keep violation records and audit entries for{' '}
            <Input
              type="number"
              disabled={!canEdit}
              className="inline-block h-8 w-24"
              value={s.retention.recordsDays}
              onChange={(e) =>
                setS({ ...s, retention: { ...s.retention, recordsDays: num(e.target.value, 30) } })
              }
            />{' '}
            days
          </label>
          <p className="text-meta text-text-subtle">
            Cases on legal hold and child-safety evidence are kept until a Console Admin clears
            them.
          </p>
          <p className="text-meta text-text-muted">What someone asking for help sees</p>
          <Textarea
            rows={4}
            disabled={!canEdit}
            value={s.supportMessage}
            onChange={(e) => setS({ ...s, supportMessage: e.target.value })}
          />
        </div>
      </section>

      <section className="grid gap-1">
        <p className="text-label text-text">Policy versions</p>
        {versions.data?.slice(0, 10).map((v) => (
          <p key={v.version} className="text-meta text-text-muted">
            v{v.version} · {when(v.at)} · {v.by} · {v.summary}
          </p>
        ))}
      </section>
    </div>
  );
}

// ─── Audit ──────────────────────────────────────────────────────────────────

export function SafetyAuditTab() {
  const api = useSafetyApi();
  const [q, setQ] = React.useState('');
  const [page, setPage] = React.useState(1);
  const { data, error } = useLoad<SafetyAuditPage>(
    () => api.audit({ q: q || undefined, page }),
    [api, q, page],
  );
  return (
    <div className="grid gap-3" data-testid="safety-audit">
      <Input
        className="h-9 w-72"
        placeholder="Search case number, person or action"
        value={q}
        onChange={(e) => (setQ(e.target.value), setPage(1))}
      />
      {!data ? (
        <Loading error={error} />
      ) : !data.items.length ? (
        <StateView state="empty" title="Nothing logged yet" />
      ) : (
        <div className="overflow-hidden rounded-xl border border-border">
          {data.items.map((e) => (
            <div
              key={e.id}
              className="flex flex-wrap items-center gap-2 border-b border-border bg-surface px-3 py-2 text-meta last:border-0"
            >
              {e.action.includes('ban') ? (
                <ShieldAlert className="size-4 text-danger" />
              ) : e.action.includes('blocked') ? (
                <AlertTriangle className="size-4 text-warning" />
              ) : (
                <ShieldCheck className="size-4 text-accent" />
              )}
              <span className="text-text-subtle">{when(e.at)}</span>
              <span className="text-label text-text">
                {e.action.replace('safety.', '').replaceAll('_', ' ')}
              </span>
              <span className="text-text-muted">by {e.actor.name}</span>
              {e.subject ? <span className="text-text-muted">· {e.subject.name}</span> : null}
              {e.prevStatus || e.newStatus ? (
                <span className="text-text-muted">
                  · {e.prevStatus || '—'} → {e.newStatus || '—'}
                </span>
              ) : null}
              {e.caseNo ? <span className="font-mono text-text-muted">· {e.caseNo}</span> : null}
              {e.note ? (
                <span className="min-w-0 flex-1 truncate text-text-subtle">· {e.note}</span>
              ) : null}
            </div>
          ))}
        </div>
      )}
      {data && data.total > data.pageSize ? (
        <div className="flex gap-2">
          <Button
            size="sm"
            variant="secondary"
            disabled={page <= 1}
            onClick={() => setPage(page - 1)}
          >
            Previous
          </Button>
          <Button
            size="sm"
            variant="secondary"
            disabled={page * data.pageSize >= data.total}
            onClick={() => setPage(page + 1)}
          >
            Next
          </Button>
        </div>
      ) : null}
    </div>
  );
}
