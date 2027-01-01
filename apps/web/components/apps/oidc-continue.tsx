'use client';
import { AnimatedLogo } from '../brand';
import * as React from 'react';
import { useRouter } from 'next/navigation';
import { AppWindow, CircleAlert } from 'lucide-react';
import {
  sampAppKey,
  usesOfficialLogo,
  type OidcRequestInfo,
  type SignedLaunchForm,
} from '@sampledge/contracts';
import { Button, LogoSpinner } from '@sampledge/ui';
import { ApiFailure, apiRequest } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { rememberReturnTo } from '@/lib/section-url';
import { AppLogo } from './app-logo';
import { SampAppLogo } from '../samp-app-logo';

const ERRORS: Record<string, string> = {
  unknown_client:
    'This app isn’t registered with SampConnect. Ask your workspace owner to add it in Settings → My Applications.',
  bad_redirect:
    'This app sent people back to an address SampConnect doesn’t know. Ask your workspace owner to check its redirect addresses.',
};

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <main className="grid min-h-dvh place-items-center bg-bg p-6">
      <div className="w-full max-w-sm rounded-3xl border border-border bg-surface p-8 text-center shadow-xl">
        {children}
      </div>
    </main>
  );
}

/**
 * Another app asked SampConnect who you are. You are already signed in here, so this page
 * approves at once (no second password) and sends you back to the app with a one-time code.
 */
export function OidcContinue() {
  const router = useRouter();
  const auth = useAuth();
  const [info, setInfo] = React.useState<OidcRequestInfo | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const started = React.useRef(false);
  const q = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
  const rid = q?.get('rid') ?? '';
  const preset = q?.get('error');

  React.useEffect(() => {
    if (preset) return setError(ERRORS[preset] ?? 'This sign-in can’t continue.');
    if (!/^[A-Za-z0-9_-]{32}$/.test(rid)) return setError('This sign-in link is incomplete.');
    if (auth.status === 'loading' || started.current) return;
    started.current = true;
    const viaHandoff = async () => {
      // Phone hand-off: an httpOnly cookie made for this one app (never readable here).
      const r = await apiRequest<{ redirect: string }>('POST', `/oidc/requests/${rid}/approve`, {
        body: {},
      });
      window.location.replace(r.redirect);
    };
    void (async () => {
      try {
        if (auth.status !== 'signed-in') {
          try {
            return await viaHandoff();
          } catch {
            rememberReturnTo();
            return router.replace('/login');
          }
        }
        const token = await auth.tokenFor('current');
        if (!token) {
          rememberReturnTo();
          return router.replace('/login');
        }
        try {
          setInfo(await apiRequest<OidcRequestInfo>('GET', `/v1/oidc/requests/${rid}`, { token }));
        } catch (e) {
          if (e instanceof ApiFailure && e.status === 403) {
            try {
              return await viaHandoff();
            } catch {
              throw e;
            }
          }
          throw e;
        }
        const r = await apiRequest<{ redirect: string }>(
          'POST',
          `/v1/oidc/requests/${rid}/approve`,
          { token },
        );
        window.location.replace(r.redirect);
      } catch (e) {
        setError(
          e instanceof ApiFailure ? e.error.message : 'Couldn’t reach SampConnect. Try again.',
        );
      }
    })();
  }, [auth, rid, preset, router]);

  if (error)
    return (
      <Shell>
        <CircleAlert className="mx-auto size-10 text-danger" aria-hidden />
        <h1 className="mt-4 font-display text-h3 text-text">Can’t sign you in</h1>
        <p className="mt-2 text-label font-normal text-text-muted" role="alert">
          {error}
        </p>
        <Button
          className="mt-6 w-full"
          variant="secondary"
          onClick={() => router.replace('/app?s=apps')}
        >
          Go to My Applications
        </Button>
      </Shell>
    );
  return (
    <Shell>
      {info && sampAppKey(info.appName) && usesOfficialLogo(info.appLogo) ? (
        <div className="flex justify-center">
          <SampAppLogo app={info.appName} variant="logo" size={72} hover={false} />
        </div>
      ) : info ? (
        <AppLogo name={info.appName} logo={info.appLogo} size={64} className="mx-auto" />
      ) : (
        <AppWindow className="mx-auto size-12 text-accent" aria-hidden />
      )}
      <h1 className="mt-4 font-display text-h3 text-text">
        {info ? `Signing you in to ${info.appName}` : 'Signing you in'}
      </h1>
      <p className="mt-2 flex items-center justify-center gap-2 text-label font-normal text-text-muted">
        <LogoSpinner className="size-4" />
        with your SampConnect account{info?.workspaceName ? ` (${info.workspaceName})` : ''}
      </p>
    </Shell>
  );
}

