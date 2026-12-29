'use client';
import * as React from 'react';
import { useRouter } from 'next/navigation';
import type { ClientAppTicket } from '@sampledge/contracts';
import { Button } from '@sampledge/ui';
import { ApiFailure, apiRequest } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { rememberReturnTo } from '@/lib/section-url';
import { BrandLoader, AnimatedLogo } from '../brand';
import { CLIENT_TICKET } from './client-frame';

/**
 * SampConnect's own window, on SampConnect's own address: the person signs in as always (password, two-step, single
 * sign-on), and the frame that opened it gets a one-use code. The code only ever goes to SampConnect's own address.
 */
export function ClientSignIn({ id }: { id: string }) {
  const auth = useAuth();
  const router = useRouter();
  const [error, setError] = React.useState<{ text: string; other: boolean } | null>(null);
  const [done, setDone] = React.useState(false);
  const busy = React.useRef(false);

  React.useEffect(() => {
    if (auth.status === 'loading' || busy.current) return;
    if (auth.status === 'signed-out' || auth.expired) {
      rememberReturnTo();
      router.replace('/login');
      return;
    }
    busy.current = true;
    const opener = window.opener as Window | null;
    if (!opener) {
      setError({ text: 'Go back to your app and press Sign in there again.', other: false });
      return;
    }
    void (async () => {
      try {
        const ticket = await apiRequest<ClientAppTicket>(
          'POST',
          `/v1/client-apps/${encodeURIComponent(id)}/approve`,
          { token: await auth.tokenFor('current') },
        );
        opener.postMessage({ type: CLIENT_TICKET, ticket }, window.location.origin);
        setDone(true);
        window.close();
      } catch (e) {
        const other =
          e instanceof ApiFailure &&
          (e.error.details as { reason?: string } | undefined)?.reason === 'other_organization';
        setError({ text: (e as Error).message || 'That didn’t work. Try again.', other });
      }
    })();
  }, [auth, id, router]);

  if (!error && !done) return <BrandLoader label="Opening the chat in your app…" />;
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-4 p-6 text-center">
      <AnimatedLogo mode="intro" className="size-16" />
      {done ? (
        <p role="status" className="text-body text-text">
          You’re signed in. You can close this window.
        </p>
      ) : (
        <>
          <p role="alert" className="max-w-sm text-body text-text">
            {error!.text}
          </p>
          {error!.other ? (
            <>
              <p className="max-w-sm text-meta text-text-muted">
                You are signed in here as {auth.primary?.user.email}. Using another account signs
                this one out in this browser.
              </p>
              <Button
                onClick={() => {
                  setError(null);
                  busy.current = false;
                  void auth.logout();
                }}
              >
                Use another account
              </Button>
            </>
          ) : null}
        </>
      )}
    </main>
  );
}
