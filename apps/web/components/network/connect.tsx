'use client';
import * as React from 'react';
import { isConnect } from '@/lib/connect-mode';
import { ArrowLeft, Check, Clock, MessageSquare, PenLine, Send, UserPlus, X } from 'lucide-react';
import {
  allowanceText,
  allowanceUsedUpText,
  type Circle,
  type NetworkConfig,
  type NetworkPerson,
  type Relationship,
  type RequestHistory,
} from '@sampledge/contracts';
import { Avatar, Button, Dialog, DialogContent, Textarea, cn, useToast } from '@sampledge/ui';
import { ApiFailure } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { toApiUrl } from '@/lib/config';
import { trackProfileLink } from '@/lib/insights';
import { answeredToast } from '@/lib/request-answer';
import {
  newActionId,
  useNet,
  useNetwork,
  useNetworkConfig,
  useNetworkOptional,
} from '@/lib/network';
import { ConfirmDialog } from '../games/confirm-dialog';
import { errorText } from './ui';

/**
 * The one way to connect with somebody (docs/network.md → Asking to connect): every Connect
 * button in the app is this one, so the message somebody asks for, the weekly number of requests
 * and "ask again later" work the same everywhere. The server decides; this only shows it.
 */

/** Sends one change, says so when it had to wait for the network, and shows a refusal. */
export function useAct() {
  const net = useNetwork();
  const { toast } = useToast();
  return async (
    method: 'POST' | 'PUT' | 'DELETE',
    path: string,
    label: string,
    scopes: Parameters<typeof net.act>[0]['scopes'],
    body?: object,
    done?: string,
  ): Promise<boolean> => {
    try {
      const r = await net.act({
        method,
        path: `/v1/network/${path}`,
        label,
        scopes,
        ...(body ? { body: { ...body, clientActionId: newActionId() } } : {}),
      });
      if (r === null) toast({ title: 'Saved', description: laterText(net.online), tone: 'info' });
      else if (done) toast({ title: done, tone: 'success', durationMs: 2500 });
      return true;
    } catch (e) {
      toast({ title: 'That didn’t work', description: errorText(e), tone: 'danger' });
      return false;
    }
  };
}

/** An action that is kept and goes by itself: say why, and never "offline" to somebody online. */
const laterText = (online: boolean) =>
  online
    ? 'SampConnect is slow at the moment. It goes by itself.'
    : 'It goes when you are back online.';

/**
 * Accept or decline, the same from every place (Requests, a card, Alert, a pop-up). They may have
 * taken the request back a moment ago: the server then answers with the request as it is.
 */
export function useAnswerRequest() {
  const net = useNetworkOptional();
  const { toast } = useToast();
  return async (
    request: { requestId: string; name: string; circle?: Circle },
    accept: boolean,
  ): Promise<boolean> => {
    if (!net) return false;
    const { requestId, name } = request;
    try {
      const r = await net.act<{ status?: string }>({
        method: 'POST',
        path: `/v1/network/requests/${requestId}/respond`,
        body: {
          clientActionId: newActionId(),
          accept,
          circle: request.circle ?? (isConnect() ? 'friends' : 'business'),
        },
        label: `${accept ? 'Accept' : 'Decline'} ${name}`,
        scopes: ['requests', 'connections'],
      });
      if (r === null) toast({ title: 'Saved', description: laterText(net.online), tone: 'info' });
      else toast({ durationMs: 2500, ...answeredToast(r, accept, name) });
      return true;
    } catch (e) {
      toast({ title: 'That didn’t work', description: errorText(e), tone: 'danger' });
      return false;
    }
  };
}

const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? name;
const reasonOf = (e: unknown) =>
  e instanceof ApiFailure
    ? (e.error.details as { reason?: string } | undefined)?.reason
    : undefined;

