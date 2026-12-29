'use client';
import * as React from 'react';
import { Orbit } from 'lucide-react';
import {
  LEARN_KINDS,
  LEARN_PLANETS,
  learnFile,
  learnNorm,
  learnNumber,
  type LearnPlanet,
  type LearnThing,
} from '@sampledge/contracts';
import { Button, Input, StateView, cn } from '@sampledge/ui';
import { loadShelf, useLoaded } from '@/lib/learning';
import { Count, LearnPage, Reveal, Section, Shelf, Tabs, Waiting } from './kit';
import { KIND_ICON, ThingCard, matchThing } from './library';
import { Cards, Poster, Sources } from './shelves';

/** Planets of rock have no bands of cloud. */
const ROCK = new Set(['mercury', 'venus', 'earth', 'mars']);

/** Space & Astronomy (docs/learning-hub.md → Space): planets to walk through, then the sky. */
function Ball({ p, size, className }: { p: LearnPlanet; size: number; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn('relative inline-block shrink-0', className)}
      style={{ width: size, height: size }}
    >
      {p.rings ? (
        <svg viewBox="-50 -50 100 100" className="absolute -inset-[60%] size-[220%]">
          <g transform="rotate(-18)">
            <path
              d="M-46 0A46 12 0 0 1 46 0"
              fill="none"
              stroke="#d8c28a"
              strokeWidth="5"
              opacity=".8"
            />{' '}
            {/* prettier-ignore */}
          </g>
        </svg>
      ) : null}
      <span
        className="absolute inset-0 rounded-full"
        style={{
          background: `radial-gradient(circle at 32% 28%, #ffffff90, transparent 34%), radial-gradient(circle at 70% 75%, #000000a0, transparent 65%)${
            p.id === 'earth' && size > 60
              ? `, url(${learnFile('/learn/img/satellite-2048.webp')}) 52% 50% / auto 104%`
              : ROCK.has(p.id)
                ? ''
                : ', repeating-linear-gradient(172deg, #ffffff00 0 9%, #ffffff1f 9% 15%, #0000001a 15% 20%)'
          }, ${p.colour}`,
          boxShadow: `0 0 ${size / 5}px ${p.colour}70`,
        }}
      />
      {p.rings ? (
        <svg viewBox="-50 -50 100 100" className="absolute -inset-[60%] size-[220%]">
          <g transform="rotate(-18)">
            <path
              d="M-46 0A46 12 0 0 0 46 0"
              fill="none"
              stroke="#f1dfae"
              strokeWidth="5"
              opacity=".95"
            />{' '}
            {/* prettier-ignore */}
          </g>
        </svg>
      ) : null}
    </span>
  );
}

function SolarSystem({ chosen, onPick }: { chosen: string; onPick: (id: string) => void }) {
  return (
    <div
      className="relative mx-auto aspect-square w-full max-w-md"
      role="group"
      aria-label="The Sun and its planets"
    >
      <span
        aria-hidden
        className="absolute left-1/2 top-1/2 size-[9%] -translate-x-1/2 -translate-y-1/2 rounded-full"
        style={{
          background: 'radial-gradient(circle at 40% 35%, #fff7c2, #ffc83d 45%, #f97316)',
          boxShadow: '0 0 38px 12px #fbbf2488',
        }}
      />
      {LEARN_PLANETS.map((p, i) => {
        const r = 9 + i * 5.7;
        const time = 7 + Math.sqrt(p.year) * 0.75;
        return (
          <span
            key={p.id}
            className="pointer-events-none absolute rounded-full border border-white/20"
            style={{ inset: `${50 - r}%` }}
          >
            <span
              className="lh-orbit absolute inset-0"
              style={{
                animationDuration: `${time}s`,
                animationDelay: `${-(i * 0.37 + 0.2) * time}s`,
              }}
            >
              <button
                type="button"
                aria-label={p.name}
                aria-pressed={p.id === chosen}
                onClick={() => onPick(p.id)}
                className={cn(
                  'pointer-events-auto absolute left-1/2 top-0 flex size-8 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full',
                  p.id === chosen && 'ring-2 ring-white',
                )}
              >
                <Ball p={p} size={8 + Math.log2(p.size / 4000) * 3} />
              </button>
            </span>
          </span>
        );
      })}
    </div>
  );
}

