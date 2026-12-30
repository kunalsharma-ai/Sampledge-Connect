'use client';
/**
 * Your run in a brain battle (docs/brain-arena.md → Brain battles). Everyone in the room plays
 * the same round; this device plays it on the arena game's own board (the same board as solo
 * play) and sends the log to the room once, where the server replays it. The best checked score
 * wins. Live standings and the room chat come from the Games room screen around it.
 */
import * as React from 'react';
import { Flag, Play } from 'lucide-react';
import {
  brainGame,
  brainVariantOf,
  parsePackVariant,
  type BrainBattleView,
  type RoomActionRequest,
  type RoomView,
} from '@sampledge/contracts';
import { Button } from '@sampledge/ui';
import { BattleSourceContext, type BattleSource } from '@/lib/brain';
import { usePackLoaded } from '@/lib/brain-packs';
import { LevelBadge } from './run-frame';
import { boardFor } from './registry';
import './brain.css';

export function BrainBattlePanel({
  room,
  act,
  auto,
}: {
  room: RoomView;
  act: (body: RoomActionRequest, quiet?: boolean) => Promise<RoomView | null>;
  /** A match found by the app: the round opens by itself. */
  auto?: boolean;
}) {
  const v = room.board as BrainBattleView;
  const seat = room.mySeat;
  const g = brainGame(v.game);
  const packReady = usePackLoaded(v.rules);
  const [playing, setPlaying] = React.useState(false);
  const opened = React.useRef(false);
  const inIt = seat !== null && !v.runs[seat] && !v.over;
  React.useEffect(() => {
    if (!auto || !packReady || !inIt || opened.current) return;
    opened.current = true;
    setPlaying(true);
  }, [auto, packReady, inIt]);
  // The run is in: back to the match, where the other one is still playing.
  React.useEffect(() => {
    if (auto && !inIt) setPlaying(false);
  }, [auto, inIt]);
  const variant = brainVariantOf(v.rules);

  const source = React.useMemo<BattleSource>(
    () => ({
      rules: v.rules,
      seed: v.seed,
      difficulty: v.difficulty,
      begin: async () => {
        await act({ action: 'move', move: { begin: true }, version: undefined }, true);
      },
      submit: async (log) => {
        const r = await act({ action: 'move', move: { log }, version: undefined });
        const mine = r && seat !== null ? (r.board as BrainBattleView).runs[seat] : null;
        if (!mine) throw new Error('Your run couldn’t be scored');
        return mine;
      },
      forfeit: async () => {
        await act({ action: 'move', move: { forfeit: true }, version: undefined });
      },
    }),
    [v.rules, v.seed, v.difficulty, act, seat],
  );

  if (!g || seat === null) return null;
  const mine = v.runs[seat];
  if (playing) {
    const Board = boardFor(g.id);
    return (
      <div
        className="w-full overflow-hidden rounded-2xl border border-border bg-bg"
        data-testid="battle-run"
      >
        <BattleSourceContext.Provider value={source}>
          <React.Suspense
            fallback={<div className="grid h-72 place-items-center text-text-muted">Loading…</div>}
          >
            <Board
              game={g}
              difficulty={v.difficulty}
              variant={variant}
              onExit={() => setPlaying(false)}
              onAgain={() => setPlaying(false)}
            />
          </React.Suspense>
        </BattleSourceContext.Provider>
      </div>
    );
  }
  if (mine || v.over) return null;
  const pack = parsePackVariant(variant);
  return (
    <div
      className="flex w-full flex-col items-center gap-3 rounded-2xl border border-border p-6 text-center text-white"
      style={{ backgroundImage: `linear-gradient(135deg, ${g.colors[0]}, ${g.colors[1]})` }}
      data-testid="battle-ready"
    >
      <div className="text-4xl" aria-hidden>
        {g.emoji}
      </div>
      <div className="text-h3 font-bold">Brain battle: {g.title}</div>
      <LevelBadge d={v.difficulty} className="bg-black/20" />
      <p className="max-w-md text-body opacity-90">
        Everyone gets exactly the same round. You get one go: the server checks every
        {g.id === 'brain-typing' || g.id === 'brain-orgtyping' ? ' key' : ' answer'} and the best
        score wins.
      </p>
      <div className="flex flex-wrap justify-center gap-2">
        <Button
          className="bg-white text-slate-900 hover:bg-white/90"
          onClick={() => setPlaying(true)}
          disabled={!packReady}
          data-testid="battle-start"
        >
          <Play /> {pack && !packReady ? 'Loading the pack…' : 'Play your run'}
        </Button>
        <Button
          variant="ghost"
          className="text-white hover:bg-white/15 hover:text-white"
          onClick={() => void source.forfeit()}
        >
          <Flag /> Give up
        </Button>
      </div>
    </div>
  );
}
