'use client';
import * as React from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Check,
  FileDown,
  KeyRound,
  Plug,
  PartyPopper,
  Plus,
  TriangleAlert,
  Upload,
  UsersRound,
} from 'lucide-react';
import {
  APP_GUIDES,
  APP_GUIDE_SUPPORT_LABELS,
  SEEDED_APPLICATIONS,
  appGuide,
  cleanAppAddress,
  guideAddresses,
  guideWorkspaceOf,
  type AppGuide,
  type AppGuideSupport,
  type AppTestResult,
  type ApplicationAdmin,
  type ApplicationsAdmin,
  type SaveApplicationRequest,
} from '@sampledge/contracts';
import { Badge, Button, Field, Input, cn, useToast } from '@sampledge/ui';
import { ApiFailure } from '@/lib/api';
import { openLaunchTab, useAppsApi } from '@/lib/apps';
import { AppLogo } from './app-logo';
import { CopyRow, TestResults } from './app-parts';
import { AppStatusPill } from './my-applications';

const STEPS = ['App details', 'Sign-in', 'Connect', 'Test', 'Done'] as const;
export const SUPPORT_TONE: Record<AppGuideSupport, 'success' | 'accent' | 'warning' | 'neutral'> = {
  ready: 'success',
  nearly: 'accent',
  needs_team: 'warning',
  depends: 'neutral',
};
const seedOf = (key: string) => SEEDED_APPLICATIONS.find((s) => s.seedKey === key);
const logoOf = (key: string) => seedOf(key)?.logo ?? null;
/** The app's own guide, however it was added (starter entry, or added again after a delete). */
export const guideOf = (a: ApplicationAdmin) => appGuide(a.seedKey ?? a.identifier);

const errorText = (e: unknown) => {
  if (!(e instanceof ApiFailure)) return (e as Error).message;
  const fields = (e.error.details as { fieldErrors?: Record<string, string[]> } | undefined)
    ?.fieldErrors;
  const first = fields && Object.values(fields)[0]?.[0];
  return first ?? e.error.message;
};
const isLocal = (url: string) => /^https?:\/\/(localhost|127\.|\[::1\])/i.test(url);

type AuthType = SaveApplicationRequest['authType'];
interface Form {
  address: string;
  workspace: string;
  name: string;
  logo: string;
  description: string;
  categoryId: string;
  provider: string;
  authType: AuthType;
  callback: string;
  start: string;
  login: string;
  signOut: string;
  api: string;
}

/** What is already saved (or known) for this app, so nobody types it twice. */
function formOf(guide: AppGuide, app: ApplicationAdmin | null, data: ApplicationsAdmin): Form {
  const seed = seedOf(guide.key);
  const env = app?.environments[app.environment];
  const fromSeed = seed
    ? (SEED_CATEGORY[seed.category] &&
        data.categories.find((c) => c.name === SEED_CATEGORY[seed.category])?.id) ||
      ''
    : '';
  const saved = app?.authType === 'self' ? undefined : app?.authType;
  return {
    address: env?.websiteUrl ?? '',
    workspace: guideWorkspaceOf(guide, app?.oidc?.initiateLoginUri ?? ''),
    name: app?.name ?? (guide.key === 'other' ? '' : guide.name),
    logo: app?.logo ?? seed?.logo ?? '',
    description: app?.description ?? seed?.description ?? '',
    categoryId: app ? (app.categoryId ?? '') : fromSeed,
    provider: app?.provider ?? '',
    authType: guide.key === 'other' ? (saved ?? 'oidc') : guide.authType,
    callback: app?.oidc?.redirectUris.join('\n') ?? '',
    start: app?.oidc?.initiateLoginUri ?? '',
    login: env?.loginUrl ?? '',
    signOut: app?.oidc?.backchannelLogoutUri ?? '',
    api: env?.apiEndpoint ?? '',
  };
}
/** Are all these (non-empty) addresses on this site? */
function onSite(origin: string, urls: string[]): boolean {
  return urls.filter(Boolean).every((u) => {
    try {
      return new URL(u).origin === origin;
    } catch {
      return false;
    }
  });
}
/** Did an admin save other addresses than the ones worked out from the app's web address? */
function changedByHand(guide: AppGuide, app: ApplicationAdmin): boolean {
  const origin = cleanAppAddress(app.environments[app.environment]?.websiteUrl ?? '');
  if (guide.key === 'other' || !origin || !app.oidc) return false;
  // Saved addresses with no callback, or on another site (a sample such as sampforce.yourcompany.com, or an old
  // address), were never a choice for this app: work them out again instead of showing them stale.
  if (
    !app.oidc.redirectUris.length ||
    !onSite(origin, [...app.oidc.redirectUris, app.oidc.initiateLoginUri])
  )
    return false;
  const a = guideAddresses(guide, origin, guideWorkspaceOf(guide, app.oidc.initiateLoginUri));
  return (
    (!!app.oidc.redirectUris.length && app.oidc.redirectUris.join(' ') !== (a.redirectUri ?? '')) ||
    (!!app.oidc.initiateLoginUri && app.oidc.initiateLoginUri !== a.initiateLoginUri)
  );
}

