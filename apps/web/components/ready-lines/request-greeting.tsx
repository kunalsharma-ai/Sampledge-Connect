'use client';
import * as React from 'react';
import { ArrowLeft, PenLine, RefreshCw, Send } from 'lucide-react';
import type { Circle } from '@sampledge/contracts';
import { useT } from '@sampledge/i18n/react';
import { Avatar, Button, Dialog, DialogContent, Textarea, cn, useToast } from '@sampledge/ui';
import { ApiFailure, apiRequest } from '@/lib/api';
import { isConnect } from '@/lib/connect-mode';
import { toApiUrl } from '@/lib/config';
import { errorText } from '../network/ui';
import { ReadyGroups, ReadyLangSwitch, useReadyPicker } from './ready-lines';

const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? name;

/**
 * The window behind every Connect (docs/ready-messages.md): pick a greeting, change it if you
 * like, and send once, or send without one. A member of a panel sends our words as they are;
 * their own words come after Accept. `onSend` answers whether it went.
 */
export function RequestGreetingDialog({
  person,
  required = false,
  min = 1,
  max = 300,
  blocked,
  footer,
  open,
  onOpenChange,
  onSend,
}: {
  person: { userId: string; displayName: string; avatarUrl?: string | null; line?: string };
  /** They only take requests with a message. */
  required?: boolean;
  min?: number;
  max?: number;
  /** Nothing can be sent now (no requests left this week). */
  blocked?: boolean;
  footer?: React.ReactNode;
  open: boolean;
  onOpenChange: (o: boolean) => void;
  onSend: (message: string, circle: Circle) => Promise<boolean>;
}) {
  const t = useT();
  const panel = isConnect();
  const p = useReadyPicker('request', 4, panel ? 'req-friendly' : 'req-professional');
  const [lineId, setLineId] = React.useState<string | null>(null);
  /** Somebody's own words, or null while a ready line is picked. */
  const [own, setOwn] = React.useState<string | null>(null);
  const [circle, setCircle] = React.useState<Circle>(panel ? 'friends' : 'business');
  const [busy, setBusy] = React.useState<'with' | 'without' | null>(null);
  const lock = React.useRef(false);
  const name = React.useId();
  const line = p.shown.find((l) => l.id === lineId) ?? p.shown[0];
  const first = firstName(person.displayName);
  const text = (own ?? line?.[p.lang] ?? '').trim();
  const short = own === null ? 0 : Math.max(0, (required ? min : 1) - text.length);
  const go = async (message: string) => {
    if (lock.current) return;
    lock.current = true;
    setBusy(message ? 'with' : 'without');
    const sent = await onSend(message, circle).catch(() => false);
    lock.current = false;
    setBusy(null);
    if (!sent) return;
    setOwn(null);
    onOpenChange(false);
  };
  const writing = own !== null || !line;
  return (
    <Dialog open={open} onOpenChange={(o) => !busy && onOpenChange(o)}>
      <DialogContent
        title={t('Connect with {name}', { name: first })}
        description={
          writing
            ? t('Write a short message to go with your request.')
            : t('Pick a greeting. It goes with your request when you press send.')
        }
        className="max-w-md"
      >
        <div className="flex min-w-0 flex-col gap-3" data-testid="connect-message">
          <div className="flex items-center gap-3">
            <Avatar
              name={person.displayName}
              who={person.userId}
              src={person.avatarUrl ? toApiUrl(person.avatarUrl) : null}
              size="md"
            />
            <div className="min-w-0 flex-1">
              <p className="truncate text-label text-text">{person.displayName}</p>
              {person.line ? (
                <p className="truncate text-meta text-text-muted">{person.line}</p>
              ) : null}
            </div>
            {writing ? null : <ReadyLangSwitch lang={p.lang} onChange={p.setLang} />}
          </div>
          {writing ? (
            <div className="rounded-2xl border border-border bg-surface-sunken p-3 transition focus-within:border-accent focus-within:ring-2 focus-within:ring-accent/20">
              <Textarea
                autoFocus
                rows={4}
                maxLength={max}
                value={own ?? ''}
                onChange={(e) => setOwn(e.target.value)}
                aria-label={t('Message to {name}', { name: person.displayName })}
                aria-describedby="connect-message-count"
                className="resize-none border-0 bg-transparent p-0 shadow-none focus-visible:ring-0"
                data-testid="connect-message-text"
              />
              <p
                id="connect-message-count"
                aria-live="polite"
                className="mt-1 flex justify-between text-meta text-text-subtle"
              >
                <span>
                  {short && required ? t('{count} more characters needed', { count: short }) : ''}
                </span>
                <span className="tabular-nums">
                  {(own ?? '').length}/{max}
                </span>
              </p>
            </div>
          ) : (
            <>
              <ReadyGroups
                groups={p.groups}
                active={p.group?.id}
                lang={p.lang}
                onPick={(id) => {
                  p.open(id);
                  setLineId(null);
                }}
              />
              <div
                key={`${p.group?.id}:${p.turn}:${p.lang}`}
                role="radiogroup"
                aria-label={t('Pick a greeting')}
                className="flex flex-col gap-2"
              >
                {p.shown.map((l, i) => (
                  <label
                    key={l.id}
                    lang={p.lang}
                    className={cn(
                      'flex min-h-11 animate-[sc-ready-in_240ms_ease-out_both] cursor-pointer items-center gap-2.5 rounded-2xl border-2 px-3 py-2 text-label font-normal text-text transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-accent motion-reduce:animate-none',
                      l.id === line?.id
                        ? 'border-accent bg-surface'
                        : 'border-transparent bg-accent-soft hover:border-accent/40',
                    )}
                    style={{ animationDelay: `${i * 40}ms` }}
                    data-testid="connect-greeting"
                  >
                    <input
                      type="radio"
                      name={name}
                      checked={l.id === line?.id}
                      onChange={() => setLineId(l.id)}
                      className="size-4 shrink-0 accent-[var(--sc-color-accent)]"
                    />
                    <span className="min-w-0 break-words">{l[p.lang]}</span>
                  </label>
                ))}
              </div>
            </>
          )}
          <div className="flex flex-wrap items-center gap-1">
            {writing ? (
              line ? (
                <Button variant="ghost" size="sm" onClick={() => setOwn(null)}>
                  <ArrowLeft className="rtl:-scale-x-100" /> {t('Ready greetings')}
                </Button>
              ) : null
            ) : (
              <>
                {p.more ? (
                  <Button
                    variant="ghost"
                    size="sm"
                    data-testid="ready-others"
                    onClick={() => {
                      p.others();
                      setLineId(null);
                    }}
                  >
                    <RefreshCw
                      className="transition-transform duration-500 motion-reduce:transition-none"
                      style={{ transform: `rotate(${p.turn * 360}deg)` }}
                    />{' '}
                    {t('Show others')}
                  </Button>
                ) : null}
                {panel ? null : (
                  <Button
                    variant="ghost"
                    size="sm"
                    data-testid="connect-edit"
                    onClick={() => setOwn(line?.[p.lang] ?? '')}
                  >
                    <PenLine /> {t('Edit')}
                  </Button>
                )}
              </>
            )}
            {panel ? null : (
              <span className="ms-auto flex items-center gap-1.5 text-meta text-text-muted">
                {t('Add to')}
                {(['business', 'friends'] as const).map((c) => (
                  <button
                    key={c}
                    type="button"
                    aria-pressed={circle === c}
                    onClick={() => setCircle(c)}
                    className={cn(
                      'min-h-8 rounded-full border px-2.5 transition-colors',
                      circle === c
                        ? 'border-accent bg-accent-soft text-text'
                        : 'border-border hover:text-text',
                    )}
                  >
                    {c === 'business' ? t('Business') : t('Friends')}
                  </button>
                ))}
              </span>
            )}
          </div>
          {footer}
          <div className="flex flex-wrap items-center justify-end gap-2">
            {required ? null : (
              <Button
                variant="secondary"
                className="me-auto"
                onClick={() => void go('')}
                loading={busy === 'without'}
                disabled={!!busy || blocked}
                data-testid="connect-send-plain"
              >
                {t('Send without greeting')}
              </Button>
            )}
            <Button
              onClick={() => void go(text)}
              loading={busy === 'with'}
              disabled={!!busy || blocked || !text || short > 0}
              data-testid="connect-send"
            >
              <Send className="rtl:-scale-x-100" /> {t('Send request')}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** The same window where the network is not loaded: public pages and scanned cards. */
export function PageConnectDialog({
  userId,
  person,
  getToken,
  open,
  onOpenChange,
  onSent,
}: {
  userId: string;
  person: { displayName: string; avatarUrl?: string | null; line?: string };
  /** The token of their SampConnect Network account, or null (the caller said why). */
  getToken: () => Promise<string | null | undefined>;
  open: boolean;
  onOpenChange: (o: boolean) => void;
  onSent: () => void;
}) {
  const t = useT();
  const { toast } = useToast();
  const [required, setRequired] = React.useState(false);
  return (
    <RequestGreetingDialog
      person={{ ...person, userId }}
      required={required}
      open={open}
      onOpenChange={onOpenChange}
      onSend={async (message, circle) => {
        try {
          const token = await getToken();
          if (!token) return false;
          await apiRequest('POST', '/v1/network/requests', {
            token,
            body: { clientActionId: crypto.randomUUID(), toUserId: userId, circle, message },
          });
          onSent();
          toast({
            title: t('Request sent to {name}', { name: person.displayName }),
            tone: 'success',
          });
          return true;
        } catch (e) {
          const details = e instanceof ApiFailure ? e.error.details : undefined;
          if ((details as { reason?: string } | undefined)?.reason === 'message_required')
            setRequired(true);
          toast({ title: t('Request not sent'), description: errorText(e), tone: 'danger' });
          return false;
        }
      }}
    />
  );
}