const one = (n: number) => new Intl.NumberFormat('en', { maximumFractionDigits: n < 100 ? 1 : 0 }).format(n); // prettier-ignore
function PlanetCard({ p }: { p: LearnPlanet }) {
  const light = (p.far * 1e6) / 299792.458 / 60;
  const rows: [string, React.ReactNode, string?][] = [
    ['Across', <Count key="a" value={p.size} show={(n) => `${learnNumber(n)} km`} />, p.id === 'earth' ? '' : `${one(p.size / 12756)} times Earth`],
    ['From the Sun', `${one(p.far)} million km`, `Sunlight needs ${one(light)} minutes`],
    ['One year', p.year > 700 ? `${one(p.year / 365.25)} Earth years` : `${one(p.year)} Earth days`],
    ['Noon to noon', p.day > 48 ? `${one(p.day / 24)} Earth days` : `${one(p.day)} hours`],
    ['Moons', <Count key="m" value={p.moons} show={learnNumber} />, 'Known in August 2026'],
    ['Average temperature', `${p.temp} °C`],
    ['Gravity', `${one(p.gravity * 100)}% of Earth’s`, `50 kg would feel like ${one(p.gravity * 50)} kg`],
  ]; // prettier-ignore
  return (
    <div
      key={p.id}
      className="lh-hero grid gap-6 rounded-3xl p-5 md:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)] md:p-8"
      data-testid="learn-planet"
    >
      <div className="flex min-h-56 flex-col items-center justify-center overflow-hidden">
        <Ball p={p} size={p.rings ? 130 : 180} className="lh-pop" />
      </div>
      <div className="min-w-0">
        <h3 className="text-h1 text-white">{p.name}</h3>
        <p className="mt-2 text-body text-white/90">{p.text}</p>
        <dl className="mt-4 grid grid-cols-2 gap-2 lg:grid-cols-3">
          {rows.map(([k, v, note]) => (
            <div key={k} className="rounded-xl bg-white/10 p-3">
              <dt className="text-meta font-normal text-white/80">{k}</dt>
              <dd className="text-body font-semibold text-white">{v}</dd>
              {note ? <dd className="text-meta font-normal text-white/80">{note}</dd> : null}
            </div>
          ))}
        </dl>
      </div>
    </div>
  );
}

