'use client';
import * as React from 'react';
import dynamic from 'next/dynamic';
import { whenIdle } from '@/lib/on-demand';
import { FinderContext, type Finder, type MatchProps } from './finder-context';

const MatchEngine = dynamic(() => import('./finder').then((m) => m.MatchEngine), { ssr: false });

/**
 * Find an Opponent around the whole app. The search and every game's rules load with Games or
 * Brain Arena, or a moment after the app is usable: a challenge still reaches you anywhere.
 */
export function MatchProvider({ children, ...p }: MatchProps & { children: React.ReactNode }) {
  const [finder, setFinder] = React.useState<Finder | null>(null);
  const [on, setOn] = React.useState(!!p.section);
  if (p.section && !on) setOn(true);
  React.useEffect(() => whenIdle(() => setOn(true)), []);
  return (
    <FinderContext.Provider value={finder}>
      {children}
      {on ? <MatchEngine {...p} publish={setFinder} /> : null}
    </FinderContext.Provider>
  );
}
