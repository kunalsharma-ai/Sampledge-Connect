'use client';
import * as React from 'react';
import {
  ArrowLeft, CalendarClock, ChevronDown, ChevronUp, CircleDot, Globe2, Hand, Info, LayoutGrid,
  Minus, Moon, Orbit, PanelLeft, PanelRight, Pause, Play, Plus, Rocket, RotateCcw, Rotate3d, Ruler,
  Scale, SlidersHorizontal, Sparkles, Sun, Telescope, Tornado, Trophy, type LucideIcon,
} from 'lucide-react'; // prettier-ignore
import { SOLAR_PLANETS, solarBody, spacePlace, SPACE_MISSIONS, SOLAR_BODIES, learnFile } from '@sampledge/contracts'; // prettier-ignore
import { webglSupport } from '@sampledge/game-boards/three';
import { cn } from '@sampledge/ui';
import { distanceBetween, SKY_FROM, SKY_TO } from '@/lib/solar-sky';
import { useKit } from '../kit';
import { useMine } from '../me';
import type { RoundAsk } from '../quiz';
import type { SkyData, SpaceEngine, SpaceOptions, SpaceView } from './engine';
import { MAPS_FROM, SOLAR_MAPS } from './maps';
import { Orrery } from './orrery';
import { BodyList, BodyPanel, PlaceList, PlacePanel, type BodyTab } from './panels';
import { Choices, Head, Para, dateText, num } from './parts';
import { ComparePanel, DiscoverPanel, DistancePanel, MissionsPanel, QuizPanel, type DistanceState } from './tools'; // prettier-ignore

/**
 * Solar System & Space Exploration (docs/solar-system.md → Screen): sections on the left, the 3D
 * picture in the middle, what it shows on the right, time and view below. On a phone the picture is
 * on top and the words are on a sheet under it. One grid, so nothing covers anything.
 */
const SECTIONS = {
  system: ['Solar System', Orbit],
  sun: ['The Sun', Sun],
  planets: ['Planets', Globe2],
  moons: ['Moons', Moon],
  small: ['Asteroids & Comets', CircleDot],
  dwarfs: ['Dwarf Planets & Beyond', LayoutGrid],
  galaxy: ['Milky Way', Tornado],
  universe: ['Explore the Universe', Telescope],
  missions: ['Space Missions', Rocket],
  distance: ['Distance Calculator', Ruler],
  compare: ['Planet Comparison', Scale],
  discover: ['Discover Space', Sparkles],
  quiz: ['Space Quizzes', Trophy],
  about: ['What is real here', Info],
} as const satisfies Record<string, readonly [string, LucideIcon]>;
type Section = keyof typeof SECTIONS;

interface Spot {
  section: Section;
  /** A world, a place or a mission that is open. */
  open: string | null;
  tab: BodyTab;
}
const KEEP = 'sc.learn.solar';
const LOOK = 'sc.learn.solar.look';
type Look = SpaceOptions & { quality: 'auto' | 'low' | 'high' };
const FIRST_LOOK: Look = {
  paths: true, names: true, constellations: false, belts: true, effects: true, real: false, quality: 'auto',
}; // prettier-ignore
const read = <T extends object>(where: () => Storage, key: string, first: T): T => {
  try {
    return { ...first, ...(JSON.parse(where().getItem(key) ?? '{}') as Partial<T>) };
  } catch {
    return first;
  }
};
const write = (where: () => Storage, key: string, v: unknown) => {
  try {
    where().setItem(key, JSON.stringify(v));
  } catch {
    // Private windows may refuse storage; then it starts fresh next time.
  }
};

const SPEEDS: [label: string, rate: number][] = [
  ['Real time', 1], ['1 hour a second', 3600], ['6 hours a second', 21_600], ['1 day a second', 86_400],
  ['10 days a second', 864_000], ['2 months a second', 5_270_400], ['1 year a second', 31_557_600],
]; // prettier-ignore
const SHOW: [keyof SpaceOptions, string][] = [
  ['paths', 'Paths'], ['names', 'Names'], ['constellations', 'Constellations'],
  ['belts', 'Belts and borders'], ['effects', 'Drifting colours and streaks'],
]; // prettier-ignore

