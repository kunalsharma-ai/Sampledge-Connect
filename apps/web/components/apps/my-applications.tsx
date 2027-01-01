'use client';
import * as React from 'react';
import { useFocusItem } from '@/lib/work';
import {
  AppWindow,
  ArrowUpRight,
  CircleCheck,
  Clock,
  Copy,
  GripVertical,
  KeyRound,
  LogOut,
  MoreHorizontal,
  Plus,
  Search,
  Settings2,
  ShieldCheck,
  Star,
  TriangleAlert,
} from 'lucide-react';
import {
  APP_AUTH_LABELS,
  APP_STATUS_LABELS,
  sortApps,
  type AppStatus,
  type ApplicationCard,
  type MyApplications,
} from '@sampledge/contracts';
import { Badge, Button, Input, StateView, cn, useToast } from '@sampledge/ui';
import { ApiFailure } from '@/lib/api';
import { openAppSettings, openLaunchTab, useAppsApi } from '@/lib/apps';
import { useTenantChange } from '@/lib/engine';
import { SectionIcon } from '../section/section-identity';
import { AppLogo } from './app-logo';

const errorText = (e: unknown) =>
  e instanceof ApiFailure ? e.error.message : (e as Error).message;

export const STATUS_TONE: Record<
  AppStatus,
  'success' | 'warning' | 'danger' | 'neutral' | 'accent2'
> = {
  connected: 'success',
  not_connected: 'neutral',
  config_required: 'warning',
  pending: 'warning',
  no_account: 'neutral',
  auth_required: 'accent2',
  error: 'danger',
  disabled: 'neutral',
  maintenance: 'accent2',
};
const DOT: Record<AppStatus, string> = {
  connected: 'bg-success',
  not_connected: 'bg-text-subtle',
  config_required: 'bg-warning',
  pending: 'bg-warning',
  no_account: 'bg-text-subtle',
  auth_required: 'bg-accent-2',
  error: 'bg-danger',
  disabled: 'bg-text-subtle',
  maintenance: 'bg-accent-2',
};

export function AppStatusPill({ status }: { status: AppStatus }) {
  return (
    <Badge tone={STATUS_TONE[status]} className="gap-1.5 whitespace-nowrap">
      <span className={cn('inline-block size-1.5 rounded-full', DOT[status])} />
      {APP_STATUS_LABELS[status]}
    </Badge>
  );
}

const ago = (iso: string | null) => {
  if (!iso) return 'Never opened';
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return 'Opened just now';
  if (s < 3600) return `Opened ${Math.round(s / 60)} min ago`;
  if (s < 86400) return `Opened ${Math.round(s / 3600)} h ago`;
  return `Opened ${new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}`;
};

/** Not usable yet: an admin still has setup steps to finish. */
const NEED_SETUP: AppStatus[] = ['not_connected', 'config_required', 'pending'];

type View = 'all' | 'favourites' | 'recent' | `cat:${string}`;
type Sort = 'mine' | 'name' | 'recent';

/**
 * Work → My Applications (docs/applications.md): every app this person may open, as launcher
 * cards. Open uses single sign-on where the app supports it, and says so plainly when it doesn't.
 */
