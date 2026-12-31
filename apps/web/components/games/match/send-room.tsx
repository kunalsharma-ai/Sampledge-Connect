'use client';
/**
 * The room straight to a player (docs/multiplayer.md → Send the room): friends and who is online
 * now, each with one Send button. They press Join and are in the room. No code to copy or type.
 */
import * as React from 'react';
import { Check, Search, SendHorizontal } from 'lucide-react';
import { sectionOfGame, type RoomView } from '@sampledge/contracts';
import { Button, cn } from '@sampledge/ui';
import { useFinder } from './finder-context';
import { PLAYER_LOOK, doing, useOnlinePlayers } from './online';
import { PlayerFace } from './player-face';

const SHOW = 4;

export function SendRoom({ room }: { room: RoomView }) {
  const finder = useFinder();
  const [q, setQ] = React.useState('');
  const [all, setAll] = React.useState(false);
  const [busy, setBusy] = React.useState<string | null>(null);
  const word = q.trim();
  const { list } = useOnlinePlayers(sectionOfGame(room.game), word, true);
  if (!finder || !list) return null;
  const sent = finder.sent.filter((c) => c.roomId === room.roomId);
  // Who can be asked, and who was. Somebody looked for by name shows also while they can't be.
  const people = list.players.filter((p) => word || p.open || sent.some((c) => c.key === p.key));
  const show = all || word ? people : people.slice(0, SHOW);
  return (
    <section
      className="flex min-w-0 flex-col gap-3 rounded-2xl border-2 border-accent bg-surface p-4 text-left"
      aria-label="Send this room to a player"
      data-testid="send-room"
    >
      <div>
        <h3 className="text-title font-bold">Send this room to a player</h3>
        <p className="text-meta text-text-muted">
          Press Send. They press Join and are in your room, without typing a code.
        </p>
      </div>
      <label className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-text-muted" />
        <input
          value={q}
          onChange={(e) => setQ(e.target.value.slice(0, 40))}
          onKeyDown={(e) => e.stopPropagation()}
          placeholder="Name or Player ID"
          aria-label="Find a player by name or Player ID"
          className="h-10 w-full rounded-full border border-border bg-bg pl-9 pr-4 text-body outline-none focus:border-accent"
          data-testid="send-room-search"
        />
      </label>
      {show.length ? (
        <ul className="grid gap-2 sm:grid-cols-2">
          {show.map((p) => {
            const c = sent.find((x) => x.key === p.key);
            const waiting = c?.status === 'open';
            return (
              <li
                key={p.key}
                className="flex min-w-0 items-center gap-3 rounded-2xl border border-border bg-bg px-3 py-2"
                data-testid="send-room-player"
              >
                <span className="relative shrink-0">
                  <PlayerFace avatar={p.avatar} name={p.friend ?? p.name} size={40} />
                  <span
                    className={cn(
                      'absolute -bottom-0.5 -right-0.5 size-3 rounded-full ring-2 ring-bg',
                      PLAYER_LOOK[p.state].dot,
                    )}
                    aria-hidden
                  />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-label font-semibold">
                    {p.friend ?? p.name}
                  </span>
                  <span className="block truncate text-meta text-text-muted" aria-live="polite">
                    {waiting
                      ? 'Waiting for them to join'
                      : c?.status === 'declined'
                        ? 'Can’t play now'
                        : c?.status === 'expired'
                          ? 'Didn’t answer'
                          : p.friend
                            ? `Friend · ${doing(p)}`
                            : doing(p)}
                  </span>
                </span>
                {waiting ? (
                  <span
                    className="flex items-center gap-1 text-label font-semibold text-success"
                    data-testid="send-room-sent"
                  >
                    <Check className="size-4" /> Sent
                  </span>
                ) : !p.open ? (
                  <span className="text-right text-meta text-text-muted">
                    {p.state === 'playing' ? 'Try after their game' : 'Not taking invitations'}
                  </span>
                ) : (
                  <Button
                    size="sm"
                    disabled={busy === p.key || c?.status === 'accepted'}
                    onClick={() => {
                      setBusy(p.key);
                      void finder.sendRoom(room.roomId, p).finally(() => setBusy(null));
                    }}
                    aria-label={`Send the room to ${p.friend ?? p.name}`}
                    data-testid="send-room-send"
                  >
                    <SendHorizontal /> Send
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="rounded-xl bg-bg px-3 py-3 text-center text-body text-text-muted">
          {word
            ? 'No player with this name or Player ID.'
            : 'Nobody is online at this moment. Search a player, or share the code below.'}
        </p>
      )}
      {!word && people.length > SHOW ? (
        <Button size="sm" variant="ghost" className="self-center" onClick={() => setAll((x) => !x)}>
          {all ? 'Show less' : `Show all ${people.length}`}
        </Button>
      ) : null}
    </section>
  );
}
