'use client';
import * as React from 'react';
import { movesFor, type AvatarSpec } from '@sampledge/contracts';
import { cn } from '@sampledge/ui';
import type { LiveAvatar } from '@/lib/avatar3d/live';

/** The move a 3D avatar makes in a list: its own, else it walks where its clothes allow it. */
export const listMove = (spec: AvatarSpec) => {
  const can = movesFor(spec.body3d!);
  return (can.find((m) => m.id === spec.body3d!.move) ?? can.find((m) => m.id === 'walk'))?.id;
};

/** A 3D avatar moving on top of its still picture; `onFail` leaves the picture as it is. */
export function LivePerson({
  spec,
  onReady,
  onFail,
  className,
}: {
  spec: AvatarSpec;
  onReady: () => void;
  onFail: () => void;
  className?: string;
}) {
  const ref = React.useRef<HTMLCanvasElement>(null);
  const on = React.useRef({ onReady, onFail });
  on.current = { onReady, onFail };
  const id = JSON.stringify(spec);
  React.useEffect(() => {
    let live: LiveAvatar | null = null;
    let open = true;
    const fail = () => open && on.current.onFail();
    import('@/lib/avatar3d/live').then(({ LiveAvatar }) => {
      if (!open || !ref.current) return;
      try {
        live = new LiveAvatar(
          ref.current,
          { busy: (b) => !b && open && on.current.onReady(), error: fail },
          false,
          true,
        );
        const { pose, expression } = spec;
        live.setAct({ pose, expression, motion: 'idle', move: listMove(spec) });
        live.setPerson(spec.body3d!);
      } catch {
        fail();
      }
    }, fail);
    return () => {
      open = false;
      live?.dispose();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);
  return (
    <span className={cn('pointer-events-none', className)}>
      <canvas ref={ref} aria-hidden data-testid="live-person" className="block size-full" />
    </span>
  );
}
