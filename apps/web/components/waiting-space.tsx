'use client';
import * as React from 'react';
import { Skeleton } from '@sampledge/ui';

/**
 * Holds the place of a card that is still loading, so what is below doesn't jump when it comes.
 * `className` gives it the card's height. A card that never comes gives its place back.
 */
export function WaitingSpace({ className }: { className: string }) {
  const [over, setOver] = React.useState(false);
  React.useEffect(() => {
    const t = setTimeout(() => setOver(true), 8000);
    return () => clearTimeout(t);
  }, []);
  return over ? null : <Skeleton aria-hidden className={className} />;
}
