'use client';
import * as React from 'react';
import dynamic from 'next/dynamic';
import { steady, whenIdle } from '@/lib/on-demand';
import { dropKeptRoom, keptRoom } from '@/lib/room-link';
import { FinderContext, openMatchRoom, type Finder, type MatchProps } from './finder-context';

const MatchEngine = dynamic(
  steady(() => import('./finder').then((m) => m.MatchEngine)),
  { ssr: false },
);

/**
 * Find an Opponent around the whole app. The search and every game's rules load with Games or
 * Brain Arena, or a moment after the app is usable: a challenge still reaches you anywhere.
 */
export function MatchProvider({ children, ...p }: MatchProps & { children: React.ReactNode }) {
  const [finder, setFinder] = React.useState<Finder | null>(null);
  const [on, setOn] = React.useState(() => !!p.section || !!openMatchRoom.get());
  if (p.section && !on) setOn(true);
  React.useEffect(() => whenIdle(() => setOn(true)), []);
  // A link into a room (lib/room-link.ts), read before the address changes and only once: a
  // reload doesn't join again.
  const [link, setLink] = React.useState<string | null>(null);
  const { visible = true } = p;
  React.useEffect(() => {
    if (!visible) return;
    const url = new URL(window.location.href);
    const raw = url.searchParams.get('room') ?? keptRoom();
    dropKeptRoom();
    if (raw === null) return;
    url.searchParams.delete('room');
    window.history.replaceState(window.history.state, '', url);
    setLink(raw);
    setOn(true);
  }, [visible]);
  return (
    <FinderContext.Provider value={finder}>
      {children}
      {on ? <MatchEngine {...p} link={link} publish={setFinder} /> : null}
    </FinderContext.Provider>
  );
}
