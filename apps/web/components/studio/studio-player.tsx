'use client';
import * as React from 'react';
import type { StudioDesign } from '@sampledge/contracts';
import { createPlayer, prefersReducedMotion, type Player } from '@sampledge/text-studio';
import { cn } from '@sampledge/ui';

/**
 * Plays a Text & Status Studio design on a canvas (statuses, previews, template cards).
 * People who ask for reduced motion see the settled design without animation.
 */
export function StudioPlayer({
  design,
  playing = true,
  loop = true,
  still,
  imageUrls,
  className,
  onEnd,
  playerRef,
  label,
}: {
  design: StudioDesign;
  playing?: boolean;
  loop?: boolean;
  still?: boolean;
  imageUrls?: Record<string, string>;
  className?: string;
  onEnd?: () => void;
  playerRef?: React.MutableRefObject<Player | null>;
  label?: string;
}) {
  const ref = React.useRef<HTMLCanvasElement>(null);
  const player = React.useRef<Player | null>(null);
  const onEndRef = React.useRef(onEnd);
  onEndRef.current = onEnd;
  const reduced = React.useMemo(() => prefersReducedMotion(), []);
  const isStill = still ?? reduced;

  React.useEffect(() => {
    if (!ref.current) return;
    const p = createPlayer(ref.current, design, {
      loop,
      still: isStill,
      autoplay: playing,
      imageUrls,
      onEnd: () => onEndRef.current?.(),
    });
    player.current = p;
    if (playerRef) playerRef.current = p;
    return () => {
      p.destroy();
      player.current = null;
      if (playerRef) playerRef.current = null;
    };
    // Created once per canvas; later changes go through the effects below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  React.useEffect(() => player.current?.setDesign(design), [design]);
  React.useEffect(
    () => player.current?.setOptions({ loop, still: isStill, imageUrls }),
    [loop, isStill, imageUrls],
  );
  React.useEffect(() => {
    if (playing) player.current?.play();
    else player.current?.pause();
  }, [playing]);

  const words = design.layers
    .filter((l) => l.kind === 'text' && !l.hidden)
    .map((l) => l.text)
    .join('. ');
  return (
    <canvas
      ref={ref}
      role="img"
      aria-label={label ?? (words || 'Design')}
      className={cn('block h-auto w-full', className)}
    />
  );
}
