'use client';
import * as React from 'react';
import { CheckCircle2, KeyRound, ShieldCheck, Star, Unlink } from 'lucide-react';
import { Button, cn } from '@sampledge/ui';
import {
  SAMPLEDGE_PROVIDER,
  type LinkedIdentity,
  type MyIdentitiesResponse,
} from '@sampledge/contracts';
import { ApiFailure, apiRequest } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { LINK_CHANGED, LINK_NOTE } from '@/lib/sampledge';
import { SignInGlyph } from '@/components/auth/social-sign-in';

const when = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleString(undefined, {
        day: 'numeric',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
      })
    : 'Never';

/**
 * Settings → Sign-in methods (docs/social-login.md): the social accounts linked to this
 * account, connect another, disconnect, primary method. Sign-in history is in DevicesCard.
 */
export function SignInMethodsCard() {
  const { getAccessToken, session } = useAuth();
  const [data, setData] = React.useState<MyIdentitiesResponse | null>(null);
  const [busy, setBusy] = React.useState<string | null>(null);
  const [note, setNote] = React.useState<{ ok: boolean; text: string } | null>(null);

  const load = React.useCallback(async () => {
    const token = await getAccessToken();
    const r = await apiRequest<MyIdentitiesResponse>('GET', '/v1/me/identities', { token }).catch(
      () => null,
    );
    setData(r);
  }, [getAccessToken]);

  const show = React.useCallback(() => {
    void load();
    try {
      const n = sessionStorage.getItem(LINK_NOTE);
      if (n) {
        sessionStorage.removeItem(LINK_NOTE);
        setNote({ ok: !n.startsWith('!'), text: n.replace(/^!/, '') });
      }
    } catch {
      /* storage blocked */
    }
  }, [load]);
  React.useEffect(() => {
    show();
    window.addEventListener(LINK_CHANGED, show);
    return () => window.removeEventListener(LINK_CHANGED, show);
  }, [show]);

  const run = async (key: string, fn: (token: string | null) => Promise<unknown>, ok?: string) => {
    setBusy(key);
    setNote(null);
    try {
      await fn(await getAccessToken());
      if (ok) setNote({ ok: true, text: ok });
      await load();
    } catch (e) {
      setNote({
        ok: false,
        text: e instanceof ApiFailure ? e.error.message : (e as Error).message,
      });
    } finally {
      setBusy(null);
    }
  };

  const connect = (provider: string) =>
    run(`c:${provider}`, async (token) => {
      const r = await apiRequest<{ url: string }>('POST', '/v1/me/identities/link', {
        token,
        body: { provider, returnTo: `${window.location.origin}/app?settings=sign-in` },
      });
      window.location.assign(r.url);
    });

  if (!data) return null;
  const linkedIds = new Set(data.identities.map((i) => i.provider));
  const canConnect = data.available.filter((p) => !linkedIds.has(p.id));
  const only = !data.hasPassword && data.identities.length <= 1;

  return (
    <section className="mt-6 rounded-xl border border-border p-4" data-testid="sign-in-methods">
      <div className="flex items-start gap-3">
        <ShieldCheck className="mt-0.5 size-4 text-accent" aria-hidden />
        <div className="min-w-0 flex-1">
          <p className="text-label text-text">Sign-in methods</p>
          <p className="text-meta text-text-muted">
            Accounts you can sign in with. Linking one never shares your SampConnect data with it,
            and SampConnect never sees its password.
          </p>
        </div>
      </div>

      <ul className="mt-3 grid gap-2">
        <li className="flex items-center gap-3 rounded-lg border border-border bg-surface-raised px-3 py-2.5">
          <KeyRound className="size-5 text-text-muted" aria-hidden />
          <div className="min-w-0 flex-1">
            <p className="text-label text-text">
              Email and password {data.primary === 'password' ? <PrimaryBadge /> : null}
            </p>
            <p className="text-meta text-text-subtle">
              {data.hasPassword
                ? session?.user.email
                : 'Not set. Use “Forgot password” on the sign-in page to set one.'}
            </p>
          </div>
          {data.hasPassword && data.primary !== 'password' ? (
            <Button
              size="sm"
              variant="ghost"
              loading={busy === 'p:password'}
              onClick={() =>
                void run('p:password', (token) =>
                  apiRequest('PUT', '/v1/me/identities/primary', {
                    token,
                    body: { primary: 'password' },
                  }),
                )
              }
            >
              Make primary
            </Button>
          ) : null}
        </li>
        {data.identities.map((i) => (
          <IdentityRow
            key={i.id}
            i={i}
            busy={busy}
            disableUnlink={only || (!data.hasPassword && i.provider === SAMPLEDGE_PROVIDER)}
            onPrimary={() =>
              void run(`p:${i.id}`, (token) =>
                apiRequest('PUT', '/v1/me/identities/primary', { token, body: { primary: i.id } }),
              )
            }
            onUnlink={() =>
              void run(
                `u:${i.id}`,
                (token) => apiRequest('DELETE', `/v1/me/identities/${i.id}`, { token }),
                `${i.providerName} disconnected. You can connect it again any time.`,
              )
            }
          />
        ))}
      </ul>

      {canConnect.length ? (
        <div className="mt-3">
          <p className="mb-2 text-meta text-text-subtle">Connect another</p>
          <div className="flex flex-wrap gap-2">
            {canConnect.map((p) => (
              <Button
                key={p.id}
                size="sm"
                variant="secondary"
                loading={busy === `c:${p.id}`}
                onClick={() => void connect(p.id)}
                data-testid={`connect-${p.id}`}
              >
                <SignInGlyph icon={p.icon} iconUrl={p.iconUrl} className="size-4" /> {p.name}
              </Button>
            ))}
          </div>
        </div>
      ) : null}

      {note ? (
        <p
          role="status"
          className={cn(
            'mt-3 flex items-center gap-1.5 text-meta',
            note.ok ? 'text-success' : 'text-danger',
          )}
        >
          {note.ok ? <CheckCircle2 className="size-4" aria-hidden /> : null}
          {note.text}
        </p>
      ) : null}
    </section>
  );
}

