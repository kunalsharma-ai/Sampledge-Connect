'use client';
import * as React from 'react';
import {
  Activity,
  AppWindow,
  ArrowLeft,
  ClipboardList,
  FolderTree,
  KeyRound,
  Plug,
  Plus,
  ShieldCheck,
  Trash2,
  Unplug,
  Upload,
  UsersRound,
} from 'lucide-react';
import {
  APP_ENVIRONMENTS,
  APP_ENVIRONMENT_LABELS,
  type AppAccessMode,
  type AppActivityItem,
  type AppCategory,
  type AppEnvironment,
  type AppStatus,
  type AppTestResult,
  type ApplicationAdmin,
  type ApplicationsAdmin,
  type MemberGroup,
  type SaveApplicationRequest,
  type TenantRole,
  type UserSummary,
} from '@sampledge/contracts';
import {
  Badge,
  Button,
  Field,
  Input,
  StateView,
  Switch,
  Textarea,
  cn,
  useToast,
  PersonLink,
} from '@sampledge/ui';
import { ApiFailure, apiRequest } from '@/lib/api';
import { clearSetupTarget, peekSetupTarget, useAppsApi } from '@/lib/apps';
import { useAuth } from '@/lib/auth';
import { useTenantChange } from '@/lib/engine';
import { useWorkspaceAdminApi } from '@/lib/workspace-access';
import { SectionIcon } from '../section/section-identity';
import { AppGuides } from './app-guides';
import { AppLogo } from './app-logo';
import { CopyRow, TestResults } from './app-parts';
import { AppWizard } from './app-wizard';
import { AppStatusPill } from './my-applications';

const errorText = (e: unknown) =>
  e instanceof ApiFailure ? e.error.message : (e as Error).message;
const when = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : '—';

type Tab = 'apps' | 'guides' | 'signin' | 'categories' | 'history';
type Editing =
  | { kind: 'new' }
  | { kind: 'setup'; id: string }
  | { kind: 'edit'; id: string }
  | { kind: 'access'; id: string };

/**
 * Settings → My Applications (docs/applications.md): add and set up applications, single sign-on,
 * Test connection, who may open each one, categories and the access history.
 */
export function AppsAdminScreen({ online }: { online: boolean }) {
  const api = useAppsApi();
  const [data, setData] = React.useState<ApplicationsAdmin | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [tab, setTab] = React.useState<Tab>('apps');
  const [editing, setEditing] = React.useState<Editing | null>(peekSetupTarget);
  React.useEffect(clearSetupTarget, []);
  const load = React.useCallback(
    () =>
      api
        .admin()
        .then((d) => (setData(d), setError(null)))
        .catch((e) =>
          setError(e instanceof ApiFailure && e.status === 403 ? 'forbidden' : errorText(e)),
        ),
    [api],
  );
  React.useEffect(() => void load(), [load]);
  useTenantChange('apps', () => void load());

  if (error === 'forbidden')
    return (
      <StateView
        state="permission-denied"
        description="Only the workspace owner, or a Super Admin they allow, manages applications."
        className="flex-1"
      />
    );
  const current =
    editing && editing.kind !== 'new'
      ? (data?.apps.find((a) => a.id === editing.id) ?? null)
      : null;

  return (
    <main className="flex min-w-0 flex-1 flex-col pb-16 md:pb-0" data-testid="apps-admin">
      <header className="sc-screen-header flex h-[60px] shrink-0 items-center gap-3 border-b border-border bg-surface/40 px-4 backdrop-blur-xl sm:px-6">
        <SectionIcon section="apps" icon={AppWindow} size={32} />
        <h1 className="font-display text-h3 text-text">My Applications</h1>
        <p className="hidden truncate text-meta text-text-subtle lg:block">
          Register apps, set up single sign-on and choose who can open them.
        </p>
      </header>
      {!data && !error ? (
        <StateView state="loading" className="flex-1" />
      ) : error ? (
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
      ) : editing ? (
        <div className="min-h-0 flex-1 overflow-y-auto">
          <div className="mx-auto max-w-3xl px-4 py-6 sm:px-6">
            <Button variant="ghost" size="sm" onClick={() => setEditing(null)} className="mb-4">
              <ArrowLeft /> All applications
            </Button>
            {editing.kind === 'new' || editing.kind === 'setup' ? (
              <AppWizard
                key={current?.id ?? 'new'}
                data={data!}
                initial={current}
                online={online}
                onChanged={load}
                onClose={() => setEditing(null)}
                onAccess={(id) => setEditing({ kind: 'access', id })}
              />
            ) : editing.kind === 'access' && current ? (
              <AccessEditor app={current} online={online} onSaved={() => void load()} />
            ) : current ? (
              <AppEditor
                key={current.id}
                app={current}
                data={data!}
                online={online}
                onSaved={(a) => {
                  void load();
                  setEditing({ kind: 'edit', id: a.id });
                }}
                onDeleted={() => {
                  void load();
                  setEditing(null);
                }}
                onSetup={() => setEditing({ kind: 'setup', id: current.id })}
              />
            ) : (
              <StateView state="empty" title="This application was removed" />
            )}
          </div>
        </div>
      ) : (
        <div className="min-h-0 flex-1 overflow-y-auto">
          <div className="mx-auto flex max-w-6xl flex-col gap-5 px-4 py-6 sm:px-6">
            <div className="flex flex-wrap items-center gap-2" role="tablist">
              {(
                [
                  ['apps', 'Applications', AppWindow],
                  ['guides', 'Details needed', ClipboardList],
                  ['signin', 'Sign-in server', ShieldCheck],
                  ['categories', 'Categories', FolderTree],
                  ['history', 'Access history', Activity],
                ] as const
              ).map(([id, label, Icon]) => (
                <button
                  key={id}
                  role="tab"
                  aria-selected={tab === id}
                  onClick={() => setTab(id)}
                  className={cn(
                    'flex items-center gap-2 rounded-full border px-3 py-1.5 text-label transition',
                    tab === id
                      ? 'border-accent bg-accent-soft text-text'
                      : 'border-border text-text-muted hover:border-border-strong',
                  )}
                >
                  <Icon className="size-4" /> {label}
                </button>
              ))}
              {tab === 'apps' ? (
                <Button
                  className="ml-auto"
                  onClick={() => setEditing({ kind: 'new' })}
                  disabled={!online}
                >
                  <Plus /> Add application
                </Button>
              ) : null}
            </div>
            {tab === 'apps' ? (
              <AppTable
                data={data!}
                online={online}
                onSetup={(id) => setEditing({ kind: 'setup', id })}
                onEdit={(id) => setEditing({ kind: 'edit', id })}
                onAccess={(id) => setEditing({ kind: 'access', id })}
                onChanged={() => void load()}
              />
            ) : tab === 'guides' ? (
              <AppGuides
                data={data!}
                onSetUp={(id) => setEditing(id ? { kind: 'setup', id } : { kind: 'new' })}
              />
            ) : tab === 'signin' ? (
              <IssuerCard data={data!} />
            ) : tab === 'categories' ? (
              <Categories data={data!} online={online} onChanged={() => void load()} />
            ) : (
              <History apps={data!.apps} />
            )}
          </div>
        </div>
      )}
    </main>
  );
}

