'use client';
/**
 * The picture of a question in 3D or flat (docs/games-hub.md → 3D and 2D): a flag, an outline, a
 * landmark, the globe, the jigsaw or the keyboard. The 3D part is its own download.
 */
import * as React from 'react';
import { mountExhibit, type Exhibit, type ExhibitView } from '@sampledge/game-boards';
import { useGameLook } from '../games/look-picker';

export type { Exhibit, ExhibitView };
const load3d = () => import('@sampledge/game-boards/three');

export function ExhibitBox({
  show,
  flat,
  label,
  ratio,
  maxHeight,
  onPick,
  onDrop,
  className,
  tools,
}: {
  /** null: this one has no 3D picture. undefined: its files are still loading. */
  show: Exhibit | null | undefined;
  flat: React.ReactNode;
  /** What a screen reader says; never the answer. */
  label: string;
  ratio?: number;
  maxHeight?: number;
  onPick?: (id: string) => void;
  onDrop?: (i: number, x: number, y: number, travel: number) => void;
  className?: string;
  /** Buttons over the picture (zoom). */
  tools?: (view: () => ExhibitView | null) => React.ReactNode;
}) {
  const look = useGameLook();
  const [broken, setBroken] = React.useState(false);
  const deep = look.view === '3d' && !broken && show !== null;
  const host = React.useRef<HTMLDivElement>(null);
  const view = React.useRef<ExhibitView | null>(null);
  const live = React.useRef({ onPick, onDrop });
  live.current = { onPick, onDrop };
  React.useEffect(() => {
    if (!deep) return;
    const v = mountExhibit({
      host: host.current!,
      load3d,
      failed: () => setBroken(true),
      pick: (id) => live.current.onPick?.(id),
      drop: (...a) => live.current.onDrop?.(...a),
      ratio,
      maxHeight,
    });
    view.current = v;
    return () => {
      view.current = null;
      v.dispose();
    };
  }, [deep, ratio, maxHeight]);
  React.useEffect(() => {
    if (deep && show) view.current?.set(show);
  }, [deep, show]);
  if (!deep) return <>{flat}</>;
  return (
    <div className={`relative w-full ${className ?? ''}`}>
      <div ref={host} role="img" aria-label={label} data-testid="exhibit-3d" />
      {tools?.(() => view.current)}
    </div>
  );
}