const SEED_CATEGORY: Record<string, string> = {
  crm: 'CRM & Sales',
  hr: 'HR & Employees',
  development: 'Development & Technology',
  business: 'Business Management',
  projects: 'Project Management',
  finance: 'Finance & Accounting',
};

/**
 * "Add application" in five steps (docs/applications.md → Adding an application). Known apps need
 * one or two details; every address is worked out from them. Nothing says Connected until the app
 * completed a real sign-in through SampConnect.
 */
export function AppWizard({
  data,
  initial,
  online,
  onChanged,
  onClose,
  onAccess,
}: {
  data: ApplicationsAdmin;
  initial: ApplicationAdmin | null;
  online: boolean;
  onChanged: () => Promise<unknown>;
  onClose: () => void;
  onAccess: (id: string) => void;
}) {
  const api = useAppsApi();
  const { toast } = useToast();
  const [guide, setGuide] = React.useState<AppGuide | null>(() =>
    initial ? guideOf(initial) : null,
  );
  const [appId, setAppId] = React.useState<string | null>(initial?.id ?? null);
  const app = data.apps.find((a) => a.id === appId) ?? null;
  const [step, setStep] = React.useState(() =>
    initial && ['pending', 'error'].includes(initial.status) ? 3 : 0,
  );
  const [f, setF] = React.useState<Form | null>(() =>
    initial ? formOf(guideOf(initial), initial, data) : null,
  );
  const [custom, setCustom] = React.useState(
    () => !!initial && changedByHand(guideOf(initial), initial),
  );
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [secret, setSecret] = React.useState<string | null>(null);
  const [result, setResult] = React.useState<AppTestResult | null>(null);
  const [opened, setOpened] = React.useState(false);
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setF((x) => (x ? { ...x, [k]: v } : x));
  // A new web address in step 1: addresses typed for the old one no longer fit, so work them out again.
  const siteNow = f ? cleanAppAddress(f.address) : null;
  React.useEffect(() => {
    if (custom && f && siteNow && !onSite(siteNow, [...f.callback.split(/\s+/), f.start]))
      setCustom(false);
    // Only when the address changes, not on every keystroke in the address fields.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [siteNow]);
  const heading = React.useRef<HTMLHeadingElement>(null);
  React.useEffect(() => heading.current?.focus(), [step, guide]);

  // The first sign-in happens in another tab: finish by itself when it worked.
  const connected = app?.status === 'connected';
  React.useEffect(() => {
    if (step === 3 && opened && connected) setStep(4);
  }, [step, opened, connected]);
  const onChangedRef = React.useRef(onChanged);
  onChangedRef.current = onChanged;
  React.useEffect(() => {
    if (step !== 3 || !opened || connected) return;
    const t = setInterval(() => void onChangedRef.current(), 4000);
    return () => clearInterval(t);
  }, [step, opened, connected]);

  const pick = (g: AppGuide) => {
    const existing =
      g.key === 'other'
        ? null
        : (data.apps.find((a) => (a.seedKey ?? a.identifier) === g.key && a.authType !== 'self') ??
          null);
    setGuide(g);
    setAppId(existing?.id ?? null);
    setF(formOf(g, existing, data));
    setCustom(!!existing && changedByHand(g, existing));
    setError(null);
    setStep(0);
  };

  if (!guide || !f)
    return (
      <div className="grid gap-5" data-testid="app-wizard">
        <div>
          <h2 ref={heading} tabIndex={-1} className="font-display text-h2 text-text outline-none">
            Which application do you want to add?
          </h2>
          <p className="mt-1 text-label font-normal text-text-muted">
            Connect it once. After that everyone you allow opens it with one click, without another
            password.
          </p>
        </div>
        <ul className="grid gap-3 sm:grid-cols-2">
          {APP_GUIDES.map((g) => (
            <li key={g.key}>
              <button
                onClick={() => pick(g)}
                data-testid={`pick-${g.key}`}
                className="flex h-full w-full items-center gap-4 rounded-2xl border border-border bg-surface p-4 text-left transition hover:-translate-y-0.5 hover:border-accent hover:shadow-md"
              >
                {g.key === 'other' ? (
                  <span className="grid size-12 shrink-0 place-items-center rounded-2xl border border-dashed border-border-strong text-text-muted">
                    <Plus className="size-5" aria-hidden />
                  </span>
                ) : (
                  <AppLogo name={g.name} logo={logoOf(g.key)} size={48} />
                )}
                <span className="min-w-0 flex-1">
                  <span className="block font-display text-h3 text-text">{g.name}</span>
                  <span className="block text-meta text-text-subtle">
                    {g.key === 'other'
                      ? 'Your own app or any other company’s'
                      : (seedOf(g.key)?.description ?? '')}
                  </span>
                </span>
                {g.key !== 'other' ? (
                  <Badge tone={SUPPORT_TONE[g.support]} className="shrink-0">
                    {g.support === 'ready'
                      ? 'Ready'
                      : g.support === 'nearly'
                        ? 'Almost one click'
                        : 'Sign-in page only'}
                  </Badge>
                ) : null}
              </button>
            </li>
          ))}
        </ul>
      </div>
    );

  const other = guide.key === 'other';
  const origin = cleanAppAddress(f.address);
  const known = origin && !other ? guideAddresses(guide, origin, f.workspace) : null;
  // Known apps: worked out, unless the admin changed an address by hand.
  const addr =
    known && !custom
      ? { callback: known.redirectUri ?? '', start: known.initiateLoginUri, login: known.loginUrl }
      : { callback: f.callback.trim(), start: f.start.trim(), login: f.login.trim() };
  const workspaceOk =
    !guide.workspace || new RegExp(guide.workspace.pattern).test(f.workspace.trim().toLowerCase());
  const detailsOk = !!origin && workspaceOk && !!f.name.trim();
  const signInOk =
    f.authType === 'oidc' ? !!addr.callback : f.authType === 'signed_launch' ? !!addr.start : true;
  const needsSecret = f.authType === 'oidc' && !app?.oidc?.publicClient;

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const save = () =>
    run(async () => {
      const envKey = app?.environment ?? 'production';
      const body: SaveApplicationRequest = {
        name: f.name.trim(),
        ...(app
          ? { identifier: app.identifier }
          : !other && !data.apps.some((a) => a.identifier === guide.key)
            ? { identifier: guide.key }
            : {}),
        description: f.description.trim(),
        provider: f.provider.trim(),
        logo: f.logo,
        categoryId: f.categoryId || null,
        authType: f.authType,
        environment: envKey,
        environments: {
          ...(app?.environments ?? {}),
          [envKey]: { websiteUrl: origin!, loginUrl: addr.login, apiEndpoint: f.api.trim() },
        },
        oidc:
          f.authType === 'login_page'
            ? undefined
            : {
                publicClient: f.authType === 'oidc' && !!app?.oidc?.publicClient,
                redirectUris:
                  f.authType === 'oidc' ? addr.callback.split(/\s+/).filter(Boolean) : [],
                initiateLoginUri: addr.start,
                postLogoutRedirectUris: app?.oidc?.postLogoutRedirectUris ?? [],
                backchannelLogoutUri: f.signOut.trim(),
              },
        healthChecks: app?.healthChecks ?? true,
        enabled: app?.enabled ?? true,
        maintenance: app?.maintenance ?? false,
        isDefault: app?.isDefault ?? false,
      };
      const saved = app ? await api.update(app.id, body) : await api.create(body);
      setAppId(saved.id);
      setResult(null);
      setOpened(false);
      // A first secret is made here; an existing one is never replaced without asking.
      if (f.authType === 'oidc' && !saved.oidc?.publicClient && !saved.oidc?.hasSecret)
        setSecret((await api.secret(saved.id)).clientSecret);
      await onChanged();
      setStep(2);
    });

  const newSecret = () =>
    run(async () => {
      if (
        !window.confirm(
          `Make a new client secret? ${app!.name} can’t sign anyone in until you paste the new one there.`,
        )
      )
        return;
      setSecret((await api.secret(app!.id)).clientSecret);
      await onChanged();
    });

  const test = () =>
    run(async () => {
      setResult(await api.test(app!.id));
      await onChanged();
    });

  const open = async () => {
    const tab = openLaunchTab();
    try {
      const r = await api.launch(app!.id);
      tab.go(r.url);
      setOpened(true);
    } catch (e) {
      tab.close();
      toast({ title: `Couldn’t open ${app!.name}`, description: errorText(e), tone: 'danger' });
    }
  };

  const upload = (file: File | undefined) => {
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type))
      return setError('The logo must be a PNG, JPEG or WebP picture.');
    if (file.size > 200_000) return setError('The logo must be 200 KB or smaller.');
    const r = new FileReader();
    r.onload = () => set('logo', String(r.result));
    r.readAsDataURL(file);
  };

  const box = 'grid gap-4 rounded-2xl border border-border bg-surface p-5';
  const failed = result?.checks.filter((c) => !c.ok && !c.label.startsWith('First s')) ?? [];

  return (
    <div className="grid gap-5 pb-10" data-testid="app-wizard">
      <div className="flex items-center gap-4">
        <AppLogo name={f.name || 'New app'} logo={f.logo || null} size={56} />
        <div className="min-w-0 flex-1">
          <h2
            ref={heading}
            tabIndex={-1}
            className="break-words font-display text-h2 text-text outline-none"
          >
            {other ? f.name || 'Add another application' : `Connect ${guide.name}`}
          </h2>
          {!other ? (
            <Badge tone={SUPPORT_TONE[guide.support]}>
              {APP_GUIDE_SUPPORT_LABELS[guide.support]}
            </Badge>
          ) : null}
        </div>
        <Button
          variant="ghost"
          size="sm"
          onClick={() =>
            void api
              .checklist(guide.key)
              .catch((e) => toast({ title: errorText(e), tone: 'danger' }))
          }
        >
          <FileDown /> <span className="hidden sm:inline">Checklist</span>
        </Button>
      </div>

      <ol className="flex items-center gap-1 sm:gap-2" aria-label="Steps">
        {STEPS.map((label, i) => (
          <li
            key={label}
            aria-current={i === step ? 'step' : undefined}
            className="flex min-w-0 flex-1 flex-col gap-1.5"
          >
            <span className={cn('h-1.5 rounded-full', i <= step ? 'bg-accent' : 'bg-border')} />
            <span
              className={cn(
                'flex items-center gap-1 truncate text-meta',
                i === step ? 'text-text' : 'text-text-subtle',
              )}
            >
              {i < step ? <Check className="size-3.5 text-success" aria-hidden /> : null}
              <span className={cn('truncate', i !== step && 'hidden sm:inline')}>
                {i + 1}. {label}
              </span>
            </span>
          </li>
        ))}
      </ol>

      {step === 0 ? (
        <section className={box}>
          {!other ? (
            <p className="text-label font-normal text-text-muted">{guide.summary}</p>
          ) : null}
          {other ? (
            <Field label="Application name" htmlFor="wz-name">
              <Input
                id="wz-name"
                value={f.name}
                maxLength={60}
                onChange={(e) => set('name', e.target.value)}
                placeholder="e.g. Zoho Books"
              />
            </Field>
          ) : null}
          <Field
            label={other ? 'Web address' : `${guide.name} web address`}
            htmlFor="wz-address"
            hint={`The address people open it at, for example ${guide.addressExample}`}
            error={
              f.address.trim() && !origin
                ? `This isn’t a web address. It looks like ${guide.addressExample}`
                : undefined
            }
          >
            <Input
              id="wz-address"
              inputMode="url"
              autoComplete="off"
              value={f.address}
              onChange={(e) => set('address', e.target.value)}
              placeholder={guide.addressExample}
            />
          </Field>
          {guide.workspace ? (
            <Field
              label={guide.workspace.label}
              htmlFor="wz-workspace"
              hint={guide.workspace.hint}
              error={
                f.workspace && !workspaceOk
                  ? 'Use 3 to 63 small letters, numbers or dashes.'
                  : undefined
              }
            >
              <Input
                id="wz-workspace"
                autoComplete="off"
                value={f.workspace}
                onChange={(e) => set('workspace', e.target.value.toLowerCase())}
                placeholder={guide.workspace.example}
              />
            </Field>
          ) : null}
          <details className="group rounded-xl border border-border p-3" open={other || undefined}>
            <summary className="cursor-pointer text-label text-text">
              Logo, category and notes (optional)
            </summary>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <Field label="Category" htmlFor="wz-cat">
                <select
                  id="wz-cat"
                  value={f.categoryId}
                  onChange={(e) => set('categoryId', e.target.value)}
                  className="h-10 w-full rounded-md border border-border bg-surface px-3 text-label text-text"
                >
                  <option value="">No category</option>
                  {data.categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Logo" htmlFor="wz-logo" hint="PNG, JPEG or WebP, up to 200 KB">
                <label className="inline-flex h-10 cursor-pointer items-center justify-center gap-2 rounded-md border border-border bg-surface-raised px-3 text-label text-text focus-within:border-accent hover:border-border-strong">
                  <Upload className="size-4" aria-hidden /> Upload a picture
                  <input
                    id="wz-logo"
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    className="sr-only"
                    onChange={(e) => upload(e.target.files?.[0])}
                  />
                </label>
              </Field>
              <Field label="Short description" htmlFor="wz-desc">
                <Input
                  id="wz-desc"
                  value={f.description}
                  maxLength={200}
                  onChange={(e) => set('description', e.target.value)}
                  placeholder="e.g. Books and GST"
                />
              </Field>
              <Field label="Owner or provider" htmlFor="wz-provider">
                <Input
                  id="wz-provider"
                  value={f.provider}
                  maxLength={80}
                  onChange={(e) => set('provider', e.target.value)}
                  placeholder="e.g. Finance team"
                />
              </Field>
            </div>
          </details>
          <Nav
            back={initial ? undefined : () => (setGuide(null), setF(null), setAppId(null))}
            backLabel="Choose another"
          >
            <Button disabled={!detailsOk} onClick={() => setStep(1)}>
              Continue <ArrowRight />
            </Button>
          </Nav>
        </section>
      ) : null}

      {step === 1 ? (
        <section className={box}>
          {other ? (
            <>
              <h3 className="font-display text-h3 text-text">How can people sign in to it?</h3>
              <div className="grid gap-2" role="radiogroup" aria-label="How people sign in">
                {(
                  [
                    [
                      'oidc',
                      'It accepts single sign-on (OpenID Connect)',
                      'Its settings have “Single sign-on”, “SSO” or “OpenID Connect”. Opens already signed in.',
                    ],
                    [
                      'signed_launch',
                      'It is our own app, without single sign-on',
                      'Your developers add one small page that checks a signed ticket from SampConnect.',
                    ],
                    [
                      'login_page',
                      'Not sure, or it has none',
                      'Open goes to its own sign-in page. SampConnect never stores its password. You can change this later.',
                    ],
                  ] as const
                ).map(([id, label, help]) => (
                  <button
                    key={id}
                    role="radio"
                    aria-checked={f.authType === id}
                    onClick={() => set('authType', id)}
                    className={cn(
                      'rounded-xl border p-3 text-left transition',
                      f.authType === id
                        ? 'border-accent bg-accent-soft'
                        : 'border-border hover:border-border-strong',
                    )}
                  >
                    <span className="block text-label text-text">{label}</span>
                    <span className="block text-meta text-text-muted">{help}</span>
                  </button>
                ))}
              </div>
              {f.authType === 'oidc' ? (
                <>
                  <Field
                    label="Callback (redirect) address"
                    htmlFor="wz-callback"
                    hint="Shown on the app’s single sign-on page. Copy it exactly."
                  >
                    <Input
                      id="wz-callback"
                      value={f.callback}
                      onChange={(e) => set('callback', e.target.value)}
                      placeholder={`${origin ?? 'https://app.example.com'}/auth/callback`}
                    />
                  </Field>
                  <Field
                    label="Sign-in start link (optional)"
                    htmlFor="wz-start"
                    hint="Often called “Initiate login URL”. It is what makes Open go straight in."
                  >
                    <Input
                      id="wz-start"
                      value={f.start}
                      onChange={(e) => set('start', e.target.value)}
                      placeholder={`${origin ?? 'https://app.example.com'}/auth/sso`}
                    />
                  </Field>
                </>
              ) : f.authType === 'signed_launch' ? (
                <Field
                  label="Launch address"
                  htmlFor="wz-start"
                  hint="The page your developers add to receive the signed ticket."
                >
                  <Input
                    id="wz-start"
                    value={f.start}
                    onChange={(e) => set('start', e.target.value)}
                    placeholder={`${origin ?? 'https://app.example.com'}/sso/sampconnect`}
                  />
                </Field>
              ) : null}
              <details className="rounded-xl border border-border p-3">
                <summary className="cursor-pointer text-label text-text">
                  More addresses (optional)
                </summary>
                <div className="mt-4 grid gap-4">
                  <Field label="Sign-in page address" htmlFor="wz-login">
                    <Input
                      id="wz-login"
                      value={f.login}
                      onChange={(e) => set('login', e.target.value)}
                      placeholder={`${origin ?? 'https://app.example.com'}/login`}
                    />
                  </Field>
                  {f.authType !== 'login_page' ? (
                    <Field
                      label="Sign-out address"
                      htmlFor="wz-signout"
                      hint="Back-channel logout: ends its session when someone signs out of all apps."
                    >
                      <Input
                        id="wz-signout"
                        value={f.signOut}
                        onChange={(e) => set('signOut', e.target.value)}
                        placeholder={`${origin ?? 'https://app.example.com'}/auth/logout`}
                      />
                    </Field>
                  ) : null}
                  <Field
                    label="API address"
                    htmlFor="wz-api"
                    hint="Only so the test can also check that it answers. No API key is needed."
                  >
                    <Input
                      id="wz-api"
                      value={f.api}
                      onChange={(e) => set('api', e.target.value)}
                      placeholder={`${origin ?? 'https://app.example.com'}/api`}
                    />
                  </Field>
                </div>
              </details>
            </>
          ) : (
            <>
              <h3 className="font-display text-h3 text-text">
                {f.authType === 'oidc'
                  ? 'Single sign-on with SampConnect'
                  : `${guide.name}’s own sign-in page`}
              </h3>
              <p className="text-label font-normal text-text-muted">
                {f.authType === 'oidc'
                  ? 'Nothing to fill in here. These addresses come from what you entered.'
                  : guide.summary}
              </p>
              {!custom ? (
                <div className="grid gap-1.5">
                  {addr.start ? <CopyRow label="Open starts at" value={addr.start} /> : null}
                  {addr.callback ? <CopyRow label="Callback" value={addr.callback} /> : null}
                  <CopyRow label="Sign-in page" value={addr.login} />
                  <div>
                    <Button
                      variant="link"
                      size="sm"
                      onClick={() => {
                        setF({ ...f, ...addr });
                        setCustom(true);
                      }}
                    >
                      Change these addresses
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="grid gap-4">
                  {f.authType === 'oidc' ? (
                    <>
                      <Field label="Callback (redirect) address" htmlFor="wz-callback">
                        <Input
                          id="wz-callback"
                          value={f.callback}
                          onChange={(e) => set('callback', e.target.value)}
                        />
                      </Field>
                      <Field label="Sign-in start link" htmlFor="wz-start">
                        <Input
                          id="wz-start"
                          value={f.start}
                          onChange={(e) => set('start', e.target.value)}
                        />
                      </Field>
                    </>
                  ) : null}
                  <Field label="Sign-in page address" htmlFor="wz-login">
                    <Input
                      id="wz-login"
                      value={f.login}
                      onChange={(e) => set('login', e.target.value)}
                    />
                  </Field>
                </div>
              )}
              {guide.teamMustBuild.length && guide.support !== 'ready' ? (
                <Note tone="warning" title={`For full one-click, ${guide.name}’s team adds:`}>
                  <ul className="list-disc pl-4">
                    {guide.teamMustBuild.map((x) => (
                      <li key={x}>{x}</li>
                    ))}
                  </ul>
                </Note>
              ) : null}
            </>
          )}
          <Nav back={() => setStep(0)}>
            <Button loading={busy} disabled={!online || !signInOk} onClick={() => void save()}>
              Save and continue <ArrowRight />
            </Button>
          </Nav>
        </section>
      ) : null}

      {step === 2 && app ? (
        <section className={box}>
          {f.authType === 'oidc' ? (
            <>
              <h3 className="font-display text-h3 text-text">Paste these into {app.name}</h3>
              <div className="grid gap-1.5" data-testid="wizard-values">
                {guide.workspace ? (
                  <CopyRow label="Sign-in name" value={f.workspace.trim()} />
                ) : null}
                <CopyRow label="Issuer URL" value={data.issuer} />
                <CopyRow label="Client ID" value={app.oidc?.clientId ?? ''} />
                {secret ? <CopyRow label="Client secret" value={secret} /> : null}
              </div>
              {needsSecret ? (
                secret ? (
                  <p className="text-meta text-warning">
                    Copy the client secret now. It is shown only once.
                  </p>
                ) : (
                  <div className="flex flex-wrap items-center gap-2 text-meta text-text-muted">
                    A client secret was made earlier and can’t be shown again.
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={!online || busy}
                      onClick={() => void newSecret()}
                    >
                      <KeyRound /> Make a new one
                    </Button>
                  </div>
                )
              ) : null}
            </>
          ) : f.authType === 'signed_launch' ? (
            <>
              <h3 className="font-display text-h3 text-text">Give these to your developers</h3>
              <div className="grid gap-1.5">
                <CopyRow label="App ID" value={app.oidc?.clientId ?? ''} />
                <CopyRow label="Check tickets" value={`${data.issuer}/launch/verify`} />
              </div>
              <p className="text-meta text-text-muted">
                The app receives a form field named sampconnect_token, checks it once at that
                address, then signs the person in. docs/applications.md has a working example.
              </p>
            </>
          ) : (
            <h3 className="font-display text-h3 text-text">Nothing to paste for {app.name}</h3>
          )}
          {f.authType === 'oidc' || (!other && f.authType === 'login_page') ? (
            <div>
              <h4 className="mb-2 text-label text-text">
                {f.authType === 'oidc' ? `In ${app.name}` : 'What happens now'}
              </h4>
              <ol className="grid gap-2">
                {guide.steps.map((s, i) => (
                  <li key={s} className="flex gap-3 text-label font-normal text-text-muted">
                    <span className="grid size-6 shrink-0 place-items-center rounded-full bg-accent-soft text-meta text-text">
                      {i + 1}
                    </span>
                    {s}
                  </li>
                ))}
              </ol>
            </div>
          ) : f.authType === 'login_page' ? (
            <p className="text-label font-normal text-text-muted">
              Open goes to its own sign-in page. When the app offers single sign-on, come back here
              and choose it.
            </p>
          ) : null}
          {f.authType !== 'login_page' && isLocal(data.issuer) ? (
            <Note tone="warning" title="This SampConnect only answers on this computer">
              Its address is {data.issuer}. An app on the internet can’t reach it. Set SampConnect’s
              public web address on the server first.
            </Note>
          ) : null}
          <Nav back={() => setStep(1)}>
            <Button onClick={() => setStep(3)}>
              {f.authType === 'login_page' ? 'Continue' : 'I’ve done this'} <ArrowRight />
            </Button>
          </Nav>
        </section>
      ) : null}

      {step === 3 && app ? (
        <section className={box}>
          <div className="flex flex-wrap items-center gap-3">
            <h3 className="font-display text-h3 text-text">Test the connection</h3>
            <AppStatusPill status={app.status} />
          </div>
          <p className="text-label font-normal text-text-muted">
            SampConnect opens {app.name} the same way your people will and tells you what works.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              loading={busy}
              variant={result?.checks && !failed.length ? 'secondary' : 'primary'}
              disabled={!online}
              onClick={() => void test()}
            >
              <Plug /> {result ? 'Test again' : 'Test connection'}
            </Button>
          </div>
          {result ? <TestResults result={result} /> : null}
          {failed.length ? (
            <Note tone="danger" title="Connection failed">
              Fix the lines marked above, then test again. Common causes:
              <ul className="mt-1 list-disc pl-4">
                {guide.troubleshooting.slice(0, 4).map((t) => (
                  <li key={t.problem}>
                    <span className="text-text">{t.problem}.</span> {t.fix}
                  </li>
                ))}
              </ul>
            </Note>
          ) : result && f.authType !== 'login_page' && !connected ? (
            <Note tone="accent" title="One last thing: sign in once">
              <p>
                Open {app.name} now with your own account.{' '}
                {guide.support === 'nearly'
                  ? 'On its page type your work email and choose single sign-on; no password is needed. '
                  : ''}
                This page changes to Connected by itself when it worked.
              </p>
              <Button className="mt-3" disabled={!online} onClick={() => void open()}>
                Open {app.name} <ArrowUpRight />
              </Button>
              {opened ? (
                <p className="mt-2" role="status">
                  Waiting for {app.name} to finish the sign-in. If it says you have no account, ask
                  its admin to add your email address there.
                </p>
              ) : null}
            </Note>
          ) : null}
          <Nav back={() => setStep(2)}>
            {connected || (f.authType === 'login_page' && result && !failed.length) ? (
              <Button onClick={() => setStep(4)}>
                Finish <ArrowRight />
              </Button>
            ) : (
              <Button variant="ghost" onClick={onClose}>
                Finish later
              </Button>
            )}
          </Nav>
        </section>
      ) : null}

      {step === 4 && app ? (
        <section className={cn(box, 'justify-items-center py-10 text-center')}>
          <span className="grid size-16 place-items-center rounded-full bg-success/15 text-success">
            <PartyPopper className="size-8" aria-hidden />
          </span>
          <h3 className="font-display text-h2 text-text">
            {connected ? 'Your application is connected' : `${app.name} is added`}
          </h3>
          <p className="max-w-md text-label font-normal text-text-muted">
            {!connected
              ? `It opens on its own sign-in page, because it can’t accept SampConnect sign-in yet.`
              : guide.support === 'nearly' || (f.authType === 'oidc' && !addr.start)
                ? `Signing in with SampConnect works. Until ${app.name} adds a start link, people choose single sign-on on its page; no password is needed.`
                : `Open ${app.name} from My Applications any time. You are signed in with your SampConnect account.`}
          </p>
          <div className="flex flex-wrap justify-center gap-2">
            <Button onClick={() => void open()} disabled={!online}>
              Open {app.name} <ArrowUpRight />
            </Button>
            <Button variant="secondary" onClick={() => onAccess(app.id)}>
              <UsersRound /> Choose who can use it
            </Button>
            <Button variant="ghost" onClick={onClose}>
              Done
            </Button>
          </div>
        </section>
      ) : null}

      {error ? (
        <p role="alert" className="text-label text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}

function Nav({
  back,
  backLabel = 'Back',
  children,
}: {
  back?: () => void;
  backLabel?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-2 border-t border-border pt-4">
      {back ? (
        <Button variant="ghost" onClick={back}>
          <ArrowLeft /> {backLabel}
        </Button>
      ) : (
        <span />
      )}
      {children}
    </div>
  );
}

function Note({
  tone,
  title,
  children,
}: {
  tone: 'accent' | 'warning' | 'danger';
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div
      role={tone === 'danger' ? 'alert' : undefined}
      className={cn(
        'rounded-xl border p-4 text-meta text-text-muted',
        tone === 'accent' && 'border-accent/40 bg-accent-soft',
        tone === 'warning' && 'border-warning/40 bg-warning/10',
        tone === 'danger' && 'border-danger/40 bg-danger/10',
      )}
    >
      <p className="mb-1 flex items-center gap-2 text-label text-text">
        {tone !== 'accent' ? (
          <TriangleAlert
            className={cn('size-4', tone === 'danger' ? 'text-danger' : 'text-warning')}
            aria-hidden
          />
        ) : null}
        {title}
      </p>
      {children}
    </div>
  );
}
