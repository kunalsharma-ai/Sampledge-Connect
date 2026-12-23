'use client';
/** Guests in a game room: the host's link and the room's chat (docs/game-guests.md). */
import * as React from 'react';
import { Link2, MessageCircle, RefreshCw, Send, ShieldCheck, X } from 'lucide-react';
import {
  GUEST_LINK_HOURS,
  GUEST_MESSAGE_MAX,
  type GuestLinkInfo,
  type RoomGuestMessage,
  type RoomView,
} from '@sampledge/contracts';
import { Button, Input, cn, useToast } from '@sampledge/ui';
import { useGamesApi } from '@/lib/games-hub';
import { ShareSheet } from './share-sheet';

/** The host makes, shares, renews and switches off the room's guest link. */
export function GuestLinkPanel({ room }: { room: RoomView }) {
  const api = useGamesApi();
  const { toast } = useToast();
  const [link, setLink] = React.useState<GuestLinkInfo | null>(null);
  const [hours, setHours] = React.useState<number>(24);
  const [busy, setBusy] = React.useState(false);
  const on = !!room.guestLink && room.guestLink.expiresAt > Date.now();
  const run = async (f: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await f();
    } catch (e) {
      toast({ title: (e as Error).message, tone: 'danger' });
    } finally {
      setBusy(false);
    }
  };
  const get = (renew: boolean) =>
    run(async () => setLink(await api.guestLink(room.roomId, { hours, renew })));
  // Back in the room: show the link it already has.
  React.useEffect(() => {
    if (!on || link) return;
    let live = true;
    api
      .guestLink(room.roomId, {})
      .then((l) => live && setLink(l))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [on, link, api, room.roomId]);
  return (
    <section
      className="flex flex-col gap-3 rounded-2xl border border-accent/40 bg-accent-soft/40 p-4"
      data-testid="guest-link-panel"
    >
      <div className="flex items-start gap-3">
        <Link2 className="mt-0.5 size-5 shrink-0 text-accent" />
        <div className="min-w-0 flex-1">
          <div className="font-semibold">Invite friends outside SampConnect</div>
          <p className="text-meta text-text-muted">
            They open the link, type a name and play in their browser. No account needed.
          </p>
        </div>
      </div>
      {on && link ? (
        <>
          <Input
            readOnly
            value={link.url}
            aria-label="Guest link"
            onFocus={(e) => e.target.select()}
          />
          <ShareSheet url={link.url} text={link.text} title="Join my game" />
          <div className="flex flex-wrap items-center gap-2 text-meta text-text-muted">
            <span className="flex items-center gap-1">
              <ShieldCheck className="size-4 text-success" /> Opens this game only, until{' '}
              {new Date(link.expiresAt).toLocaleString([], {
                weekday: 'short',
                hour: 'numeric',
                minute: '2-digit',
              })}
            </span>
            <Button size="sm" variant="ghost" disabled={busy} onClick={() => void get(true)}>
              <RefreshCw /> New link
            </Button>
            <Button
              size="sm"
              variant="ghost"
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  await api.revokeGuestLink(room.roomId);
                  setLink(null);
                })
              }
            >
              <X /> Switch off
            </Button>
          </div>
        </>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-2 text-meta text-text-muted">
            Works for
            <select
              value={hours}
              onChange={(e) => setHours(Number(e.target.value))}
              className="h-9 rounded-md border border-border bg-surface px-2 text-label text-text"
            >
              {GUEST_LINK_HOURS.map((h) => (
                <option key={h} value={h}>
                  {h === 1 ? '1 hour' : `${h} hours`}
                </option>
              ))}
            </select>
          </label>
          <Button
            loading={busy}
            onClick={() => void get(on === false && !!room.guestLink)}
            data-testid="guest-link-create"
          >
            <Link2 /> Create guest link
          </Button>
        </div>
      )}
    </section>
  );
}

/** Messages in a room with guests. Everyone in the room sees them; they go when the room does. */
export function GuestChat({
  messages,
  me,
  names,
  onSend,
  hint,
}: {
  messages: RoomGuestMessage[];
  me: string;
  names?: Record<string, string>;
  onSend: (text: string) => Promise<unknown>;
  /** Tell people once that they can chat here. */
  hint?: boolean;
}) {
  const [text, setText] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const { toast } = useToast();
  const list = React.useRef<HTMLDivElement>(null);
  const last = messages.at(-1)?.id;
  React.useEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight });
  }, [last]);
  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    const t = text.trim();
    if (!t) return;
    setBusy(true);
    try {
      await onSend(t);
      setText('');
    } catch (err) {
      toast({ title: (err as Error).message, tone: 'danger' });
    } finally {
      setBusy(false);
    }
  };
  return (
    <section
      className="flex flex-col gap-2 rounded-2xl border border-border bg-surface p-3"
      aria-label="Game chat"
      data-testid="guest-chat"
    >
      <div className="flex items-center gap-2 text-label font-semibold">
        <MessageCircle
          className={cn('size-5 text-accent', hint && !messages.length && 'animate-bounce')}
        />
        Game chat
        {!messages.length ? (
          <span className="font-normal text-text-muted">Say hello to the other players</span>
        ) : null}
      </div>
      {messages.length ? (
        <div ref={list} className="flex max-h-52 flex-col gap-1.5 overflow-y-auto" role="log">
          {messages.map((m) => (
            <div
              key={m.id}
              className={cn(
                'max-w-[85%] rounded-2xl px-3 py-1.5 text-body',
                m.by === me ? 'self-end bg-accent text-accent-fg' : 'self-start bg-surface-raised',
              )}
            >
              {m.by === me ? null : (
                <div className="text-meta font-semibold opacity-80">{names?.[m.by] ?? m.name}</div>
              )}
              <span className="break-words">{m.text}</span>
            </div>
          ))}
        </div>
      ) : null}
      <form onSubmit={(e) => void send(e)} className="flex gap-2">
        <Input
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={GUEST_MESSAGE_MAX}
          placeholder="Message the players"
          aria-label="Message the players"
        />
        <Button type="submit" size="icon" aria-label="Send" disabled={busy || !text.trim()}>
          <Send />
        </Button>
      </form>
    </section>
  );
}