/** "You have sent 8 of your 20 weekly connection requests…" with a thin meter. */
export function AllowanceMeter({
  config,
  className,
}: {
  config: NetworkConfig | undefined;
  className?: string;
}) {
  const a = config?.allowance;
  const text = a && allowanceText(a);
  if (!a || !text || !a.limit) return null;
  const out = allowanceUsedUpText(a);
  return (
    <div className={className} data-testid="request-allowance">
      <div
        role="progressbar"
        aria-label="Connection requests this week"
        aria-valuemin={0}
        aria-valuemax={a.limit}
        aria-valuenow={Math.min(a.used, a.limit)}
        className="h-1 overflow-hidden rounded-full bg-surface-sunken"
      >
        <span
          className={cn(
            'block h-full rounded-full transition-[width] duration-500',
            out ? 'bg-warning' : 'bg-accent',
          )}
          style={{ width: `${Math.min(100, (a.used / a.limit) * 100)}%` }}
        />
      </div>
      <p className="mt-1.5 text-meta text-text-muted">{out ?? text}</p>
    </div>
  );
}

/** Why Connect can't be pressed right now, or null when it can. */
export function connectBlockedText(
  r: Relationship,
  config: NetworkConfig | undefined,
): string | null {
  if (r.askAgainAt && new Date(r.askAgainAt).getTime() > Date.now())
    return `You can ask again from ${new Date(r.askAgainAt).toLocaleDateString(undefined, { day: 'numeric', month: 'long' })}.`;
  if (config) return allowanceUsedUpText(config.allowance);
  return null;
}

export function useSendRequest(person: NetworkPerson) {
  const net = useNetwork();
  const { toast } = useToast();
  /** 'sent', or why the server said no ('message_required' opens the message window). */
  return async (message: string, circle: Circle): Promise<string> => {
    trackProfileLink(person.userId, 'connect');
    try {
      const r = await net.act({
        method: 'POST',
        path: '/v1/network/requests',
        body: { clientActionId: newActionId(), toUserId: person.userId, circle, message },
        label: `Connection request to ${person.displayName}`,
        scopes: ['requests', 'connections'],
      });
      toast({
        title: r ? `Request sent to ${firstName(person.displayName)}` : 'Request queued',
        description: r ? undefined : laterText(net.online),
        tone: 'success',
        durationMs: r ? 2500 : undefined,
      });
      return 'sent';
    } catch (e) {
      const reason = reasonOf(e) ?? 'refused';
      if (reason !== 'message_required')
        toast({ title: 'Request not sent', description: errorText(e), tone: 'danger' });
      return reason;
    }
  };
}

const STARTERS = [
  'We have a few connections in common and I’d like to stay in touch.',
  'Your profile caught my eye. I’d like to hear more about what you do.',
  'We share an interest and I thought it would be good to connect.',
];

