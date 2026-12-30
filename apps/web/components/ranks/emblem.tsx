'use client';
import * as React from 'react';
import { rankEmblem } from '@sampledge/contracts';
import { cn } from '@sampledge/ui';
import './ranks.css';

/** A rank's emblem or a streak title's flame (docs/player-ranks.md → Emblems). */
export function Emblem({
  system,
  art,
  size = 48,
  className,
  label,
}: {
  system: 'games' | 'brain' | 'streak';
  art: number;
  size?: number;
  className?: string;
  /** Read out; without it the emblem is decoration next to its name. */
  label?: string;
}) {
  const id = React.useId().replace(/[^a-zA-Z0-9]/g, '');
  // Drawn from two numbers by our own code: nothing a person typed is in it.
  const html = React.useMemo(() => rankEmblem(system, art, `em${id}`), [system, art, id]);
  return (
    <span
      className={cn('sc-emblem', className)}
      style={{ width: size, height: size }}
      {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true })}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
