'use client';
import * as React from 'react';
import {
  Briefcase,
  Building2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Crown,
  Fingerprint,
  KeyRound,
  Laptop,
  Link2,
  LogIn,
  MonitorSmartphone,
  Search,
  RotateCcw,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Trash2,
  UserRound,
  Users,
  XCircle,
} from 'lucide-react';
import {
  ORG_ROLE_INFO,
  platformCan,
  signInMethodLabel,
  type DirectoryActivity,
  type DirectoryPage,
  type DirectoryPerson,
  type DirectoryPersonDetail,
  type DirectoryQuery,
  type DirectorySpace,
  type PlatformMe,
  type SignInMethod,
} from '@sampledge/contracts';
import {
  Avatar,
  Badge,
  Button,
  Dialog,
  DialogContent,
  Input,
  StateView,
  cn,
  useToast,
} from '@sampledge/ui';
import { toApiUrl } from '@/lib/config';
import { AccountStateBadge } from '../workspace/account-actions';
import { AccountFeatures } from '../plans/account-features';
import { errorText, usePlatformApi, usePlatformChange } from './api';
import { day, when } from './console';
import { DeleteAccountDialog } from './delete-account';
import { AccountSwitchFor } from './safety-switch';

/** Brand colours for social providers; unknown providers use the accent colour. */
const PROVIDER_COLORS: Record<string, string> = {
  google: '#4285F4',
  linkedin: '#0A66C2',
  'linkedin-openid-connect': '#0A66C2',
  facebook: '#1877F2',
  instagram: '#E4405F',
  x: '#111111',
  twitter: '#111111',
  apple: '#111111',
  microsoft: '#00A4EF',
  github: '#24292F',
};

const ago = (iso: string | null) => {
  if (!iso) return 'Never';
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return 'Just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86_400) return `${Math.floor(s / 3600)} h ago`;
  if (s < 30 * 86_400) return `${Math.floor(s / 86_400)} d ago`;
  return day(iso);
};

/** A small chip for one sign-in method: password, company SSO, or a social provider. */
export function MethodChip({ m, compact }: { m: SignInMethod; compact?: boolean }) {
  if (m.kind === 'social') {
    const c = PROVIDER_COLORS[m.provider ?? ''] ?? 'var(--sc-color-accent)';
    return (
      <span
        className="inline-flex h-6 items-center gap-1.5 rounded-full border border-border bg-surface px-2 text-meta text-text"
        title={`Signs in with ${m.label}`}
      >
        <span
          className="grid size-4 place-items-center rounded-full text-[9px] font-bold text-white"
          style={{ background: c }}
          aria-hidden
        >
          {m.label.charAt(0)}
        </span>
        {compact ? null : m.label}
      </span>
    );
  }
  const Icon = m.kind === 'sso' ? Building2 : KeyRound;
  return (
    <span
      className="inline-flex h-6 items-center gap-1.5 rounded-full border border-border bg-surface px-2 text-meta text-text-muted"
      title={m.label}
    >
      <Icon className="size-3.5" aria-hidden />
      {compact ? null : m.kind === 'sso' ? 'SSO' : 'Password'}
    </span>
  );
}