/** Write to somebody with your request: compose, look at it the way they will, send. */
export function ConnectDialog({
  person,
  required,
  open,
  onOpenChange,
  onSent,
}: {
  person: NetworkPerson;
  /** They only take requests with a message. */
  required?: boolean;
  open: boolean;
  onOpenChange: (o: boolean) => void;
  onSent?: () => void;
}) {
  const config = useNetworkConfig();
  const { session } = useAuth();
  const send = useSendRequest(person);
  const [message, setMessage] = React.useState('');
  const [step, setStep] = React.useState<'write' | 'review'>('write');
  const panel = isConnect();
  const [circle, setCircle] = React.useState<Circle>(panel ? 'friends' : 'business');
  const [busy, setBusy] = React.useState(false);
  React.useEffect(() => {
    if (open) setStep('write');
  }, [open]);
  const first = firstName(person.displayName);
  const max = config?.message.max ?? 300;
  const min = required ? (config?.message.min ?? 1) : 0;
  const text = message.trim();
  const short = text.length > 0 || required ? Math.max(0, min - text.length) : 0;
  const out = config ? allowanceUsedUpText(config.allowance) : null;
  const go = async () => {
    setBusy(true);
    const r = await send(text, circle);
    setBusy(false);
    if (r !== 'sent') return setStep('write');
    setMessage('');
    onOpenChange(false);
    onSent?.();
  };
  const me = session?.user;
  return (
    <Dialog open={open} onOpenChange={(o) => !busy && onOpenChange(o)}>
      <DialogContent
        title={step === 'write' ? `Connect with ${first}` : 'Review your request'}
        description={
          step === 'review'
            ? 'Read it once more before it goes.'
            : required
              ? `${first} asks for a short message with every request.`
              : 'Add a message if you like. People accept more often when they know why.'
        }
        className="max-w-md"
      >
        {step === 'write' ? (
          <div className="flex flex-col gap-3" data-testid="connect-message">
            <div className="flex items-center gap-3">
              <Avatar
                name={person.displayName}
                who={person.userId}
                src={person.avatarUrl ? toApiUrl(person.avatarUrl) : null}
                size="md"
              />
              <div className="min-w-0">
                <p className="truncate text-label text-text">{person.displayName}</p>
                <p className="truncate text-meta text-text-muted">
                  {person.headline || `@${person.handle}`}
                </p>
              </div>
            </div>
            <div className="rounded-2xl border border-border bg-surface-sunken p-3 transition focus-within:border-accent focus-within:ring-2 focus-within:ring-accent/20">
              <Textarea
                autoFocus
                rows={5}
                maxLength={max}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                aria-label={`Message to ${person.displayName}`}
                aria-required={required}
                aria-describedby="connect-message-count"
                placeholder={`Hi ${first}, …`}
                className="resize-none border-0 bg-transparent p-0 shadow-none focus-visible:ring-0"
                data-testid="connect-message-text"
              />
              <p
                id="connect-message-count"
                aria-live="polite"
                className="mt-1 flex justify-between text-meta text-text-subtle"
              >
                <span>
                  {short ? `${short} more character${short === 1 ? '' : 's'} needed` : ''}
                </span>
                <span className="tabular-nums">
                  {message.length}/{max}
                </span>
              </p>
            </div>
            {!text ? (
              <div className="flex flex-col items-start gap-1.5" aria-label="Ideas">
                {STARTERS.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setMessage(`Hi ${first}, ${s[0]!.toLowerCase()}${s.slice(1)}`)}
                    className="rounded-2xl border border-border px-3 py-1.5 text-start text-meta text-text-muted transition-colors hover:border-accent hover:text-text"
                  >
                    {s}
                  </button>
                ))}
              </div>
            ) : null}
            <AllowanceMeter config={config} />
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => onOpenChange(false)}>
                Cancel
              </Button>
              {text || required ? (
                <Button
                  onClick={() => setStep('review')}
                  disabled={!!short || !text || !!out}
                  data-testid="connect-review"
                >
                  Review
                </Button>
              ) : (
                <Button onClick={() => void go()} loading={busy} disabled={!!out}>
                  <Send /> Send without a message
                </Button>
              )}
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-4" data-testid="connect-review-step">
            <div className="rounded-2xl border border-border bg-surface-raised p-4">
              <div className="flex items-center gap-3">
                <Avatar
                  name={me?.displayName ?? ''}
                  who={me?.userId}
                  src={me?.avatarUrl ? toApiUrl(me.avatarUrl) : null}
                  size="md"
                />
                <p className="min-w-0 text-label font-normal text-text-muted">
                  <span className="font-semibold text-text">{me?.displayName}</span> wants to
                  connect
                </p>
              </div>
              <p className="mt-3 whitespace-pre-wrap break-words rounded-2xl rounded-ss-md bg-accent-soft px-3.5 py-2.5 text-label font-normal text-text">
                {text}
              </p>
            </div>
            {panel ? null : (
              <div className="flex items-center gap-2 text-meta text-text-muted">
                Add to
                {(['business', 'friends'] as const).map((c) => (
                  <button
                    key={c}
                    type="button"
                    aria-pressed={circle === c}
                    onClick={() => setCircle(c)}
                    className={cn(
                      'rounded-full border px-3 py-1 transition-colors',
                      circle === c
                        ? 'border-accent bg-accent-soft text-text'
                        : 'border-border hover:text-text',
                    )}
                  >
                    {c === 'business' ? 'Business' : 'Friends'}
                  </button>
                ))}
              </div>
            )}
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setStep('write')} disabled={busy}>
                <ArrowLeft className="rtl:-scale-x-100" /> Edit
              </Button>
              <Button onClick={() => void go()} loading={busy} data-testid="connect-send">
                <Send /> Send request
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

