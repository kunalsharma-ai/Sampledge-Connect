'use client';
import * as React from 'react';
import {
  Archive,
  BadgeCheck,
  CircleAlert,
  DatabaseBackup,
  FileLock2,
  Gavel,
  History,
  KeyRound,
  Lock,
  RefreshCcw,
  ScrollText,
  ShieldAlert,
  ShieldCheck,
  Siren,
  UserCog,
} from 'lucide-react';
import {
  COMPLIANCE_PERMISSION_INFO,
  COMPLIANCE_ROLE_INFO,
  COMPLIANCE_ROLES,
  type ComplianceBackup,
  type ComplianceGrant,
  type ComplianceMe,
  type ComplianceOverview,
  type CompliancePermission,
  type ComplianceRole,
  type ComplianceScope,
  type Conversation,
  type EvidenceExport,
  type LegalHold,
  type RetentionPolicy,
  type SecurityIncident,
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
  PersonLink,
} from '@sampledge/ui';
import { ApiFailure } from '@/lib/api';
import type { DirectoryEntry } from '@/lib/engine';
import {
  COMPLIANCE_ACTION_LABELS,
  useComplianceApi,
  useComplianceChange,
  type ComplianceAuditRow,
} from '@/lib/compliance';
import { conversationTitle } from '../workspace/helpers';

type Tab =
  | 'overview'
  | 'holds'
  | 'exports'
  | 'retention'
  | 'backups'
  | 'encryption'
  | 'audit'
  | 'incidents'
  | 'people';

const TABS: { id: Tab; label: string; needs: CompliancePermission | 'owner' }[] = [
  { id: 'overview', label: 'Overview', needs: 'compliance.view' },
  { id: 'holds', label: 'Legal holds', needs: 'compliance.view' },
  { id: 'exports', label: 'Evidence exports', needs: 'compliance.view' },
  { id: 'retention', label: 'Retention', needs: 'compliance.view' },
  { id: 'backups', label: 'Backups & restore', needs: 'compliance.view' },
  { id: 'encryption', label: 'Encryption', needs: 'compliance.view' },
  { id: 'audit', label: 'Audit log', needs: 'compliance.audit' },
  { id: 'incidents', label: 'Incidents', needs: 'compliance.view' },
  { id: 'people', label: 'People & roles', needs: 'compliance.view' },
];

const errorText = (e: unknown) =>
  e instanceof ApiFailure ? e.error.message : (e as Error).message;
const when = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : '—';
const size = (b: number) =>
  b >= 1024 ** 3
    ? `${(b / 1024 ** 3).toFixed(1)} GB`
    : b >= 1024 ** 2
      ? `${(b / 1024 ** 2).toFixed(1)} MB`
      : `${Math.max(1, Math.round(b / 1024))} KB`;
const days = (n: number) =>
  n % 365 === 0 ? `${n / 365} year${n === 365 ? '' : 's'}` : `${n} days`;

interface Ctx {
  me: ComplianceMe;
  can: (p: CompliancePermission) => boolean;
  conversations: Conversation[];
  directory: Map<string, DirectoryEntry>;
  myId: string;
}
const ComplianceCtx = React.createContext<Ctx | null>(null);
const useCtx = () => React.useContext(ComplianceCtx)!;