function IssuerCard({ data }: { data: ApplicationsAdmin }) {
  return (
    <section className="relative overflow-hidden rounded-3xl border border-border bg-gradient-to-br from-accent/15 via-surface to-accent-2/10 p-5">
      <div className="flex items-start gap-3">
        <ShieldCheck className="mt-0.5 size-5 shrink-0 text-accent" aria-hidden />
        <div className="min-w-0 flex-1">
          <h2 className="font-display text-h3 text-text">SampConnect sign-in for your apps</h2>
          <p className="mt-1 max-w-3xl text-label font-normal text-text-muted">
            Give these to each app’s team. Their app becomes an OpenID Connect client of SampConnect
            (authorization code with PKCE), so people open it already signed in. Apps show Connected
            only after their first real sign-in through SampConnect.
          </p>
          <div className="mt-3 grid gap-1.5">
            <CopyRow label="Issuer" value={data.issuer} />
            <CopyRow label="Discovery" value={data.discoveryUrl} />
          </div>
        </div>
      </div>
    </section>
  );
}

function accessSummary(a: ApplicationAdmin) {
  if (a.access.mode === 'everyone')
    return a.access.blockedUserIds.length
      ? `Everyone except ${a.access.blockedUserIds.length}`
      : 'Everyone';
  if (a.access.mode === 'admins') return 'Admins only';
  return `${a.coveredCount ?? 0} ${a.coveredCount === 1 ? 'person' : 'people'}`;
}

/** Statuses that still need the setup steps. */
const UNFINISHED: AppStatus[] = ['not_connected', 'config_required', 'pending', 'error'];