/** Connect, Pending, Accept or Message: always the one step that fits. */
export function MainAction({
  person,
  relation: r,
  onMessage,
  onChanged,
  ask = false,
  iconOnly = false,
  iconClass,
  size: wanted = 'sm',
  className: given = 'w-full rounded-full',
}: {
  person: NetworkPerson;
  relation: Relationship;
  onMessage: ((id: string) => void) | null;
  onChanged?: () => void;
  /** Offer to write something although it isn't asked for (on a profile). */
  ask?: boolean;
  /** A small round button: the words are read out and shown as a tooltip. */
  iconOnly?: boolean;
  /** How that small button looks where it should be larger or quieter. */
  iconClass?: string;
  size?: 'sm' | 'md';
  className?: string;
}) {
  const answerRequest = useAnswerRequest();
  const { toast } = useToast();
  const send = useSendRequest(person);
  const config = useNetworkConfig();
  const [busy, setBusy] = React.useState(false);
  const [sent, setSent] = React.useState(false);
  const [writing, setWriting] = React.useState<'required' | 'optional' | null>(null);
  const [withdraw, setWithdraw] = React.useState(false);
  const size = iconOnly ? 'icon-sm' : wanted;
  // The next step pops in when the state changes, so a press is seen to have worked.
  const before = React.useRef(r.connection);
  const className = cn(
    'min-w-0 active:scale-95',
    (sent || before.current !== r.connection) &&
      'animate-[sc-pop-in_220ms_ease-out] motion-reduce:animate-none',
    iconOnly ? cn('shrink-0 rounded-full', iconClass) : given,
  );
  const say = (text: string) =>
    iconOnly ? <span className="sr-only">{text}</span> : <span className="truncate">{text}</span>;
  // The list caught up (accepted, withdrawn): what it says counts again.
  React.useEffect(() => setSent(false), [r.connection, r.requestId]);
  if (r.connection === 'connected' || (r.colleague && r.workUserId))
    return onMessage ? (
      <Button
        size={size}
        variant="secondary"
        className={className}
        onClick={() => {
          trackProfileLink(person.userId, 'message');
          onMessage(person.userId);
        }}
      >
        <MessageSquare /> {say('Message')}
      </Button>
    ) : (
      <Button size={size} className={className} variant="secondary" disabled>
        <Check /> {say('Connected')}
      </Button>
    );
  if (r.connection === 'incoming' && r.requestId) {
    const answer = async (accept: boolean) => {
      setBusy(true);
      await answerRequest({ requestId: r.requestId!, name: person.displayName }, accept);
      setBusy(false);
      onChanged?.();
    };
    return (
      <span className={cn('inline-flex items-center gap-1.5', !iconOnly && 'w-full')}>
        <Button size={size} className={className} disabled={busy} onClick={() => void answer(true)}>
          <Check /> {say('Accept')}
        </Button>
        {iconOnly ? null : (
          <Button
            size="icon-sm"
            variant="secondary"
            className="shrink-0 rounded-full"
            disabled={busy}
            aria-label={`Decline ${person.displayName}`}
            title="Decline"
            onClick={() => void answer(false)}
          >
            <X />
          </Button>
        )}
      </span>
    );
  }
  if (sent || r.connection === 'outgoing')
    return (
      <>
        <Button
          size={size}
          className={className}
          variant="secondary"
          disabled={!r.requestId}
          title="Withdraw your request"
          onClick={() => setWithdraw(true)}
          data-testid="connect-pending"
        >
          <Clock className={iconOnly || wanted === 'md' ? undefined : 'max-sm:hidden'} />{' '}
          {say('Pending')}
        </Button>
        {withdraw && r.requestId ? (
          <WithdrawDialog
            person={person}
            requestId={r.requestId}
            onClose={() => setWithdraw(false)}
            onDone={onChanged}
          />
        ) : null}
      </>
    );
  const blocked = connectBlockedText(r, config);
  if (!r.canRequest && !blocked) return null;
  // Too early to ask again: the button says from when, instead of a grey "Connect".
  const from =
    r.askAgainAt && new Date(r.askAgainAt).getTime() > Date.now()
      ? new Date(r.askAgainAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })
      : null;
  const connect = async () => {
    if (r.needsMessage) return setWriting('required');
    // A member of a panel never sends words before they are connected: the server drops them.
    if (ask && !isConnect()) return setWriting('optional');
    setBusy(true);
    const x = await send('', isConnect() ? 'friends' : 'business');
    setBusy(false);
    if (x === 'message_required') return setWriting('required');
    if (x === 'sent') {
      setSent(true);
      onChanged?.();
    }
  };
  return (
    <>
      {/* A disabled button shows no tooltip of its own: the wrapper says why. */}
      <span
        title={blocked ?? (iconOnly ? 'Connect' : undefined)}
        className={cn('inline-flex', /w-full/.test(className) && !iconOnly && 'w-full')}
      >
        <Button
          size={size}
          // The small round button makes room for the date.
          className={cn(className, iconOnly && from && 'w-auto whitespace-nowrap px-2 text-xs')}
          disabled={busy}
          variant={blocked ? 'secondary' : 'primary'}
          // Still answers a press: on a phone there is no tooltip to say why.
          aria-disabled={!!blocked}
          aria-label={blocked ? `Connect with ${person.displayName}. ${blocked}` : undefined}
          onClick={() =>
            blocked
              ? toast({ title: 'You can’t ask right now', description: blocked, tone: 'info' })
              : void connect()
          }
          data-testid="connect"
        >
          {from ? (
            iconOnly ? (
              from
            ) : (
              say(`From ${from}`)
            )
          ) : (
            <>
              {blocked ? <Clock /> : r.needsMessage ? <PenLine /> : <UserPlus />} {say('Connect')}
            </>
          )}
        </Button>
      </span>
      {writing ? (
        <ConnectDialog
          person={person}
          required={writing === 'required'}
          open
          onOpenChange={(o) => !o && setWriting(null)}
          onSent={() => {
            setSent(true);
            onChanged?.();
          }}
        />
      ) : null}
    </>
  );
}

