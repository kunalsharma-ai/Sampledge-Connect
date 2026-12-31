'use client';
/**
 * The live games (docs/games-live.md): all players act at the same moment. The board sends what
 * your hands do and shows what the server says; practice runs on this device only.
 */
import * as React from 'react';
import {
  isLiveGame,
  practiceNames,
  type Difficulty,
  type HubGame,
  type LiveRoomState,
  type RoomView,
} from '@sampledge/contracts';

import type { LiveBoardOptions, LiveBoardView } from '@sampledge/game-boards';
import { Dialog, DialogContent, cn } from '@sampledge/ui';
import { useEngine } from '@/lib/engine';
import { useGameMuted } from '@/lib/shortcuts';
import { LevelPicker } from './game-art';
import { useFullView } from './play-view';

/** Loads the board when it is needed; `ready` gets it, and what it gives back ends with it. */
function useLiveBoard(
  options: () => Omit<LiveBoardOptions, 'host' | 'muted'>,
  ready: (v: LiveBoardView) => (() => void) | void,
  key: string,
) {
  const host = React.useRef<HTMLDivElement>(null);
  const [muted] = useGameMuted();
  const [failed, setFailed] = React.useState(false);
  const live = React.useRef({ options, ready, muted });
  live.current = { options, ready, muted };
  React.useEffect(() => {
    let off = () => {};
    let gone = false;
    import('@sampledge/game-boards')
      .then(({ mountLive }) => {
        if (gone || !host.current) return;
        const v = mountLive({
          ...live.current.options(),
          host: host.current,
          muted: () => live.current.muted,
        });
        const end = live.current.ready(v);
        off = () => {
          end?.();
          v.dispose();
        };
      })
      .catch(() => !gone && setFailed(true));
    return () => {
      gone = true;
      off();
    };
  }, [key]);
  return failed ? (
    <p className="p-6 text-center text-body text-danger">
      The game could not be loaded. Check your connection and open it again.
    </p>
  ) : (
    <div ref={host} className="min-h-40 w-full" data-testid="live-board" />
  );
}

export function LiveRoomBoard({ room, names }: { room: RoomView; names: string[] }) {
  const { engine } = useEngine();
  const game = (room.board as LiveRoomState).game;
  return useLiveBoard(
    () => ({
      game,
      seat: room.mySeat!,
      names,
      send: (m) => engine.playLive({ roomId: room.roomId, ...m }),
    }),
    (v) => engine.onLiveGame((s) => s.roomId === room.roomId && v.snap(s)),
    `${room.roomId}:${room.mySeat}`,
  );
}

function PracticeBoard({ game, level }: { game: HubGame; level: Difficulty }) {
  return useLiveBoard(
    () => ({
      game: isLiveGame(game.id) ? game.id : 'puckclash',
      seat: 0,
      names: practiceNames(game.id),
      practice: { level, over: () => {} },
    }),
    () => {},
    `${game.id}:${level}`,
  );
}

/** Against the computer, to learn the controls: nothing is sent and nothing counts. */
export function LivePractice({ game, onClose }: { game: HubGame; onClose: () => void }) {
  const [level, setLevel] = React.useState<Difficulty>('easy');
  const view = useFullView('dialog');
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title={`${game.emoji} ${game.title}: play with computer`}
        {...view.dialogProps}
        className={cn('w-[min(820px,calc(100vw-1rem))]', view.dialogProps.className)}
        bodyClassName={cn('p-3 sm:p-5', view.dialogProps.bodyClassName)}
      >
        <div
          {...view.surfaceProps}
          className={cn('flex flex-col gap-3', view.surfaceProps.className)}
          data-testid="live-practice"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <LevelPicker game={game.id} value={level} onChange={setLevel} />
            {view.button}
          </div>
          <PracticeBoard key={level} game={game} level={level} />
          <p className="text-center text-meta text-text-muted">
            Games against the computer don’t count for SampCoins or rankings.
          </p>
        </div>
      </DialogContent>
    </Dialog>
  );
}