/** Phone hand-off: trade the one-time code in the fragment for a short httpOnly cookie. */
export function OidcHandoff() {
  const [error, setError] = React.useState<string | null>(null);
  const started = React.useRef(false);
  React.useEffect(() => {
    if (started.current) return;
    started.current = true;
    const h = new URLSearchParams(window.location.hash.slice(1)).get('h') ?? '';
    // Drop the code from the address bar and history straight away.
    window.history.replaceState(null, '', window.location.pathname);
    apiRequest<{ redirect: string }>('POST', '/oidc/handoff', { body: { h } })
      .then((r) => window.location.replace(r.redirect))
      .catch((e) =>
        setError(e instanceof ApiFailure ? e.error.message : 'Couldn’t reach SampConnect.'),
      );
  }, []);
  return (
    <Shell>
      {error ? (
        <>
          <CircleAlert className="mx-auto size-10 text-danger" aria-hidden />
          <p className="mt-4 text-label text-text" role="alert">
            {error}
          </p>
        </>
      ) : (
        <>
          <AnimatedLogo className="mx-auto size-16" />
          <p className="mt-4 text-label text-text">Opening your app…</p>
        </>
      )}
    </Shell>
  );
}

/**
 * Signed launch: trade the one-minute ticket in the fragment for a signed token and POST it to
 * the app's launch address (a form POST, so the token never appears in any address or log).
 */
export function OidcLaunch() {
  const auth = useAuth();
  const [agreed, setAgreed] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const started = React.useRef(false);
  const formRef = React.useRef<HTMLFormElement>(null);
  const [form, setForm] = React.useState<SignedLaunchForm | null>(null);
  React.useEffect(() => {
    if (started.current) return;
    started.current = true;
    const t = new URLSearchParams(window.location.hash.slice(1)).get('t') ?? '';
    window.history.replaceState(null, '', window.location.pathname);
    apiRequest<SignedLaunchForm>('POST', '/oidc/launch', { body: { t } })
      .then(setForm)
      .catch((e) =>
        setError(e instanceof ApiFailure ? e.error.message : 'Couldn’t reach SampConnect.'),
      );
  }, []);
  // One-click opening: the link belongs to one person. A browser signed in as somebody else asks first, so another
  // person's link never opens their account here unnoticed. Nobody signed in here = opened from the phone app.
  const person = form?.person ?? null;
  const here = [auth.session, auth.primary, auth.linked].flatMap((s) => (s ? [s.user] : []));
  const other =
    person && auth.status === 'signed-in' && !here.some((u) => u.userId === person.id)
      ? (here[0] ?? null)
      : null;
  const go = !!form && !(person && auth.status === 'loading') && (!other || agreed);
  React.useEffect(() => {
    if (go) formRef.current?.submit();
  }, [go]);
  return (
    <Shell>
      {error ? (
        <>
          <CircleAlert className="mx-auto size-10 text-danger" aria-hidden />
          <p className="mt-4 text-label text-text" role="alert">
            {error}
          </p>
        </>
      ) : person && other && !agreed ? (
        <div data-testid="open-as">
          <AnimatedLogo className="mx-auto size-16" />
          <h1 className="mt-4 font-display text-h3 text-text">
            Open {person.appName} as {person.name}?
          </h1>
          <p className="mt-2 text-label font-normal text-text-muted">
            You are signed in to SampConnect as {other.displayName}. This link is for {person.name}.
          </p>
          <Button className="mt-6 w-full" onClick={() => window.location.replace('/app?s=apps')}>
            No, go to my apps
          </Button>
          <Button className="mt-2 w-full" variant="secondary" onClick={() => setAgreed(true)}>
            Open as {person.name}
          </Button>
        </div>
      ) : (
        <>
          <AnimatedLogo className="mx-auto size-16" />
          <p className="mt-4 text-label text-text">Opening {person?.appName ?? 'your app'}…</p>
        </>
      )}
      {form ? (
        <form ref={formRef} method="post" action={form.action} className="hidden">
          <input type="hidden" name={form.field} value={form.token} />
          <noscript>
            <button type="submit">Continue</button>
          </noscript>
        </form>
      ) : null}
    </Shell>
  );
}
