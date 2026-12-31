'use client';
import * as React from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth';
import { rememberEmbedParent } from '@/lib/embed';
import { launchTarget } from '@/lib/section-url';
import { apiRequest } from '@/lib/api';
import { connectTarget } from '@/components/connect/menu';
import { isConnect, isOpenLink, rememberDashboard, tellDashboard } from '@/lib/connect';
import { launchApp } from '@/lib/workplace';
import type { PartnerCircle } from '@sampledge/contracts';

/**
 * Reads `#code=…&u=…&c=…&s=…` (the fragment never reaches a server), swaps the one-use code for a
 * session and opens the app. When this browser is already signed in as the same person, the code
 * is simply left to expire: no new device session for every visit. Inside a Samp app the session must be one that app
 * opened, or it would show the other apps' chats too (docs/app-chats.md).
 */
export function LaunchScreen() {
  const auth = useAuth();
  const router = useRouter();
  const [error, setError] = React.useState<string | null>(null);
  const started = React.useRef(false);

  // The app's code comes while the person is being signed in, not after it.
  React.useEffect(() => router.prefetch('/app'), [router]);

  React.useEffect(() => {
    if (started.current || auth.status === 'loading') return;
    started.current = true;
    const h = new URLSearchParams(window.location.hash.slice(1));
    const connect = isConnect();
    history.replaceState(null, '', window.location.pathname);
    const code = h.get('code');
    const userId = h.get('u');
    const c = h.get('c');
    const embed = h.get('embed') === '1';
    if (embed) rememberEmbedParent();
    if (connect) rememberDashboard();
    const link = h.get('o');
    const to = connect
      ? isOpenLink(link)
        ? link
        : connectTarget(h.get('s'))
      : launchTarget(c, h.get('s'), embed);
    if (!code) {
      setError('This link is not complete. Open SampConnect again from the app you came from.');
      return;
    }
    const same = auth.primary && auth.primary.user.userId === userId && !auth.personal;
    (async () => {
      try {
        const token = same ? await auth.getAccessToken().catch(() => null) : null;
        const app = launchApp();
        const usable =
          token &&
          (connect ||
            !app ||
            (await apiRequest<PartnerCircle>('GET', '/v1/me/partner-circle', { token })
              .then((x) => x.via === app)
              .catch(() => false)));
        if (usable) {
          auth.enterWork();
          router.replace(to);
          return;
        }
        await auth.completeLaunch(code);
        router.replace(to);
      } catch (e) {
        setError(
          connect
            ? 'This way in was used or is too old. Go back to your dashboard and choose Connect again.'
            : (e as Error).message || 'SampConnect could not sign you in. Try again.',
        );
        if (connect) tellDashboard({ type: 'connect:expired' });
      }
    })();
  }, [auth, router]);

  return (
    <main className="flex min-h-dvh items-center justify-center p-6 text-center">
      {error ? (
        <div role="alert" className="max-w-sm space-y-2">
          <h1 className="text-lg font-semibold">
            {isConnect() ? 'Connect' : 'SampConnect'} could not open
          </h1>
          <p className="text-sm opacity-80">{error}</p>
        </div>
      ) : (
        <p role="status" className="text-sm opacity-80">
          Opening…
        </p>
      )}
    </main>
  );
}
