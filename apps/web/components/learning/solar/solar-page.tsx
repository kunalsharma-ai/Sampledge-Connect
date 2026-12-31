'use client';
import * as React from 'react';
import {
  ArrowLeft, ChevronDown, ChevronUp, CircleDot, Eclipse, Globe2, Hand, Info, LayoutGrid, Menu, Minus, Moon,
  Orbit, PanelRight, Pause, Play, Plus, Rocket, RotateCcw, Rotate3d, Ruler, Scale,
  SlidersHorizontal, Sparkles, Sun, Telescope, Tornado, Trophy, X, type LucideIcon,
} from 'lucide-react'; // prettier-ignore
import { SOLAR_PLANETS, solarBody, solarMoons, spacePlace, spaceMissions, SPACE_MISSIONS, SOLAR_BODIES, learnFile } from '@sampledge/contracts'; // prettier-ignore
import { webglSupport } from '@sampledge/game-boards/three';
import { cn } from '@sampledge/ui';
import { eclipseOf } from '@/lib/eclipses';
import { distanceBetween, SKY_FROM, SKY_TO } from '@/lib/solar-sky';
import {
  HideTool,
  HudCard,
  Immersive,
  ShowTools,
  Tool,
  ViewTools,
  useInset,
  useTour,
  type HudFact,
} from '../immersive';
import { useKit } from '../kit';
import { useMine } from '../me';
import type { RoundAsk } from '../quiz';
import { EclipseBar, EclipseFace, EclipsePanel, EYES, comingEclipses, eclipseDay, eclipseHour, eclipseName, eclipsePlace, eclipseWords, share } from './eclipses'; // prettier-ignore
import type { SkyData, SpaceEngine, SpaceOptions, SpaceView } from './engine';
import { MAPS_FROM, SOLAR_MAPS } from './maps';
import { Orrery } from './orrery';
import { BodyList, BodyPanel, PlaceList, PlacePanel, type BodyTab } from './panels';
import { Choices, Globe, Head, Para, dateText, num, sourceOf, spinText } from './parts';
import { SPACE_SKIES } from './skies';
import { ComparePanel, DiscoverPanel, DistancePanel, MissionsPanel, QuizPanel, type DistanceState } from './tools'; // prettier-ignore

/**
 * Solar Explorer (docs/solar-system.md → Screen): the 3D picture fills the screen. Sections, words,
 * time and view float on it (../immersive.css) and all of them fold away.
 */
const SECTIONS = {
  system: ['Solar System', Orbit],
  sun: ['The Sun', Sun],
  planets: ['Planets', Globe2],
  moons: ['Moons', Moon],
  small: ['Asteroids & Comets', CircleDot],
  dwarfs: ['Dwarf Planets & Beyond', LayoutGrid],
  eclipses: ['Eclipses', Eclipse],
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
/** These say most in words and tables, so choosing them opens the panel. */
const IN_WORDS: Section[] = ['planets', 'moons', 'small', 'dwarfs', 'missions', 'distance', 'compare', 'discover', 'quiz', 'about']; // prettier-ignore
/** The stops of the guided tour, from the Sun outwards. */
const STOPS = ['sun', ...SOLAR_PLANETS.map((p) => p.id), 'pluto'];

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
  paths: true, names: true, constellations: false, belts: true, effects: true, real: false, sky: 'violet',
  quality: 'auto',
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
  if (what === 'section' && x in SECTIONS) return { section: x as Section, open: null, tab: 'overview' }; // prettier-ignore
  if (what === 'fact') return nth ? { ...spotOf(x), tab: 'facts' } : { section: 'discover', open: null, tab: 'overview' }; // prettier-ignore
  if (what === 'solar' || what === 'lunar')
    return { section: 'eclipses', open: id, tab: 'overview' };
  const open = what === 'mission' ? x : id;
  return { section: kindOf(open), open, tab: 'overview' };
};

