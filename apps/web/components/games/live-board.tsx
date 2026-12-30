'use client';
/**
 * The live games (docs/games-live.md): two players act at the same moment. The board sends what
 * your hands do and shows what the server says; practice runs on this device only.
 */
import * as React from 'react';
import {
  isLiveGame,
  type Difficulty,
  type HubGame,
  type LiveRoomState,
  type RoomView,
} from '@sampledge/contracts';
import type { LiveBoardOptions, LiveBoardView } from '@sampledge/game-boards';
import { Dialog, DialogContent } from '@sampledge/ui';
import { useEngine } from '@/lib/engine';
import { useGameMuted } from '@/lib/shortcuts';
import { LevelPicker } from './game-art';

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
      seat: room.mySeat as 0 | 1,
      names: [names[0]!, names[1]!],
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
      names: ['You', 'Computer'],
      practice: { level, over: () => {} },
    }),
    () => {},
    `${game.id}:${level}`,
  );
}

/** Against the computer, to learn the controls: nothing is sent and nothing counts. */
export function LivePractice({ game, onClose }: { game: HubGame; onClose: () => void }) {
  const [level, setLevel] = React.useState<Difficulty>('easy');
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title={`${game.emoji} ${game.title}: practice`}
        className="w-[min(820px,calc(100vw-1rem))]"
        bodyClassName="p-3 sm:p-5"
      >
        <div className="flex flex-col gap-3" data-testid="live-practice">
          <LevelPicker game={game.id} value={level} onChange={setLevel} />
          <PracticeBoard key={level} game={game} level={level} />
          <p className="text-center text-meta text-text-muted">
            Practice doesn’t count for points or rankings.
          </p>
        </div>
      </DialogContent>
    </Dialog>
  );
}