function useLoad<T>(fn: () => Promise<T>, areas: Parameters<typeof useComplianceChange>[0]) {
  const [data, setData] = React.useState<T | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const load = React.useCallback(() => {
    fn().then(
      (d) => (setData(d), setError(null)),
      (e) => setError(errorText(e)),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  React.useEffect(load, [load]);
  useComplianceChange(areas, load);
  return { data, error, reload: load };
}

/**
 * Security & Compliance (docs/compliance.md): only the workspace owner and people the owner
 * gave a compliance role see it. It shows status and records, never anyone's messages; message
 * content leaves only through an approved evidence export.
 */
export function ComplianceScreen({
  me,
  conversations,
  directory,
  myId,
  online,
}: {
  me: ComplianceMe;
  conversations: Conversation[];
  directory: Map<string, DirectoryEntry>;
  myId: string;
  online: boolean;
}) {
  const can = React.useCallback((p: CompliancePermission) => me.permissions.includes(p), [me]);
  const tabs = TABS.filter((t) => (t.needs === 'owner' ? me.owner : can(t.needs)));
  const [tab, setTab] = React.useState<Tab>('overview');
  const current = tabs.some((t) => t.id === tab) ? tab : 'overview';
  return (
    <ComplianceCtx.Provider value={{ me, can, conversations, directory, myId }}>
      <main className="flex min-w-0 flex-1 flex-col pb-16 md:pb-0" data-testid="compliance-screen">
        <header className="relative z-20 flex min-h-[60px] shrink-0 flex-wrap items-center gap-3 border-b border-border bg-surface/40 px-4 py-2 backdrop-blur-xl sm:px-6">
          <ShieldCheck className="size-5 text-accent" aria-hidden />
          <h1 className="font-display text-h3 text-text">Security & Compliance</h1>
          <Badge tone="accent">
            {me.owner
              ? 'Workspace owner'
              : me.roles.map((r) => COMPLIANCE_ROLE_INFO[r].label).join(', ') || 'Custom access'}
          </Badge>
          <nav
            className="flex gap-1 overflow-x-auto md:ml-4 scroll-fade-x"
            aria-label="Security & Compliance sections"
          >
            {tabs.map((t) => (
              <button
                key={t.id}
                onClick={() => setTab(t.id)}
                aria-current={current === t.id ? 'page' : undefined}
                className={cn(
                  'h-8 shrink-0 rounded-md px-3 text-label',
                  current === t.id
                    ? 'bg-surface-raised text-text shadow-sm'
                    : 'text-text-muted hover:text-text',
                )}
              >
                {t.label}
              </button>
            ))}
          </nav>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto">
          <div className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6">
            {!online ? (
              <p className="mb-4 rounded-md border border-warning/40 bg-warning/10 px-3 py-2 text-meta text-text">
                You’re offline. This area needs a connection.
              </p>
            ) : null}
            {current === 'overview' ? (
              <OverviewTab onOpen={setTab} />
            ) : current === 'holds' ? (
              <HoldsTab />
            ) : current === 'exports' ? (
              <ExportsTab />
            ) : current === 'retention' ? (
              <RetentionTab />
            ) : current === 'backups' ? (
              <BackupsTab />
            ) : current === 'encryption' ? (
              <EncryptionTab />
            ) : current === 'audit' ? (
              <AuditTab />
            ) : current === 'incidents' ? (
              <IncidentsTab />
            ) : (
              <PeopleTab />
            )}
          </div>
        </div>
      </main>
    </ComplianceCtx.Provider>
  );
}

// ─── shared bits ────────────────────────────────────────────────────────────

function Card({
  icon: Icon,
  title,
  status,
  children,
  onOpen,
}: {
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  status: { tone: 'success' | 'warning' | 'danger' | 'neutral' | 'accent'; label: string };
  children: React.ReactNode;
  onOpen?: () => void;
}) {
  return (
    <section className="flex flex-col gap-2 rounded-xl border border-border bg-surface p-4">
      <div className="flex items-center gap-2">
        <Icon className="size-4 text-accent" />
        <h3 className="text-label text-text">{title}</h3>
        <Badge tone={status.tone} className="ml-auto">
          {status.label}
        </Badge>
      </div>
      <div className="text-meta text-text-muted">{children}</div>
      {onOpen ? (
        <button
          onClick={onOpen}
          className="mt-auto self-start text-meta text-accent hover:underline"
        >
          Open
        </button>
      ) : null}
    </section>
  );
}

function Row({ k, v }: { k: string; v: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-3 py-0.5">
      <span>{k}</span>
      <span className="text-right text-text">{v}</span>
    </div>
  );
}

function Section({
  title,
  hint,
  action,
  children,
}: {
  title: string;
  hint?: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="grid gap-3">
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="font-display text-h3 text-text">{title}</h2>
          {hint ? <p className="max-w-3xl text-meta text-text-subtle">{hint}</p> : null}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

function Loading({ error }: { error: string | null }) {
  return error ? (
    <StateView state="error" description={error} />
  ) : (
    <StateView state="loading" title="Loading" />
  );
}

function TextArea(props: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <textarea
      {...props}
      className={cn(
        'min-h-[72px] w-full rounded-md border border-border bg-surface px-3 py-2 text-body text-text placeholder:text-text-subtle focus:border-accent focus:outline-none',
        props.className,
      )}
    />
  );
}

function scopeText(s: ComplianceScope, ctx: Ctx) {
  const parts: string[] = [];
  if (s.all) parts.push('Whole workspace');
  if (s.userIds.length)
    parts.push(
      `People: ${s.userIds.map((u) => ctx.directory.get(u)?.displayName ?? 'Former member').join(', ')}`,
    );
  if (s.conversationIds.length) {
    const names = s.conversationIds.map((id) => {
      const c = ctx.conversations.find((x) => x.conversationId === id);
      return c ? conversationTitle(c, ctx.myId, ctx.directory) : 'Conversation';
    });
    parts.push(`Conversations: ${names.join(', ')}`);
  }
  if (s.from || s.to)
    parts.push(
      `${s.from ? new Date(s.from).toLocaleDateString() : 'start'} – ${s.to ? new Date(s.to).toLocaleDateString() : 'now'}`,
    );
  return parts.join(' · ');
}

/** Choose the whole workspace, people, or conversations, and an optional date range. */
function ScopePicker({
  value,
  onChange,
}: {
  value: ComplianceScope;
  onChange: (s: ComplianceScope) => void;
}) {
  const ctx = useCtx();
  const mode = value.all
    ? 'all'
    : value.conversationIds.length && !value.userIds.length
      ? 'conversations'
      : 'people';
  const [m, setM] = React.useState<'all' | 'people' | 'conversations'>(mode);
  const people = [...ctx.directory.values()].filter(
    (u) => u.status !== 'deactivated' || value.userIds.includes(u.userId),
  );
  const toggle = (list: string[], id: string) =>
    list.includes(id) ? list.filter((x) => x !== id) : [...list, id];
  return (
    <div className="grid gap-2">
      <div className="flex gap-1">
        {(['people', 'conversations', 'all'] as const).map((k) => (
          <button
            key={k}
            type="button"
            onClick={() => {
              setM(k);
              onChange({
                ...value,
                all: k === 'all',
                userIds: k === 'people' ? value.userIds : [],
                conversationIds: k === 'conversations' ? value.conversationIds : [],
              });
            }}
            className={cn(
              'h-8 rounded-md px-3 text-label',
              m === k ? 'bg-accent-soft text-accent' : 'text-text-muted hover:bg-surface-raised',
            )}
          >
            {k === 'people'
              ? 'People'
              : k === 'conversations'
                ? 'Conversations'
                : 'Whole workspace'}
          </button>
        ))}
      </div>
      {m === 'people' ? (
        <div className="flex max-h-40 flex-wrap gap-1.5 overflow-y-auto rounded-md border border-border p-2">
          {people.map((u) => (
            <button
              key={u.userId}
              type="button"
              onClick={() => onChange({ ...value, userIds: toggle(value.userIds, u.userId) })}
              className={cn(
                'rounded-full border px-2.5 py-1 text-meta',
                value.userIds.includes(u.userId)
                  ? 'border-accent bg-accent-soft text-accent'
                  : 'border-border text-text-muted',
              )}
            >
              <PersonLink userId={u.userId} name={u.displayName} />
            </button>
          ))}
        </div>
      ) : m === 'conversations' ? (
        <div className="flex max-h-40 flex-wrap gap-1.5 overflow-y-auto rounded-md border border-border p-2">
          {ctx.conversations.map((c) => (
            <button
              key={c.conversationId}
              type="button"
              onClick={() =>
                onChange({
                  ...value,
                  conversationIds: toggle(value.conversationIds, c.conversationId),
                })
              }
              className={cn(
                'rounded-full border px-2.5 py-1 text-meta',
                value.conversationIds.includes(c.conversationId)
                  ? 'border-accent bg-accent-soft text-accent'
                  : 'border-border text-text-muted',
              )}
            >
              {conversationTitle(c, ctx.myId, ctx.directory)}
            </button>
          ))}
        </div>
      ) : (
        <p className="text-meta text-text-subtle">Every conversation in this workspace.</p>
      )}
      <div className="grid grid-cols-2 gap-2">
        <Field label="From (optional)" htmlFor="scope-from">
          <Input
            id="scope-from"
            type="date"
            value={value.from?.slice(0, 10) ?? ''}
            onChange={(e) =>
              onChange({
                ...value,
                from: e.target.value ? new Date(`${e.target.value}T00:00:00`).toISOString() : null,
              })
            }
          />
        </Field>
        <Field label="To (optional)" htmlFor="scope-to">
          <Input
            id="scope-to"
            type="date"
            value={value.to?.slice(0, 10) ?? ''}
            onChange={(e) =>
              onChange({
                ...value,
                to: e.target.value ? new Date(`${e.target.value}T23:59:59`).toISOString() : null,
              })
            }
          />
        </Field>
      </div>
    </div>
  );
}

const emptyScope: ComplianceScope = {
  all: false,
  userIds: [],
  conversationIds: [],
  from: null,
  to: null,
};

// ─── overview ───────────────────────────────────────────────────────────────

function OverviewTab({ onOpen }: { onOpen: (t: Tab) => void }) {
  const api = useComplianceApi();
  const { data: o, error } = useLoad<ComplianceOverview>(
    () => api.overview(),
    ['holds', 'exports', 'backups', 'retention', 'keys', 'incidents', 'audit'],
  );
  if (!o) return <Loading error={error} />;
  const archivedPct = o.archive.conversationsTotal
    ? Math.round((o.archive.conversationsCovered / o.archive.conversationsTotal) * 100)
    : 100;
  const backupAge = o.backups.lastFull
    ? (Date.now() - new Date(o.backups.lastFull.startedAt).getTime()) / 86_400_000
    : null;
  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-start gap-4 rounded-xl border border-accent/30 bg-accent-soft/40 p-4">
        <ShieldCheck className="mt-0.5 size-6 text-accent" />
        <div className="min-w-0 flex-1">
          <p className="text-label text-text">
            Your workspace’s records are encrypted, preserved and governed.
          </p>
          <p className="text-meta text-text-muted">
            Messages are copied into an encrypted, tamper-evident archive with this workspace’s own
            key. Nothing here shows anyone’s messages: content leaves only through an evidence
            export that a second authorised person approves. The server can read messages (that is
            what makes lawful export possible), so this is not end-to-end encryption.
          </p>
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <Card
          icon={Lock}
          title="Encryption"
          status={{
            tone: o.encryption.masterKeySource === 'development' ? 'danger' : 'success',
            label: o.encryption.masterKeySource === 'development' ? 'Development key' : 'On',
          }}
          onOpen={() => onOpen('encryption')}
        >
          <Row k="Algorithm" v={o.encryption.algorithm} />
          <Row
            k="Workspace key"
            v={
              o.encryption.activeKeyVersion
                ? `Version ${o.encryption.activeKeyVersion}`
                : 'Created on first use'
            }
          />
          <Row
            k="Last rotated"
            v={
              when(o.encryption.lastRotatedAt) === '—' ? 'Never' : when(o.encryption.lastRotatedAt)
            }
          />
        </Card>
        <Card
          icon={Archive}
          title="Encrypted archive"
          status={
            !o.archive.enabled
              ? { tone: 'warning', label: 'Off' }
              : o.archive.lagConversations
                ? { tone: 'accent', label: 'Catching up' }
                : { tone: 'success', label: 'Up to date' }
          }
          onOpen={() => onOpen('retention')}
        >
          <Row k="Message versions" v={o.archive.versions.toLocaleString()} />
          <Row
            k="Conversations covered"
            v={`${o.archive.conversationsCovered} of ${o.archive.conversationsTotal} (${archivedPct}%)`}
          />
          <Row k="Kept for" v={days(o.retention.archiveDays)} />
        </Card>
        <Card
          icon={DatabaseBackup}
          title="Backups"
          status={
            !o.backups.enabled
              ? { tone: 'warning', label: 'Off' }
              : !o.backups.lastFull
                ? { tone: 'warning', label: 'None yet' }
                : backupAge !== null && backupAge > o.retention.fullBackupEveryDays + 1
                  ? { tone: 'danger', label: 'Overdue' }
                  : {
                      tone: 'success',
                      label: o.backups.lastFull.verifyResult === 'ok' ? 'Verified' : 'Ready',
                    }
          }
          onOpen={() => onOpen('backups')}
        >
          <Row k="Last full" v={when(o.backups.lastFull?.startedAt)} />
          <Row k="Last incremental" v={when(o.backups.lastIncremental?.startedAt)} />
          <Row k="Next due" v={when(o.backups.nextDue)} />
        </Card>
        <Card
          icon={RefreshCcw}
          title="Recovery"
          status={{
            tone: 'neutral',
            label: `${o.recovery.restores} restore${o.recovery.restores === 1 ? '' : 's'}`,
          }}
          onOpen={() => onOpen('backups')}
        >
          <Row k="Last restore" v={when(o.recovery.lastRestoreAt)} />
          <Row k="By" v={o.recovery.lastRestoreBy ?? '—'} />
        </Card>
        <Card
          icon={Gavel}
          title="Legal holds"
          status={
            o.holds.active
              ? { tone: 'warning', label: `${o.holds.active} active` }
              : { tone: 'neutral', label: 'None active' }
          }
          onOpen={() => onOpen('holds')}
        >
          <Row k="Active" v={o.holds.active} />
          <Row k="Released" v={o.holds.released} />
        </Card>
        <Card
          icon={FileLock2}
          title="Evidence exports"
          status={
            o.exports.pending
              ? { tone: 'warning', label: `${o.exports.pending} waiting for approval` }
              : { tone: 'neutral', label: `${o.exports.total} total` }
          }
          onOpen={() => onOpen('exports')}
        >
          <Row k="Waiting for approval" v={o.exports.pending} />
          <Row k="Ready to download" v={o.exports.ready} />
        </Card>
        <Card
          icon={ScrollText}
          title="Audit log"
          status={
            o.audit.lastVerifyOk === false
              ? { tone: 'danger', label: 'Tampering found' }
              : o.audit.lastVerifyOk
                ? { tone: 'success', label: 'Chain verified' }
                : { tone: 'neutral', label: 'Not verified yet' }
          }
          onOpen={() => onOpen('audit')}
        >
          <Row k="Entries" v={o.audit.entries.toLocaleString()} />
          <Row k="Sealed in hash chain" v={o.audit.sealedThrough.toLocaleString()} />
          <Row k="Last verified" v={when(o.audit.lastVerifiedAt)} />
        </Card>
        <Card
          icon={Siren}
          title="Security incidents"
          status={
            o.incidents.overdueCertIn
              ? { tone: 'danger', label: 'CERT-In report overdue' }
              : o.incidents.open
                ? { tone: 'warning', label: `${o.incidents.open} open` }
                : { tone: 'success', label: 'None open' }
          }
          onOpen={() => onOpen('incidents')}
        >
          <Row k="Open" v={o.incidents.open} />
          <Row k="Past 6-hour CERT-In window" v={o.incidents.overdueCertIn} />
        </Card>
        <Card
          icon={ShieldAlert}
          title="Tenant isolation"
          status={
            o.isolation.checks.every((c) => c.ok)
              ? { tone: 'success', label: 'All checks pass' }
              : { tone: 'danger', label: 'Check failed' }
          }
        >
          {o.isolation.checks.map((c) => (
            <p key={c.label} className="flex items-start gap-1.5 py-0.5">
              {c.ok ? (
                <BadgeCheck className="mt-0.5 size-3.5 shrink-0 text-success" />
              ) : (
                <CircleAlert className="mt-0.5 size-3.5 shrink-0 text-danger" />
              )}
              <span>{c.label}</span>
            </p>
          ))}
        </Card>
      </div>
      <Section
        title="Recent administrative access"
        hint="Every look at this area, and every hold, export, restore and key change, is recorded in the tamper-evident audit log."
      >
        <div className="overflow-hidden rounded-xl border border-border">
          {o.access.map((a, i) => (
            <div
              key={i}
              className="flex items-center gap-3 border-b border-border px-4 py-2 text-meta last:border-0"
            >
              <History className="size-3.5 text-text-subtle" />
              <span className="text-text">{a.actor}</span>
              <span className="text-text-muted">
                {COMPLIANCE_ACTION_LABELS[a.action] ?? a.action}
              </span>
              <span className="ml-auto text-text-subtle">{when(a.at)}</span>
            </div>
          ))}
        </div>
      </Section>
    </div>
  );
}

// ─── legal holds ────────────────────────────────────────────────────────────

function HoldsTab() {
  const api = useComplianceApi();
  const ctx = useCtx();
  const { toast } = useToast();
  const { data, error } = useLoad<LegalHold[]>(() => api.holds(), ['holds']);
  const [creating, setCreating] = React.useState(false);
  const [releasing, setReleasing] = React.useState<LegalHold | null>(null);
  return (
    <Section
      title="Legal holds"
      hint="A hold keeps every archived version of the messages in its scope, their files, and this workspace’s audit log, past retention, disappearing messages and workspace deletion, until it is released. People can still delete messages in the app; the preserved original stays here."
      action={
        ctx.can('compliance.holds') ? (
          <Button onClick={() => setCreating(true)}>Place a hold</Button>
        ) : null
      }
    >
      {!data ? (
        <Loading error={error} />
      ) : !data.length ? (
        <StateView
          state="empty"
          title="No legal holds"
          description="Place a hold when a dispute, investigation or legal request means records must be kept."
        />
      ) : (
        <div className="grid gap-3">
          {data.map((h) => (
            <div
              key={h.id}
              className="rounded-xl border border-border bg-surface p-4"
              data-testid="hold-row"
            >
              <div className="flex flex-wrap items-center gap-2">
                <Gavel className="size-4 text-accent" />
                <p className="text-label text-text">{h.name}</p>
                <Badge tone={h.status === 'active' ? 'warning' : 'neutral'}>
                  {h.status === 'active' ? 'Active' : 'Released'}
                </Badge>
                {h.origin === 'platform' ? (
                  <Badge tone="accent2">Legal request · SampConnect</Badge>
                ) : null}
                {h.status === 'active' &&
                ctx.can('compliance.holds') &&
                h.origin === 'workspace' ? (
                  <Button
                    variant="outline"
                    size="sm"
                    className="ml-auto"
                    onClick={() => setReleasing(h)}
                  >
                    Release
                  </Button>
                ) : null}
              </div>
              <p className="mt-1 text-meta text-text-muted">{h.reason}</p>
              <div className="mt-2 grid gap-x-6 text-meta text-text-muted sm:grid-cols-2">
                <Row k="Reference" v={h.authorityReference} />
                <Row k="Scope" v={scopeText(h.scope, ctx)} />
                <Row k="Placed" v={`${when(h.createdAt)} by ${h.createdBy.name}`} />
                <Row
                  k={h.status === 'active' ? 'Preserving' : 'Released'}
                  v={
                    h.status === 'active'
                      ? `${h.preservedCount.toLocaleString()} message versions`
                      : `${when(h.releasedAt)} by ${h.releasedBy?.name ?? ''}`
                  }
                />
              </div>
            </div>
          ))}
        </div>
      )}
      <HoldDialog
        open={creating}
        onClose={() => setCreating(false)}
        onDone={() => toast({ title: 'Legal hold placed', tone: 'success' })}
      />
      <ReasonDialog
        open={!!releasing}
        title={`Release “${releasing?.name ?? ''}”`}
        description="Released records go back to normal retention. Say why, for the audit log."
        confirm="Release hold"
        onClose={() => setReleasing(null)}
        onConfirm={async (reason) => {
          await api.releaseHold(releasing!.id, reason);
          toast({ title: 'Hold released', tone: 'success' });
        }}
      />
    </Section>
  );
}

function HoldDialog({
  open,
  onClose,
  onDone,
}: {
  open: boolean;
  onClose: () => void;
  onDone: () => void;
}) {
  const api = useComplianceApi();
  const [name, setName] = React.useState('');
  const [reason, setReason] = React.useState('');
  const [ref, setRef] = React.useState('');
  const [scope, setScope] = React.useState<ComplianceScope>(emptyScope);
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState<string | null>(null);
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title="Place a legal hold"
        description="Records in scope are preserved until the hold is released."
        className="w-[min(640px,calc(100vw-2rem))]"
      >
        <form
          className="grid gap-3"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setErr(null);
            try {
              await api.createHold({ name, reason, authorityReference: ref, scope });
              onDone();
              onClose();
              setName('');
              setReason('');
              setRef('');
              setScope(emptyScope);
            } catch (x) {
              setErr(errorText(x));
            } finally {
              setBusy(false);
            }
          }}
        >
          <Field label="Name" htmlFor="hold-name">
            <Input
              id="hold-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Vendor dispute 2026"
              required
            />
          </Field>
          <Field label="Reason" htmlFor="hold-reason">
            <TextArea
              id="hold-reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Why these records must be kept"
              required
            />
          </Field>
          <Field
            label="Authorisation reference"
            htmlFor="hold-ref"
            hint="Court order, notice, case or internal matter number"
          >
            <Input id="hold-ref" value={ref} onChange={(e) => setRef(e.target.value)} required />
          </Field>
          <ScopePicker value={scope} onChange={setScope} />
          {err ? <p className="text-meta text-danger">{err}</p> : null}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" loading={busy}>
              Place hold
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function ReasonDialog({
  open,
  title,
  description,
  confirm,
  onClose,
  onConfirm,
  optional,
}: {
  open: boolean;
  title: string;
  description: string;
  confirm: string;
  onClose: () => void;
  onConfirm: (reason: string) => Promise<void>;
  optional?: boolean;
}) {
  const [reason, setReason] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState<string | null>(null);
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent title={title} description={description}>
        <form
          className="grid gap-3"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setErr(null);
            try {
              await onConfirm(reason);
              setReason('');
              onClose();
            } catch (x) {
              setErr(errorText(x));
            } finally {
              setBusy(false);
            }
          }}
        >
          <TextArea
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder={optional ? 'Note (optional)' : 'Reason'}
            required={!optional}
            aria-label="Reason"
          />
          {err ? <p className="text-meta text-danger">{err}</p> : null}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" loading={busy}>
              {confirm}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ─── evidence exports ───────────────────────────────────────────────────────

const EXPORT_STATUS: Record<
  EvidenceExport['status'],
  { label: string; tone: 'success' | 'warning' | 'danger' | 'neutral' | 'accent' }
> = {
  pending_approval: { label: 'Waiting for approval', tone: 'warning' },
  approved: { label: 'Approved', tone: 'accent' },
  generating: { label: 'Generating', tone: 'accent' },
  ready: { label: 'Ready', tone: 'success' },
  rejected: { label: 'Rejected', tone: 'danger' },
  cancelled: { label: 'Cancelled', tone: 'neutral' },
  failed: { label: 'Failed', tone: 'danger' },
  expired: { label: 'Expired', tone: 'neutral' },
};

function ExportsTab() {
  const api = useComplianceApi();
  const ctx = useCtx();
  const { toast } = useToast();
  const { data, error } = useLoad<EvidenceExport[]>(() => api.exports(), ['exports']);
  const [creating, setCreating] = React.useState(false);
  const [deciding, setDeciding] = React.useState<{ e: EvidenceExport; approve: boolean } | null>(
    null,
  );
  const [open, setOpen] = React.useState<string | null>(null);
  return (
    <Section
      title="Evidence exports"
      hint="For a valid legal, regulatory or court requirement. Someone other than the requester must approve before anything is produced. Packs contain PDF, JSON and CSV, the files, delivery and read records, SHA-256 hashes, a signed manifest and a chain of custody. A pack does not make records admissible by itself."
      action={
        ctx.can('compliance.export.request') ? (
          <Button onClick={() => setCreating(true)}>Ask for an export</Button>
        ) : null
      }
    >
      {!data ? (
        <Loading error={error} />
      ) : !data.length ? (
        <StateView
          state="empty"
          title="No evidence exports"
          description="Exports you ask for, approve or download are listed here with their chain of custody."
        />
      ) : (
        <div className="grid gap-3">
          {data.map((e) => {
            const st = EXPORT_STATUS[e.status];
            const mine = e.requestedBy.userId === ctx.myId;
            const canDecide =
              e.status === 'pending_approval' &&
              e.origin === 'workspace' &&
              !mine &&
              ctx.can('compliance.export.approve');
            const canDownload =
              e.status === 'ready' &&
              e.origin === 'workspace' &&
              (mine || e.decisions.some((d) => d.approve && d.by === ctx.myId));
            return (
              <div
                key={e.id}
                className="rounded-xl border border-border bg-surface p-4"
                data-testid="export-row"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <FileLock2 className="size-4 text-accent" />
                  <p className="text-label text-text">
                    {e.legalBasis.authority} · {e.legalBasis.referenceNumber}
                  </p>
                  <Badge tone={st.tone}>{st.label}</Badge>
                  {e.origin === 'platform' ? (
                    <Badge tone="accent2">Handled by SampConnect</Badge>
                  ) : null}
                  <div className="ml-auto flex gap-2">
                    {canDecide ? (
                      <>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => setDeciding({ e, approve: false })}
                        >
                          Reject
                        </Button>
                        <Button size="sm" onClick={() => setDeciding({ e, approve: true })}>
                          Approve
                        </Button>
                      </>
                    ) : null}
                    {e.status === 'pending_approval' && mine ? (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() =>
                          void api
                            .cancel(e.id)
                            .catch((x) => toast({ title: errorText(x), tone: 'danger' }))
                        }
                      >
                        Cancel
                      </Button>
                    ) : null}
                    {canDownload ? (
                      <Button
                        size="sm"
                        onClick={() =>
                          void api
                            .download(e.id)
                            .catch((x) => toast({ title: errorText(x), tone: 'danger' }))
                        }
                      >
                        Download pack
                      </Button>
                    ) : null}
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => setOpen(open === e.id ? null : e.id)}
                    >
                      {open === e.id ? 'Hide details' : 'Details'}
                    </Button>
                  </div>
                </div>
                <p className="mt-1 text-meta text-text-muted">
                  {scopeText(e.scope, ctx)} · asked by {e.requestedBy.name} on {when(e.requestedAt)}
                  {e.status === 'pending_approval' && mine
                    ? ' · waiting for someone else to approve'
                    : ''}
                </p>
                {open === e.id ? (
                  <div className="mt-3 grid gap-4 border-t border-border pt-3 text-meta text-text-muted lg:grid-cols-2">
                    <div>
                      <p className="mb-1 text-label text-text">Legal basis</p>
                      <Row k="Authority" v={e.legalBasis.authority} />
                      <Row k="Reference" v={e.legalBasis.referenceNumber} />
                      <Row k="Provision" v={e.legalBasis.provision || '—'} />
                      <Row k="Reason" v={e.reason} />
                      {e.status === 'ready' ? (
                        <>
                          <p className="mb-1 mt-3 text-label text-text">Integrity</p>
                          <Row
                            k="Messages / versions"
                            v={`${e.counts.messages} / ${e.counts.versions}`}
                          />
                          <Row k="Files" v={e.counts.attachments} />
                          <Row k="Pack size" v={size(e.packageBytes)} />
                          <Row
                            k="Pack SHA-256"
                            v={<code className="break-all text-[11px]">{e.packageSha256}</code>}
                          />
                          <Row
                            k="Manifest SHA-256"
                            v={<code className="break-all text-[11px]">{e.manifestSha256}</code>}
                          />
                          <Row
                            k="Signing key"
                            v={
                              <code className="break-all text-[11px]">
                                {e.signingKeyFingerprint?.slice(0, 32)}…
                              </code>
                            }
                          />
                          <Row k="Deleted on" v={when(e.expiresAt)} />
                        </>
                      ) : null}
                    </div>
                    <div>
                      <p className="mb-1 text-label text-text">Chain of custody</p>
                      <ol className="grid gap-1.5">
                        {e.custody.map((c, i) => (
                          <li key={i} className="flex gap-2">
                            <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-accent" />
                            <span>
                              <span className="text-text">{c.action}</span> · {c.actor} ·{' '}
                              {when(c.at)}
                              {c.detail ? (
                                <span className="block text-text-subtle">{c.detail}</span>
                              ) : null}
                            </span>
                          </li>
                        ))}
                      </ol>
                    </div>
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      )}
      <ExportDialog
        open={creating}
        onClose={() => setCreating(false)}
        onDone={() =>
          toast({ title: 'Export requested. Someone else must approve it.', tone: 'success' })
        }
      />
      <ReasonDialog
        open={!!deciding}
        optional
        title={deciding?.approve ? 'Approve this export?' : 'Reject this export?'}
        description={
          deciding?.approve
            ? 'Approving generates the pack now. You confirm you checked the legal basis.'
            : 'The requester sees your note.'
        }
        confirm={deciding?.approve ? 'Approve and generate' : 'Reject'}
        onClose={() => setDeciding(null)}
        onConfirm={async (note) => {
          await api.decide(deciding!.e.id, deciding!.approve, note);
          toast({
            title: deciding!.approve ? 'Approved. The pack is being generated.' : 'Rejected',
            tone: 'success',
          });
        }}
      />
    </Section>
  );
}

function ExportDialog({
  open,
  onClose,
  onDone,
}: {
  open: boolean;
  onClose: () => void;
  onDone: () => void;
}) {
  const api = useComplianceApi();
  const [authority, setAuthority] = React.useState('');
  const [ref, setRef] = React.useState('');
  const [provision, setProvision] = React.useState('');
  const [reason, setReason] = React.useState('');
  const [scope, setScope] = React.useState<ComplianceScope>(emptyScope);
  const [attachments, setAttachments] = React.useState(true);
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState<string | null>(null);
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title="Ask for an evidence export"
        description="Record the legal basis. A second authorised person approves before anything is produced."
        className="w-[min(680px,calc(100vw-2rem))]"
      >
        <form
          className="grid gap-3"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setErr(null);
            try {
              await api.createExport({
                scope,
                includeAttachments: attachments,
                legalBasis: {
                  authority,
                  referenceNumber: ref,
                  provision,
                  documentDate: null,
                  documentDescription: '',
                },
                reason,
              });
              onDone();
              onClose();
            } catch (x) {
              setErr(errorText(x));
            } finally {
              setBusy(false);
            }
          }}
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Authority" htmlFor="ex-auth" hint="Court, agency or regulator asking">
              <Input
                id="ex-auth"
                value={authority}
                onChange={(e) => setAuthority(e.target.value)}
                required
              />
            </Field>
            <Field label="Order or notice number" htmlFor="ex-ref">
              <Input id="ex-ref" value={ref} onChange={(e) => setRef(e.target.value)} required />
            </Field>
          </div>
          <Field
            label="Legal provision (optional)"
            htmlFor="ex-prov"
            hint="For example: BNSS 2023 s.94"
          >
            <Input id="ex-prov" value={provision} onChange={(e) => setProvision(e.target.value)} />
          </Field>
          <Field label="Reason" htmlFor="ex-reason">
            <TextArea
              id="ex-reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              required
            />
          </Field>
          <ScopePicker value={scope} onChange={setScope} />
          <label className="flex items-center gap-2 text-meta text-text">
            <input
              type="checkbox"
              checked={attachments}
              onChange={(e) => setAttachments(e.target.checked)}
            />{' '}
            Include files sent in these conversations
          </label>
          {err ? <p className="text-meta text-danger">{err}</p> : null}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" loading={busy}>
              Send for approval
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ─── retention ──────────────────────────────────────────────────────────────

function RetentionTab() {
  const api = useComplianceApi();
  const ctx = useCtx();
  const { toast } = useToast();
  const { data, error } = useLoad<RetentionPolicy>(() => api.retention(), ['retention']);
  const [draft, setDraft] = React.useState<RetentionPolicy | null>(null);
  React.useEffect(() => setDraft(data), [data]);
  if (!draft) return <Loading error={error} />;
  const edit = ctx.can('compliance.retention');
  const num = (k: keyof RetentionPolicy, label: string, hint: string, unit = 'days') => (
    <Field label={label} htmlFor={`ret-${k}`} hint={hint}>
      <div className="flex items-center gap-2">
        <Input
          id={`ret-${k}`}
          type="number"
          min={k === 'incrementalEveryHours' ? 0 : 1}
          className="w-32"
          disabled={!edit}
          value={String(draft[k])}
          onChange={(e) => setDraft({ ...draft, [k]: Number(e.target.value) })}
        />
        <span className="text-meta text-text-muted">{unit}</span>
      </div>
    </Field>
  );
  return (
    <Section
      title="Retention"
      hint="Records are not kept forever by default. Set periods to match your contracts and the laws that apply to you; legal holds override them. These periods apply to the encrypted archive, backups and evidence packs. Messages in the app stay until people delete them."
      action={
        edit ? (
          <Button
            onClick={async () => {
              try {
                await api.setRetention(draft);
                toast({ title: 'Retention saved', tone: 'success' });
              } catch (x) {
                toast({ title: errorText(x), tone: 'danger' });
              }
            }}
          >
            Save
          </Button>
        ) : null
      }
    >
      <div className="grid gap-6 rounded-xl border border-border bg-surface p-5 md:grid-cols-2">
        <label className="flex items-start gap-2 md:col-span-2">
          <input
            type="checkbox"
            disabled={!edit}
            checked={draft.archiveEnabled}
            onChange={(e) => setDraft({ ...draft, archiveEnabled: e.target.checked })}
            className="mt-1"
          />
          <span>
            <span className="text-label text-text">
              Keep an encrypted archive of every message version
            </span>
            <span className="block text-meta text-text-muted">
              Needed for legal holds and evidence exports to include deleted and edited messages.
            </span>
          </span>
        </label>
        {num(
          'archiveDays',
          'Archive kept for',
          `Currently ${days(draft.archiveDays)}. Older copies are deleted unless a hold covers them.`,
        )}
        {num(
          'exportDays',
          'Evidence packs kept for',
          'Generated packs are deleted after this; their record and custody log stay.',
        )}
        <label className="flex items-start gap-2 md:col-span-2">
          <input
            type="checkbox"
            disabled={!edit}
            checked={draft.backupsEnabled}
            onChange={(e) => setDraft({ ...draft, backupsEnabled: e.target.checked })}
            className="mt-1"
          />
          <span>
            <span className="text-label text-text">Automatic encrypted backups</span>
          </span>
        </label>
        {num(
          'fullBackupEveryDays',
          'Full backup every',
          'Everything in the workspace, including files.',
        )}
        {num(
          'incrementalEveryHours',
          'Incremental backup every',
          'Only what changed since the last backup (0 = off).',
          'hours',
        )}
        {num(
          'backupDays',
          'Backups kept for',
          'Expired backups are deleted. After a workspace is deleted, its keys are destroyed once its last backup expires.',
        )}
      </div>
    </Section>
  );
}

// ─── backups ────────────────────────────────────────────────────────────────

function BackupsTab() {
  const api = useComplianceApi();
  const ctx = useCtx();
  const { toast } = useToast();
  const { data, error } = useLoad<ComplianceBackup[]>(() => api.backups(), ['backups']);
  const [busy, setBusy] = React.useState<string | null>(null);
  const [restore, setRestore] = React.useState<ComplianceBackup | null>(null);
  const run = async (kind: 'full' | 'incremental') => {
    setBusy(kind);
    try {
      const b = await api.runBackup(kind);
      toast({
        title:
          b.status === 'ready' ? `Backup done (${size(b.sizeBytes)})` : `Backup failed: ${b.error}`,
        tone: b.status === 'ready' ? 'success' : 'danger',
      });
    } catch (x) {
      toast({ title: errorText(x), tone: 'danger' });
    } finally {
      setBusy(null);
    }
  };
  return (
    <Section
      title="Backups & restore"
      hint="Encrypted with this workspace’s key in 1 MB authenticated chunks, then read back and checked. Restore brings back only what is missing, with original ids, senders, timestamps and order; it never overwrites what exists now."
      action={
        ctx.can('compliance.backups') ? (
          <div className="flex gap-2">
            <Button
              variant="outline"
              loading={busy === 'incremental'}
              onClick={() => void run('incremental')}
            >
              Incremental backup
            </Button>
            <Button loading={busy === 'full'} onClick={() => void run('full')}>
              Full backup now
            </Button>
          </div>
        ) : null
      }
    >
      {!data ? (
        <Loading error={error} />
      ) : !data.length ? (
        <StateView
          state="empty"
          title="No backups yet"
          description="The first full backup runs within the hour, or start one now."
        />
      ) : (
        <div className="overflow-x-auto rounded-xl border border-border">
          <table className="w-full text-left text-meta">
            <thead className="bg-surface-raised text-text-subtle">
              <tr>
                <th className="px-3 py-2 font-medium">Started</th>
                <th className="px-3 py-2 font-medium">Kind</th>
                <th className="px-3 py-2 font-medium">Size</th>
                <th className="px-3 py-2 font-medium">Contents</th>
                <th className="px-3 py-2 font-medium">Check</th>
                <th className="px-3 py-2 font-medium">Kept until</th>
                <th className="px-3 py-2" />
              </tr>
            </thead>
            <tbody>
              {data.map((b) => (
                <tr key={b.id} className="border-t border-border text-text-muted">
                  <td className="px-3 py-2 text-text">{when(b.startedAt)}</td>
                  <td className="px-3 py-2">
                    <Badge tone={b.kind === 'full' ? 'accent' : 'neutral'}>
                      {b.kind === 'full' ? 'Full' : 'Incremental'}
                    </Badge>
                    {b.trigger === 'manual' ? (
                      <span className="ml-1 text-text-subtle">manual</span>
                    ) : null}
                  </td>
                  <td className="px-3 py-2">
                    {b.status === 'ready' ? size(b.sizeBytes) : b.status}
                  </td>
                  <td className="px-3 py-2">
                    {(b.counts.messages ?? 0).toLocaleString()} messages ·{' '}
                    {(b.counts.files ?? 0).toLocaleString()} files
                  </td>
                  <td className="px-3 py-2">
                    {b.verifyResult === 'ok' ? (
                      <Badge tone="success">Verified {when(b.verifiedAt)}</Badge>
                    ) : b.verifyResult === 'failed' ? (
                      <Badge tone="danger">{b.verifyError}</Badge>
                    ) : b.status === 'failed' ? (
                      <Badge tone="danger">{b.error}</Badge>
                    ) : (
                      '—'
                    )}
                  </td>
                  <td className="px-3 py-2">{when(b.expiresAt)}</td>
                  <td className="px-3 py-2 text-right">
                    {ctx.can('compliance.backups') && b.status === 'ready' ? (
                      <div className="flex justify-end gap-1">
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() =>
                            void api.verifyBackup(b.id).then((r) =>
                              toast({
                                title:
                                  r.verifyResult === 'ok'
                                    ? 'Backup verified'
                                    : `Check failed: ${r.verifyError}`,
                                tone: r.verifyResult === 'ok' ? 'success' : 'danger',
                              }),
                            )
                          }
                        >
                          Verify
                        </Button>
                        <Button size="sm" variant="outline" onClick={() => setRestore(b)}>
                          Restore…
                        </Button>
                      </div>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <RestoreDialog backup={restore} onClose={() => setRestore(null)} />
    </Section>
  );
}

function RestoreDialog({
  backup,
  onClose,
}: {
  backup: ComplianceBackup | null;
  onClose: () => void;
}) {
  const api = useComplianceApi();
  const ctx = useCtx();
  const { toast } = useToast();
  const [ids, setIds] = React.useState<string[]>([]);
  const [reason, setReason] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  return (
    <Dialog open={!!backup} onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title="Restore from backup"
        description={
          backup ? `Backup of ${when(backup.startedAt)}. Only missing records come back.` : ''
        }
        className="w-[min(640px,calc(100vw-2rem))]"
      >
        <div className="grid gap-3">
          <p className="text-meta text-text-muted">
            Pick conversations to restore, or none to restore everything missing in the workspace.
          </p>
          <div className="flex max-h-44 flex-wrap gap-1.5 overflow-y-auto rounded-md border border-border p-2">
            {ctx.conversations.map((c) => (
              <button
                key={c.conversationId}
                type="button"
                onClick={() =>
                  setIds(
                    ids.includes(c.conversationId)
                      ? ids.filter((x) => x !== c.conversationId)
                      : [...ids, c.conversationId],
                  )
                }
                className={cn(
                  'rounded-full border px-2.5 py-1 text-meta',
                  ids.includes(c.conversationId)
                    ? 'border-accent bg-accent-soft text-accent'
                    : 'border-border text-text-muted',
                )}
              >
                {conversationTitle(c, ctx.myId, ctx.directory)}
              </button>
            ))}
          </div>
          <TextArea
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Reason (for the audit log)"
            aria-label="Reason"
          />
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button
              loading={busy}
              disabled={reason.trim().length < 5}
              onClick={async () => {
                setBusy(true);
                try {
                  const r = await api.restore({
                    backupId: backup!.id,
                    conversationIds: ids,
                    reason,
                    mode: 'missing-only',
                  });
                  const n = Object.values(r.restored).reduce((a, b) => a + b, 0);
                  toast({
                    title: n
                      ? `Restored ${r.restored.messages ?? 0} messages and ${n - (r.restored.messages ?? 0)} other records`
                      : 'Nothing was missing',
                    tone: 'success',
                  });
                  onClose();
                } catch (x) {
                  toast({ title: errorText(x), tone: 'danger' });
                } finally {
                  setBusy(false);
                }
              }}
            >
              Restore
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ─── encryption ─────────────────────────────────────────────────────────────

function EncryptionTab() {
  const api = useComplianceApi();
  const ctx = useCtx();
  const { toast } = useToast();
  const { data: o } = useLoad<ComplianceOverview>(() => api.overview(), ['keys']);
  const { data: keys, error } = useLoad(() => api.keys(), ['keys']);
  const [confirm, setConfirm] = React.useState(false);
  if (!keys || !o) return <Loading error={error} />;
  return (
    <Section
      title="Encryption"
      hint="Envelope encryption: this workspace has its own AES-256 data keys, wrapped by a master key that lives only in the server’s environment. Wrapped keys are kept in a separate key store, never next to the data."
      action={
        ctx.can('compliance.keys') ? (
          <Button variant="outline" onClick={() => setConfirm(true)}>
            <KeyRound className="mr-1.5 size-4" />
            Rotate key
          </Button>
        ) : null
      }
    >
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-border bg-surface p-4 text-meta text-text-muted">
          <Row k="Data at rest" v="AES-256-GCM (authenticated)" />
          <Row
            k="Master key"
            v={
              o.encryption.masterKeySource === 'env'
                ? 'Set by your server (COMPLIANCE_MASTER_KEY)'
                : o.encryption.masterKeySource === 'derived'
                  ? 'Derived from SETTINGS_ENCRYPTION_KEY'
                  : 'Development key (set COMPLIANCE_MASTER_KEY)'
            }
          />
          <Row k="Key store" v={o.encryption.keyStore} />
          <Row k="In transit" v={o.encryption.inTransit} />
          <Row
            k="Bound to this workspace"
            v="Yes (workspace id is authenticated with every record)"
          />
        </div>
        <div className="rounded-xl border border-border bg-surface p-4">
          <p className="mb-2 text-label text-text">Key versions</p>
          {keys.versions.length ? (
            keys.versions.map((k) => (
              <div key={k.version} className="flex items-center gap-2 py-1 text-meta">
                <KeyRound className="size-3.5 text-text-subtle" />
                <span className="text-text">Version {k.version}</span>
                <Badge tone={k.status === 'active' ? 'success' : 'neutral'}>
                  {k.status === 'active' ? 'In use' : 'Retired (still decrypts)'}
                </Badge>
                <span className="ml-auto text-text-subtle">{when(k.createdAt)}</span>
              </div>
            ))
          ) : (
            <p className="text-meta text-text-muted">
              The first key is created when the archive first stores something.
            </p>
          )}
        </div>
      </div>
      <p className="text-meta text-text-subtle">
        What this protects: archive copies, backups and evidence packs are unreadable without the
        master key. Live messages stay readable by the server so search, link previews and sync
        work; encrypt the database disk too (see docs/compliance.md). This is not end-to-end
        encryption.
      </p>
      <ReasonDialog
        open={confirm}
        optional
        title="Rotate this workspace’s key?"
        description="New data uses a new key straight away and the archive is re-encrypted in the background. Older backups keep opening with the retired key."
        confirm="Rotate key"
        onClose={() => setConfirm(false)}
        onConfirm={async () => {
          await api.rotate();
          toast({ title: 'Key rotated', tone: 'success' });
        }}
      />
    </Section>
  );
}

// ─── audit ──────────────────────────────────────────────────────────────────

function AuditTab() {
  const api = useComplianceApi();
  const { toast } = useToast();
  const [q, setQ] = React.useState('');
  const { data, error, reload } = useLoad<ComplianceAuditRow[]>(() => api.audit(''), ['audit']);
  const [rows, setRows] = React.useState<ComplianceAuditRow[] | null>(null);
  const [verify, setVerify] = React.useState<{
    ok: boolean;
    checked: number;
    reason: string | null;
    verifiedAt: string;
    anchorOk: boolean | null;
  } | null>(null);
  const [busy, setBusy] = React.useState(false);
  React.useEffect(() => setRows(data), [data]);
  return (
    <Section
      title="Audit log"
      hint="Every entry is linked into a SHA-256 hash chain a few seconds after it is written, and the chain head is anchored hourly in the key store. Verifying recomputes the whole chain: any edited, removed or reordered entry is found."
      action={
        <Button
          loading={busy}
          onClick={async () => {
            setBusy(true);
            try {
              setVerify(await api.verifyAudit());
              reload();
            } catch (x) {
              toast({ title: errorText(x), tone: 'danger' });
            } finally {
              setBusy(false);
            }
          }}
        >
          <ShieldCheck className="mr-1.5 size-4" />
          Verify chain
        </Button>
      }
    >
      {verify ? (
        <div
          className={cn(
            'flex items-start gap-2 rounded-xl border p-3 text-meta',
            verify.ok
              ? 'border-success/40 bg-success/10 text-text'
              : 'border-danger/40 bg-danger/10 text-text',
          )}
        >
          {verify.ok ? (
            <BadgeCheck className="size-4 text-success" />
          ) : (
            <CircleAlert className="size-4 text-danger" />
          )}
          {verify.ok
            ? `Chain intact: ${verify.checked.toLocaleString()} entries checked${verify.anchorOk ? ', and it matches its signed anchor' : ''}.`
            : `Tampering found: ${verify.reason}`}
          <span className="ml-auto text-text-subtle">{when(verify.verifiedAt)}</span>
        </div>
      ) : null}
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void api.audit(q).then(setRows);
        }}
      >
        <Input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Filter by action, e.g. export or hold"
          aria-label="Filter"
        />
        <Button type="submit" variant="outline">
          Filter
        </Button>
      </form>
      {!rows ? (
        <Loading error={error} />
      ) : (
        <div className="overflow-x-auto rounded-xl border border-border">
          <table className="w-full text-left text-meta">
            <thead className="bg-surface-raised text-text-subtle">
              <tr>
                <th className="px-3 py-2 font-medium">When</th>
                <th className="px-3 py-2 font-medium">Who</th>
                <th className="px-3 py-2 font-medium">What</th>
                <th className="px-3 py-2 font-medium">Chain</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="border-t border-border text-text-muted">
                  <td className="whitespace-nowrap px-3 py-2">{when(r.at)}</td>
                  <td className="px-3 py-2 text-text">{r.actor}</td>
                  <td className="px-3 py-2">{COMPLIANCE_ACTION_LABELS[r.action] ?? r.action}</td>
                  <td className="px-3 py-2">
                    {r.sealed ? (
                      <span className="inline-flex items-center gap-1">
                        <Lock className="size-3 text-success" />#{r.chainSeq}{' '}
                        <code className="text-[11px] text-text-subtle">
                          {r.hash?.slice(0, 12)}…
                        </code>
                      </span>
                    ) : (
                      <span className="text-text-subtle">sealing…</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Section>
  );
}

// ─── incidents ──────────────────────────────────────────────────────────────

function IncidentsTab() {
  const api = useComplianceApi();
  const ctx = useCtx();
  const { toast } = useToast();
  const { data, error } = useLoad<SecurityIncident[]>(() => api.incidents(), ['incidents']);
  const [open, setOpen] = React.useState(false);
  const [title, setTitle] = React.useState('');
  const [severity, setSeverity] = React.useState<'low' | 'medium' | 'high' | 'critical'>('medium');
  const [pd, setPd] = React.useState(false);
  const [desc, setDesc] = React.useState('');
  return (
    <Section
      title="Security incidents"
      hint="Keep a record of security incidents. CERT-In expects reportable incidents within 6 hours of noticing them, and a personal data breach must be reported to the Data Protection Board and the people affected under the DPDP Rules. Confirm with your legal team which apply."
      action={
        ctx.can('compliance.incidents') ? (
          <Button onClick={() => setOpen(true)}>Record an incident</Button>
        ) : null
      }
    >
      {!data ? (
        <Loading error={error} />
      ) : !data.length ? (
        <StateView state="empty" title="No incidents recorded" />
      ) : (
        <div className="grid gap-3">
          {data.map((i) => {
            const overdue =
              !i.certInReportedAt &&
              i.status !== 'resolved' &&
              Date.now() > new Date(i.certInReportDue).getTime();
            return (
              <div key={i.id} className="rounded-xl border border-border bg-surface p-4">
                <div className="flex flex-wrap items-center gap-2">
                  <Siren
                    className={cn(
                      'size-4',
                      i.severity === 'critical' || i.severity === 'high'
                        ? 'text-danger'
                        : 'text-warning',
                    )}
                  />
                  <p className="text-label text-text">{i.title}</p>
                  <Badge
                    tone={i.severity === 'critical' || i.severity === 'high' ? 'danger' : 'warning'}
                  >
                    {i.severity}
                  </Badge>
                  <Badge tone={i.status === 'resolved' ? 'success' : 'neutral'}>{i.status}</Badge>
                  {overdue ? <Badge tone="danger">CERT-In report overdue</Badge> : null}
                  {ctx.can('compliance.incidents') && i.status !== 'resolved' ? (
                    <div className="ml-auto flex gap-2">
                      {!i.certInReportedAt ? (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() =>
                            void api.updateIncident(i.id, {
                              certInReportedAt: new Date().toISOString(),
                              note: 'Reported to CERT-In',
                            })
                          }
                        >
                          Mark reported to CERT-In
                        </Button>
                      ) : null}
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() =>
                          void api.updateIncident(i.id, { status: 'resolved', note: 'Resolved' })
                        }
                      >
                        Resolve
                      </Button>
                    </div>
                  ) : null}
                </div>
                <p className="mt-1 text-meta text-text-muted">
                  Noticed {when(i.detectedAt)} · CERT-In due {when(i.certInReportDue)}
                  {i.certInReportedAt ? ` · reported ${when(i.certInReportedAt)}` : ''}
                  {i.personalDataAffected ? ' · personal data affected' : ''}
                </p>
                {i.description ? (
                  <p className="mt-1 text-meta text-text-muted">{i.description}</p>
                ) : null}
              </div>
            );
          })}
        </div>
      )}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent title="Record an incident">
          <form
            className="grid gap-3"
            onSubmit={async (e) => {
              e.preventDefault();
              try {
                await api.createIncident({
                  title,
                  severity,
                  detectedAt: new Date().toISOString(),
                  description: desc,
                  personalDataAffected: pd,
                });
                setOpen(false);
                setTitle('');
                setDesc('');
                toast({ title: 'Incident recorded', tone: 'success' });
              } catch (x) {
                toast({ title: errorText(x), tone: 'danger' });
              }
            }}
          >
            <Field label="What happened" htmlFor="inc-title">
              <Input
                id="inc-title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                required
              />
            </Field>
            <Field label="Severity" htmlFor="inc-sev">
              <select
                id="inc-sev"
                value={severity}
                onChange={(e) => setSeverity(e.target.value as typeof severity)}
                className="h-10 rounded-md border border-border bg-surface px-3 text-body text-text"
              >
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
                <option value="critical">Critical</option>
              </select>
            </Field>
            <TextArea
              value={desc}
              onChange={(e) => setDesc(e.target.value)}
              placeholder="Details"
              aria-label="Details"
            />
            <label className="flex items-center gap-2 text-meta text-text">
              <input type="checkbox" checked={pd} onChange={(e) => setPd(e.target.checked)} />{' '}
              Personal data may be affected
            </label>
            <div className="flex justify-end">
              <Button type="submit">Record</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </Section>
  );
}

// ─── people & roles ─────────────────────────────────────────────────────────

function PeopleTab() {
  const api = useComplianceApi();
  const ctx = useCtx();
  const { toast } = useToast();
  const { data, error } = useLoad<ComplianceGrant[]>(() => api.grants(), ['grants']);
  const [adding, setAdding] = React.useState(false);
  const members = [...ctx.directory.values()].filter(
    (u) => u.role !== 'owner' && u.role !== 'guest' && u.status !== 'deactivated',
  );
  const setRoles = async (userId: string, roles: ComplianceRole[]) => {
    try {
      await api.setGrant(userId, { roles, permissions: [] });
      toast({ title: roles.length ? 'Access updated' : 'Access removed', tone: 'success' });
    } catch (x) {
      toast({ title: errorText(x), tone: 'danger' });
    }
  };
  return (
    <Section
      title="People & roles"
      hint="Only the workspace owner gives compliance roles. Organization admins have no access here unless the owner adds them; members never see this area. Two different people are needed to produce an evidence export."
      action={
        ctx.me.owner ? (
          <Button onClick={() => setAdding(true)}>
            <UserCog className="mr-1.5 size-4" />
            Give a role
          </Button>
        ) : null
      }
    >
      <div className="grid gap-3 md:grid-cols-3">
        {COMPLIANCE_ROLES.map((r) => (
          <div key={r} className="rounded-xl border border-border bg-surface p-3">
            <p className="text-label text-text">{COMPLIANCE_ROLE_INFO[r].label}</p>
            <p className="text-meta text-text-muted">{COMPLIANCE_ROLE_INFO[r].description}</p>
          </div>
        ))}
      </div>
      {!data ? (
        <Loading error={error} />
      ) : (
        <div className="overflow-hidden rounded-xl border border-border">
          {data.map((g) => (
            <div
              key={g.userId}
              className="flex flex-wrap items-center gap-3 border-b border-border px-4 py-3 last:border-0"
            >
              <div className="min-w-0 flex-1">
                <p className="text-label text-text">
                  <PersonLink userId={g.userId} name={g.displayName} />
                </p>
                <p className="text-meta text-text-subtle">
                  {g.email} ·{' '}
                  {g.tenantRole === 'owner'
                    ? 'Workspace owner (full access)'
                    : g.effective.map((p) => COMPLIANCE_PERMISSION_INFO[p]).join(' · ')}
                </p>
              </div>
              {g.tenantRole === 'owner' ? (
                <Badge tone="accent">Owner</Badge>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {COMPLIANCE_ROLES.map((r) => (
                    <button
                      key={r}
                      disabled={!ctx.me.owner}
                      onClick={() =>
                        void setRoles(
                          g.userId,
                          g.roles.includes(r) ? g.roles.filter((x) => x !== r) : [...g.roles, r],
                        )
                      }
                      className={cn(
                        'rounded-full border px-2.5 py-1 text-meta disabled:cursor-default',
                        g.roles.includes(r)
                          ? 'border-accent bg-accent-soft text-accent'
                          : 'border-border text-text-muted',
                      )}
                    >
                      {COMPLIANCE_ROLE_INFO[r].label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
      <Dialog open={adding} onOpenChange={setAdding}>
        <DialogContent
          title="Give a compliance role"
          description="Pick a person, then a role. You can change or remove it any time."
        >
          <div className="flex max-h-72 flex-col gap-1 overflow-y-auto">
            {members.map((u) => (
              <div
                key={u.userId}
                className="flex items-center gap-2 rounded-md px-2 py-1.5 hover:bg-surface-raised"
              >
                <span className="min-w-0 flex-1 truncate text-label text-text">
                  <PersonLink userId={u.userId} name={u.displayName} />
                </span>
                {COMPLIANCE_ROLES.map((r) => (
                  <Button
                    key={r}
                    size="sm"
                    variant="outline"
                    onClick={async () => {
                      const cur = data?.find((g) => g.userId === u.userId)?.roles ?? [];
                      await setRoles(u.userId, [...new Set([...cur, r])]);
                      setAdding(false);
                    }}
                  >
                    {COMPLIANCE_ROLE_INFO[r].label.split(' ')[0]}
                  </Button>
                ))}
              </div>
            ))}
          </div>
        </DialogContent>
      </Dialog>
    </Section>
  );
}
