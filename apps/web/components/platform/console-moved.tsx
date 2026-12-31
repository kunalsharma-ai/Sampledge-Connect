'use client';
import * as React from 'react';
import { AnimatedLogo } from '@/components/brand';

/** Old links to the in-app "Console Admin" page: the console now has its own address. */
export function ConsoleMoved() {
  React.useEffect(() => {
    window.location.assign('/console');
  }, []);
  return (
    <main className="grid flex-1 place-items-center p-6 text-center">
      <div className="flex flex-col items-center gap-3">
        <AnimatedLogo mode="intro" className="size-16" />
        <p className="text-label text-text">The SampConnect Console has its own address now.</p>
        <a href="/console" className="text-label text-accent underline">
          Open the console
        </a>
      </div>
    </main>
  );
}