function PrimaryBadge() {
  return (
    <span className="ms-1 inline-flex items-center gap-1 rounded-full bg-accent-soft px-1.5 py-0.5 align-middle text-[11px] font-semibold text-accent">
      <Star className="size-3" aria-hidden /> Primary
    </span>
  );
}

function IdentityRow({
  i,
  busy,
  disableUnlink,
  onPrimary,
  onUnlink,
}: {
  i: LinkedIdentity;
  busy: string | null;
  disableUnlink: boolean;
  onPrimary: () => void;
  onUnlink: () => void;
}) {
  return (
    <li className="flex items-center gap-3 rounded-lg border border-border bg-surface-raised px-3 py-2.5">
      <SignInGlyph icon={i.icon} />
      <div className="min-w-0 flex-1">
        <p className="text-label text-text">
          {i.providerName} {i.primary ? <PrimaryBadge /> : null}
          {!i.available ? (
            <span className="ms-1 rounded-full bg-warning/15 px-1.5 py-0.5 text-[11px] font-semibold text-warning">
              Turned off for now
            </span>
          ) : null}
        </p>
        <p className="truncate text-meta text-text-subtle">
          {i.email ?? 'Linked'} · last used {when(i.lastUsedAt)}
        </p>
      </div>
      {!i.primary ? (
        <Button size="sm" variant="ghost" loading={busy === `p:${i.id}`} onClick={onPrimary}>
          Make primary
        </Button>
      ) : null}
      <Button
        size="sm"
        variant="ghost"
        loading={busy === `u:${i.id}`}
        disabled={disableUnlink}
        title={
          disableUnlink
            ? i.provider === SAMPLEDGE_PROVIDER
              ? 'Set a password first'
              : 'Set a password or connect another provider first'
            : undefined
        }
        onClick={onUnlink}
      >
        <Unlink className="size-4" aria-hidden /> Disconnect
      </Button>
    </li>
  );
}
