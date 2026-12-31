'use client';
/**
 * The animated adventure and style games' board (docs/games-adventure.md). The board itself is
 * @sampledge/game-boards, the same one the phone shows; loaded only when such a game opens.
 */
import * as React from 'react';
import { mountBoard, type BoardView } from '@sampledge/game-boards';
import { useGameMuted, useShortcutClaim } from '@/lib/shortcuts';

const typing = (e: KeyboardEvent) => {
  const t = e.target as HTMLElement | null;
  return !!t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));
};

/** The board's keys: they win over the shared game shortcuts and never fire while you type. */
export function useBoardKeys(view: React.RefObject<BoardView<never> | null>) {
  const uses = React.useRef(new Set<string>());
  const claim = React.useCallback(
    (e: KeyboardEvent) => !typing(e) && uses.current.has(e.key.toLowerCase()),
    [],
  );
  useShortcutClaim(claim);
  React.useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (typing(e) || !e.isTrusted || e.altKey || e.ctrlKey || e.metaKey) return;
      // A focused button keeps its own Space and Enter.
      if ((e.key === ' ' || e.key === 'Enter') && e.target instanceof HTMLButtonElement) return;
      const down = e.type === 'keydown';
      if (e.repeat) {
        if (uses.current.has(e.key.toLowerCase())) e.preventDefault();
        return;
      }
      if (!view.current?.key(e.key, down)) return;
      uses.current.add(e.key.toLowerCase());
      e.preventDefault();
    };
    window.addEventListener('keydown', on, true);
    window.addEventListener('keyup', on, true);
    return () => {
      window.removeEventListener('keydown', on, true);
      window.removeEventListener('keyup', on, true);
    };
  }, [view]);
}

export default function CanvasBoard({
  rules,
  state,
  elapsed,
  onAction,
  locked,
  footer,
}: {
  /** The solo rules id (e.g. coinquest, festivecatch/lights). */
  rules: string;
  state: unknown;
  elapsed: () => number;
  onAction: (a: unknown) => void;
  locked: boolean;
  footer?: React.ReactNode;
}) {
  const host = React.useRef<HTMLDivElement>(null);
  const view = React.useRef<BoardView | null>(null);
  const [muted] = useGameMuted();
  const live = React.useRef({ elapsed, onAction, locked, muted });
  live.current = { elapsed, onAction, locked, muted };
  const first = React.useRef(state);
  React.useEffect(() => {
    const v = mountBoard(rules, {
      host: host.current!,
      now: () => live.current.elapsed(),
      act: (a) => live.current.onAction(a),
      ended: () => live.current.onAction({ tick: true }),
      locked: () => live.current.locked,
      muted: () => live.current.muted,
      load3d: () => import('@sampledge/game-boards/three'),
    });
    v.set(first.current);
    view.current = v;
    return () => {
      view.current = null;
      v.dispose();
    };
  }, [rules]);
  React.useEffect(() => {
    first.current = state;
    view.current?.set(state);
  }, [state]);
  useBoardKeys(view);
  return (
    <div className="flex w-full flex-col gap-3" data-testid={`canvas-board-${rules.split('/')[0]}`}>
      {/* The picture and its buttons fit the window together; full screen has a size of its own. */}
      <div
        ref={host}
        className="mx-auto w-full max-w-[max(30rem,calc((100dvh-17rem)*1.6))] in-data-play-full:max-w-none"
      />
      {footer}
    </div>
  );
}
