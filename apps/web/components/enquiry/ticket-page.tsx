'use client';
import * as React from 'react';
import { CheckCircle2 } from 'lucide-react';
import {
  TICKET_STATUS_FOR_CUSTOMER,
  TicketReplySchema,
  type PublicTicket,
} from '@sampledge/contracts';
import { Badge, Button, Field, StateView, Textarea, cn } from '@sampledge/ui';
import { ShopButton, ShopShell, pageError } from '@/components/shop/shop-parts';
import { ApiFailure, apiRequest } from '@/lib/api';
import { sendTicketFile } from '@/lib/tickets';
import { HelpText, Linked } from './help-text';
import { FilePicker, TicketFiles, useTicketFiles } from './ticket-files';

const when = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });

/** /support/ticket/<token>: follow, answer and close (docs/support-tickets.md). */
export function TicketPage({ token }: { token: string }) {
  const path = `/v1/support-tickets/${encodeURIComponent(token)}`;
  const [t, setT] = React.useState<PublicTicket | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [text, setText] = React.useState('');
  const [bad, setBad] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const key = React.useRef('');
  const files = useTicketFiles(
    (f) => sendTicketFile(`${path}/files`, f, null),
    (x) => setBad(x),
    pageError,
  );
  const load = React.useCallback(() => {
    apiRequest<PublicTicket>('GET', path).then(
      (x) => {
        setT(x);
        document.title = `Ticket ${x.number}: ${x.subject}`;
      },
      (e) => setError(e instanceof ApiFailure && e.status === 404 ? 'gone' : pageError(e)),
    );
  }, [path]);
  React.useEffect(() => {
    load();
    // Nobody is signed in here, so the page looks again when somebody comes back to it.
    const again = () => document.visibilityState === 'visible' && load();
    document.addEventListener('visibilitychange', again);
    const timer = setInterval(again, 60_000);
    return () => {
      document.removeEventListener('visibilitychange', again);
      clearInterval(timer);
    };
  }, [load]);
  if (!t)
    return (
      <div className="grid min-h-dvh place-items-center bg-bg p-6">
        <StateView
          state={error ? 'error' : 'loading'}
          title={error === 'gone' ? 'This ticket was not found' : undefined}
          description={
            error === 'gone' ? 'Check that you have the whole link.' : (error ?? undefined)
          }
        />
      </div>
    );
  const act = async (fn: () => Promise<PublicTicket>) => {
    setBusy(true);
    setBad(null);
    try {
      setT(await fn());
      return true;
    } catch (e) {
      setBad(pageError(e));
      return false;
    } finally {
      setBusy(false);
    }
  };
  const send = async () => {
    key.current ||= crypto.randomUUID();
    const ok = TicketReplySchema.safeParse({
      key: key.current,
      text,
      files: files.files.map((f) => f.id),
    });
    if (!ok.success) return setBad(ok.error.issues[0]!.message);
    if (!(await act(() => apiRequest('POST', `${path}/reply`, { body: ok.data })))) return;
    key.current = '';
    setText('');
    files.clear();
  };
  const b = t.business;
  const working = t.status !== 'solved' && t.status !== 'closed';
  return (
    <ShopShell
      kind="Support"
      name={b.name}
      logo={b.logo}
      color={t.color}
      href={b.slug ? `/support/${b.slug}` : undefined}
    >
      <div className="mx-auto max-w-2xl space-y-5" data-testid="ticket-page">
        <div>
          <p className="text-meta text-text-subtle">
            Ticket {t.number}, {when(t.createdAt)}
          </p>
          <h1 className="text-h2 text-text">{t.subject}</h1>
          <Badge tone={working ? (t.status === 'waiting' ? 'warning' : 'accent') : 'success'}>
            {TICKET_STATUS_FOR_CUSTOMER[t.status]}
          </Badge>
        </div>
        {!working && t.resolution ? (
          <div className="flex gap-3 rounded-2xl border border-success/40 bg-surface p-4">
            <CheckCircle2 className="size-5 shrink-0 text-success" />
            <HelpText body={t.resolution} />
          </div>
        ) : null}
        <ol className="space-y-3">
          {t.messages.map((m) => (
            <li
              key={m.id}
              className={cn(
                'max-w-[90%] rounded-2xl border border-border p-4',
                m.kind === 'customer' ? 'ms-auto bg-surface-sunken' : 'bg-surface',
              )}
            >
              <p className="text-meta text-text-subtle">
                {m.kind === 'customer' ? 'You' : `${m.name}, ${b.name}`}, {when(m.at)}
              </p>
              {m.text ? (
                <p className="mt-1 whitespace-pre-wrap break-words text-body text-text">
                  <Linked text={m.text} />
                </p>
              ) : null}
              <TicketFiles files={m.files} />
            </li>
          ))}
        </ol>
        {t.open ? (
          <form
            className="space-y-3 rounded-2xl border border-border bg-surface p-4"
            onSubmit={(e) => {
              e.preventDefault();
              void send();
            }}
          >
            <Field label={working ? 'Your answer' : 'Is something still open?'} htmlFor="t-text">
              <Textarea
                id="t-text"
                rows={4}
                maxLength={5000}
                value={text}
                onChange={(e) => setText(e.target.value)}
              />
            </Field>
            <FilePicker state={files} />
            {bad ? (
              <p role="alert" className="text-label text-danger">
                {bad}
              </p>
            ) : null}
            <div className="flex flex-wrap gap-2">
              <ShopButton type="submit" disabled={busy || files.busy}>
                {working ? 'Send' : 'Open it again'}
              </ShopButton>
              {working ? (
                <Button
                  type="button"
                  variant="secondary"
                  disabled={busy}
                  onClick={() => void act(() => apiRequest('POST', `${path}/solved`))}
                >
                  It is solved
                </Button>
              ) : null}
            </div>
          </form>
        ) : (
          <p className="text-label text-text-muted">
            This ticket is closed.{' '}
            {b.slug ? (
              <a className="text-accent underline" href={`/support/${b.slug}`}>
                Send a new question
              </a>
            ) : null}
          </p>
        )}
      </div>
    </ShopShell>
  );
}
