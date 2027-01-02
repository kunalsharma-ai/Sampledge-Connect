'use client';
import * as React from 'react';
import { useRouter } from 'next/navigation';
import type { Session } from '@sampledge/contracts';
import { StateView } from '@sampledge/ui';
import { BrandLoader } from '@/components/brand';
import { ApiFailure, apiRequest } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { deviceInfo } from '@/lib/auth-store';
import { consoleSessionStarted } from './remember';

const USED =
  'This link was already used or is too old. Open the console again from the Master Console.';

/**
 * Swaps the one-time code after "#" for a console session (docs/master-console.md → One sign-in).
 * The code leaves the address bar before anything else happens, so it isn't kept in the history.
 */
export function OpenConsole() {
  const auth = useAuth();
  const router = useRouter();
  const [error, setError] = React.useState<string | null>(null);
  const code = React.useRef<string | null>(null);
  const started = React.useRef(false);

  React.useEffect(() => {
    if (code.current !== null) return;
    code.current = new URLSearchParams(window.location.hash.slice(1)).get('code') ?? '';
    history.replaceState(null, '', window.location.pathname);
  }, []);

  React.useEffect(() => {
    if (started.current || auth.status === 'loading') return;
    started.current = true;
    if (!code.current) return setError(USED);
    apiRequest<Session>('POST', '/v1/console/open', {
      body: { code: code.current, device: deviceInfo() },
    })
      .then(async (s) => {
        consoleSessionStarted();
        await auth.adoptSession(s);
        router.replace('/console');
      })
      .catch((e: unknown) =>
        setError(
          e instanceof ApiFailure && e.isAuth
            ? USED
            : 'SampConnect could not be reached. Open the console again from the Master Console.',
        ),
      );
  }, [auth, router]);

  if (!error) return <BrandLoader label="Opening the console…" />;
  return (
    <main className="grid min-h-dvh place-items-center p-6">
      <StateView state="error" title="The console could not open" description={error} />
    </main>
  );
}