export function WithdrawDialog({
  person,
  requestId,
  onClose,
  onDone,
}: {
  person: NetworkPerson;
  requestId: string;
  onClose: () => void;
  onDone?: () => void;
}) {
  const act = useAct();
  const limit = useNetworkConfig()?.withdrawals;
  const history = useNet<RequestHistory>(limit ? '/v1/network/requests/history' : null, [
    'requests',
  ]);
  const since = Date.now() - (limit?.days ?? 0) * 86_400_000;
  const before = (history.data?.cancelled ?? []).filter(
    (x) => x.person.userId === person.userId && Date.parse(x.respondedAt ?? '') > since,
  ).length;
  const last = !!limit && before + 1 >= limit.max;
  return (
    <ConfirmDialog
      open
      title="Withdraw your request?"
      description={
        last
          ? `You took back a request to ${person.displayName} before. If you do it again, you can only ask again after ${limit.days} days.`
          : `${person.displayName} is told that you took it back. It still counts towards your requests this week.`
      }
      confirm="Withdraw"
      cancel="Keep it"
      tone="danger"
      onConfirm={async () => {
        await act(
          'DELETE',
          `requests/${requestId}`,
          `Withdraw request to ${person.displayName}`,
          ['requests', 'connections'],
          undefined,
          'Request withdrawn',
        );
        onClose();
        onDone?.();
      }}
      onClose={onClose}
    />
  );
}
