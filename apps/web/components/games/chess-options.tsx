'use client';
/** Chess before you start: your colour and the clock (docs/games-hub.md → Chess). Remembered here. */
import * as React from 'react';
import { CHESS_CLOCKS, type ChessClockId } from '@sampledge/contracts';
import { cn } from '@sampledge/ui';

export interface ChessChoice {
  side: 'white' | 'black' | 'random';
  clock: ChessClockId;
}
const KEY = 'sc.games.chess';
export function readChessChoice(): ChessChoice {
  let x: Partial<ChessChoice> = {};
  try {
    x = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<ChessChoice>;
  } catch {
    // nothing kept
  }
  return {
    side: x.side === 'black' || x.side === 'random' ? x.side : 'white',
    clock: CHESS_CLOCKS.some((c) => c.id === x.clock) ? x.clock! : 'none',
  };
}
/** The first line of a game against the computer. */
export const chessSetupMove = (c: ChessChoice) => ({
  setup: {
    white: c.side === 'black' || (c.side === 'random' && Math.random() < 0.5) ? 1 : 0,
    clock: c.clock,
  },
});

export function ChessOptions({
  value,
  onChange,
  colour,
}: {
  value: ChessChoice;
  onChange: (c: ChessChoice) => void;
  /** Ask which colour you play (against the computer). */
  colour: boolean;
}) {
  const set = (c: Partial<ChessChoice>) => {
    const next = { ...value, ...c };
    try {
      localStorage.setItem(KEY, JSON.stringify(next));
    } catch {
      // private mode
    }
    onChange(next);
  };
  const pill = (on: boolean) =>
    cn(
      'rounded-full border-2 px-3 py-1.5 text-label font-semibold transition',
      on ? 'border-accent bg-accent-soft' : 'border-border hover:border-accent',
    );
  return (
    <div className="flex flex-col gap-3" data-testid="chess-options">
      {colour ? (
        <div>
          <div className="mb-1.5 text-label font-semibold">You play</div>
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="You play">
            {(
              [
                ['white', '♔ White'],
                ['black', '♚ Black'],
                ['random', '🎲 Either'],
              ] as const
            ).map(([id, title]) => (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={value.side === id}
                className={pill(value.side === id)}
                onClick={() => set({ side: id })}
                data-testid={`chess-${id}`}
              >
                {title}
              </button>
            ))}
          </div>
        </div>
      ) : null}
      <div>
        <div className="mb-1.5 text-label font-semibold">Clock</div>
        <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Clock">
          {CHESS_CLOCKS.map((c) => (
            <button
              key={c.id}
              type="button"
              role="radio"
              aria-checked={value.clock === c.id}
              className={pill(value.clock === c.id)}
              onClick={() => set({ clock: c.id })}
              data-testid={`clock-${c.id}`}
            >
              {c.title}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
