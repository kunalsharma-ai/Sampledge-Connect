'use client';
import * as React from 'react';
import { ArrowRight, Orbit } from 'lucide-react';
import { SOLAR_PLANETS } from '@sampledge/contracts';
import { Button } from '@sampledge/ui';
import { Backdrop, Words, paletteVars, useKit } from '../kit';
import { Globe } from './parts';

/** Pixels across. Told as not to scale: next to Jupiter, Mercury would be a dot. */
const SIZE: Record<string, number> = { mercury: 18, venus: 28, earth: 30, mars: 23, jupiter: 50, saturn: 34, uranus: 36, neptune: 35 }; // prettier-ignore

/** The way into the 3D solar system, right under the globe on the hub's first page. */
export function SolarInvite({
  onOpen,
}: {
  onOpen: (planet?: { id: string; name: string }) => void;
}) {
  const { motion } = useKit();
  return (
    <section
      aria-labelledby="solar-invite"
      data-testid="solar-invite"
      style={paletteVars('cosmos')}
      className="relative isolate overflow-hidden rounded-3xl bg-[#050816] p-6 text-white md:p-8"
    >
      <Backdrop kind="stars" />
      <span
        aria-hidden
        className="absolute -left-44 top-1/2 -z-10 hidden size-56 -translate-y-1/2 xl:block rounded-full bg-[radial-gradient(circle,#ffd98a_0%,#ff9a3c_38%,rgb(255_120_30_/_28%)_58%,transparent_72%)] opacity-70"
      />
      <div className="grid items-center gap-6 xl:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] xl:gap-8">
        <div className="space-y-3">
          <h2 id="solar-invite" className="text-h1 text-white">
            <Words text="Solar System Explorer" />
          </h2>
          <p className="max-w-md text-body text-slate-200">
            The Solar System in 3D, full screen. See where every planet is today, visit moons and
            missions, and travel on to the edge of the universe.
          </p>
          <Button
            size="lg"
            onClick={() => onOpen()}
            data-testid="solar-invite-open"
            className="bg-white text-[#2a1a6e] hover:bg-violet-100"
          >
            <Orbit aria-hidden /> Open Solar Explorer <ArrowRight aria-hidden />
          </Button>
        </div>
        <div>
          <ul className="grid grid-cols-4 gap-y-3 sm:grid-cols-8">
            {SOLAR_PLANETS.map((p) => (
              <li key={p.id}>
                <button
                  type="button"
                  onClick={() => onOpen({ id: p.id, name: p.name })}
                  className="flex w-full flex-col items-center gap-2 rounded-xl py-2 hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
                >
                  <span className="flex h-16 items-center justify-center">
                    <Globe id={p.id} size={SIZE[p.id] ?? 32} turn={motion === 'full'} />
                  </span>
                  <span className="text-label text-white">{p.name}</span>
                </button>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-center text-meta font-normal text-slate-300">
            Sizes and distances here are not to scale.
          </p>
        </div>
      </div>
    </section>
  );
}
