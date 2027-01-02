'use client';
/**
 * From yes to the first move (docs/multiplayer.md): both players on one card while their screens
 * open the same room, and what to do when the other one never comes.
 */
import * as React from 'react';
import { Check, RotateCcw, Swords, X } from 'lucide-react';
import {
  matchableGame,
  sectionOfGame,
  type HubGame,
  type PlayerAvatar,
  type RoomView,
} from '@sampledge/contracts';
import { AnimatedLogo, Button, cn } from '@sampledge/ui';
import { useFinder } from './finder-context';
import { PlayerFace } from './player-face';
import { faceIn } from './room';
import './match.css';

/** The two are being brought into this room, or it did not work out. */
export const connecting = (room: RoomView) => room.status === 'lobby' && !!room.connect;
export const connectFailed = (room: RoomView) =>
  !!room.connect && (room.status === 'expired' || room.status === 'cancelled');

function Player({
  avatar,
  name,
  here,
  from,
}: {
  avatar: PlayerAvatar;
  name: string;
  here: boolean;
  from: 'left' | 'right';
}) {
  return (
    <div className={cn('flex min-w-0 flex-col items-center gap-1.5', `sc-match-in-${from}`)}>
      <div className="relative">
        <PlayerFace avatar={avatar} name={name} size={84} />
        {here ? (
          <span className="absolute -bottom-1 -right-1 grid size-7 place-items-center rounded-full bg-emerald-500 text-white ring-2 ring-white">
            <Check className="size-4" />
          </span>
        ) : null}
      </div>
      <div className="w-full truncate text-title font-bold">{name}</div>
      <span className="rounded-full bg-white/20 px-2.5 py-0.5 text-meta font-semibold">
        {here ? 'Connected' : 'Connecting…'}
      </span>
    </div>
  );
}

export function MatchConnect({
  room,
  me,
  game,
  now,
  onCancel,
  onExit,
}: {
  room: RoomView;
  me: string;
  game: HubGame;
  now: () => number;
  onCancel: () => void;
  onExit: () => void;
}) {
  const finder = useFinder();
  const [, tick] = React.useReducer((x: number) => x + 1, 0);
  const failed = connectFailed(room);
  React.useEffect(() => {
    if (failed) return;
    const id = setInterval(tick, 500);
    return () => clearInterval(id);
  }, [failed]);
  const c = room.connect!;
  const other = room.members.find((m) => m.userId !== me);
  const them = other?.name ?? (other ? faceIn(room.match!, other.userId).name : 'The other player');
  const left = Math.max(0, Math.ceil((c.until - now()) / 1000));
  return (
    <div
      className="sc-match-stage flex flex-col items-center gap-5 rounded-2xl px-4 py-8 text-center text-white"
      data-testid={failed ? 'match-failed' : 'match-connecting'}
    >
      <div className="text-title font-bold">
        {game.emoji} {game.title}
      </div>
      <div className="grid w-full max-w-md grid-cols-[1fr_auto_1fr] items-start gap-2">
        <Player avatar={faceIn(room.match!, me).avatar} name="You" here={c.me} from="left" />
        <div
          className="sc-match-vs mt-6 text-display font-black max-[359px]:text-title"
          aria-hidden
        >
          VS
        </div>
        <Player
          avatar={faceIn(room.match!, other?.userId ?? '').avatar}
          name={them}
          here={c.them}
          from="right"
        />
      </div>
      {failed ? (
        <>
          <div role="status">
            <div className="text-heading font-black">The match didn’t start</div>
            <p className="mt-1 text-body opacity-90">
              {room.status === 'cancelled'
                ? 'It was cancelled before it began.'
                : c.them
                  ? 'Your connection was away.'
                  : `${them} didn’t connect in time.`}{' '}
              Nobody loses anything.
            </p>
          </div>
          <div className="flex flex-wrap justify-center gap-2">
            {finder && matchableGame(game) ? (
              <Button
                size="lg"
                className="bg-white text-[#06583D] hover:bg-white/90"
                onClick={() => {
                  onExit();
                  void finder.find({ game: room.game });
                }}
                data-testid="match-retry"
              >
                <RotateCcw /> Try again
              </Button>
            ) : null}
            <Button
              size="lg"
              variant="ghost"
              className="border border-white/40 text-white hover:bg-white/15 hover:text-white"
              onClick={onExit}
            >
              Back to {sectionOfGame(room.game) === 'brain' ? 'Brain Arena' : 'games'}
            </Button>
          </div>
        </>
      ) : (
        <>
          <div className="flex items-center gap-3 text-body font-semibold" role="status">
            <AnimatedLogo className="size-10" />
            <span>
              {c.me && !c.them ? `Waiting for ${them}… ${left}s` : 'Connecting players…'}
              <span className="block text-meta font-normal opacity-90">
                <Swords className="mr-1 inline size-3.5" aria-hidden />
                The match starts by itself
              </span>
            </span>
          </div>
          <Button
            variant="ghost"
            className="border border-white/40 text-white hover:bg-white/15 hover:text-white"
            onClick={onCancel}
            data-testid="match-connect-cancel"
          >
            <X /> Cancel
          </Button>
        </>
      )}
    </div>
  );
}