function Segmented<T extends string>({
  value,
  onChange,
  options,
  label,
}: {
  value: T;
  onChange: (v: T) => void;
  options: { id: T; label: string }[];
  label: string;
}) {
  return (
    <div
      role="tablist"
      aria-label={label}
      className="flex w-fit max-w-full gap-0.5 overflow-x-auto rounded-md border border-border bg-surface p-0.5 scroll-fade-x"
    >
      {options.map((o) => (
        <button
          key={o.id}
          role="tab"
          aria-selected={value === o.id}
          onClick={() => onChange(o.id)}
          className={cn(
            'h-7 shrink-0 rounded-sm px-2.5 text-meta transition-colors',
            value === o.id
              ? 'bg-surface-raised font-medium text-text shadow-sm'
              : 'text-text-muted hover:text-text',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

const selectCls =
  'h-8 rounded-md border border-border bg-surface px-2 text-meta text-text focus:outline-none focus:ring-2 focus:ring-accent/40';

/**
 * Users & identity: everyone on SampConnect, work and personal, with how they sign in, when
 * they last did, and their devices. With `tenantId` it lists one workspace, owner first.
 * Passwords are never shown: only whether one is set.
 */
export function UsersTab({
  me,
  online,
  tenantId,
  onOpenOrg,
}: {
  me: PlatformMe;
  online: boolean;
  tenantId?: string;
  onOpenOrg?: (tenantId: string) => void;
}) {
  const api = usePlatformApi();
  const [q, setQ] = React.useState('');
  const [term, setTerm] = React.useState('');
  const [space, setSpace] = React.useState<DirectorySpace>('all');
  const [method, setMethod] = React.useState<NonNullable<DirectoryQuery['method']>>('any');
  const [activity, setActivity] = React.useState<DirectoryActivity>('any');
  const [role, setRole] = React.useState<NonNullable<DirectoryQuery['role']>>('any');
  const [status, setStatus] = React.useState<NonNullable<DirectoryQuery['status']>>('any');
  const [removing, setRemoving] = React.useState<DirectoryPerson | null>(null);
  const { toast } = useToast();
  const canDelete = platformCan(me.role, 'orgs.manage') && online;
  const [page, setPage] = React.useState(1);
  const [data, setData] = React.useState<DirectoryPage | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [open, setOpen] = React.useState<DirectoryPerson | null>(null);

  React.useEffect(() => {
    const t = setTimeout(() => setTerm(q.trim()), 250);
    return () => clearTimeout(t);
  }, [q]);
  React.useEffect(() => setPage(1), [term, space, method, activity, role, status]);
  const load = React.useCallback(() => {
    api
      .people({
        q: term || undefined,
        space: tenantId ? 'all' : space,
        tenantId,
        method,
        activity,
        role,
        status,
        page,
        limit: 25,
      })
      .then((x) => {
        setData(x);
        setError(null);
      })
      .catch((e) => setError(errorText(e)));
  }, [api, term, space, tenantId, method, activity, role, status, page]);
  React.useEffect(load, [load]);
  usePlatformChange(['orgs', 'billing', 'entitlements'], (t) =>
    !tenantId || !t || t === tenantId ? load() : undefined,
  );

  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;
  const owner = tenantId ? data?.items.find((p) => p.isOwner) : undefined;

  return (
    <div className="flex flex-col gap-4" data-testid="platform-users">
      {tenantId ? null : (
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="font-display text-h2 text-text">Users & identity</h2>
            <p className="text-meta text-text-muted">
              Everyone on SampConnect: how they sign in, when they last did, and their devices. Find
              anyone here, in an organization or with a personal account, to delete or restore them.
              Passwords are never shown, and opening a person is recorded.
            </p>
          </div>
        </div>
      )}

      {data ? (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <MiniStat icon={Users} label="People" value={data.summary.people} />
          <MiniStat icon={Crown} label="Owners" value={data.summary.owners} tone="#D4A017" />
          <MiniStat
            icon={Clock}
            label="Active this week"
            value={data.summary.active7Days}
            tone="#16A34A"
          />
          <MiniStat
            icon={ShieldCheck}
            label="Two-step on"
            value={data.summary.twoStepOn}
            tone="#7C3AED"
          />
        </div>
      ) : null}

      {owner ? (
        <button
          onClick={() => setOpen(owner)}
          className="flex items-center gap-3 rounded-xl border border-[#D4A017]/40 bg-gradient-to-r from-[#D4A017]/10 to-transparent p-3 text-left transition-colors hover:border-[#D4A017]/70"
        >
          <Avatar
            name={owner.name}
            who={owner.userId}
            src={owner.avatarUrl ? toApiUrl(owner.avatarUrl) : null}
          />
          <div className="min-w-0 flex-1">
            <p className="flex items-center gap-1.5 text-label text-text">
              <Crown className="size-4 text-[#D4A017]" aria-hidden /> {owner.name}
              <span className="text-meta font-normal text-text-subtle">· Workspace owner</span>
            </p>
            <p className="truncate text-meta text-text-muted">
              {owner.email} · last signed in {ago(owner.lastLoginAt)}
            </p>
          </div>
          <div className="hidden flex-wrap gap-1 sm:flex">
            {owner.methods.map((m, i) => (
              <MethodChip key={i} m={m} />
            ))}
          </div>
          <ChevronRight className="size-4 text-text-subtle" aria-hidden />
        </button>
      ) : null}

      <div className="flex flex-col gap-2 rounded-xl border border-border bg-surface p-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[220px] flex-1">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-text-subtle" />
            <Input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search name, email or phone"
              className="h-8 pl-8"
              aria-label="Search people"
            />
          </div>
          {tenantId ? null : (
            <Segmented
              label="Account type"
              value={space}
              onChange={setSpace}
              options={[
                { id: 'all', label: 'Everyone' },
                { id: 'work', label: 'Work' },
                { id: 'personal', label: 'Personal' },
              ]}
            />
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Sign-in method"
            className={selectCls}
            value={method}
            onChange={(e) => setMethod(e.target.value as typeof method)}
          >
            <option value="any">Any sign-in method</option>
            <option value="password">Password</option>
            <option value="sso">Company single sign-on</option>
            <option value="social">Social sign-in</option>
          </select>
          <select
            aria-label="Last active"
            className={selectCls}
            value={activity}
            onChange={(e) => setActivity(e.target.value as DirectoryActivity)}
          >
            <option value="any">Any activity</option>
            <option value="today">Active today</option>
            <option value="7d">Active this week</option>
            <option value="30d">Active this month</option>
            <option value="inactive">Inactive 30+ days</option>
            <option value="never">Never signed in on a device</option>
          </select>
          <select
            aria-label="Role"
            className={selectCls}
            value={role}
            onChange={(e) => setRole(e.target.value as typeof role)}
          >
            <option value="any">Any role</option>
            <option value="owner">Owners</option>
            <option value="admin">Admins</option>
            <option value="member">Members</option>
            <option value="guest">Guests</option>
          </select>
          <select
            aria-label="Account state"
            className={selectCls}
            value={status}
            onChange={(e) => setStatus(e.target.value as typeof status)}
          >
            <option value="any">Any state</option>
            <option value="active">Active</option>
            <option value="deactivated">Switched off</option>
            <option value="archived">Archived (deleted)</option>
          </select>
          {data ? (
            <span className="ml-auto text-meta text-text-subtle">
              {data.total.toLocaleString()} {data.total === 1 ? 'person' : 'people'}
            </span>
          ) : null}
        </div>
      </div>

      {!data ? (
        error ? (
          <StateView
            state={online ? 'error' : 'offline'}
            description={error}
            action={
              <Button variant="secondary" onClick={load}>
                Try again
              </Button>
            }
          />
        ) : (
          <StateView state="loading" title="Loading people" />
        )
      ) : data.items.length === 0 ? (
        <StateView state="empty" title="Nobody matches" description="Try another filter." />
      ) : (
        <div className="overflow-hidden rounded-xl border border-border bg-surface">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[880px] text-left text-label font-normal">
              <thead className="border-b border-border bg-surface-raised/60 text-meta text-text-subtle">
                <tr>
                  <th className="px-3 py-2 font-medium">Person</th>
                  <th className="px-3 py-2 font-medium">{tenantId ? 'Role' : 'Workspace'}</th>
                  <th className="px-3 py-2 font-medium">Signs in with</th>
                  <th className="px-3 py-2 font-medium">Last sign-in</th>
                  <th className="px-3 py-2 font-medium">Last seen</th>
                  <th className="px-3 py-2 text-right font-medium">Devices</th>
                  <th className="px-3 py-2 font-medium">Plan</th>
                  {canDelete ? (
                    <th className="px-3 py-2">
                      <span className="sr-only">Delete</span>
                    </th>
                  ) : null}
                </tr>
              </thead>
              <tbody>
                {data.items.map((p) => (
                  <tr
                    key={`${p.tenantId}:${p.userId}`}
                    onClick={() => setOpen(p)}
                    className="cursor-pointer border-b border-border/60 transition-colors last:border-0 hover:bg-surface-raised/60"
                  >
                    <td className="px-3 py-2">
                      <div className="flex items-center gap-2.5">
                        <Avatar
                          size="sm"
                          name={p.name}
                          who={p.userId}
                          src={p.avatarUrl ? toApiUrl(p.avatarUrl) : null}
                        />
                        <div className="min-w-0">
                          <p className="flex items-center gap-1 truncate text-text">
                            {p.name}
                            {p.isOwner ? (
                              <Crown
                                className="size-3.5 shrink-0 text-[#D4A017]"
                                aria-label="Owner"
                              />
                            ) : null}
                            {p.state !== 'active' ? (
                              <AccountStateBadge account={{ state: p.state, hold: null }} />
                            ) : null}
                          </p>
                          <p className="max-w-[240px] truncate text-meta text-text-subtle">
                            {p.socialSideOf?.email || p.email}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="px-3 py-2">
                      {tenantId ? (
                        <span className="text-text-muted">{ORG_ROLE_INFO[p.orgRole].label}</span>
                      ) : (
                        <div className="min-w-0">
                          <span className="flex items-center gap-1.5 text-text">
                            {p.space === 'personal' ? (
                              <UserRound className="size-3.5 text-accent-2" aria-hidden />
                            ) : (
                              <Briefcase className="size-3.5 text-accent" aria-hidden />
                            )}
                            {p.space === 'work' && onOpenOrg ? (
                              <span
                                role="link"
                                tabIndex={0}
                                className="max-w-[180px] truncate hover:underline"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onOpenOrg(p.tenantId);
                                }}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    e.stopPropagation();
                                    onOpenOrg(p.tenantId);
                                  }
                                }}
                              >
                                {p.orgName}
                              </span>
                            ) : (
                              <span className="max-w-[180px] truncate">
                                {p.socialSideOf
                                  ? p.socialSideOf.orgName
                                  : p.space === 'personal'
                                    ? 'Personal'
                                    : p.orgName}
                              </span>
                            )}
                          </span>
                          <span className="text-meta text-text-subtle">
                            {p.socialSideOf
                              ? 'Connect side of a work account'
                              : p.space === 'personal'
                                ? 'Personal account'
                                : ORG_ROLE_INFO[p.orgRole].label}
                          </span>
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-2">
                      <div className="flex flex-wrap items-center gap-1">
                        {p.methods.map((m, i) => (
                          <MethodChip key={i} m={m} compact={p.methods.length > 2} />
                        ))}
                        {p.twoStep ? (
                          <span title="Two-step sign-in on">
                            <ShieldCheck
                              className="size-4 text-[#7C3AED]"
                              aria-label="Two-step on"
                            />
                          </span>
                        ) : null}
                      </div>
                    </td>
                    <td className="px-3 py-2">
                      <p className="text-text">{ago(p.lastLoginAt)}</p>
                      <p className="text-meta text-text-subtle">
                        {p.lastLoginMethod ? signInMethodLabel(p.lastLoginMethod) : '—'}
                      </p>
                    </td>
                    <td className="px-3 py-2">
                      <span className="flex items-center gap-1.5 text-text-muted">
                        <span
                          className={cn(
                            'size-2 rounded-full',
                            p.lastSeenAt &&
                              Date.now() - new Date(p.lastSeenAt).getTime() < 86_400_000
                              ? 'bg-success'
                              : p.lastSeenAt &&
                                  Date.now() - new Date(p.lastSeenAt).getTime() < 7 * 86_400_000
                                ? 'bg-warning'
                                : 'bg-border-strong',
                          )}
                          aria-hidden
                        />
                        {ago(p.lastSeenAt)}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums text-text-muted">
                      {p.activeSessions}
                    </td>
                    <td className="px-3 py-2">
                      {p.planName ? (
                        <Badge tone={p.space === 'personal' ? 'success' : 'accent'}>
                          {p.planName}
                        </Badge>
                      ) : (
                        <span className="text-meta text-text-subtle">No plan</span>
                      )}
                    </td>
                    {canDelete ? (
                      <td className="px-3 py-2 text-right">
                        <DeleteButton person={p} onClick={() => setRemoving(p)} />
                      </td>
                    ) : null}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {pages > 1 ? (
            <div className="flex items-center justify-end gap-2 border-t border-border px-3 py-2 text-meta text-text-muted">
              Page {page} of {pages}
              <Button
                size="sm"
                variant="ghost"
                disabled={page <= 1}
                onClick={() => setPage((x) => x - 1)}
                aria-label="Previous page"
              >
                <ChevronLeft />
              </Button>
              <Button
                size="sm"
                variant="ghost"
                disabled={page >= pages}
                onClick={() => setPage((x) => x + 1)}
                aria-label="Next page"
              >
                <ChevronRight />
              </Button>
            </div>
          ) : null}
        </div>
      )}

      <Dialog open={!!open} onOpenChange={(v) => (v ? undefined : setOpen(null))}>
        {open ? (
          <DialogContent
            title={open.name}
            description={
              open.socialSideOf
                ? `Connect side of the work account at ${open.socialSideOf.orgName} · ${open.socialSideOf.email}`
                : `${open.space === 'personal' ? 'Personal account' : open.orgName} · ${open.email}`
            }
            className="w-[min(860px,calc(100vw-2rem))]"
          >
            <PersonDetail
              person={open}
              me={me}
              online={online}
              canEditPlan={platformCan(me.role, 'billing.manage') && online}
              onDelete={canDelete ? () => (setOpen(null), setRemoving(open)) : undefined}
            />
          </DialogContent>
        ) : null}
      </Dialog>
      {removing ? (
        <DeleteAccountDialog
          tenantId={removing.tenantId}
          userId={removing.userId}
          name={removing.name}
          orgName={removing.space === 'personal' ? undefined : removing.orgName}
          onClose={() => setRemoving(null)}
          onDone={(title) => {
            toast({ title, tone: 'success' });
            load();
          }}
        />
      ) : null}
    </div>
  );
}

function DeleteButton({ person, onClick }: { person: DirectoryPerson; onClick: () => void }) {
  const archived = person.state === 'archived';
  return (
    <Button
      size="sm"
      variant="ghost"
      className={archived ? undefined : 'text-danger'}
      aria-label={`${archived ? 'Restore or delete' : 'Delete'} ${person.name}`}
      data-testid={`delete-${person.userId}`}
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
    >
      {archived ? <RotateCcw /> : <Trash2 />}
      {archived ? 'Restore or delete' : 'Delete'}
    </Button>
  );
}

function MiniStat({
  icon: Icon,
  label,
  value,
  tone,
}: {
  icon: React.ComponentType<{ className?: string; style?: React.CSSProperties }>;
  label: string;
  value: number;
  tone?: string;
}) {
  return (
    <div className="flex items-center gap-3 rounded-xl border border-border bg-surface px-3 py-2.5">
      <span
        className="grid size-8 place-items-center rounded-lg"
        style={{ background: `${tone ?? 'var(--sc-color-accent)'}1f` }}
      >
        <Icon className="size-4" style={{ color: tone ?? 'var(--sc-color-accent)' }} />
      </span>
      <div>
        <p className="font-display text-h3 leading-none text-text">{value.toLocaleString()}</p>
        <p className="mt-0.5 text-meta text-text-subtle">{label}</p>
      </div>
    </div>
  );
}

type DetailView = 'identity' | 'sessions' | 'activity' | 'features';

function PersonDetail({
  person,
  me,
  online,
  canEditPlan,
  onDelete,
}: {
  person: DirectoryPerson;
  me: PlatformMe;
  online: boolean;
  canEditPlan: boolean;
  /** Missing when you may not delete accounts. */
  onDelete?: () => void;
}) {
  const api = usePlatformApi();
  const [d, setD] = React.useState<DirectoryPersonDetail | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [view, setView] = React.useState<DetailView>('identity');
  React.useEffect(() => {
    api
      .person(person.tenantId, person.userId)
      .then(setD)
      .catch((e) => setError(errorText(e)));
  }, [api, person.tenantId, person.userId]);

  if (!d)
    return error ? (
      <StateView state="error" description={error} />
    ) : (
      <StateView state="loading" title="Loading" />
    );
  const p = d.person;
  return (
    <div className="flex flex-col gap-4" data-testid="platform-person">
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-border bg-gradient-to-r from-accent/10 via-transparent to-accent-2/10 p-3">
        <Avatar
          size="lg"
          name={p.name}
          who={p.userId}
          src={p.avatarUrl ? toApiUrl(p.avatarUrl) : null}
        />
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-1.5 text-h3 text-text">
            {p.name}
            {p.isOwner ? <Badge tone="warning">Owner</Badge> : null}
            <Badge tone={p.space === 'personal' ? 'success' : 'accent'}>
              {p.socialSideOf ? 'Connect side' : p.space === 'personal' ? 'Personal' : 'Work'}
            </Badge>
            {p.state !== 'active' ? (
              <AccountStateBadge account={{ state: p.state, hold: null }} />
            ) : null}
          </p>
          <p className="truncate text-meta text-text-muted">
            {[
              p.title,
              p.space === 'work' ? `${ORG_ROLE_INFO[p.orgRole].label} at ${p.orgName}` : null,
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>
          <p className="text-meta text-text-subtle">
            Joined {day(p.createdAt)} · plan {p.planName ?? 'none'}
          </p>
        </div>
        {d.linked ? (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface px-2.5 py-1 text-meta text-text-muted">
            <Link2 className="size-3.5" aria-hidden />
            {d.linked.space === 'personal'
              ? 'Also has a Connect side'
              : `Also has a work account at ${d.linked.orgName}`}
          </span>
        ) : null}
        {onDelete ? <DeleteButton person={p} onClick={onDelete} /> : null}
      </div>
      {platformCan(me.role, 'safety.review') ? (
        <AccountSwitchFor tenantId={p.tenantId} userId={p.userId} me={me} online={online} />
      ) : null}

      <Segmented
        label="Person details"
        value={view}
        onChange={setView}
        options={[
          { id: 'identity', label: 'Sign-in & identity' },
          { id: 'sessions', label: `Devices (${d.sessions.filter((s) => s.active).length})` },
          { id: 'activity', label: 'Activity' },
          { id: 'features', label: 'Features & limits' },
        ]}
      />

      {view === 'identity' ? (
        <div className="grid gap-3 md:grid-cols-2">
          <Panel title="Sign-in methods" icon={Fingerprint}>
            <div className="flex flex-wrap gap-1.5">
              {p.methods.length ? (
                p.methods.map((m, i) => <MethodChip key={i} m={m} />)
              ) : (
                <span className="text-meta text-text-subtle">None</span>
              )}
            </div>
            <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 text-meta">
              <dt className="text-text-subtle">Password</dt>
              <dd className="text-text">
                {d.password.set
                  ? `Set${d.password.changedAt ? `, changed ${day(d.password.changedAt)}` : ''}`
                  : 'Not set (signs in socially)'}
                {d.password.mustChange ? ' · must choose a new one' : ''}
              </dd>
              <dt className="text-text-subtle">Two-step</dt>
              <dd className="text-text">{p.twoStep ? 'On' : 'Off'}</dd>
              <dt className="text-text-subtle">Last sign-in</dt>
              <dd className="text-text">
                {when(p.lastLoginAt)}
                {p.lastLoginMethod ? ` · ${signInMethodLabel(p.lastLoginMethod)}` : ''}
              </dd>
              <dt className="text-text-subtle">Last seen</dt>
              <dd className="text-text">{when(p.lastSeenAt)}</dd>
            </dl>
            <p className="mt-3 rounded-md bg-surface-raised px-2 py-1.5 text-meta text-text-subtle">
              Passwords are stored as one-way hashes and can never be viewed. Use “Force new
              password” in the organization’s support view if needed.
            </p>
          </Panel>
          <Panel title="Linked social accounts" icon={Sparkles}>
            {d.socialIdentities.length ? (
              <ul className="flex flex-col gap-2">
                {d.socialIdentities.map((s) => (
                  <li key={`${s.provider}:${s.linkedAt}`} className="flex items-center gap-2">
                    <MethodChip
                      m={{ kind: 'social', provider: s.provider, label: s.providerName }}
                    />
                    <div className="min-w-0 flex-1 text-meta">
                      <p className="truncate text-text">{s.email ?? 'No email shared'}</p>
                      <p className="text-text-subtle">
                        Linked {day(s.linkedAt)} · used {ago(s.lastUsedAt)}
                      </p>
                    </div>
                    {s.primary ? <Badge tone="accent">Primary</Badge> : null}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-meta text-text-subtle">No social accounts linked.</p>
            )}
          </Panel>
          <Panel title="Profile" icon={UserRound}>
            <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 text-meta">
              <dt className="text-text-subtle">Email</dt>
              <dd className="truncate text-text">{p.email}</dd>
              <dt className="text-text-subtle">Phone</dt>
              <dd className="text-text">{d.profile.phone ?? '—'}</dd>
              <dt className="text-text-subtle">Department</dt>
              <dd className="text-text">{d.profile.department ?? '—'}</dd>
              <dt className="text-text-subtle">Country</dt>
              <dd className="text-text">{d.profile.country ?? '—'}</dd>
              <dt className="text-text-subtle">Time zone</dt>
              <dd className="text-text">{d.profile.timeZone ?? '—'}</dd>
            </dl>
          </Panel>
          <Panel title="Recent sign-ins" icon={LogIn}>
            {d.signIns.length ? (
              <ul className="flex max-h-56 flex-col gap-1.5 overflow-y-auto pr-1">
                {d.signIns.map((s, i) => (
                  <li key={i} className="flex items-start gap-2 text-meta">
                    {s.ok ? (
                      <LogIn className="mt-0.5 size-3.5 shrink-0 text-success" aria-hidden />
                    ) : (
                      <XCircle className="mt-0.5 size-3.5 shrink-0 text-danger" aria-hidden />
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="text-text">
                        {s.ok
                          ? s.method === 'signed out'
                            ? 'Signed out'
                            : `Signed in · ${signInMethodLabel(s.method)}`
                          : `Failed · ${s.method ?? 'sign-in'}${s.reason ? ` (${s.reason.replace(/_/g, ' ')})` : ''}`}
                      </p>
                      <p className="truncate text-text-subtle">
                        {when(s.at)}
                        {s.ip ? ` · ${s.ip}` : ''}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-meta text-text-subtle">No sign-ins recorded yet.</p>
            )}
          </Panel>
        </div>
      ) : view === 'sessions' ? (
        d.sessions.length ? (
          <ul className="flex flex-col divide-y divide-border rounded-xl border border-border">
            {d.sessions.map((s) => {
              const Icon = /ios|android|phone/i.test(s.platform)
                ? Smartphone
                : /web|browser/i.test(s.platform)
                  ? Laptop
                  : MonitorSmartphone;
              return (
                <li key={s.sessionId} className="flex items-center gap-3 px-3 py-2.5">
                  <Icon className="size-4 text-text-muted" aria-hidden />
                  <div className="min-w-0 flex-1 text-meta">
                    <p className="truncate text-label text-text">{s.name}</p>
                    <p className="text-text-subtle">
                      {s.platform} · signed in {day(s.createdAt)} · seen {ago(s.lastSeenAt)}
                    </p>
                  </div>
                  {s.active ? (
                    <Badge tone="success">Signed in</Badge>
                  ) : (
                    <Badge>{s.revokedReason ? s.revokedReason.replace(/_/g, ' ') : 'Ended'}</Badge>
                  )}
                </li>
              );
            })}
          </ul>
        ) : (
          <StateView state="empty" title="No devices" />
        )
      ) : view === 'activity' ? (
        d.activity.length ? (
          <ul className="flex max-h-[420px] flex-col gap-0 overflow-y-auto rounded-xl border border-border">
            {d.activity.map((a) => (
              <li
                key={a.id}
                className="flex items-start gap-3 border-b border-border/60 px-3 py-2 last:border-0"
              >
                <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-accent" aria-hidden />
                <div className="min-w-0 flex-1 text-meta">
                  <p className="text-label font-normal text-text">{a.label}</p>
                  <p className="text-text-subtle">
                    {when(a.at)}
                    {a.target?.name ? ` · ${a.target.name}` : ''}
                    {a.ip ? ` · ${a.ip}` : ''}
                  </p>
                </div>
                <Badge>{a.category}</Badge>
              </li>
            ))}
          </ul>
        ) : (
          <StateView state="empty" title="No activity recorded yet" />
        )
      ) : (
        <AccountFeatures tenantId={p.tenantId} userId={p.userId} canEdit={canEditPlan} />
      )}
    </div>
  );
}

function Panel({
  title,
  icon: Icon,
  children,
}: {
  title: string;
  icon: React.ComponentType<{ className?: string }>;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-xl border border-border bg-surface p-3">
      <h3 className="mb-2 flex items-center gap-1.5 text-label text-text">
        <Icon className="size-4 text-accent" aria-hidden />
        {title}
      </h3>
      {children}
    </section>
  );
}
