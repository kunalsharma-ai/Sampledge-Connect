'use client';
import * as React from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth';
import { rememberEmbedParent } from '@/lib/embed';
import { launchTarget } from '@/lib/section-url';

/**
 * Reads `#code=…&u=…&c=…&s=…` (the fragment never reaches a server), swaps the one-use code for a
 * session and opens the app. When this browser is already signed in as the same person, the code
 * is simply left to expire: no new device session for every visit.
 */
export function LaunchScreen() {
  const auth = useAuth();
  const router = useRouter();
  const [error, setError] = React.useState<string | null>(null);
  const started = React.useRef(false);

  React.useEffect(() => {
    if (started.current || auth.status === 'loading') return;
    started.current = true;
    const h = new URLSearchParams(window.location.hash.slice(1));
    history.replaceState(null, '', window.location.pathname);
    const code = h.get('code');
    const userId = h.get('u');
    const c = h.get('c');
    const embed = h.get('embed') === '1';
    if (embed) rememberEmbedParent();
    const to = launchTarget(c, h.get('s'), embed);
    if (!code) {
      setError('This link is not complete. Open SampConnect again from the app you came from.');
      return;
    }
    const same = auth.primary && auth.primary.user.userId === userId && !auth.personal;
    (async () => {
      try {
        if (same && (await auth.getAccessToken().catch(() => null))) {
          auth.enterWork();
          router.replace(to);
          return;
        }
        await auth.completeLaunch(code);
        router.replace(to);
      } catch (e) {
        setError((e as Error).message || 'SampConnect could not sign you in. Try again.');
      }
    })();
  }, [auth, router]);

  return (
    <main className="flex min-h-dvh items-center justify-center p-6 text-center">
      {error ? (
        <div role="alert" className="max-w-sm space-y-2">
          <h1 className="text-lg font-semibold">SampConnect could not open</h1>
          <p className="text-sm opacity-80">{error}</p>
        </div>
      ) : (
        <p role="status" className="text-sm opacity-80">
          Opening SampConnect…
        </p>
      )}
    </main>
  );
}