/** Real proportions: every circle at the same scale. */
function Scale({ onPick }: { onPick: (id: string) => void }) {
  return (
    <div className="lh-hero rounded-3xl p-5">
      <ul className="lh-shelf !items-end !gap-6 !pb-2" aria-label="Planets at the same scale">
        {LEARN_PLANETS.map((p) => (
          <li key={p.id} className="flex flex-col items-center gap-3">
            <button
              type="button"
              onClick={() => onPick(p.id)}
              className={cn(
                'flex flex-col items-center gap-3 text-label text-white',
                p.rings && 'px-20',
              )}
            >
              <Ball p={p} size={Math.max(5, (p.size / 142984) * 200)} />
              {p.name}
            </button>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-meta font-normal text-white/85">
        All eight at the same scale. At this scale the Sun would be about{' '}
        {learnNumber((1392700 / 142984) * 200)} pixels wide, too large for this page.
      </p>
    </div>
  );
}

const ORDER = ['probe', 'moon', 'telescope', 'station', 'galaxy', 'nebula', 'star', 'cluster', 'constellation', 'dwarf', 'comet', 'agency']; // prettier-ignore
export function SpacePage({ onBack, onSolar }: { onBack: () => void; onSolar: () => void }) {
  const [id, setId] = React.useState('earth');
  const [kind, setKind] = React.useState('');
  const [q, setQ] = React.useState('');
  const { data, error, retry } = useLoaded(loadShelf('space'));
  const word = learnNorm(q);
  const list = React.useMemo(
    () => (data ?? []).filter((t) => (!kind || t.kind === kind) && matchThing(t, word)),
    [data, kind, word],
  );
  const planet = LEARN_PLANETS.find((p) => p.id === id)!;
  const show = React.useRef<HTMLDivElement>(null);
  const pick = (x: string) => {
    setId(x);
    show.current?.scrollIntoView({ block: 'nearest' });
  };
  const missions = [...(data ?? [])]
    .filter((t) => t.kind === 'probe' && t.from)
    .sort((a, b) => a.from! - b.from!);
  return (
    <LearnPage
      category="space"
      onBack={onBack}
      art={<SolarSystem chosen={id} onPick={pick} />}
      tools={
        <div className="space-y-3">
          <Button onClick={onSolar} className="lh-fill hover:opacity-90" data-testid="open-solar">
            <Orbit aria-hidden /> Fly through space in Solar Explorer
          </Button>
          <p className="text-label font-normal text-white/85">
            Press a planet. Distances and sizes in this picture are not to scale; further down they
            are.
          </p>
        </div>
      }
    >
      <Section title="The planets">
        <div ref={show} className="scroll-mt-4">
          <Tabs
            label="Planets"
            value={id}
            onChange={setId}
            tabs={LEARN_PLANETS.map((p) => ({
              id: p.id,
              label: p.name,
              icon: <Ball p={p} size={14} />,
            }))}
          />
          <div className="mt-3">
            <PlanetCard key={id} p={planet} />
          </div>
        </div>
      </Section>
      <Section title="Side by side" text="How large the planets really are beside each other">
        <Scale onPick={pick} />
      </Section>
      {missions.length ? (
        <Section title="Journeys into space" text="Space probes by the year they were launched">
          <Shelf label="Space probes">
            {missions.map((t: LearnThing) => (
              <li key={t.q} className="w-52">
                <p className="lh-text mb-1 text-h3 tabular-nums">{t.from}</p>
                <Poster t={t} shelf="space" className="h-56" />
              </li>
            ))}
          </Shelf>
        </Section>
      ) : null}
      <Section
        title="Explore the sky"
        text="Moons, stars, galaxies and the machines that watch them"
      >
        {data ? (
          <div className="space-y-4">
            <Tabs
              label="Kinds"
              value={kind}
              onChange={setKind}
              tabs={[
                { id: '', label: 'All' },
                ...ORDER.map((k) => {
                  const Icon = KIND_ICON[k]!;
                  return { id: k, label: LEARN_KINDS.space[k]![1], icon: <Icon aria-hidden /> };
                }),
              ]}
            />
            <Input
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search space"
              aria-label="Search Space & Astronomy"
              className="h-11 max-w-xs rounded-xl"
            />
            {!kind && !word ? (
              ORDER.slice(1, 7).map((k) => (
                <Reveal key={k}>
                  <h3 className="mb-1 text-h3 text-text">{LEARN_KINDS.space[k]![1]}</h3>
                  <Shelf label={LEARN_KINDS.space[k]![1]}>
                    {data
                      .filter((t) => t.kind === k)
                      .slice(0, 16)
                      .map((t) => (
                        <li key={t.q} className="flex w-56">
                          <ThingCard t={t} shelf="space" />
                        </li>
                      ))}
                  </Shelf>
                </Reveal>
              ))
            ) : list.length ? (
              <Cards list={list} shelf="space" />
            ) : (
              <StateView state="empty" title="Nothing matches" description="Try another word." />
            )}
          </div>
        ) : error ? (
          <StateView
            state="error"
            title="This part could not be loaded"
            description="Check your connection and try again."
            action={<Button onClick={retry}>Try again</Button>}
          />
        ) : (
          <Waiting className="h-64" />
        )}
      </Section>
      <Sources ids={['planets', 'wikidata', 'commons']} />
    </LearnPage>
  );
}
