'use client';
import * as React from 'react';
import { ArrowDown, ArrowUp, Copy, Eye, EyeOff, RefreshCw, Settings2 } from 'lucide-react';
import {
  platformCan,
  type PlatformMe,
  type PlatformSocialOverview,
  type SocialOverrides,
} from '@sampledge/contracts';
import { Badge, Button, StateView, cn, useToast } from '@sampledge/ui';
import { apiRequest } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { SignInGlyph } from '../auth/social-sign-in';
import { SocialSignInLog } from './social-sign-in-log';
import { errorText } from './api';
import { when } from './console';

const SOURCE_LABEL = {
  keycloak: 'Keycloak (read live from the realm)',
  endpoint: 'Provider-list URL from your OIDC team',
  manual: 'Typed in Integrations',
} as const;

/**
 * Console → Social sign-in (docs/social-login.md). The providers come from the
 * platform's OIDC server: add, remove, turn off and rename them there. Here: connection health,
 * what to register on the server, and optionally hide or reorder buttons in SampConnect only.
 */
export function SocialSignInTab({
  me,
  online,
  onOpenIntegrations,
}: {
  me: PlatformMe;
  online: boolean;
  onOpenIntegrations: () => void;
}) {
  const { getAccessToken } = useAuth();
  const { toast } = useToast();
  const [view, setView] = React.useState<PlatformSocialOverview | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const canEdit = online && platformCan(me.role, 'integrations.manage');

  const load = React.useCallback(
    async (fresh = false) => {
      setBusy(true);
      try {
        setView(
          await apiRequest<PlatformSocialOverview>(
            'GET',
            `/v1/platform/social${fresh ? '?fresh=1' : ''}`,
            { token: await getAccessToken() },
          ),
        );
        setError(null);
      } catch (e) {
        setError(errorText(e));
      } finally {
        setBusy(false);
      }
    },
    [getAccessToken],
  );
  React.useEffect(() => void load(), [load]);

  const save = async (o: SocialOverrides) => {
    setBusy(true);
    try {
      await apiRequest('PUT', '/v1/platform/social/overrides', {
        token: await getAccessToken(),
        body: o,
      });
      await load();
    } catch (e) {
      toast({ title: 'That didn’t work', description: errorText(e), tone: 'danger' });
      setBusy(false);
    }
  };

  if (!view)
    return error ? (
      <StateView
        state="error"
        description={error}
        action={
          <Button size="sm" variant="secondary" onClick={() => void load()}>
            Try again
          </Button>
        }
      />
    ) : (
      <StateView state="loading" title="Reading your OIDC server" />
    );

  const order = view.providers.map((p) => p.id);
  const move = (i: number, d: -1 | 1) => {
    const next = [...order];
    const [x] = next.splice(i, 1);
    next.splice(i + d, 0, x!);
    void save({ hidden: view.overrides.hidden, order: next });
  };
  const toggle = (id: string) =>
    void save({
      order: view.overrides.order,
      hidden: view.overrides.hidden.includes(id)
        ? view.overrides.hidden.filter((h) => h !== id)
        : [...view.overrides.hidden, id],
    });
  const copy = (text: string) => {
    void navigator.clipboard?.writeText(text);
    toast({ title: 'Copied', tone: 'success' });
  };

  return (
    <div className="flex flex-col gap-4 pb-20" data-testid="platform-social">
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-[260px] flex-1">
          <h2 className="text-h3 text-text">Social sign-in</h2>
          <p className="mt-1 text-meta text-text-muted">
            “Continue with Google, LinkedIn, Facebook, X, Apple, Microsoft…” on every sign-in and
            sign-up screen, web and phone. Your OIDC server decides which providers exist: add,
            remove or turn one off there and SampConnect follows within a minute, no release needed.
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="secondary" size="sm" loading={busy} onClick={() => void load(true)}>
            <RefreshCw className="size-4" aria-hidden /> Check now
          </Button>
          <Button variant="secondary" size="sm" onClick={onOpenIntegrations}>
            <Settings2 className="size-4" aria-hidden /> Connection settings
          </Button>
        </div>
      </div>

      <div className="grid gap-3 md:grid-cols-3">
        <Stat
          label="Status"
          value={!view.configured ? 'Not set up' : view.enabled ? 'On' : 'Off'}
          tone={view.enabled ? (view.listError ? 'warning' : 'success') : 'neutral'}
          detail={view.issuer ?? 'Add your OIDC server in Connection settings'}
        />
        <Stat
          label="Provider list"
          value={view.source ? SOURCE_LABEL[view.source] : '—'}
          tone={view.listError ? 'warning' : 'neutral'}
          detail={
            view.listError
              ? `Couldn’t read it: ${view.listError}. Showing the last good list.`
              : `Read ${when(view.listFetchedAt)}`
          }
        />
        <Stat
          label="Sign-ins (30 days)"
          value={view.providers.reduce((n, p) => n + p.signIns30d, 0).toLocaleString()}
          tone="neutral"
          detail={`${view.providers.reduce((n, p) => n + p.failures24h, 0)} failed in the last 24 hours`}
        />
      </div>

      <section className="rounded-xl border border-border bg-surface-raised p-4">
        <p className="text-label text-text">Register these on your OIDC server</p>
        <ul className="mt-2 grid gap-1.5 text-meta">
          {[
            ['Redirect URI', view.redirectUri],
            ['Post-logout redirect URI', view.postLogoutRedirectUri],
            ['App return (handled by SampConnect)', view.appRedirectUri],
          ].map(([k, v]) => (
            <li key={k} className="flex items-center justify-between gap-3">
              <span className="text-text-muted">{k}</span>
              <button
                type="button"
                onClick={() => copy(v!)}
                className="flex min-w-0 items-center gap-1.5 rounded-md bg-surface-sunken px-2 py-1 font-mono text-[12px] text-text hover:text-accent"
              >
                <span className="truncate">{v}</span> <Copy className="size-3.5 shrink-0" />
              </button>
            </li>
          ))}
        </ul>
      </section>

      <section className="rounded-xl border border-border">
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <p className="text-label text-text">Providers offered now</p>
          <p className="text-meta text-text-subtle">
            Hide or reorder here only if you can’t change it on the server.
          </p>
        </div>
        {view.providers.length ? (
          <ul className="divide-y divide-border">
            {view.providers.map((p, i) => (
              <li
                key={p.id}
                className={cn('flex items-center gap-3 px-4 py-3', p.hiddenHere && 'opacity-60')}
              >
                <span className="flex size-9 items-center justify-center rounded-full border border-border bg-surface">
                  <SignInGlyph icon={p.icon} iconUrl={p.iconUrl} />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-label text-text">
                    {p.name} <span className="font-mono text-meta text-text-subtle">{p.id}</span>{' '}
                    {p.hiddenHere ? <Badge tone="neutral">Hidden in SampConnect</Badge> : null}
                    {p.failures24h > 0 ? (
                      <Badge tone="warning">{p.failures24h} failed today</Badge>
                    ) : null}
                  </p>
                  <p className="text-meta text-text-subtle">
                    Last successful sign-in {when(p.lastSuccessAt)} · {p.signIns30d} in 30 days
                  </p>
                </div>
                {canEdit ? (
                  <div className="flex items-center gap-1">
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={i === 0 || busy}
                      onClick={() => move(i, -1)}
                      aria-label="Move up"
                    >
                      <ArrowUp className="size-4" />
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={i === view.providers.length - 1 || busy}
                      onClick={() => move(i, 1)}
                      aria-label="Move down"
                    >
                      <ArrowDown className="size-4" />
                    </Button>
                    <Button size="sm" variant="ghost" disabled={busy} onClick={() => toggle(p.id)}>
                      {p.hiddenHere ? <Eye className="size-4" /> : <EyeOff className="size-4" />}
                      {p.hiddenHere ? 'Show' : 'Hide'}
                    </Button>
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        ) : (
          <p className="px-4 py-6 text-center text-meta text-text-muted">
            {view.enabled
              ? 'Your OIDC server offers no providers yet. Add Google, LinkedIn and others there.'
              : 'Turn on social sign-in in Connection settings.'}
          </p>
        )}
      </section>

      {view.recentErrors.length ? (
        <section className="rounded-xl border border-border">
          <p className="border-b border-border px-4 py-3 text-label text-text">Recent errors</p>
          <ul className="divide-y divide-border">
            {view.recentErrors.map((e, i) => (
              <li key={i} className="flex items-start justify-between gap-3 px-4 py-2.5 text-meta">
                <span className="text-text">
                  <span className="font-semibold">{e.provider ?? 'Any'}</span> · {e.reason}
                </span>
                <span className="shrink-0 text-text-subtle">{when(e.at)}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {platformCan(me.role, 'activity.view') ? (
        <SocialSignInLog providers={view.providers} />
      ) : null}
    </div>
  );
}

function Stat({
  label,
  value,
  detail,
  tone,
}: {
  label: string;
  value: string;
  detail: string;
  tone: 'success' | 'warning' | 'neutral';
}) {
  return (
    <div className="rounded-xl border border-border bg-surface-raised p-4">
      <p className="text-meta text-text-subtle">{label}</p>
      <p
        className={cn(
          'mt-1 text-title font-semibold',
          tone === 'success' ? 'text-success' : tone === 'warning' ? 'text-warning' : 'text-text',
        )}
      >
        {value}
      </p>
      <p className="mt-0.5 truncate text-meta text-text-muted" title={detail}>
        {detail}
      </p>
    </div>
  );
}