function AppTable({
  data,
  online,
  onSetup,
  onEdit,
  onAccess,
  onChanged,
}: {
  data: ApplicationsAdmin;
  online: boolean;
  onSetup: (id: string) => void;
  onEdit: (id: string) => void;
  onAccess: (id: string) => void;
  onChanged: () => void;
}) {
  const api = useAppsApi();
  const { toast } = useToast();
  const [testing, setTesting] = React.useState<string | null>(null);
  const [result, setResult] = React.useState<{ id: string; r: AppTestResult } | null>(null);
  const cat = (id: string | null) => data.categories.find((c) => c.id === id);
  const test = async (a: ApplicationAdmin) => {
    setTesting(a.id);
    try {
      setResult({ id: a.id, r: await api.test(a.id) });
      onChanged();
    } catch (e) {
      toast({ title: 'Test failed to run', description: errorText(e), tone: 'danger' });
    } finally {
      setTesting(null);
    }
  };
  return (
    <ul className="grid gap-3" data-testid="apps-admin-list">
      {data.apps.map((a) => (
        <li key={a.id} className="rounded-2xl border border-border bg-surface p-4">
          <div className="flex flex-wrap items-center gap-4">
            <AppLogo name={a.name} logo={a.logo} size={44} />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-display text-h3 text-text">{a.name}</span>
                <AppStatusPill status={a.status} />
                {!a.enabled ? <Badge>Off</Badge> : null}
                {cat(a.categoryId) ? (
                  <Badge tone="neutral" className="gap-1.5">
                    <span
                      className="size-2 rounded-full"
                      style={{ background: cat(a.categoryId)!.color }}
                    />
                    {cat(a.categoryId)!.name}
                  </Badge>
                ) : null}
              </div>
              <p className="truncate text-meta text-text-subtle">
                {a.domain ?? 'No address yet'} ·{' '}
                {a.oneClick
                  ? 'One-click sign-in'
                  : a.authType === 'oidc'
                    ? a.oidc
                      ? 'Single sign-on'
                      : 'Single sign-on not set up'
                    : a.authType === 'signed_launch'
                      ? 'Signed launch'
                      : a.authType === 'self'
                        ? 'SampConnect'
                        : 'Opens sign-in page'}{' '}
                · {accessSummary(a)} · {a.statusText}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                variant="secondary"
                size="sm"
                loading={testing === a.id}
                disabled={!online}
                onClick={() => void test(a)}
              >
                <Plug /> Test connection
              </Button>
              <Button variant="secondary" size="sm" onClick={() => onAccess(a.id)}>
                <UsersRound /> Access
              </Button>
              <Button variant="secondary" size="sm" onClick={() => onEdit(a.id)}>
                Edit
              </Button>
              {UNFINISHED.includes(a.status) ? (
                <Button size="sm" onClick={() => onSetup(a.id)}>
                  Set up
                </Button>
              ) : null}
            </div>
          </div>
          {result?.id === a.id ? (
            <div className="mt-3">
              <TestResults result={result.r} />
            </div>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

type Draft = {
  name: string;
  identifier: string;
  description: string;
  provider: string;
  logo: string;
  categoryId: string | null;
  authType: 'oidc' | 'signed_launch' | 'login_page';
  environment: AppEnvironment;
  environments: Record<
    AppEnvironment,
    { websiteUrl: string; loginUrl: string; apiEndpoint: string }
  >;
  publicClient: boolean;
  redirectUris: string;
  initiateLoginUri: string;
  postLogoutRedirectUris: string;
  backchannelLogoutUri: string;
  healthChecks: boolean;
  enabled: boolean;
  maintenance: boolean;
  isDefault: boolean;
};

const blankEnv = { websiteUrl: '', loginUrl: '', apiEndpoint: '' };
function draftOf(a: ApplicationAdmin): Draft {
  const env = (e: AppEnvironment) => ({ ...blankEnv, ...(a.environments[e] ?? {}) });
  return {
    name: a.name,
    identifier: a.identifier,
    description: a.description,
    provider: a.provider,
    logo: a.logo ?? '',
    categoryId: a.categoryId,
    authType: a.authType === 'login_page' || a.authType === 'signed_launch' ? a.authType : 'oidc',
    environment: a.environment,
    environments: {
      production: env('production'),
      staging: env('staging'),
      testing: env('testing'),
    },
    publicClient: a.oidc?.publicClient ?? false,
    redirectUris: (a.oidc?.redirectUris ?? []).join('\n'),
    initiateLoginUri: a.oidc?.initiateLoginUri ?? '',
    postLogoutRedirectUris: (a.oidc?.postLogoutRedirectUris ?? []).join('\n'),
    backchannelLogoutUri: a.oidc?.backchannelLogoutUri ?? '',
    healthChecks: a.healthChecks,
    enabled: a.enabled,
    maintenance: a.maintenance,
    isDefault: a.isDefault,
  };
}
const lines = (v: string) =>
  v
    .split(/\s+/)
    .map((x) => x.trim())
    .filter(Boolean);

function AppEditor({
  app,
  data,
  online,
  onSaved,
  onDeleted,
  onSetup,
}: {
  app: ApplicationAdmin;
  data: ApplicationsAdmin;
  online: boolean;
  onSaved: (a: ApplicationAdmin) => void;
  onDeleted: () => void;
  onSetup: () => void;
}) {
  const api = useAppsApi();
  const { toast } = useToast();
  const [d, setD] = React.useState<Draft>(() => draftOf(app));
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [secret, setSecret] = React.useState<string | null>(null);
  const [envTab, setEnvTab] = React.useState<AppEnvironment>(d.environment);
  const self = app.authType === 'self';
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD((x) => ({ ...x, [k]: v }));
  const setEnv = (k: 'websiteUrl' | 'loginUrl' | 'apiEndpoint', v: string) =>
    setD((x) => ({
      ...x,
      environments: { ...x.environments, [envTab]: { ...x.environments[envTab], [k]: v } },
    }));

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      const environments = Object.fromEntries(
        APP_ENVIRONMENTS.filter((e) => Object.values(d.environments[e]).some(Boolean)).map((e) => [
          e,
          d.environments[e],
        ]),
      );
      const body: SaveApplicationRequest = {
        name: d.name,
        ...(d.identifier ? { identifier: d.identifier } : {}),
        description: d.description,
        provider: d.provider,
        logo: d.logo,
        categoryId: d.categoryId,
        authType: d.authType,
        environment: d.environment,
        environments,
        oidc:
          d.authType === 'oidc'
            ? {
                publicClient: d.publicClient,
                redirectUris: lines(d.redirectUris),
                initiateLoginUri: d.initiateLoginUri.trim(),
                postLogoutRedirectUris: lines(d.postLogoutRedirectUris),
                backchannelLogoutUri: d.backchannelLogoutUri.trim(),
              }
            : d.authType === 'signed_launch'
              ? {
                  publicClient: false,
                  redirectUris: [],
                  initiateLoginUri: d.initiateLoginUri.trim(),
                  postLogoutRedirectUris: [],
                  backchannelLogoutUri: d.backchannelLogoutUri.trim(),
                }
              : undefined,
        healthChecks: d.healthChecks,
        enabled: d.enabled,
        maintenance: d.maintenance,
        isDefault: d.isDefault,
      };
      const saved = await api.update(
        app.id,
        self
          ? {
              name: d.name,
              description: d.description,
              logo: d.logo,
              categoryId: d.categoryId,
              enabled: d.enabled,
              isDefault: d.isDefault,
            }
          : body,
      );
      toast({ title: `${saved.name} saved`, tone: 'success' });
      onSaved(saved);
    } catch (e) {
      const err = e instanceof ApiFailure ? e.error : null;
      const fields = (err?.details as { fieldErrors?: Record<string, string[]> } | undefined)
        ?.fieldErrors;
      setError(
        fields && Object.keys(fields).length
          ? Object.entries(fields)
              .map(([k, v]) => `${k}: ${v.join(', ')}`)
              .join(' · ')
          : errorText(e),
      );
    } finally {
      setBusy(false);
    }
  };

  const act = async (fn: () => Promise<unknown>, done: string) => {
    setBusy(true);
    try {
      await fn();
      toast({ title: done, tone: 'success' });
    } catch (e) {
      toast({ title: 'Couldn’t do that', description: errorText(e), tone: 'danger' });
    } finally {
      setBusy(false);
    }
  };

  const upload = (f: File | undefined) => {
    if (!f) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(f.type))
      return setError('The logo must be a PNG, JPEG or WebP picture.');
    if (f.size > 200_000) return setError('The logo must be 200 KB or smaller.');
    const r = new FileReader();
    r.onload = () => set('logo', String(r.result));
    r.readAsDataURL(f);
  };

  const env = d.environments[envTab];
  return (
    <div className="grid gap-5 pb-24" data-testid="app-editor">
      <div className="flex items-center gap-4">
        <AppLogo name={d.name || app.name} logo={d.logo || null} size={56} />
        <div className="min-w-0 flex-1">
          <h2 className="font-display text-h2 text-text">{app.name}</h2>
          <div className="mt-1 flex items-center gap-2">
            <AppStatusPill status={app.status} />
            <span className="text-meta text-text-subtle">{app.statusText}</span>
          </div>
        </div>
        {!self && !app.oneClick ? (
          <Button variant="secondary" size="sm" onClick={onSetup}>
            Setup steps
          </Button>
        ) : null}
      </div>
      {app.oneClick ? (
        <p
          className="rounded-xl border border-success/30 bg-success/10 p-3 text-meta text-text"
          data-testid="one-click-note"
        >
          {app.name} opens with one click, over its SampConnect connection. Everyone lands in their
          own {app.name} account. There is nothing to set up here; the sign-in settings below are
          not used for it.
        </p>
      ) : null}

      <Section title="Basics">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Application name" htmlFor="app-name">
            <Input
              id="app-name"
              value={d.name}
              maxLength={60}
              onChange={(e) => set('name', e.target.value)}
              placeholder="e.g. SampCrew"
            />
          </Field>
          {!self ? (
            <Field
              label="Application identifier"
              htmlFor="app-id"
              hint="Short id, letters and dashes. Made from the name if empty."
            >
              <Input
                id="app-id"
                value={d.identifier}
                maxLength={40}
                onChange={(e) => set('identifier', e.target.value.toLowerCase())}
                placeholder="sampcrew"
              />
            </Field>
          ) : null}
          <div className="sm:col-span-2">
            <Field label="Description" htmlFor="app-desc">
              <Input
                id="app-desc"
                value={d.description}
                maxLength={200}
                onChange={(e) => set('description', e.target.value)}
                placeholder="HR & workforce management"
              />
            </Field>
          </div>
          {!self ? (
            <div className="sm:col-span-2">
              <Field label="Owner or provider" htmlFor="app-provider">
                <Input
                  id="app-provider"
                  value={d.provider}
                  maxLength={80}
                  onChange={(e) => set('provider', e.target.value)}
                  placeholder="e.g. Finance team"
                />
              </Field>
            </div>
          ) : null}
          <Field label="Category" htmlFor="app-cat">
            <select
              id="app-cat"
              value={d.categoryId ?? ''}
              onChange={(e) => set('categoryId', e.target.value || null)}
              className="h-10 w-full rounded-md border border-border bg-surface px-3 text-label text-text"
            >
              <option value="">No category</option>
              {data.categories.map((c: AppCategory) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </Field>
          <Field
            label="Logo"
            htmlFor="app-logo"
            hint="Upload a PNG, JPEG or WebP (200 KB), or paste an https:// address: SampConnect saves a copy."
          >
            <div className="flex gap-2">
              <Input
                id="app-logo"
                value={d.logo.startsWith('data:') ? 'Uploaded picture' : d.logo}
                onChange={(e) => set('logo', e.target.value)}
                placeholder="https://…/logo.png"
                readOnly={d.logo.startsWith('data:')}
              />
              <label className="inline-flex h-10 shrink-0 cursor-pointer items-center gap-2 rounded-md border border-border bg-surface-raised px-3 text-label text-text hover:border-border-strong">
                <Upload className="size-4" /> Upload
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="sr-only"
                  onChange={(e) => upload(e.target.files?.[0])}
                />
              </label>
              {d.logo ? (
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label="Remove logo"
                  onClick={() => set('logo', '')}
                >
                  <Trash2 />
                </Button>
              ) : null}
            </div>
          </Field>
        </div>
      </Section>

      {!self ? (
        <>
          <Section
            title="Addresses"
            description="Separate addresses for production, staging and testing. People open the active one."
          >
            <div className="flex flex-wrap items-center gap-2">
              {APP_ENVIRONMENTS.map((e) => (
                <button
                  key={e}
                  onClick={() => setEnvTab(e)}
                  className={cn(
                    'rounded-full border px-3 py-1 text-label',
                    envTab === e
                      ? 'border-accent bg-accent-soft text-text'
                      : 'border-border text-text-muted',
                  )}
                >
                  {APP_ENVIRONMENT_LABELS[e]}
                  {d.environment === e ? ' · active' : ''}
                </button>
              ))}
              {d.environment !== envTab ? (
                <Button variant="link" size="sm" onClick={() => set('environment', envTab)}>
                  Make {APP_ENVIRONMENT_LABELS[envTab]} active
                </Button>
              ) : null}
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Website address" htmlFor="app-web">
                <Input
                  id="app-web"
                  value={env.websiteUrl}
                  onChange={(e) => setEnv('websiteUrl', e.target.value)}
                  placeholder="https://crew.yourcompany.com"
                />
              </Field>
              <Field label="Sign-in page address" htmlFor="app-login">
                <Input
                  id="app-login"
                  value={env.loginUrl}
                  onChange={(e) => setEnv('loginUrl', e.target.value)}
                  placeholder="https://crew.yourcompany.com/login"
                />
              </Field>
              <Field label="API address (optional)" htmlFor="app-api">
                <Input
                  id="app-api"
                  value={env.apiEndpoint}
                  onChange={(e) => setEnv('apiEndpoint', e.target.value)}
                  placeholder="https://crew.yourcompany.com/api"
                />
              </Field>
            </div>
          </Section>

          <Section title="How people sign in">
            <div
              className="grid gap-2 sm:grid-cols-3"
              role="radiogroup"
              aria-label="Authentication type"
            >
              {(
                [
                  [
                    'oidc',
                    'Single sign-on (OpenID Connect)',
                    'Opens already signed in. The app team adds SampConnect as its sign-in provider.',
                  ],
                  [
                    'signed_launch',
                    'Signed launch',
                    'For apps without OpenID Connect. Open sends a one-minute signed SampConnect token the app checks once.',
                  ],
                  [
                    'login_page',
                    'Opens sign-in page',
                    'For apps without single sign-on yet. People sign in on the app’s own page.',
                  ],
                ] as const
              ).map(([id, label, help]) => (
                <button
                  key={id}
                  role="radio"
                  aria-checked={d.authType === id}
                  onClick={() => set('authType', id)}
                  className={cn(
                    'rounded-xl border p-3 text-left transition',
                    d.authType === id
                      ? 'border-accent bg-accent-soft'
                      : 'border-border hover:border-border-strong',
                  )}
                >
                  <span className="block text-label text-text">{label}</span>
                  <span className="block text-meta text-text-subtle">{help}</span>
                </button>
              ))}
            </div>
            <p className="text-meta text-text-subtle">
              SampConnect never stores passwords for your apps or puts tokens in links. Apps that
              can’t use single sign-on or signed launch yet open on their own sign-in page and are
              labelled that way.
            </p>
            {d.authType === 'oidc' ? (
              <div className="grid gap-4">
                <label className="flex items-center justify-between gap-4 rounded-xl border border-border p-3">
                  <span>
                    <span className="block text-label text-text">Phone or browser-only app</span>
                    <span className="block text-meta text-text-subtle">
                      A public client: no secret, PKCE only. Leave off for apps with a server.
                    </span>
                  </span>
                  <Switch
                    checked={d.publicClient}
                    onChange={(v) => set('publicClient', v)}
                    label="Public client"
                  />
                </label>
                <Field
                  label="Redirect addresses"
                  htmlFor="app-redirects"
                  hint="The app’s callback addresses, one per line. Must match exactly."
                >
                  <Textarea
                    id="app-redirects"
                    rows={2}
                    value={d.redirectUris}
                    onChange={(e) => set('redirectUris', e.target.value)}
                    placeholder="https://crew.yourcompany.com/auth/sampconnect/callback"
                  />
                </Field>
                <Field
                  label="Sign-in start address (recommended)"
                  htmlFor="app-init"
                  hint="Where Open starts the app’s sign-in (OIDC initiate_login_uri). Without it, Open goes to the website."
                >
                  <Input
                    id="app-init"
                    value={d.initiateLoginUri}
                    onChange={(e) => set('initiateLoginUri', e.target.value)}
                    placeholder="https://crew.yourcompany.com/auth/sampconnect"
                  />
                </Field>
                <Field label="After sign-out addresses (optional)" htmlFor="app-postlogout">
                  <Textarea
                    id="app-postlogout"
                    rows={1}
                    value={d.postLogoutRedirectUris}
                    onChange={(e) => set('postLogoutRedirectUris', e.target.value)}
                    placeholder="https://crew.yourcompany.com/"
                  />
                </Field>
                <BackchannelField
                  value={d.backchannelLogoutUri}
                  onChange={(v) => set('backchannelLogoutUri', v)}
                />
                {app.oidc ? (
                  <div className="grid gap-2 rounded-xl bg-surface-raised p-3">
                    <CopyRow label="Client ID" value={app.oidc.clientId} />
                    {secret ? (
                      <>
                        <CopyRow label="Client secret" value={secret} />
                        <p className="text-meta text-warning">
                          Copy it now and give it to the app’s team. It won’t be shown again.
                        </p>
                      </>
                    ) : !app.oidc.publicClient ? (
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-meta text-text-subtle">
                          {app.oidc.hasSecret ? 'A client secret exists.' : 'No client secret yet.'}
                        </span>
                        <Button
                          size="sm"
                          variant="secondary"
                          disabled={!online || busy}
                          onClick={() =>
                            void api
                              .secret(app.id)
                              .then((s) => setSecret(s.clientSecret))
                              .catch((e) => setError(errorText(e)))
                          }
                        >
                          <KeyRound />{' '}
                          {app.oidc.hasSecret ? 'Replace client secret' : 'Create client secret'}
                        </Button>
                      </div>
                    ) : null}
                  </div>
                ) : (
                  <p className="text-meta text-text-subtle">
                    Save to get the client ID and secret.
                  </p>
                )}
              </div>
            ) : d.authType === 'signed_launch' ? (
              <div className="grid gap-4">
                <Field
                  label="Launch address"
                  htmlFor="app-launch"
                  hint="SampConnect POSTs the signed token here (form field sampconnect_token). The app checks it once with SampConnect, then starts its own session."
                >
                  <Input
                    id="app-launch"
                    value={d.initiateLoginUri}
                    onChange={(e) => set('initiateLoginUri', e.target.value)}
                    placeholder="https://bidx.yourcompany.com/sso/sampconnect"
                  />
                </Field>
                <BackchannelField
                  value={d.backchannelLogoutUri}
                  onChange={(v) => set('backchannelLogoutUri', v)}
                />
                {app.oidc ? (
                  <div className="grid gap-2 rounded-xl bg-surface-raised p-3">
                    <CopyRow label="App ID (token audience)" value={app.oidc.clientId} />
                    <CopyRow label="Check tokens at" value={`${data.issuer}/launch/verify`} />
                  </div>
                ) : (
                  <p className="text-meta text-text-subtle">Save to get the app ID.</p>
                )}
              </div>
            ) : null}
          </Section>
        </>
      ) : null}

      <Section title="Availability">
        <Toggle
          label="Enabled"
          help="Off: nobody can open it; settings stay saved."
          checked={d.enabled}
          onChange={(v) => set('enabled', v)}
        />
        {!self ? (
          <Toggle
            label="Maintenance mode"
            help="Shows Maintenance and stops Open until you switch it off."
            checked={d.maintenance}
            onChange={(v) => set('maintenance', v)}
          />
        ) : null}
        <Toggle
          label="Default application"
          help="Marked Default on everyone’s cards."
          checked={d.isDefault}
          onChange={(v) => set('isDefault', v)}
        />
        {!self ? (
          <Toggle
            label="Scheduled health checks"
            help="SampConnect checks the addresses every 30 minutes and keeps a day of history."
            checked={d.healthChecks}
            onChange={(v) => set('healthChecks', v)}
          />
        ) : null}
        {!self && app.health.length ? <HealthStrip app={app} /> : null}
      </Section>

      {error ? (
        <p role="alert" className="text-label text-danger">
          {error}
        </p>
      ) : null}

      <div className="sticky bottom-4 flex flex-wrap items-center gap-2 rounded-2xl border border-border bg-surface/95 p-3 shadow-lg backdrop-blur">
        <Button loading={busy} disabled={!online || !d.name.trim()} onClick={() => void save()}>
          Save configuration
        </Button>
        {!self && app.oidc ? (
          <Button
            variant="secondary"
            disabled={!online || busy}
            onClick={() => {
              if (
                window.confirm(
                  `Disconnect ${app.name}? Single sign-on settings are removed and everyone is signed out of it.`,
                )
              )
                void act(() => api.disconnect(app.id), `${app.name} disconnected`).then(() =>
                  onDeleted(),
                );
            }}
          >
            <Unplug /> Disconnect
          </Button>
        ) : null}
        {!self ? (
          <Button
            variant="ghost"
            className="ml-auto text-danger"
            disabled={!online || busy}
            onClick={() => {
              if (window.confirm(`Delete ${app.name} permanently? It disappears for everyone.`))
                void act(() => api.remove(app.id), `${app.name} deleted`).then(onDeleted);
            }}
          >
            <Trash2 /> Delete application
          </Button>
        ) : null}
      </div>
    </div>
  );
}

function BackchannelField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <Field
      label="Sign-out address (optional)"
      htmlFor="app-backchannel"
      hint="Back-channel logout: SampConnect tells the app here when someone signs out of all apps or loses access."
    >
      <Input
        id="app-backchannel"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="https://app.yourcompany.com/auth/sampconnect/logout"
      />
    </Field>
  );
}

/** The latest scheduled checks, oldest on the left, with uptime. */
function HealthStrip({ app }: { app: ApplicationAdmin }) {
  const points = [...app.health].reverse();
  const last = app.health[0]!;
  return (
    <div className="grid gap-2 rounded-xl border border-border p-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="text-label text-text">Health, last {app.health.length} checks</span>
        <span className="text-meta text-text-subtle">
          {app.uptime ?? 0}% passed · last {new Date(last.at).toLocaleString()}
        </span>
      </div>
      <div
        className="flex h-6 items-end gap-0.5"
        role="img"
        aria-label={`${app.uptime ?? 0}% of checks passed`}
      >
        {points.map((p) => (
          <span
            key={p.at}
            title={`${new Date(p.at).toLocaleString()}: ${p.detail}`}
            className={cn('h-full w-1.5 rounded-sm', p.ok ? 'bg-success' : 'bg-danger')}
          />
        ))}
      </div>
      <p className={cn('text-meta', last.ok ? 'text-text-subtle' : 'text-danger')}>{last.detail}</p>
    </div>
  );
}

function Section({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="grid gap-4 rounded-2xl border border-border bg-surface p-5">
      <div>
        <h3 className="font-display text-h3 text-text">{title}</h3>
        {description ? <p className="text-meta text-text-subtle">{description}</p> : null}
      </div>
      {children}
    </section>
  );
}

function Toggle({
  label,
  help,
  checked,
  onChange,
}: {
  label: string;
  help: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <label className="flex items-center justify-between gap-4">
      <span>
        <span className="block text-label text-text">{label}</span>
        <span className="block text-meta text-text-subtle">{help}</span>
      </span>
      <Switch checked={checked} onChange={onChange} label={label} />
    </label>
  );
}

const ROLES: { id: TenantRole; label: string }[] = [
  { id: 'admin', label: 'Admins' },
  { id: 'member', label: 'Members' },
  { id: 'guest', label: 'Guests' },
];
const MODES: { id: AppAccessMode; label: string; help: string }[] = [
  { id: 'everyone', label: 'Everyone', help: 'All members (not guests).' },
  { id: 'selected', label: 'Selected', help: 'People, groups and roles you pick.' },
  { id: 'admins', label: 'Admins only', help: 'Owner and admins.' },
];

function AccessEditor({
  app,
  online,
  onSaved,
}: {
  app: ApplicationAdmin;
  online: boolean;
  onSaved: () => void;
}) {
  const api = useAppsApi();
  const admin = useWorkspaceAdminApi();
  const { getAccessToken } = useAuth();
  const { toast } = useToast();
  const [users, setUsers] = React.useState<UserSummary[]>([]);
  const [groups, setGroups] = React.useState<MemberGroup[]>([]);
  const [mode, setMode] = React.useState<AppAccessMode>(app.access.mode);
  const [userIds, setUserIds] = React.useState(new Set(app.access.userIds));
  const [groupIds, setGroupIds] = React.useState(new Set(app.access.groupIds));
  const [roles, setRoles] = React.useState(new Set(app.access.roles));
  const [blocked, setBlocked] = React.useState(new Set(app.access.blockedUserIds));
  const [q, setQ] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  React.useEffect(() => {
    void (async () => {
      const token = await getAccessToken();
      setUsers(await apiRequest<UserSummary[]>('GET', '/v1/users', { token }).catch(() => []));
      setGroups(await admin.groups().catch(() => []));
    })();
  }, [getAccessToken, admin]);
  const flip = <T,>(s: Set<T>, set: (n: Set<T>) => void, v: T, on: boolean) => {
    const n = new Set(s);
    if (on) n.add(v);
    else n.delete(v);
    set(n);
  };
  const active = users.filter((u) => u.status === 'active' && u.role !== 'owner');
  const shown = active.filter((u) =>
    `${u.displayName} ${u.email}`.toLowerCase().includes(q.trim().toLowerCase()),
  );
  const save = async () => {
    setBusy(true);
    try {
      await api.access(app.id, {
        mode,
        userIds: [...userIds],
        groupIds: [...groupIds],
        roles: [...roles],
        blockedUserIds: [...blocked],
      });
      toast({
        title: `Access to ${app.name} saved`,
        description: 'Applied at once on web and phone.',
        tone: 'success',
      });
      onSaved();
    } catch (e) {
      toast({ title: 'Couldn’t save', description: errorText(e), tone: 'danger' });
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="grid gap-5 pb-24" data-testid="app-access">
      <div className="flex items-center gap-4">
        <AppLogo name={app.name} logo={app.logo} size={48} />
        <div>
          <h2 className="font-display text-h2 text-text">Who can open {app.name}</h2>
          <p className="text-meta text-text-subtle">
            Checked by the server on every list, open and sign-in. The owner always has access.
          </p>
        </div>
      </div>
      <Section title="Access">
        <div className="grid gap-2 sm:grid-cols-3" role="radiogroup" aria-label="Who can open it">
          {MODES.map((m) => (
            <button
              key={m.id}
              role="radio"
              aria-checked={mode === m.id}
              onClick={() => setMode(m.id)}
              className={cn(
                'rounded-xl border p-3 text-left transition',
                mode === m.id
                  ? 'border-accent bg-accent-soft'
                  : 'border-border hover:border-border-strong',
              )}
            >
              <span className="block text-label text-text">{m.label}</span>
              <span className="block text-meta text-text-subtle">{m.help}</span>
            </button>
          ))}
        </div>
        {mode === 'selected' ? (
          <>
            <div>
              <p className="mb-2 text-label text-text">Roles</p>
              <div className="flex flex-wrap gap-2">
                {ROLES.map((r) => (
                  <label
                    key={r.id}
                    className={cn(
                      'flex items-center gap-2 rounded-full border px-3 py-1.5 text-label',
                      roles.has(r.id) ? 'border-accent bg-accent-soft' : 'border-border',
                    )}
                  >
                    <input
                      type="checkbox"
                      checked={roles.has(r.id)}
                      onChange={(e) => flip(roles, setRoles, r.id, e.target.checked)}
                    />
                    {r.label}
                  </label>
                ))}
              </div>
            </div>
            <div>
              <p className="mb-2 text-label text-text">Groups and departments</p>
              {groups.length ? (
                <div className="flex flex-wrap gap-2">
                  {groups.map((g) => (
                    <label
                      key={g.id}
                      className={cn(
                        'flex items-center gap-2 rounded-full border px-3 py-1.5 text-label',
                        groupIds.has(g.id) ? 'border-accent bg-accent-soft' : 'border-border',
                      )}
                    >
                      <input
                        type="checkbox"
                        checked={groupIds.has(g.id)}
                        onChange={(e) => flip(groupIds, setGroupIds, g.id, e.target.checked)}
                      />
                      <span className="size-2 rounded-full" style={{ background: g.color }} />
                      {g.name} ({g.memberIds.length})
                    </label>
                  ))}
                </div>
              ) : (
                <p className="text-meta text-text-subtle">
                  No groups yet. Create them in Workspace admin → Groups & teams.
                </p>
              )}
            </div>
          </>
        ) : null}
      </Section>
      <Section
        title={mode === 'selected' ? 'People' : 'Block people'}
        description={
          mode === 'selected'
            ? 'Tick who can open it. Block beats everything else.'
            : 'Blocked people can’t open it, whatever the rule says.'
        }
      >
        <Input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search people"
          aria-label="Search people"
        />
        <ul className="grid max-h-[420px] gap-2 overflow-y-auto sm:grid-cols-2">
          {shown.map((u) => (
            <li
              key={u.userId}
              className="flex items-center gap-3 rounded-xl border border-border p-3"
            >
              <span className="min-w-0 flex-1">
                <span className="block truncate text-label text-text">
                  <PersonLink userId={u.userId} name={u.displayName} />
                </span>
                <span className="block truncate text-meta text-text-subtle">
                  {u.title || u.email}
                </span>
              </span>
              {mode === 'selected' ? (
                <label className="flex items-center gap-1 text-meta text-text-muted">
                  <input
                    type="checkbox"
                    checked={userIds.has(u.userId)}
                    onChange={(e) => flip(userIds, setUserIds, u.userId, e.target.checked)}
                    aria-label={`Give ${u.displayName} access`}
                  />
                  Access
                </label>
              ) : null}
              <label className="flex items-center gap-1 text-meta text-danger">
                <input
                  type="checkbox"
                  checked={blocked.has(u.userId)}
                  onChange={(e) => flip(blocked, setBlocked, u.userId, e.target.checked)}
                  aria-label={`Block ${u.displayName}`}
                />
                Block
              </label>
            </li>
          ))}
        </ul>
      </Section>
      <div className="sticky bottom-4 flex items-center gap-3 rounded-2xl border border-border bg-surface/95 p-3 shadow-lg backdrop-blur">
        <span className="flex-1 text-label text-text">
          People who lose access are signed out of {app.name}.
        </span>
        <Button loading={busy} disabled={!online} onClick={() => void save()}>
          Save access
        </Button>
      </div>
    </div>
  );
}

function Categories({
  data,
  online,
  onChanged,
}: {
  data: ApplicationsAdmin;
  online: boolean;
  onChanged: () => void;
}) {
  const api = useAppsApi();
  const { toast } = useToast();
  const [name, setName] = React.useState('');
  const [color, setColor] = React.useState('#6366f1');
  const run = async (fn: () => Promise<unknown>) => {
    try {
      await fn();
      onChanged();
    } catch (e) {
      toast({ title: 'Couldn’t save', description: errorText(e), tone: 'danger' });
    }
  };
  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-end gap-2 rounded-2xl border border-border bg-surface p-4">
        <Field label="New category" htmlFor="cat-name">
          <Input
            id="cat-name"
            value={name}
            maxLength={40}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Research"
          />
        </Field>
        <input
          type="color"
          value={color}
          onChange={(e) => setColor(e.target.value)}
          aria-label="Colour"
          className="h-10 w-12 rounded-md border border-border bg-surface"
        />
        <Button
          disabled={!online || !name.trim()}
          onClick={() =>
            void run(() => api.createCategory({ name, color })).then(() => setName(''))
          }
        >
          <Plus /> Add
        </Button>
      </div>
      <ul className="grid gap-2 sm:grid-cols-2">
        {data.categories.map((c) => (
          <CategoryRow
            key={c.id}
            c={c}
            count={data.apps.filter((a) => a.categoryId === c.id).length}
            online={online}
            run={run}
          />
        ))}
      </ul>
    </div>
  );
}

function CategoryRow({
  c,
  count,
  online,
  run,
}: {
  c: AppCategory;
  count: number;
  online: boolean;
  run: (fn: () => Promise<unknown>) => Promise<void>;
}) {
  const api = useAppsApi();
  const [name, setName] = React.useState(c.name);
  const [color, setColor] = React.useState(c.color);
  const dirty = name !== c.name || color !== c.color;
  return (
    <li className="flex items-center gap-2 rounded-xl border border-border bg-surface p-3">
      <input
        type="color"
        value={color}
        onChange={(e) => setColor(e.target.value)}
        aria-label={`${c.name} colour`}
        className="h-8 w-9 rounded border border-border"
      />
      <Input
        value={name}
        onChange={(e) => setName(e.target.value)}
        aria-label="Category name"
        className="h-9"
      />
      <span className="shrink-0 text-meta text-text-subtle">{count} apps</span>
      {dirty ? (
        <Button
          size="sm"
          disabled={!online}
          onClick={() => void run(() => api.updateCategory(c.id, { name, color }))}
        >
          Save
        </Button>
      ) : null}
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label={`Delete ${c.name}`}
        disabled={!online}
        onClick={() => void run(() => api.removeCategory(c.id))}
      >
        <Trash2 />
      </Button>
    </li>
  );
}

function History({ apps }: { apps: ApplicationAdmin[] }) {
  const api = useAppsApi();
  const [appId, setAppId] = React.useState('');
  const [kind, setKind] = React.useState('');
  const [rows, setRows] = React.useState<AppActivityItem[] | null>(null);
  React.useEffect(() => {
    setRows(null);
    void api
      .activity({ ...(appId ? { appId } : {}), ...(kind ? { kind } : {}) })
      .then(setRows)
      .catch(() => setRows([]));
  }, [api, appId, kind]);
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap gap-2">
        <select
          value={appId}
          onChange={(e) => setAppId(e.target.value)}
          aria-label="Application"
          className="h-10 rounded-md border border-border bg-surface px-3 text-label text-text"
        >
          <option value="">All applications</option>
          {apps.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </select>
        <select
          value={kind}
          onChange={(e) => setKind(e.target.value)}
          aria-label="Kind"
          className="h-10 rounded-md border border-border bg-surface px-3 text-label text-text"
        >
          <option value="">Everything</option>
          <option value="opened">Opened</option>
          <option value="signed_in">Signed in</option>
          <option value="security">Refusals and failures</option>
          <option value="updated">Settings changes</option>
          <option value="access_changed">Access changes</option>
          <option value="tested">Tests</option>
        </select>
      </div>
      {!rows ? (
        <StateView state="loading" />
      ) : !rows.length ? (
        <StateView
          state="empty"
          title="Nothing yet"
          description="Opens, sign-ins, refusals and changes show here."
        />
      ) : (
        <ul className="divide-y divide-border rounded-2xl border border-border bg-surface">
          {rows.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3">
              <span
                className={cn(
                  'text-label',
                  ['denied', 'sign_in_failed', 'token_reuse'].includes(r.kind)
                    ? 'text-danger'
                    : 'text-text',
                )}
              >
                {r.label}
              </span>
              <span className="text-meta text-text-muted">
                {r.appName ?? 'All apps'}
                {r.userName ? ` · ${r.userName}` : ''}
                {r.detail ? ` · ${r.detail}` : ''}
              </span>
              <span className="ml-auto text-meta text-text-subtle">{when(r.at)}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
