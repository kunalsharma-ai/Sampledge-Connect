'use client';
import * as React from 'react';
import { Button } from '@sampledge/ui';

/** Loads on its own near the end of the page; the button is there for keyboards. */
export function LoadMore({
  more,
  busy,
  error,
}: {
  more: (() => void) | null;
  busy: boolean;
  error: string | null;
}) {
  const ref = React.useRef<HTMLDivElement>(null);
  const run = React.useRef(more);
  run.current = busy || error ? null : more;
  const on = !!more;
  React.useEffect(() => {
    if (!on || !ref.current) return;
    const seen = new IntersectionObserver((e) => e[0]?.isIntersecting && run.current?.(), {
      rootMargin: '400px',
    });
    seen.observe(ref.current);
    return () => seen.disconnect();
    // Asked again after each page, so a tall screen keeps filling.
  }, [on, busy]);
  if (!more) return null;
  return (
    <div ref={ref} className="flex justify-center py-2">
      <Button variant="secondary" disabled={busy} onClick={more}>
        {busy ? 'Loading…' : error ? 'Try again' : 'Show more'}
      </Button>
    </div>
  );
}