export default function SolarPage({ onBack, onRound, deep, quiz, start }: SolarPageProps) {
  const { motion, policy } = useKit();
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
  /** The one list or box of choices that is open, and the panel with the words. */
  const [pop, setPop] = React.useState<'sections' | 'view' | null>(null);
  const [side, setSide] = React.useState(() => IN_WORDS.includes(spot.section) && !spot.open);
  const [tall, setTall] = React.useState(false);
  const [clear, setClear] = React.useState(false);
  const [shut, setShut] = React.useState(false);
  const [loading, setLoading] = React.useState<[number, number]>([0, 1]);
  const [works, setWorks] = React.useState<'wait' | 'yes' | 'no'>('wait');
  const [again, setAgain] = React.useState(0);
  const host = React.useRef<HTMLDivElement>(null);
  const engine = React.useRef<SpaceEngine | null>(null);
  const panel = React.useRef<HTMLDivElement>(null);
  const root = React.useRef<HTMLDivElement>(null);
  const free = React.useRef<HTMLDivElement>(null);
  const inset = useInset(root, free, clear);
  const { section, open } = spot;

  React.useEffect(() => write(() => sessionStorage, KEEP, spot), [spot]);
  React.useEffect(() => write(() => localStorage, LOOK, look), [look]);
  React.useEffect(() => {
    if (panel.current) panel.current.scrollTop = 0;
  }, [section, open]);

  const go = (section: Section, open: string | null = null, tab: BodyTab = 'overview') => {
    setClose(false);
    setBare(false);
    setPop(null);
    setShut(false);
    if (!open && IN_WORDS.includes(section)) setSide(true);
    setSpot({ section, open, tab });
  };
  const tour = useTour(STOPS.length, (i) => {
    setSide(false);
    setClear(false);
    openAny(STOPS[i]!);
  });
  const openAny = (id: string) => {
    const s = spotOf(id);
    go(s.section, s.open, s.tab);
  };
  /** Chosen by hand: the tour is over. */
  const pick = (id: string) => {
    tour.stop();
    openAny(id);
  };
  const act = React.useRef({ pick, go, spot });
  act.current = { pick, go, spot };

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
            onPick: (id) => act.current.pick(id),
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

  React.useEffect(() => {
    if (works === 'yes') engine.current?.inset(inset);
  }, [inset, works]);

  const coming = React.useMemo(() => (section === 'eclipses' ? comingEclipses() : []), [section]);
  const eclipse = React.useMemo(() => (section === 'eclipses' ? ((open && eclipseOf(open)) || coming[0]) : undefined), [section, open, coming]); // prettier-ignore
  const eclipseId = eclipse?.id;

  // What the picture shows follows what is open.
  const lineup = section === 'compare' ? pair.join() : '';
  React.useEffect(() => {
    const e = engine.current;
    if (!e || works !== 'yes') return;
    const place = open ? spacePlace(open) : undefined;
    if (lineup) return e.compare(lineup.split(','));
    if (eclipseId) return e.view('eclipse', eclipseId);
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
  }, [section, open, lineup, eclipseId, works]);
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
      h: () => setClear((c) => !c),
    };
    if (!by[e.key]) return;
    e.preventDefault();
    by[e.key]!();
  };

  const shown = (Object.keys(SECTIONS) as Section[]).filter((s) => s !== 'quiz' || quiz);
  const body = open ? solarBody(open) : section === 'sun' ? solarBody('sun') : undefined;
  const place = open ? spacePlace(open) : undefined;
  const [title] = SECTIONS[section];
  const outside = section === 'eclipses' || section === 'galaxy' || section === 'universe' || (place?.at === 'small' && place.model !== 'system'); // prettier-ignore
  const scale = section === 'eclipses' ? 'Real shadows, Moon drawn nearer' : section === 'compare' ? 'Sizes at one common scale' : section === 'galaxy' ? 'Model of our galaxy' : section === 'universe' ? (!place || place.model === 'universe' ? 'Each step is ten times farther' : 'Model, not a photo') : outside ? 'Model, not to scale' : look.real ? 'True to scale' : 'Overview: not to scale'; // prettier-ignore

  const words = () => {
    if (section === 'about') return <About light={flat} />;
    if (section === 'distance') return <DistancePanel value={distance} onChange={setDistance} />;
    if (section === 'compare') return <ComparePanel ids={pair} onChange={setPair} onBody={openAny} />; // prettier-ignore
    if (eclipse) return <EclipsePanel list={coming} chosen={eclipse} onOpen={(id) => { tour.stop(); go('eclipses', id); }} />; // prettier-ignore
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

  /** What the small card says; the panel has all of it. */
  const card = (): { id: string; title: string; text: string; colour: string; art?: React.ReactNode; stats?: [string, string][]; facts: HudFact[] } | null => {
    if (body) {
      const moons = solarMoons(policy, body.id);
      const stats: [string, string | false | null | undefined][] = [
        ['Diameter', `${num(body.across ?? body.radius * 2, 0)} km`],
        ['From the Sun', body.far !== undefined && `${num(body.far)} million km`],
        ['One day', body.day !== undefined && spinText(body.day)],
        ['Moons', body.kind === 'planet' && moons && num(moons.n)],
        ['Goes round', body.parent && solarBody(body.parent)!.name],
        ['Temperature', body.temp !== undefined && `${num(body.temp, 0)} °C`],
      ];
      return {
        id: body.id, title: body.name, text: body.type, colour: body.colour,
        art: <Globe id={body.id} size={body.id === 'saturn' ? 26 : 46} turn={motion !== 'off'} />,
        stats: stats.filter((x): x is [string, string] => !!x[1]).slice(0, 3),
        facts: [{ text: body.text, source: sourceOf(body.src).name }, ...body.facts.map((f) => ({ text: f.text, source: sourceOf(f.src).name }))],
      };
    }
    if (place) return { id: place.id, title: place.name, text: place.text, colour: place.colour, facts: [{ text: place.more, source: sourceOf(place.src).name }] };
    const mission = section === 'missions' ? spaceMissions(policy).find((m) => m.id === open) : undefined;
    if (mission) return { id: mission.id, title: mission.name, text: `${mission.agency} · ${mission.launch.slice(0, 4)}. ${mission.now}`, colour: mission.colour, facts: [] };
    if (eclipse)
      return {
        id: eclipse.id, title: eclipseName(eclipse), text: eclipseDay(eclipse), colour: eclipse.kind === 'solar' ? '#ffb347' : '#ff7a4a',
        art: <EclipseFace e={eclipse} ms={eclipse.peak} size={46} />,
        stats: [
          ['Your time', eclipseHour(eclipse.peak)],
          [eclipse.kind === 'solar' ? 'Sun covered' : 'In full shadow', share(eclipse.covered)],
          ...(eclipse.at ? [['Greatest at', eclipsePlace(eclipse.at)] as [string, string]] : []),
        ],
        facts: [{ text: eclipseWords(eclipse), source: 'Astronomy Engine, calculated' }, ...(eclipse.kind === 'solar' ? [{ text: EYES, source: 'NASA' }] : [])],
      };
    if (section === 'galaxy') return { id: 'galaxy', title: 'Milky Way', text: 'Our galaxy from outside: a model, because nobody could photograph it from there.', colour: '#c9a4ff', facts: [] };
    if (section === 'universe') return { id: 'universe', title: 'The Universe', text: 'Every step outwards is ten times farther than the one before.', colour: '#48e0d0', facts: [] };
    return null;
  }; // prettier-ignore
  const small = side || shut || pop ? null : card();

  const busy = works === 'wait' || loading[0] < loading[1];
  const inSpace = !outside && section !== 'compare';
  const check = 'min-h-9 rounded-full border px-3 text-label';
  return (
    <Immersive ref={root} className="sol" data-testid="learn-solar" onEscape={() => (pop ? setPop(null) : clear ? setClear(false) : setSide(false))}>
      <div className="absolute inset-0">
        {flat ? (
          <div className="flex h-full flex-col py-16">
            <div className="min-h-0 flex-1"><Orrery ms={ms} chosen={body?.id ?? null} lineup={section === 'compare' ? pair : null} onPick={pick} /></div>
          </div>
        ) : null}
        <div
          ref={host}
          hidden={flat}
          tabIndex={0}
          role="application"
          aria-label={`3D picture: ${body?.name ?? place?.name ?? title}. Arrow keys turn, Shift and arrow keys move, plus and minus zoom, 0 resets, the space bar stops the clock, H hides the controls.`}
          onKeyDown={keys}
          className="absolute inset-0 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#42b9ff]"
        />
        {busy && !flat ? (
          <div role="progressbar" aria-label="Loading the picture" aria-valuenow={loading[0]} aria-valuemax={loading[1]} className="pointer-events-none absolute inset-x-0 top-0 h-1 bg-white/10">
            <span className="block h-full bg-gradient-to-r from-[#9b6dff] to-[#48e0d0] transition-[width]" style={{ width: `${works === 'wait' ? 6 : (loading[0] / loading[1]) * 100}%` }} />
          </div>
        ) : null}
      </div>
      {clear ? <ShowTools onShow={() => setClear(false)} /> : (
        <div className="xp-hud" data-panel={side ? '' : undefined}>
          <header className="xp-top">
            <Tool label="Back to the Discovery Hub" onClick={onBack}><ArrowLeft aria-hidden /></Tool>
            <Tool label="Space sections" aria-expanded={pop === 'sections'} onClick={() => setPop((p) => (p === 'sections' ? null : 'sections'))} data-testid="solar-menu"><Menu aria-hidden /></Tool>
            <div className="xp-glass flex h-11 min-w-0 flex-col justify-center rounded-2xl px-3.5">
              <h1 className="truncate text-label font-semibold leading-tight text-text">{section === 'system' && !open ? 'Solar Explorer' : (body?.name ?? place?.name ?? title)}</h1>
              <p className="truncate text-meta font-normal leading-tight text-[#ffd166]" data-testid="solar-scale">{scale}</p>
            </div>
            <span className="!pointer-events-none flex-1" />
            {inSpace && !flat ? <span className="xp-large"><Scales real={look.real} onChange={(real) => setLook((l) => ({ ...l, real }))} /></span> : null}
            <Tool className="xp-large" label={side ? 'Hide the information' : 'Show the information'} aria-expanded={side} onClick={() => setSide((n) => !n)} data-testid="solar-info"><PanelRight aria-hidden /></Tool>
            <ViewTools onClear={() => setClear(true)} />
          </header>

          <div ref={free} className="xp-free !pointer-events-none relative">
            {pop === 'sections' ? (
              <nav aria-label="Space sections" className="xp-glass xp-rise xp-scroll grid max-h-full w-full max-w-md grid-cols-2 gap-1 rounded-2xl p-2">
                {shown.map((id) => {
                  const [label, Icon] = SECTIONS[id];
                  return (
                    <button key={id} type="button" aria-current={section === id ? 'page' : undefined} onClick={() => { tour.stop(); if (!IN_WORDS.includes(id)) setSide(false); go(id); }} className={cn('flex min-h-11 items-center gap-2.5 rounded-xl px-3 text-left text-label', section === id ? 'bg-gradient-to-r from-[#5b3cc4] to-[#1f6fc9] text-white' : 'text-text hover:bg-white/12')}>
                      <Icon aria-hidden className="size-5 shrink-0" /> <span className="min-w-0">{label}</span>
                    </button>
                  );
                })}
              </nav>
            ) : null}
          </div>

          {small ? (
            <HudCard key={small.id} data-testid="solar-card" {...small} onMore={() => { tour.stop(); setSide(true); }} onClose={() => (section === 'system' || (section !== 'galaxy' && section !== 'universe') ? go('system') : setShut(true))} tour={tour} length={STOPS.length} />
          ) : null}

          {flat ? null : (
            <div className="xp-tools" role="group" aria-label="View">
              {section === 'compare' ? null : (
                <>
                  <Tool label="Zoom in" onClick={() => engine.current?.zoom(1.38)}><Plus aria-hidden /></Tool>
                  <Tool label="Zoom out" onClick={() => engine.current?.zoom(0.72)}><Minus aria-hidden /></Tool>
                  <Tool label="Reset the view" onClick={() => engine.current?.reset()}><RotateCcw aria-hidden /></Tool>
                </>
              )}
              <Tool label="View options" aria-expanded={pop === 'view'} onClick={() => setPop((p) => (p === 'view' ? null : 'view'))} data-testid="solar-options"><SlidersHorizontal aria-hidden /></Tool>
            <Tool className="xp-small" label={side ? 'Hide the information' : 'Show the information'} aria-expanded={side} onClick={() => setSide((n) => !n)} data-testid="solar-info"><PanelRight aria-hidden /></Tool><HideTool className="xp-small" onHide={() => setClear(true)} />
              {pop === 'view' ? (
                <div className="xp-pop xp-glass xp-rise space-y-3.5" role="group" aria-label="View options">
                  {inSpace ? <div className="xp-small space-y-1.5"><p className="text-label text-text-muted">Scale</p><Scales real={look.real} onChange={(real) => setLook((l) => ({ ...l, real }))} /></div> : null}
                  <div role="radiogroup" aria-label="Sky colours" className="space-y-1.5">
                    <p className="text-label text-text-muted">Sky colours</p>
                    <div className="grid grid-cols-4 gap-2">
                      {SPACE_SKIES.map((x) => (
                        <button key={x.id} type="button" role="radio" aria-checked={look.sky === x.id} aria-label={x.label} title={x.label} onClick={() => setLook((l) => ({ ...l, sky: x.id }))} className={cn('h-10 rounded-xl border-2', look.sky === x.id ? 'border-white' : 'border-white/20')} style={{ background: `linear-gradient(135deg, ${x.mist[0]}, #050816 52%, ${x.mist[1]})` }} />
                      ))}
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {SHOW.map(([k, label]) => (
                      <button key={k} type="button" role="checkbox" aria-checked={!!look[k]} onClick={() => setLook((l) => ({ ...l, [k]: !l[k] }))} className={cn(check, look[k] ? 'border-transparent bg-[#17708a] text-white' : 'border-border bg-surface text-text-muted')}>{label}</button>
                    ))}
                  </div>
                  <div className="space-y-1.5">
                    <p className="text-label text-text-muted">Picture quality</p>
                    <Choices label="Picture quality" value={look.quality} onChange={(quality) => setLook((l) => ({ ...l, quality }))} options={[['auto', 'Automatic'], ['low', 'Simple'], ['high', 'Best']]} />
                  </div>
                  <button type="button" aria-pressed={hand === 'move'} onClick={() => { const h = hand === 'move' ? 'turn' : 'move'; setHand(h); engine.current?.hand(h); }} className={cn(check, 'flex items-center gap-2', hand === 'move' ? 'border-transparent bg-[#17708a] text-white' : 'border-border bg-surface text-text-muted')}>
                    {hand === 'move' ? <Hand aria-hidden className="size-4" /> : <Rotate3d aria-hidden className="size-4" />} Drag to move
                  </button>
                  <p className="text-meta font-normal text-text-muted">The mist, streaks and glow are drawn. The stars stand where they really are.</p>
                </div>
              ) : null}
            </div>
          )}

          <div className="xp-dock">
            {flat ? (
              <p role="status" className="xp-glass rounded-2xl px-3 py-2 text-center text-meta font-normal text-text-muted">
                {deep ? 'This device can’t show 3D right now, so you see a flat map. Everything else works. ' : 'The 3D picture is switched off here, so you see a flat map. '}
                {deep ? <button type="button" className="underline" onClick={() => setAgain((n) => n + 1)}>Try 3D again</button> : null}
              </p>
            ) : null}
            {section === 'compare' ? null : (
              <nav aria-label="Fly to a world" className="xp-row xp-glass" data-testid="solar-dock">
                <button type="button" onClick={() => (tour.on ? tour.stop() : tour.start())} aria-pressed={tour.on} data-testid="solar-tour" className="xp-chip bg-gradient-to-br from-[#5b3cc4] to-[#1f6fc9]" style={{ '--xp-c': '#7bcfff' } as React.CSSProperties}>
                  <span className="flex h-7 items-center">{tour.on ? <X aria-hidden className="size-6" /> : <Rocket aria-hidden className="size-6" />}</span>
                  <span className="text-meta">{tour.on ? 'End tour' : 'Tour'}</span>
                </button>
                {STOPS.map((id) => {
                  const b = solarBody(id)!;
                  return (
                    <button key={id} type="button" aria-label={`Fly to ${id === 'sun' ? 'the Sun' : b.name}`} aria-pressed={body?.id === id} onClick={(e) => { pick(id); e.currentTarget.scrollIntoView({ block: 'nearest', inline: 'center', behavior: motion === 'off' ? 'auto' : 'smooth' }); }} className="xp-chip" style={{ '--xp-c': b.colour } as React.CSSProperties}>
                      <span className="flex h-7 items-center"><Globe id={id} size={id === 'sun' ? 28 : id === 'saturn' ? 17 : id === 'pluto' ? 14 : id === 'jupiter' ? 27 : 22} /></span>
                      <span className="text-meta">{b.name}</span>
                    </button>
                  );
                })}
              </nav>
            )}
            {eclipse && !flat ? <EclipseBar key={eclipse.id} engine={engine} e={eclipse} /> : null}
            {inSpace ? (
              <div className="xp-glass flex max-w-full items-center gap-1 rounded-2xl p-1" role="group" aria-label="Time">
                <Mini label={playing ? 'Stop the clock' : 'Start the clock'} onClick={() => play(!playing)} data-testid="solar-play">{playing ? <Pause aria-hidden /> : <Play aria-hidden />}</Mini>
                <Mini label="Slower" disabled={speed === 0} onClick={() => rate(speed - 1)}><Minus aria-hidden /></Mini>
                <button type="button" title="Back to today" onClick={() => time(Date.now())} className="min-h-9 w-32 rounded-xl px-1 text-center hover:bg-white/10">
                  <span className="block truncate text-label leading-tight tabular-nums text-text" data-testid="solar-date">{new Date(ms).toLocaleDateString('en', { day: 'numeric', month: 'short', year: 'numeric' })}</span>
                  <span className="block truncate text-meta font-normal leading-tight text-text-muted">{SPEEDS[speed]![0]}</span>
                  <span className="sr-only">Back to today</span>
                </button>
                <Mini label="Faster" disabled={speed === SPEEDS.length - 1} onClick={() => rate(speed + 1)}><Plus aria-hidden /></Mini>
                <input type="range" aria-label="Year in the picture" aria-valuetext={dateText(new Date(ms).toISOString())} min={SKY_FROM} max={SKY_TO} step={864e5} value={ms} onChange={(e) => time(Number(e.target.value))} className="sol-range mx-1 w-24 min-w-0 sm:w-44" />
              </div>
            ) : null}
          </div>

          {side ? (
            <aside aria-label="Information" className="xp-panel sol-glass" data-tall={tall || undefined}>
              <div className="flex h-13 shrink-0 items-center gap-2 border-b border-border px-3">
                <p className="min-w-0 flex-1 truncate text-label text-text">{body?.name ?? place?.name ?? title}</p>
                <span className="xp-small"><Mini label={tall ? 'Smaller panel' : 'Larger panel'} onClick={() => setTall((t) => !t)}>{tall ? <ChevronDown aria-hidden /> : <ChevronUp aria-hidden />}</Mini></span>
                <Mini label="Close the panel" onClick={() => setSide(false)} data-testid="solar-close"><X aria-hidden /></Mini>
              </div>
              <div ref={panel} className="sol-scroll min-h-0 flex-1 p-3 md:p-4" data-testid="solar-panel">
                {words()}
              </div>
            </aside>
          ) : null}
        </div>
      )}
    </Immersive>
  );
} // prettier-ignore

function Mini({ label, children, ...rest }: { label: string } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button type="button" aria-label={label} title={label} {...rest} className="flex size-9 shrink-0 items-center justify-center rounded-xl text-text hover:bg-white/15 disabled:opacity-40 [&_svg]:size-4.5">
      {children}
    </button>
  );
} // prettier-ignore

function Scales({ real, onChange }: { real: boolean; onChange: (real: boolean) => void }) {
  return (
    <span role="radiogroup" aria-label="Scale" className="xp-glass flex h-11 w-fit shrink-0 items-center rounded-2xl p-1">
      {([[false, 'Overview', 'Educational overview: distances are squeezed and worlds enlarged'], [true, 'True scale', 'Realistic perspective: every size and distance at one scale']] as const).map(([v, label, hint]) => (
        <button key={label} type="button" role="radio" aria-checked={real === v} title={hint} onClick={() => onChange(v)} className={cn('h-9 rounded-xl px-3 text-label', real === v ? 'bg-[#5b3cc4] text-white' : 'text-text-muted hover:text-text')}>{label}</button>
      ))}
    </span>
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
        <li>The days, hours and shadows of eclipses.</li>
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
        <li>Streaks, coloured mist between the stars and the glow round the planets.</li>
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
