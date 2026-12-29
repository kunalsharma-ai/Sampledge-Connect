'use client';
import * as React from 'react';
import { useRouter } from 'next/navigation';
import { LogIn } from 'lucide-react';
import type { ClientAppTicket, ClientAppWelcome } from '@sampledge/contracts';
import { Button } from '@sampledge/ui';
import { ApiFailure, apiRequest } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { rememberEmbedParent } from '@/lib/embed';
import { CLIENT_FRAME, CLIENT_SIGN_IN, rememberClientFrame } from '@/lib/workplace';
import { BrandLoader, AnimatedLogo } from '../brand';

/** What the sign-in window hands to the frame that opened it. */
export const CLIENT_TICKET = 'sampconnect:client-ticket';
/** How long the client's page may take to answer with an automatic sign-in code. */
const CODE_WAIT_MS = 10_000;
const parentOrigin = () => {
  const a = (window.location as Location & { ancestorOrigins?: DOMStringList }).ancestorOrigins;
  if (a?.length) return a[0]!;
  try {
    return new URL(document.referrer).origin;
  } catch {
    return '';
  }
};
const isTicket = (v: unknown): v is Pick<ClientAppTicket, 'code' | 'userId'> => {
  const t = v as Partial<ClientAppTicket> | null;
  return (
    !!t &&
    /^[\w-]{20,100}$/.test(String(t.code)) &&
    typeof t.userId === 'string' &&
    /^[\w-]{1,64}$/.test(t.userId)
  );
};

/**
 * The first page of the frame: it checks that the page around it is the address saved for this client, then opens the
 * chat for somebody already signed in, asks the client's page for a code (automatic sign-in), or offers a sign-in
 * window. Passwords are never typed inside another site's page.
 */
export function ClientFrame({ id }: { id: string }) {
  const auth = useAuth();
  const router = useRouter();
  const [welcome, setWelcome] = React.useState<ClientAppWelcome | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [ask, setAsk] = React.useState(false);
  const [note, setNote] = React.useState<string | null>(null);
  const parent = React.useRef('');
  const popup = React.useRef<Window | null>(null);
  const started = React.useRef(false);

  const enter = React.useCallback((t: Pick<ClientAppTicket, 'code' | 'userId'>) => {
    const hash = new URLSearchParams({
      code: t.code,
      u: t.userId,
      embed: '1',
      mode: 'communication',
    });
    // The parent was kept above; the launch page reads the rest and signs in.
    window.location.replace(`/launch#${hash.toString()}`);
  }, []);

  React.useEffect(() => {
    if (started.current) return;
    started.current = true;
    if (window.parent === window) {
      setError('This page only opens inside the app it belongs to.');
      return;
    }
    const auto = new URLSearchParams(window.location.search).get('auto') === '1';
    rememberEmbedParent();
    rememberClientFrame(`${CLIENT_FRAME}${id}${auto ? '?auto=1' : ''}`);
    parent.current = parentOrigin();
    apiRequest<ClientAppWelcome>('POST', `/v1/public/client-apps/${encodeURIComponent(id)}/open`, {
      body: { origin: parent.current },
    }).then(
      (w) => {
        setWelcome(w);
        window.parent.postMessage(
          { type: 'sampconnect:frame-ready', full: w.full },
          parent.current,
        );
      },
      (e: unknown) =>
        setError(
          e instanceof ApiFailure && e.error.code === 'NOT_FOUND'
            ? 'The chat is switched off for this app.'
            : (e as Error).message || 'The chat could not open. Try again.',
        ),
    );
  }, [id]);

  // Signed in here before, asked for a code, or neither.
  const decided = React.useRef(false);
  React.useEffect(() => {
    if (!welcome || auth.status === 'loading' || decided.current) return;
    decided.current = true;
    const here = auth.primary?.tenant.slug === welcome.organizationSlug && !auth.expired;
    if (new URLSearchParams(window.location.search).get('auto') !== '1') {
      if (here) router.replace('/app');
      else setAsk(true);
      return;
    }
    // The client's app says who is signed in to it, every time: on a shared computer that can be somebody else.
    const wait = setTimeout(() => {
      window.removeEventListener('message', take);
      setAsk(true);
    }, CODE_WAIT_MS);
    const take = (e: MessageEvent) => {
      if (e.origin !== parent.current || e.source !== window.parent) return;
      const d = e.data as { type?: unknown; ticket?: unknown } | null;
      if (d?.type !== 'sampconnect:code') return;
      clearTimeout(wait);
      window.removeEventListener('message', take);
      if (isTicket(d.ticket)) enter(d.ticket);
      else setAsk(true);
    };
    window.addEventListener('message', take);
    window.parent.postMessage({ type: 'sampconnect:need-code' }, parent.current);
  }, [welcome, auth, router, enter]);

  React.useEffect(() => {
    // Only SampConnect's own window, the one opened here, can hand over a sign-in.
    const take = (e: MessageEvent) => {
      if (e.origin !== window.location.origin || !popup.current || e.source !== popup.current)
        return;
      const d = e.data as { type?: unknown; ticket?: unknown } | null;
      if (d?.type === CLIENT_TICKET && isTicket(d.ticket)) enter(d.ticket);
    };
    window.addEventListener('message', take);
    return () => window.removeEventListener('message', take);
  }, [enter]);

  const signIn = () => {
    popup.current = window.open(
      `${CLIENT_SIGN_IN}${encodeURIComponent(id)}`,
      'sampconnect-sign-in',
      'popup,width=480,height=760',
    );
    setNote(
      popup.current
        ? 'Finish signing in in the window that opened.'
        : 'Your browser blocked the sign-in window. Allow pop-ups for this site and press again.',
    );
  };

  if (!error && !ask) return <BrandLoader label="Opening the chat…" />;
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-4 p-6 text-center">
      <AnimatedLogo mode="intro" className="size-16" />
      {error ? (
        <p role="alert" className="max-w-xs text-body text-text">
          {error}
        </p>
      ) : (
        <>
          <div className="max-w-xs">
            <h1 className="font-display text-h2 text-text">Chat with your team</h1>
            <p className="mt-1 text-label font-normal text-text-muted">
              Sign in once with your {welcome!.organizationName} account. {welcome!.appName}{' '}
              remembers you on this computer.
            </p>
          </div>
          <Button size="lg" onClick={signIn}>
            <LogIn /> Sign in
          </Button>
          <p role="status" className="min-h-5 max-w-xs text-meta text-text-muted">
            {note}
          </p>
        </>
      )}
    </main>
  );
}