export function MyApplicationsScreen({
  online,
  focusId,
  onFocused,
}: {
  online: boolean;
  /** An app opened from a notification (someone gave you access). */
  focusId?: string | null;
  onFocused?: () => void;
}) {
  const api = useAppsApi();
  const { toast } = useToast();
  const [data, setData] = React.useState<MyApplications | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [view, setView] = React.useState<View>('all');
  const [sort, setSort] = React.useState<Sort>('mine');
  const [query, setQuery] = React.useState('');
  const [statusFilter, setStatusFilter] = React.useState<'any' | 'setup' | AppStatus>('any');
  const [opening, setOpening] = React.useState<string | null>(null);
  const [dragId, setDragId] = React.useState<string | null>(null);

  const load = React.useCallback(
    () =>
      api
        .mine()
        .then((d) => (setData(d), setError(null)))
        .catch((e) => setError(errorText(e))),
    [api],
  );
  React.useEffect(() => void load(), [load]);
  useTenantChange('apps', () => void load());
  useTenantChange('access', () => void load());

  // Opened from a notification: whatever was searched or filtered before.
  React.useEffect(() => {
    if (!focusId) return;
    setView('all');
    setQuery('');
    setStatusFilter('any');
  }, [focusId]);
  useFocusItem(focusId, !!data && view === 'all' && !query && statusFilter === 'any', onFocused);

  const launch = async (a: ApplicationCard) => {
    if (a.authType === 'self') {
      toast({ title: 'You are already in SampConnect', tone: 'success' });
      return;
    }
    const tab = openLaunchTab();
    setOpening(a.id);
    try {
      const r = await api.launch(a.id);
      tab.go(r.url);
      if (r.note || r.hint)
        toast({
          title:
            r.mode === 'login_page' ? `${a.name}: sign in on its page` : `${a.name} is opening`,
          description: [r.note, r.hint].filter(Boolean).join(' '),
        });
    } catch (e) {
      tab.close();
      toast({ title: `Couldn’t open ${a.name}`, description: errorText(e), tone: 'danger' });
    } finally {
      setOpening(null);
    }
  };

  const favourite = async (a: ApplicationCard) => {
    try {
      setData(await api.prefs({ favourite: { appId: a.id, on: !a.favourite } }));
    } catch (e) {
      toast({ title: 'Couldn’t save', description: errorText(e), tone: 'danger' });
    }
  };

  const signOut = async (a: ApplicationCard | null) => {
    try {
      const r = a ? await api.signOut(a.id) : await api.signOutAll();
      toast({
        title: a ? `Signed out of ${a.name}` : 'Signed out of all applications',
        description:
          r.revoked > 0
            ? `${r.revoked} single sign-on ${r.revoked === 1 ? 'session' : 'sessions'} ended. The app asks you to sign in again next time.`
            : 'There were no single sign-on sessions to end.',
        tone: 'success',
      });
    } catch (e) {
      toast({ title: 'Couldn’t sign out', description: errorText(e), tone: 'danger' });
    }
  };

  const drop = async (targetId: string) => {
    if (!data || !dragId || dragId === targetId) return;
    const ids = sortApps(data.apps, data.order).map((a) => a.id);
    const from = ids.indexOf(dragId);
    ids.splice(from, 1);
    ids.splice(ids.indexOf(targetId), 0, dragId);
    setData({ ...data, order: ids, apps: sortApps(data.apps, ids) });
    setDragId(null);
    try {
      setData(await api.prefs({ order: ids }));
    } catch (e) {
      toast({ title: 'Couldn’t save the order', description: errorText(e), tone: 'danger' });
    }
  };

  if (!data && !error) return <StateView state="loading" className="flex-1" />;
  if (error && !data)
    return (
      <StateView
        state={online ? 'error' : 'offline'}
        description={error}
        className="flex-1"
        action={
          <Button variant="secondary" onClick={() => void load()}>
            Try again
          </Button>
        }
      />
    );
  const d = data!;
  const q = query.trim().toLowerCase();
  let shown = d.apps.filter(
    (a) =>
      (!q || `${a.name} ${a.description} ${a.domain ?? ''}`.toLowerCase().includes(q)) &&
      (statusFilter === 'any' ||
        (statusFilter === 'setup' ? NEED_SETUP.includes(a.status) : a.status === statusFilter)) &&
      (view === 'all' ||
        (view === 'favourites' && a.favourite) ||
        (view === 'recent' && !!a.lastOpenedAt) ||
        (view.startsWith('cat:') && a.categoryId === view.slice(4))),
  );
  if (sort === 'name') shown = [...shown].sort((a, b) => a.name.localeCompare(b.name));
  if (sort === 'recent' || view === 'recent')
    shown = [...shown].sort((a, b) => (b.lastOpenedAt ?? '').localeCompare(a.lastOpenedAt ?? ''));
  const pinned = view === 'all' && !q ? d.apps.filter((a) => a.favourite) : [];
  const count = (s: AppStatus) => d.apps.filter((a) => a.status === s).length;
  const usedCats = d.categories.filter((c) => d.apps.some((a) => a.categoryId === c.id));
  const draggable = sort === 'mine' && view === 'all' && !q && statusFilter === 'any';

  return (
    <main className="flex min-w-0 flex-1 flex-col pb-16 md:pb-0" data-testid="my-applications">
      <header className="sc-screen-header flex h-[60px] shrink-0 items-center gap-3 border-b border-border bg-surface/40 px-4 backdrop-blur-xl sm:px-6">
        <SectionIcon section="apps" icon={AppWindow} size={32} />
        <h1 className="font-display text-h3 text-text">My Applications</h1>
        <p className="hidden truncate text-meta text-text-subtle lg:block">
          All your apps, one sign-in.
        </p>
        <div className="ml-auto flex items-center gap-2">
          <Button variant="ghost" size="sm" onClick={() => void signOut(null)} disabled={!online}>
            <LogOut /> <span className="hidden sm:inline">Sign out of all apps</span>
          </Button>
          {d.canManage ? (
            <Button size="sm" onClick={() => openAppSettings({ kind: 'new' })}>
              <Plus /> <span className="hidden sm:inline">Add application</span>
            </Button>
          ) : null}
        </div>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-6 sm:px-6">
          <section className="relative overflow-hidden rounded-3xl border border-border bg-gradient-to-br from-accent/20 via-surface to-accent-2/10 p-6">
            <div
              className="absolute -right-12 -top-12 size-56 rounded-full bg-accent/20 blur-3xl"
              aria-hidden
            />
            <h2 className="font-display text-h2 text-text">Your workspace apps</h2>
            <p className="mt-1 max-w-2xl text-label font-normal text-text-muted">
              Connected apps open with one click, already signed in with your SampConnect account.
              Others open on their own sign-in page, and we say so.
            </p>
            <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
              {(
                [
                  ['Apps', d.apps.length, AppWindow, 'text-accent', null],
                  ['Connected', count('connected'), CircleCheck, 'text-success', 'connected'],
                  [
                    'Need setup',
                    d.apps.filter((a) => NEED_SETUP.includes(a.status)).length,
                    KeyRound,
                    'text-warning',
                    'setup',
                  ],
                  ['Problems', count('error'), TriangleAlert, 'text-danger', 'error'],
                ] as const
              ).map(([label, n, Icon, color, s]) => (
                <button
                  key={label}
                  onClick={() => setStatusFilter(s && statusFilter !== s ? s : 'any')}
                  className={cn(
                    'flex items-center gap-3 rounded-2xl border bg-surface/80 p-3 text-left backdrop-blur transition hover:-translate-y-0.5 hover:shadow-md',
                    s && statusFilter === s ? 'border-accent' : 'border-border',
                  )}
                >
                  <Icon className={cn('size-5', color)} aria-hidden />
                  <span>
                    <span className="block font-display text-h3 leading-none text-text">{n}</span>
                    <span className="text-meta text-text-subtle">{label}</span>
                  </span>
                </button>
              ))}
            </div>
          </section>

          {pinned.length ? (
            <section aria-label="Favourites">
              <h3 className="mb-2 flex items-center gap-2 text-label text-text-muted">
                <Star className="size-4 fill-warning text-warning" aria-hidden /> Favourites
              </h3>
              <div className="flex gap-3 overflow-x-auto pb-1 scroll-fade-x">
                {pinned.map((a) => (
                  <button
                    key={a.id}
                    onClick={() => void launch(a)}
                    disabled={!a.openable || opening === a.id}
                    className="flex shrink-0 items-center gap-3 rounded-2xl border border-border bg-surface px-3 py-2 transition hover:-translate-y-0.5 hover:border-accent hover:shadow-md disabled:opacity-60"
                  >
                    <AppLogo name={a.name} logo={a.logo} size={36} />
                    <span className="text-label text-text">{a.name}</span>
                    <ArrowUpRight className="size-4 text-text-subtle" aria-hidden />
                  </button>
                ))}
              </div>
            </section>
          ) : null}

          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative min-w-[200px] flex-1 sm:max-w-sm">
                <Search
                  className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-text-subtle"
                  aria-hidden
                />
                <Input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search applications"
                  aria-label="Search applications"
                  className="pl-9"
                />
              </div>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
                aria-label="Filter by status"
                className="h-10 rounded-md border border-border bg-surface px-3 text-label text-text"
              >
                <option value="any">Any status</option>
                <option value="setup">Need setup</option>
                {(Object.keys(APP_STATUS_LABELS) as AppStatus[]).map((s) => (
                  <option key={s} value={s}>
                    {APP_STATUS_LABELS[s]}
                  </option>
                ))}
              </select>
              <select
                value={sort}
                onChange={(e) => setSort(e.target.value as Sort)}
                aria-label="Sort"
                className="h-10 rounded-md border border-border bg-surface px-3 text-label text-text"
              >
                <option value="mine">My order</option>
                <option value="name">Name</option>
                <option value="recent">Recently opened</option>
              </select>
            </div>
            <div
              className="flex gap-2 overflow-x-auto pb-1 scroll-fade-x"
              role="tablist"
              aria-label="Views"
            >
              {(
                [
                  ['all', 'All applications'],
                  ['favourites', 'Favourites'],
                  ['recent', 'Recently opened'],
                  ...usedCats.map((c) => [`cat:${c.id}`, c.name] as const),
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  role="tab"
                  aria-selected={view === id}
                  onClick={() => setView(id as View)}
                  className={cn(
                    'shrink-0 rounded-full border px-3 py-1.5 text-label transition',
                    view === id
                      ? 'border-accent bg-accent-soft text-text'
                      : 'border-border text-text-muted hover:border-border-strong',
                  )}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {!shown.length ? (
            <StateView
              state="empty"
              title={d.apps.length ? 'No applications match' : 'No applications yet'}
              description={
                d.apps.length
                  ? 'Try another search, view or status.'
                  : d.canManage
                    ? 'Add your first application.'
                    : 'Your workspace owner hasn’t given you any applications yet.'
              }
            />
          ) : (
            <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3" data-testid="app-grid">
              {shown.map((a, i) => (
                <li
                  key={a.id}
                  data-focus-id={a.id}
                  draggable={draggable}
                  onDragStart={() => setDragId(a.id)}
                  onDragOver={(e) => draggable && e.preventDefault()}
                  onDrop={() => void drop(a.id)}
                  className={cn(
                    'group relative flex flex-col gap-4 rounded-3xl border border-border bg-surface p-5 transition duration-200 hover:-translate-y-0.5 hover:border-border-strong hover:shadow-lg',
                    dragId === a.id && 'opacity-50',
                  )}
                  data-testid={`app-card-${a.name}`}
                >
                  <div className="flex items-start gap-4">
                    <AppLogo name={a.name} logo={a.logo} size={56} delay={Math.min(i, 12) * 60} />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-2">
                        <h3 className="break-words font-display text-h3 text-text">{a.name}</h3>
                        {a.isDefault ? (
                          <Badge tone="accent" className="shrink-0">
                            Default
                          </Badge>
                        ) : null}
                      </div>
                      <p className="line-clamp-2 text-meta text-text-muted">{a.description}</p>
                    </div>
                    <div className="flex shrink-0 items-center">
                      {draggable ? (
                        <GripVertical
                          className="size-4 cursor-grab text-text-subtle opacity-0 transition group-hover:opacity-100"
                          aria-hidden
                        />
                      ) : null}
                      <button
                        onClick={() => void favourite(a)}
                        aria-pressed={a.favourite}
                        aria-label={a.favourite ? `Unpin ${a.name}` : `Pin ${a.name} to favourites`}
                        className="grid size-8 place-items-center rounded-full text-text-subtle transition hover:bg-surface-raised hover:text-warning"
                      >
                        <Star
                          className={cn('size-4', a.favourite && 'fill-warning text-warning')}
                        />
                      </button>
                      <CardMenu
                        app={a}
                        canManage={d.canManage}
                        onSignOut={() => void signOut(a)}
                        onManage={() => openAppSettings({ kind: 'edit', id: a.id })}
                      />
                    </div>
                  </div>
                  <dl className="grid min-w-0 gap-1.5 text-meta">
                    <div className="flex min-w-0 items-center gap-2">
                      <AppStatusPill status={a.status} />
                      <span className="min-w-0 truncate text-text-subtle" title={a.statusText}>
                        {a.statusText}
                      </span>
                    </div>
                    <div className="flex min-w-0 items-center gap-2 text-text-muted">
                      <ShieldCheck className="size-3.5 shrink-0" aria-hidden />
                      <span className="min-w-0 truncate">
                        {a.oneClick
                          ? 'One-click sign-in'
                          : a.authType === 'oidc' && !a.loginConfigured
                            ? 'Single sign-on not set up yet'
                            : APP_AUTH_LABELS[a.authType].label}
                        {a.provider && !a.oneClick ? ` · ${a.provider}` : ''}
                      </span>
                    </div>
                    <div className="flex min-w-0 items-center justify-between gap-2 text-text-subtle">
                      <span className="min-w-0 truncate">{a.domain ?? 'No address yet'}</span>
                      <span className="flex shrink-0 items-center gap-1">
                        <Clock className="size-3.5" aria-hidden />
                        {ago(a.lastOpenedAt)}
                      </span>
                    </div>
                  </dl>
                  <div className="mt-auto flex gap-2">
                    {d.canManage && a.authType !== 'self' && NEED_SETUP.includes(a.status) ? (
                      <Button
                        className="flex-1"
                        disabled={!online}
                        onClick={() => openAppSettings({ kind: 'setup', id: a.id })}
                      >
                        Set up
                      </Button>
                    ) : null}
                    {a.openable || a.authType === 'self' || !d.canManage ? (
                      <Button
                        className="flex-1"
                        variant={a.status === 'connected' ? 'primary' : 'secondary'}
                        disabled={!a.openable || !online}
                        loading={opening === a.id}
                        onClick={() => void launch(a)}
                      >
                        {a.authType === 'self' ? 'You are here' : 'Open'}
                        {a.authType !== 'self' ? <ArrowUpRight /> : null}
                      </Button>
                    ) : null}
                    {d.canManage && a.authType !== 'self' && !NEED_SETUP.includes(a.status) ? (
                      <Button
                        variant="secondary"
                        aria-label={`Manage ${a.name}`}
                        onClick={() => openAppSettings({ kind: 'edit', id: a.id })}
                      >
                        <Settings2 /> Manage
                      </Button>
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </main>
  );
}

function CardMenu({
  app,
  canManage,
  onSignOut,
  onManage,
}: {
  app: ApplicationCard;
  canManage: boolean;
  onSignOut: () => void;
  onManage: () => void;
}) {
  const { toast } = useToast();
  const [open, setOpen] = React.useState(false);
  const ref = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (
        e instanceof KeyboardEvent ? e.key === 'Escape' : !ref.current?.contains(e.target as Node)
      )
        setOpen(false);
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', close);
    };
  }, [open]);
  const item =
    'flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-label text-text hover:bg-surface-raised focus-visible:bg-surface-raised focus-visible:outline-none';
  const run = (fn: () => void) => () => {
    setOpen(false);
    fn();
  };
  return (
    <div ref={ref} className="relative">
      <button
        aria-label={`More for ${app.name}`}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="grid size-8 place-items-center rounded-full text-text-subtle transition hover:bg-surface-raised hover:text-text"
      >
        <MoreHorizontal className="size-4" />
      </button>
      {open ? (
        <div
          role="menu"
          className="absolute right-0 top-9 z-30 min-w-[220px] rounded-xl border border-border bg-surface p-1 shadow-xl"
        >
          {app.websiteUrl ? (
            <button
              role="menuitem"
              className={item}
              onClick={run(() => {
                void navigator.clipboard.writeText(app.websiteUrl!);
                toast({ title: 'Address copied', tone: 'success' });
              })}
            >
              <Copy className="size-4" /> Copy address
            </button>
          ) : null}
          {app.authType === 'oidc' ? (
            <button role="menuitem" className={item} onClick={run(onSignOut)}>
              <LogOut className="size-4" /> Sign out of this app
            </button>
          ) : null}
          {canManage ? (
            <button role="menuitem" className={item} onClick={run(onManage)}>
              <Settings2 className="size-4" /> Application settings
            </button>
          ) : null}
          {!app.websiteUrl && app.authType !== 'oidc' && !canManage ? (
            <p className="px-2.5 py-2 text-meta text-text-subtle">Nothing else to do here.</p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