const tool =
  'flex size-10 shrink-0 items-center justify-center rounded-xl border border-border bg-surface text-text hover:border-[#9b6dff] hover:bg-surface-raised aria-pressed:border-transparent aria-pressed:bg-[#5b3cc4] aria-pressed:text-white disabled:opacity-40 [&_svg]:size-5';

export interface SolarPageProps {
  onBack: () => void;
  onRound: (a: RoundAsk) => void;
  /** 3D may be used (the console's and the organisation's switch). */
  deep: boolean;
  quiz: boolean;
  /** A world, place or mission to open at once. */
  start?: string;
}
const kindOf = (id: string): Section => {
  const b = solarBody(id);
  if (b)
    return b.kind === 'star' ? 'sun' : b.kind === 'planet' ? 'planets' : b.kind === 'moon' ? 'moons' : b.kind === 'dwarf' ? 'dwarfs' : 'small'; // prettier-ignore
  const p = spacePlace(id);
  if (p) return ({ sun: 'sun', small: 'small', region: 'dwarfs', galaxy: 'galaxy', object: 'universe', idea: 'universe' } as const)[p.at]; // prettier-ignore
  return 'missions';
};
/** How far out one must stand to see a part of the solar system, in AU. */
const REACH: Record<string, number> = {
  'asteroid-belt': 3.6, 'kuiper-belt': 50, 'planet-or-dwarf': 50, heliopause: 130, 'oort-cloud': 90_000,
}; // prettier-ignore
/** Where a saved or shared id leads: a world, a place, `mission:…` or `fact:…`. */
const spotOf = (id: string): Spot => {
  const [what, x = '', nth] = id.split(':');
  if (what === 'fact') return nth ? { ...spotOf(x), tab: 'facts' } : { section: 'discover', open: null, tab: 'overview' }; // prettier-ignore
  const open = what === 'mission' ? x : id;
  return { section: kindOf(open), open, tab: 'overview' };
};

