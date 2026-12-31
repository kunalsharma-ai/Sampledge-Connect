'use client';
import * as React from 'react';
import Link from 'next/link';
import { MessageCircle, ShieldCheck } from 'lucide-react';
import type { WebchatConfig } from '@sampledge/contracts';
import { Button, StateView } from '@sampledge/ui';
import { PublicShell } from '@/components/network/public-pages';
import { ApiFailure, apiRequest } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { toApiUrl } from '@/lib/config';

const errText = (e: unknown) =>
  e instanceof ApiFailure ? e.message : 'Something went wrong. Try again.';

/** The person's SampConnect (network) account, opened from a work account when needed. */
export function usePersonRequest() {
  const { linkNetwork, tokenFor } = useAuth();
  return React.useCallback(
    async <T,>(path: string, body?: unknown, method = 'POST'): Promise<T> => {
      await linkNetwork();
      const token = (await tokenFor('network')) ?? (await tokenFor('current'));
      return apiRequest<T>(method, path, { token, body });
    },
    [linkNetwork, tokenFor],
  );
}

function SignInFirst({ next, title, text }: { next: string; title: string; text: string }) {
  return (
    <div className="mt-6 text-center">
      <h1 className="text-h2 text-text">{title}</h1>
      <p className="mt-2 text-body text-text-muted">{text}</p>
      <div className="mt-5 flex flex-wrap justify-center gap-2">
        <Button asChild>
          <Link href={`/login?next=${encodeURIComponent(next)}`}>Sign in</Link>
        </Button>
        <Button asChild variant="secondary">
          <Link href="/signup">Create free account</Link>
        </Button>
      </div>
    </div>
  );
}

/**
 * "Continue with my SampConnect account" from the chat on a business's website
 * (docs/website-chat.md). Runs on SampConnect's own address in its own window, never in a frame;
 * the one-time code goes to the chat that opened it and to nobody else.
 */
export function ConnectWebchat({ chatKey }: { chatKey: string }) {
  const auth = useAuth();
  const request = usePersonRequest();
  const [config, setConfig] = React.useState<WebchatConfig | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  React.useEffect(() => {
    apiRequest<WebchatConfig>('GET', `/v1/webchat/${encodeURIComponent(chatKey)}`)
      .then(setConfig)
      .catch((e) => setError(errText(e)));
  }, [chatKey]);

  const go = async () => {
    const chat = window.opener as Window | null;
    if (!chat || chat.closed)
      return setError('The chat window was closed. Open the chat on the website and try again.');
    setBusy(true);
    try {
      const { code } = await request<{ code: string }>('/v1/network/business/chat-code', {
        key: chatKey,
      });
      chat.postMessage({ type: 'webchat:code', code }, window.location.origin);
      window.close();
    } catch (e) {
      setError(errText(e));
      setBusy(false);
    }
  };

  return (
    <PublicShell>
      <div className="mx-auto max-w-md px-4 pb-10">
        {error && !config ? (
          <StateView state="error" title="This chat is not available" description={error} />
        ) : auth.status === 'loading' || !config ? (
          <StateView state="loading" />
        ) : auth.status !== 'signed-in' ? (
          <SignInFirst
            next={`/w/${chatKey}/connect`}
            title={`Chat with ${config.businessName}`}
            text="Sign in to go on with this chat in SampConnect, on all your devices. New here? Create a free account, then press the button in the chat again."
          />
        ) : (
          <div className="mt-6 rounded-2xl border border-border bg-surface p-6 text-center shadow-lg">
            {config.logo ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={toApiUrl(config.logo)}
                alt=""
                className="mx-auto size-14 rounded-xl bg-white object-contain"
              />
            ) : (
              <MessageCircle className="mx-auto size-12 text-accent" />
            )}
            <h1 className="mt-3 text-h2 text-text">Go on as {auth.session?.user.displayName}?</h1>
            <ul className="mt-4 space-y-2 text-left text-body text-text-muted">
              {[
                `${config.businessName} sees your name and SampConnect ID, and may answer you there.`,
                'This chat moves into your chats on SampConnect, so you can go on from any device.',
                'Your contacts and other chats stay private.',
              ].map((t) => (
                <li key={t} className="flex gap-2">
                  <ShieldCheck className="mt-0.5 size-4 shrink-0 text-success" />
                  {t}
                </li>
              ))}
            </ul>
            {error ? (
              <p role="alert" className="mt-3 text-label text-danger">
                {error}
              </p>
            ) : null}
            <div className="mt-5 flex justify-center gap-2">
              <Button variant="ghost" onClick={() => window.close()}>
                Not now
              </Button>
              <Button onClick={() => void go()} disabled={busy}>
                Continue
              </Button>
            </div>
          </div>
        )}
      </div>
    </PublicShell>
  );
}

/** /b/<key>: a business's chat link. Opens the chat with it in SampConnect. */
export function OpenBusinessChat({ chatKey }: { chatKey: string }) {
  const auth = useAuth();
  const request = usePersonRequest();
  const [error, setError] = React.useState<string | null>(null);
  const started = React.useRef(false);
  const open = React.useCallback(async () => {
    setError(null);
    try {
      const { conversationId } = await request<{ conversationId: string }>(
        '/v1/network/business/open',
        { key: chatKey },
      );
      window.location.replace(`/app?space=network&s=messages&c=${conversationId}`);
    } catch (e) {
      setError(
        e instanceof ApiFailure && e.status === 404
          ? 'This link is old, or the business closed its chat.'
          : errText(e),
      );
    }
  }, [chatKey, request]);
  React.useEffect(() => {
    if (auth.status !== 'signed-in' || started.current) return;
    started.current = true;
    void open();
  }, [auth.status, open]);
  return (
    <PublicShell>
      <div className="mx-auto max-w-md px-4 pb-10">
        {error ? (
          <StateView
            state="error"
            title="The chat could not be opened"
            description={error}
            action={
              <Button size="sm" onClick={() => void open()}>
                Try again
              </Button>
            }
          />
        ) : auth.status === 'signed-in' || auth.status === 'loading' ? (
          <StateView state="loading" title="Opening your chat" />
        ) : (
          <SignInFirst
            next={`/b/${chatKey}`}
            title="Chat with this business on SampConnect"
            text="Sign in and the chat opens. New here? Create a free account, then open this link again."
          />
        )}
      </div>
    </PublicShell>
  );
}