export default function SolarPage({ onBack, onRound, deep, quiz, start }: SolarPageProps) {
  const { motion } = useKit();
  const { visit } = useMine();
  const [spot, setSpot] = React.useState<Spot>(() => {
    if (start) return spotOf(start);
    const k = read<Spot>(() => sessionStorage, KEEP, { section: 'system', open: null, tab: 'overview' }); // prettier-ignore
    return k.section in SECTIONS ? k : { section: 'system', open: null, tab: 'overview' };
  });
  const [look, setLook] = React.useState<Look>(() => read(() => localStorage, LOOK, FIRST_LOOK));
  const [distance, setDistance] = React.useState<DistanceState>({ a: 'earth', b: 'mars', mode: 'now', at: Date.now() }); // prettier-ignore
  const [pair, setPair] = React.useState<string[]>(['earth', 'mars']);
  const [close, setClose] = React.useState(false);
  const [bare, setBare] = React.useState(false);
  const [ms, setMs] = React.useState(() => Date.now());
  const [playing, setPlaying] = React.useState(motion !== 'off');
  const [speed, setSpeed] = React.useState(3);
  const [hand, setHand] = React.useState<'turn' | 'move'>('turn');
  const [menu, setMenu] = React.useState(false);
  const [nav, setNav] = React.useState(true);
  const [side, setSide] = React.useState(true);
  const [sheet, setSheet] = React.useState<'low' | 'half' | 'full'>('half');
  const [loading, setLoading] = React.useState<[number, number]>([0, 1]);
  const [works, setWorks] = React.useState<'wait' | 'yes' | 'no'>('wait');
  const [again, setAgain] = React.useState(0);
  const host = React.useRef<HTMLDivElement>(null);
  const engine = React.useRef<SpaceEngine | null>(null);
  const panel = React.useRef<HTMLDivElement>(null);
  const { section, open } = spot;

  React.useEffect(() => write(() => sessionStorage, KEEP, spot), [spot]);
  React.useEffect(() => write(() => localStorage, LOOK, look), [look]);
  React.useEffect(() => {
    if (panel.current) panel.current.scrollTop = 0;
  }, [section, open]);

  const go = (section: Section, open: string | null = null, tab: BodyTab = 'overview') => {
    setClose(false);
    setBare(false);
    setMenu(false);
    if (sheet === 'low') setSheet('half');
    setSpot({ section, open, tab });
  };
  const openAny = (id: string) => {
    const s = spotOf(id);
    go(s.section, s.open, s.tab);
  };
  const act = React.useRef({ openAny, go, spot });
  act.current = { openAny, go, spot };

  // ─── the engine ───────────────────────────────────────────────────────────
  const first = React.useRef({ look, ms, speed, playing });
  first.current = { look, ms, speed, playing };
  const { quality } = look;
  React.useEffect(() => {
    const el = host.current;
    if (!el || !deep || webglSupport() !== 'ok') return setWorks('no');
    let live = true;
    let sky: SkyData | null = null;
    setWorks('wait');
    void fetch(learnFile('/learn/solar/sky.json'), { cache: 'force-cache' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: SkyData | null) => (sky = d))
      .catch(() => undefined); // The planets are worth seeing without the stars too.
    import('./engine').then(
      ({ createSpace }) => {
        if (!live) return;
        try {
          const f = first.current;
          const e = createSpace({
            host: el,
            options: f.look,
            quality,
            still: motion === 'off',
            sky: () => sky,
            onPick: (id) => act.current.openAny(id),
            onView: (v: SpaceView) => act.current.go(v === 'galaxy' ? 'galaxy' : 'system'),
            onTime: (t, on) => {
              setMs(t);
              setPlaying(on);
            },
            onLoading: (d, a) => live && setLoading([d, a]),
            onLost: () => live && setWorks('no'),
          });
          engine.current = e;
          e.time(f.ms);
          e.speed(SPEEDS[f.speed]![1]);
          e.play(f.playing);
          setWorks('yes');
        } catch {
          setWorks('no');
        }
      },
      () => live && setWorks('no'),
    );
    return () => {
      live = false;
      engine.current?.dispose();
      engine.current = null;
    };
  }, [deep, motion, quality, again]);

  // What the picture shows follows what is open.
  const lineup = section === 'compare' ? pair.join() : '';
  React.useEffect(() => {
    const e = engine.current;
    if (!e || works !== 'yes') return;
    const place = open ? spacePlace(open) : undefined;
    if (lineup) return e.compare(lineup.split(','));
    if (section === 'galaxy') return e.view(place?.model && place.model !== 'galaxy' ? 'model' : 'galaxy', place?.model); // prettier-ignore
    if (section === 'universe')
      return !place || place.model === 'universe' ? e.view('universe') : e.view('model', place.model ?? place.id); // prettier-ignore
    if (place?.at === 'small' && place.model !== 'system') return e.view('model', place.model ?? place.id); // prettier-ignore
    if (section === 'missions' && open) {
      const home = SOLAR_BODIES.find((b) => b.missions?.includes(open));
      return e.focus(home?.id ?? null);
    }
    const out = open ? REACH[open] : undefined;
    if (out) return e.reach(out);
    e.focus(open && solarBody(open) ? open : section === 'sun' ? 'sun' : null);
  }, [section, open, lineup, works]);
  React.useEffect(() => {
    if (works === 'yes' && open && solarBody(open)) engine.current?.focus(open, close ? 0.56 : 1);
    // Only when "Explore more" is pressed; opening is handled above.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [close]);
  React.useEffect(() => {
    if (open === 'venus' || open === 'titan') engine.current?.ground(open, bare);
    return () => {
      if (open === 'venus' || open === 'titan') engine.current?.ground(open, false);
    };
  }, [bare, open, works]);
  React.useEffect(() => {
    const { quality: _q, ...options } = look;
    engine.current?.set(options);
  }, [look]);
  const before = React.useRef<{ ms: number; playing: boolean } | null>(null);
  const moment = section === 'distance' ? (distance.mode === 'date' ? distance.at : 0) : null;
  React.useEffect(() => {
    const e = engine.current;
    if (!e || works !== 'yes') return;
    if (moment === null || distance.a === distance.b) {
      e.link(null);
      if (before.current) {
        e.time(before.current.ms);
        e.play(before.current.playing);
      }
      before.current = null;
      return;
    }
    const t = moment || Date.now();
    // The clock rests while a moment is measured, and goes on afterwards.
    before.current ??= { ms: first.current.ms, playing: first.current.playing };
    e.play(false);
    e.time(t);
    e.link({ a: distance.a, b: distance.b, text: `${num(distanceBetween(distance.a, distance.b, t).km / 1e6)} million km` }); // prettier-ignore
  }, [moment, distance.a, distance.b, works]);
  React.useEffect(() => {
    const b = open ? solarBody(open) : undefined;
    const p = open ? spacePlace(open) : undefined;
    const m = section === 'missions' ? SPACE_MISSIONS.find((x) => x.id === open) : undefined;
    const name = b?.name ?? p?.name ?? m?.name;
    if (open && name) visit({ kind: 'space', id: m ? `mission:${m.id}` : open, name, shelf: 'solar' }); // prettier-ignore
    // Once per thing that is opened.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // Without the engine the clock runs here, slower on the eye and light on the device.
  const flat = works === 'no';
  React.useEffect(() => {
    if (!flat || !playing || motion === 'off') return;
    const t = setInterval(() => setMs((x) => Math.min(SKY_TO, x + SPEEDS[speed]![1] * 250)), 250);
    return () => clearInterval(t);
  }, [flat, playing, speed, motion]);

  const time = (t: number) => {
    const x = Math.max(SKY_FROM, Math.min(SKY_TO, t));
    setMs(x);
    engine.current?.time(x);
  };
  const play = (on: boolean) => {
    setPlaying(on);
    engine.current?.play(on);
  };
  const rate = (i: number) => {
    const n = Math.max(0, Math.min(SPEEDS.length - 1, i));
    setSpeed(n);
    engine.current?.speed(SPEEDS[n]![1]);
  };
  const keys = (e: React.KeyboardEvent) => {
    const x = engine.current;
    if (!x || e.target !== e.currentTarget) return;
    const step = 0.12;
    const by: Record<string, () => void> = {
      ArrowLeft: () => (e.shiftKey ? x.pan(40, 0) : x.turn(-step, 0)),
      ArrowRight: () => (e.shiftKey ? x.pan(-40, 0) : x.turn(step, 0)),
      ArrowUp: () => (e.shiftKey ? x.pan(0, 40) : x.turn(0, step)),
      ArrowDown: () => (e.shiftKey ? x.pan(0, -40) : x.turn(0, -step)),
      '+': () => x.zoom(1.25),
      '=': () => x.zoom(1.25),
      '-': () => x.zoom(0.8),
      '0': () => x.reset(),
      ' ': () => play(!playing),
    };
    if (!by[e.key]) return;
    e.preventDefault();
    by[e.key]!();
  };

  const shown = (Object.keys(SECTIONS) as Section[]).filter((s) => s !== 'quiz' || quiz);
  const body = open ? solarBody(open) : section === 'sun' ? solarBody('sun') : undefined;
  const place = open ? spacePlace(open) : undefined;
  const [title] = SECTIONS[section];
  const outside = section === 'galaxy' || section === 'universe' || (place?.at === 'small' && place.model !== 'system'); // prettier-ignore
  const scale = section === 'compare' ? 'Sizes at one common scale' : section === 'galaxy' ? 'Model of our galaxy' : section === 'universe' ? (!place || place.model === 'universe' ? 'Each step is ten times farther' : 'Model, not a photo') : outside ? 'Model, not to scale' : look.real ? 'True to scale' : 'Overview: not to scale'; // prettier-ignore

  const words = () => {
    if (section === 'about') return <About light={flat} />;
    if (section === 'distance') return <DistancePanel value={distance} onChange={setDistance} />;
    if (section === 'compare') return <ComparePanel ids={pair} onChange={setPair} onBody={openAny} />; // prettier-ignore
    if (section === 'discover') return <DiscoverPanel onOpen={openAny} />;
    if (section === 'quiz' && quiz) return <QuizPanel onRound={onRound} />;
    if (section === 'missions')
      return <MissionsPanel open={open} onOpen={(id) => go('missions', id)} onBody={openAny} />;
    if (place) return <PlacePanel p={place} onBack={() => go(section)} backTo={title} />;
    if (body)
      return (
        <BodyPanel
          b={body}
          tab={spot.tab}
          onTab={(tab) => setSpot((s) => ({ ...s, tab }))}
          ms={Math.floor(ms / 6e4) * 6e4}
          close={close}
          onClose={() => setClose((c) => !c)}
          bare={bare}
          onBare={() => setBare((c) => !c)}
          onBack={() => go('system')}
          onBody={openAny}
          onPlace={openAny}
          onMission={openAny}
          onCompare={(ids) => {
            setPair(ids);
            go('compare');
          }}
        />
      );
    if (section === 'galaxy' || section === 'universe')
      return <PlaceList at={section} onPlace={openAny} />;
    return (
      <BodyList
        kind={section === 'planets' || section === 'moons' || section === 'small' || section === 'dwarfs' ? section : 'system'} // prettier-ignore
        onBody={openAny}
        onPlace={openAny}
      />
    );
  };

  const busy = works === 'wait' || loading[0] < loading[1];
  const inSpace = !outside && section !== 'compare';
  return (
    <div
      className="sol lh min-h-0 flex-1"
      data-testid="learn-solar"
      style={{ '--sol-sheet': sheet === 'low' ? '3.25rem' : sheet === 'full' ? '78%' : '46%', '--sol-nav': nav ? '13.5rem' : '4rem', '--sol-side': side ? 'clamp(19rem, 32cqw, 26rem)' : '0rem' } as React.CSSProperties} // prettier-ignore
    >
      <div className="sol-grid">
        <nav aria-label="Space sections" className="sol-nav sol-glass sol-scroll flex-col gap-1 border-r p-2">
          <button type="button" onClick={onBack} className="flex h-11 items-center gap-3 rounded-xl px-3 text-label text-text hover:bg-white/10">
            <ArrowLeft aria-hidden className="size-5 shrink-0" /> <span className={nav ? '' : 'sr-only'}>Learning Hub</span>
          </button>
          <span aria-hidden className="mx-2 mb-1 h-px shrink-0 bg-border" />
          {shown.map((id) => {
            const [label, Icon] = SECTIONS[id];
            return (
              <button key={id} type="button" title={nav ? undefined : label} aria-current={section === id ? 'page' : undefined} onClick={() => go(id)} className={cn('flex min-h-11 shrink-0 items-center gap-3 rounded-xl px-3 text-left text-label', section === id ? 'bg-gradient-to-r from-[#5b3cc4] to-[#3a2391] text-white' : 'text-text-muted hover:bg-white/10 hover:text-text')}>
                <Icon aria-hidden className="size-5 shrink-0" /> <span className={nav ? 'min-w-0' : 'sr-only'}>{label}</span>
              </button>
            );
          })}
        </nav>

        <header className="sol-bar sol-glass min-w-0 border-b">
          <div className="flex items-center gap-2 px-2 py-1.5 md:px-3">
            <button type="button" aria-label="Back to the Learning Hub" onClick={onBack} className={cn(tool, 'sol-narrow')}><ArrowLeft aria-hidden /></button>
            <button type="button" aria-label={nav ? 'Make the menu small' : 'Show the menu'} aria-expanded={nav} onClick={() => setNav((n) => !n)} className={cn(tool, 'sol-wide !flex max-[899px]:!hidden')}><PanelLeft aria-hidden /></button>
            <div className="min-w-0 flex-1">
              <h1 className="truncate text-h3 text-text">{body?.name ?? place?.name ?? title}</h1>
              <p className="truncate text-meta font-normal text-[#ffc857]" data-testid="solar-scale">{scale}</p>
            </div>
            {inSpace && !flat ? (
              <div role="radiogroup" aria-label="Scale" className="flex shrink-0 rounded-xl border border-border bg-surface p-0.5">
                {([[false, 'Overview', 'Educational overview: distances are squeezed and worlds enlarged'], [true, 'True scale', 'Realistic perspective: every size and distance at one scale']] as const).map(([v, label, hint]) => (
                  <button key={label} type="button" role="radio" aria-checked={look.real === v} title={hint} onClick={() => setLook((l) => ({ ...l, real: v }))} className={cn('h-9 rounded-[10px] px-2.5 text-label', look.real === v ? 'bg-[#5b3cc4] text-white' : 'text-text-muted hover:text-text')}>{label}</button>
                ))}
              </div>
            ) : null}
            <button type="button" aria-label={side ? 'Hide the information' : 'Show the information'} aria-expanded={side} onClick={() => setSide((n) => !n)} className={cn(tool, 'sol-wide !flex max-[899px]:!hidden')}><PanelRight aria-hidden /></button>
          </div>
          <div className="sol-narrow border-t border-border">
            <nav aria-label="Space sections" className="lh-shelf !mx-0 !gap-1.5 !px-2 !py-1.5">
              {shown.map((id) => {
                const [label, Icon] = SECTIONS[id];
                return (
                  <button key={id} type="button" aria-current={section === id ? 'page' : undefined} onClick={(e) => { go(id); e.currentTarget.scrollIntoView({ block: 'nearest', inline: 'center' }); }} className={cn('flex h-10 items-center gap-2 whitespace-nowrap rounded-full px-3.5 text-label', section === id ? 'bg-[#5b3cc4] text-white' : 'border border-border bg-surface text-text-muted')}>
                    <Icon aria-hidden className="size-4" /> {label}
                  </button>
                );
              })}
            </nav>
          </div>
        </header>

        <div className="sol-stage relative min-h-0 min-w-0 overflow-hidden">
          {flat ? (
            <div className="flex h-full flex-col">
              <div className="min-h-0 flex-1"><Orrery ms={ms} chosen={body?.id ?? null} lineup={section === 'compare' ? pair : null} onPick={openAny} /></div>
              <p role="status" className="px-3 pb-2 text-center text-meta font-normal text-text-muted">
                {deep ? 'This device can’t show 3D right now, so you see a flat map. Everything else works. ' : 'The 3D picture is switched off here, so you see a flat map. '}
                {deep ? <button type="button" className="underline" onClick={() => setAgain((n) => n + 1)}>Try 3D again</button> : null}
              </p>
            </div>
          ) : null}
          <div
            ref={host}
            hidden={flat}
            tabIndex={0}
            role="application"
            aria-label={`3D picture: ${body?.name ?? place?.name ?? title}. Arrow keys turn, Shift and arrow keys move, plus and minus zoom, 0 resets, the space bar stops the clock.`}
            onKeyDown={keys}
            className="absolute inset-0 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#42b9ff]"
          />
          {busy && !flat ? (
            <div role="progressbar" aria-label="Loading the picture" aria-valuenow={loading[0]} aria-valuemax={loading[1]} className="pointer-events-none absolute inset-x-0 top-0 h-1 bg-white/10">
              <span className="block h-full bg-gradient-to-r from-[#9b6dff] to-[#48e0d0] transition-[width]" style={{ width: `${works === 'wait' ? 6 : (loading[0] / loading[1]) * 100}%` }} />
            </div>
          ) : null}
        </div>

        <div className="sol-tools sol-glass relative flex min-w-0 flex-wrap items-center gap-1.5 border-t px-2 py-2 md:px-3" role="group" aria-label="Time and view">
          {inSpace ? (
            <>
              <button type="button" className={tool} aria-label={playing ? 'Stop the clock' : 'Start the clock'} onClick={() => play(!playing)} data-testid="solar-play">{playing ? <Pause aria-hidden /> : <Play aria-hidden />}</button>
              <button type="button" className={cn(tool, 'sol-wide')} aria-label="Slower" disabled={speed === 0} onClick={() => rate(speed - 1)}><Minus aria-hidden className="m-auto" /></button>
              <button type="button" title="Back to today" onClick={() => time(Date.now())} className="min-h-10 min-w-24 flex-1 rounded-xl px-1 text-center hover:bg-white/10 sm:w-36 sm:flex-none">
                <span className="block truncate text-label tabular-nums text-text" data-testid="solar-date">{new Date(ms).toLocaleDateString('en', { day: 'numeric', month: 'short', year: 'numeric' })}</span>
                <span className="block truncate text-meta font-normal text-text-muted">{SPEEDS[speed]![0]}</span>
                <span className="sr-only">Back to today</span>
              </button>
              <button type="button" className={cn(tool, 'sol-wide')} aria-label="Faster" disabled={speed === SPEEDS.length - 1} onClick={() => rate(speed + 1)}><Plus aria-hidden className="m-auto" /></button>
              <input type="range" aria-label="Year in the picture" aria-valuetext={dateText(new Date(ms).toISOString())} min={SKY_FROM} max={SKY_TO} step={864e5} value={ms} onChange={(e) => time(Number(e.target.value))} className="sol-range sol-wide min-w-20 flex-1" />
              <button type="button" className={cn(tool, 'sol-wide')} aria-label="Back to today" title="Back to today" onClick={() => time(Date.now())}><CalendarClock aria-hidden className="m-auto" /></button>
            </>
          ) : (
            <p className="min-w-0 flex-1 text-label font-normal text-text-muted">{section === 'galaxy' ? 'Zoom in to come home to the Solar System.' : 'Drag to turn, pinch or scroll to zoom.'}</p>
          )}
          {flat ? null : (
            <span className="ml-auto flex items-center gap-1.5">
              {section === 'compare' ? null : (
                <>
                  <button type="button" className={cn(tool, 'sol-wide')} aria-pressed={hand === 'move'} aria-label={hand === 'move' ? 'Dragging moves the picture. Press to turn it instead' : 'Dragging turns the picture. Press to move it instead'} title={hand === 'move' ? 'Drag moves' : 'Drag turns'} onClick={() => { const h = hand === 'move' ? 'turn' : 'move'; setHand(h); engine.current?.hand(h); }}>{hand === 'move' ? <Hand aria-hidden className="m-auto" /> : <Rotate3d aria-hidden className="m-auto" />}</button>
                  <button type="button" className={tool} aria-label="Zoom out" onClick={() => engine.current?.zoom(0.72)}><Minus aria-hidden /></button>
                  <button type="button" className={tool} aria-label="Zoom in" onClick={() => engine.current?.zoom(1.38)}><Plus aria-hidden /></button>
                  <button type="button" className={tool} aria-label="Reset the view" title="Reset the view" onClick={() => engine.current?.reset()}><RotateCcw aria-hidden /></button>
                </>
              )}
              <button type="button" className={tool} aria-label="View options" aria-expanded={menu} aria-pressed={menu} onClick={() => setMenu((m) => !m)} data-testid="solar-options"><SlidersHorizontal aria-hidden /></button>
            </span>
          )}
          {menu ? (
            <div className="w-full space-y-3 border-t border-border pt-3" role="group" aria-label="View options">
              <div className="flex flex-wrap gap-1.5">
                {SHOW.map(([k, label]) => (
                  <button key={k} type="button" role="checkbox" aria-checked={look[k]} onClick={() => setLook((l) => ({ ...l, [k]: !l[k] }))} className={cn('min-h-9 rounded-full border px-3 text-label', look[k] ? 'border-transparent bg-[#17708a] text-white' : 'border-border bg-surface text-text-muted')}>{label}</button>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-label text-text-muted">Picture quality</span>
                <Choices label="Picture quality" value={look.quality} onChange={(quality) => setLook((l) => ({ ...l, quality }))} options={[['auto', 'Automatic'], ['low', 'Simple'], ['high', 'Best']]} />
              </div>
              {inSpace ? (
                <div className="sol-narrow flex flex-wrap items-center gap-2">
                  <span className="text-label text-text-muted">Speed</span>
                  <button type="button" className={tool} aria-label="Slower" disabled={speed === 0} onClick={() => rate(speed - 1)}><Minus aria-hidden /></button>
                  <button type="button" className={tool} aria-label="Faster" disabled={speed === SPEEDS.length - 1} onClick={() => rate(speed + 1)}><Plus aria-hidden /></button>
                  <button type="button" className={cn(tool, 'w-auto gap-2 px-3 text-label')} aria-pressed={hand === 'move'} onClick={() => { const h = hand === 'move' ? 'turn' : 'move'; setHand(h); engine.current?.hand(h); }}><Hand aria-hidden /> Drag to move</button>
                </div>
              ) : null}
            </div>
          ) : null}
        </div>

        <aside aria-label="Information" className={cn('sol-panel sol-glass flex min-h-0 min-w-0 flex-col border-t', !side && 'sol-shut')}>
          <div className="sol-narrow flex h-13 shrink-0 items-center gap-2 border-b border-border px-3">
            <p className="min-w-0 flex-1 truncate text-label text-text">{body?.name ?? place?.name ?? title}</p>
            <button type="button" className={tool} aria-label="Smaller panel" disabled={sheet === 'low'} onClick={() => setSheet((s) => (s === 'full' ? 'half' : 'low'))}><ChevronDown aria-hidden /></button>
            <button type="button" className={tool} aria-label="Larger panel" disabled={sheet === 'full'} onClick={() => setSheet((s) => (s === 'low' ? 'half' : 'full'))}><ChevronUp aria-hidden /></button>
          </div>
          <div ref={panel} className="sol-scroll min-h-0 flex-1 p-3 md:p-4" data-testid="solar-panel">
            {words()}
          </div>
        </aside>
      </div>
    </div>
  );
} // prettier-ignore

/** The honest page: what is measured, what is a model and what is decoration. */
function About({ light }: { light: boolean }) {
  return (
    <div className="space-y-3" data-testid="solar-about">
      <Head>Real</Head>
      <ul className="sol-card list-disc space-y-1.5 py-3 pl-8 pr-4 text-body text-[#dbe2fb]">
        <li>Where the planets, the Moon and Jupiter’s four large moons stand on the date shown.</li>
        <li>The tilt and turning of the planets, and which side is lit by the Sun.</li>
        <li>The stars and constellations in the sky behind them.</li>
        <li>The maps on the balls, unless a world’s page says that it is drawn.</li>
      </ul>
      <Head>Approximate</Head>
      <ul className="sol-card list-disc space-y-1.5 py-3 pl-8 pr-4 text-body text-[#dbe2fb]">
        <li>Small worlds and comets follow one fixed path each.</li>
        <li>Other moons go round at the right speed, but where they stand today is an illustration.</li>
        <li>In the overview, distances are squeezed and worlds enlarged. Choose True scale to see how empty space really is.</li>
        <li>When the clock runs fast, worlds turn slower than they should, or they would only flicker.</li>
      </ul>
      <Head>Drawn</Head>
      <ul className="sol-card list-disc space-y-1.5 py-3 pl-8 pr-4 text-body text-[#dbe2fb]">
        <li>Clouds on Earth, Venus and Titan, dust storms, sunspots and flares. They are not today’s weather.</li>
        <li>The dots of the belts. Real asteroids are much smaller and farther apart.</li>
        <li>Streaks and coloured mist between the stars.</li>
        <li>The Milky Way from outside, black holes and the other models.</li>
      </ul>
      <Para>Nothing here is a live measurement. Positions are calculated on your device, and every fact shows its source and the day it was checked.</Para>
      <Head>Maps and pictures</Head>
      <ul className="space-y-1.5 text-label font-normal text-text-muted">
        {Object.entries(SOLAR_MAPS).map(([id, m]) => (
          <li key={id}><strong className="text-text">{solarBody(id)?.name ?? { 'venus-surface': 'Venus, ground', 'earth-night': 'Earth at night', 'saturn-rings': 'Saturn’s rings' }[id]}</strong>: <a href={m.url} target="_blank" rel="noreferrer" className="underline underline-offset-2">{m.by}</a>, {m.free}</li>
        ))}
        <li>Prepared maps: {MAPS_FROM.join(' and ')}. Stars and constellations: d3-celestial by Olaf Frohn, BSD 3-Clause.</li>
      </ul>
      {light ? <Para>You see the flat map because 3D is not available here.</Para> : null}
      <p className="text-meta text-text-subtle">{SOLAR_PLANETS.length} planets, 1900 to 2100.</p>
    </div>
  );
} // prettier-ignore
