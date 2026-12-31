'use client';
import * as React from 'react';
import {
  ArrowLeft, ChevronDown, ChevronUp, Circle, Footprints, Info, List, Minus, Orbit, PanelRight, Pause, Play, Plus,
  RotateCcw, SlidersHorizontal, Sparkles, Star, X, type LucideIcon,
} from 'lucide-react'; // prettier-ignore
import {
  GALAXY_CHECKED, GALAXY_SOURCES, GALAXY_THINGS, galaxyThing, holeRadius, learnFile,
  type GalaxyFact, type GalaxyMode, type GalaxyThing, type LearnItem,
} from '@sampledge/contracts'; // prettier-ignore
import { webglSupport } from '@sampledge/game-boards/three';
import { cn } from '@sampledge/ui';
import { HideTool, HudCard, Immersive, ShowTools, Tool, ViewTools, useInset, useTour } from '../immersive'; // prettier-ignore
import { useKit } from '../kit';
import { useMine } from '../me';
import { Choices, Head, Para, dateText } from '../solar/parts';
import type { GalaxyEngine } from './engine';
import { farText, kmText, stepAt } from './words';

/**
 * Galaxy Explorer (docs/galaxy-explorer.md): galaxies and nebulae made from real pictures, stars and
 * black holes. It stands on the same full-screen frame as Solar Explorer.
 */
type Words = 'open' | 'all' | 'about';
const WORDS: Record<Words, readonly [string, LucideIcon]> = {
  open: ['This one', Orbit],
  all: ['All', List],
  about: ['What is real', Info],
};
const MODES: readonly (readonly [GalaxyMode, string, LucideIcon])[] = [
  ['galaxies', 'Galaxies', Orbit],
  ['nebulae', 'Nebulae', Sparkles],
  ['stars', 'Stars', Star],
  ['holes', 'Black holes', Circle],
];
const LOOK = 'sc.learn.galaxy.look';
interface Look {
  names: boolean;
  spin: boolean;
  quality: 'auto' | 'low' | 'high';
}
const FIRST: Look = { names: true, spin: true, quality: 'auto' };
const ofMode = (m: GalaxyMode) => GALAXY_THINGS.filter((t) => t.mode === m);
const factOf = (f: GalaxyFact) => ({ text: f.text, source: GALAXY_SOURCES[f.src].name });
export interface GalaxyPageProps {
  onBack: () => void;
  /** 3D may be used (the console's and the organisation's switch). */
  deep: boolean;
  start?: string;
}

export default function GalaxyPage({ onBack, deep, start }: GalaxyPageProps) {
  const { motion } = useKit();
  const { visit } = useMine();
  const [open, setOpen] = React.useState(() => galaxyThing(start ?? '')?.id ?? 'andromeda');
  const thing = galaxyThing(open)!;
  const { mode } = thing;
  const [look, setLook] = React.useState<Look>(FIRST);
  const [part, setPart] = React.useState(0);
  const [plays, setPlays] = React.useState(motion !== 'off');
  const [works, setWorks] = React.useState<'wait' | 'yes' | 'no'>('wait');
  const [loading, setLoading] = React.useState(false);
  const [failed, setFailed] = React.useState(false);
  const [again, setAgain] = React.useState(0);
  const [side, setSide] = React.useState(false);
  const [words, setWords] = React.useState<Words>('open');
  const [tall, setTall] = React.useState(false);
  const [pop, setPop] = React.useState(false);
  const [clear, setClear] = React.useState(false);
  const [shut, setShut] = React.useState(false);
  const root = React.useRef<HTMLDivElement>(null);
  const free = React.useRef<HTMLDivElement>(null);
  const host = React.useRef<HTMLDivElement>(null);
  const panel = React.useRef<HTMLDivElement>(null);
  const engine = React.useRef<GalaxyEngine | null>(null);
  const inset = useInset(root, free, clear);
  const flat = works === 'no';

  React.useEffect(() => {
    try {
      setLook((l) => ({ ...l, ...(JSON.parse(localStorage.getItem(LOOK) ?? '{}') as Partial<Look>) }));
    } catch {
      // Private windows may refuse storage.
    }
  }, []);
  const change = (l: Partial<Look>) => {
    const next = { ...look, ...l };
    setLook(next);
    try {
      localStorage.setItem(LOOK, JSON.stringify(next));
    } catch {
      // Then it starts fresh next time.
    }
  };

  const go = (id: string) => {
    if (id !== open) {
      const t = galaxyThing(id)!;
      setPart(t.steps && motion === 'off' ? 1 : t.mode === 'holes' ? 0.3 : 0);
      setPlays(motion !== 'off');
    }
    setOpen(id);
    setShut(false);
    setPop(false);
    setFailed(false);
    setWords('open');
  };
  const things = ofMode(mode);
  const tour = useTour(things.length, (i) => {
    setSide(false);
    setClear(false);
    go(things[i]!.id);
  }, 16);
  const pick = (id: string) => {
    tour.stop();
    go(id);
  };

  // ─── the engine ───────────────────────────────────────────────────────────
  const { quality, names, spin } = look;
  React.useEffect(() => {
    const el = host.current;
    if (!el || !deep || webglSupport() !== 'ok') return setWorks('no');
    let live = true;
    setWorks('wait');
    import('./engine').then(
      ({ createGalaxies }) => {
        if (!live) return;
        try {
          engine.current = createGalaxies({
            host: el, quality, still: motion === 'off',
            onLoading: (b) => live && setLoading(b),
            onFail: () => live && setFailed(true),
            onLost: () => live && setWorks('no'),
          }); // prettier-ignore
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
  React.useEffect(() => {
    if (works === 'yes') engine.current?.show(open);
  }, [open, works]);
  React.useEffect(() => void engine.current?.part(part), [part, open, works]);
  // What has a course plays once by itself, sixteen seconds from end to end.
  const course = !!thing.steps;
  React.useEffect(() => {
    if (!course || !plays || works === 'wait' || loading) return;
    const t = setInterval(() => setPart((p) => Math.min(1, p + 1 / 320)), 50);
    return () => clearInterval(t);
  }, [course, open, plays, works, loading]);
  React.useEffect(() => {
    if (part === 1) setPlays(false);
  }, [part]);
  React.useEffect(() => {
    engine.current?.look({ names, spin });
  }, [names, spin, works]);
  React.useEffect(() => {
    if (panel.current) panel.current.scrollTop = 0;
  }, [words, open]);
  const item: LearnItem = { kind: 'galaxy', id: thing.id, name: thing.name, shelf: 'galaxy' };
  React.useEffect(() => {
    // Walking past is not a visit.
    const t = setTimeout(() => visit(item), 1200);
    return () => clearTimeout(t);
    // Once per thing that is opened.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const keys = (e: React.KeyboardEvent) => {
    const x = engine.current;
    if (!x || e.target !== e.currentTarget) return;
    const by: Record<string, () => void> = {
      ArrowLeft: () => x.turn(-0.12, 0),
      ArrowRight: () => x.turn(0.12, 0),
      ArrowUp: () => x.turn(0, 0.12),
      ArrowDown: () => x.turn(0, -0.12),
      '+': () => x.zoom(1.25),
      '=': () => x.zoom(1.25),
      '-': () => x.zoom(0.8),
      '0': () => x.reset(),
      h: () => setClear((c) => !c),
    };
    const f = by[e.key];
    if (!f) return;
    e.preventDefault();
    f();
  };

  const at = stepAt(thing, part);
  const now = thing.steps ? thing.steps[at]! : thing.text;
  const under = thing.photo ? 'Real picture, depth worked out' : thing.stars ? 'Real distances' : mode === 'holes' ? 'Light bent as Einstein’s theory says' : open === 'sizes' ? 'Real sizes, drawn surfaces' : 'A model, not to scale'; // prettier-ignore
  const chip = 'min-h-9 rounded-full border px-3 text-label';
  const said = mode === 'holes' ? `${farText(thing, part)} away` : now;

  return (
    <Immersive ref={root} className="sol" data-testid="learn-galaxy" onEscape={() => (pop ? setPop(false) : clear ? setClear(false) : setSide(false))}>
      <div className="absolute inset-0">
        {flat ? <Flat thing={thing} /> : null}
        <div
          ref={host}
          hidden={flat}
          tabIndex={0}
          role="application"
          aria-label={`3D picture: ${thing.name}. Arrow keys turn, plus and minus zoom, 0 goes back to the start, H hides the controls.`}
          onKeyDown={keys}
          data-testid="galaxy-picture"
          className="absolute inset-0 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#42b9ff]"
        />
        {(works === 'wait' || loading) && !flat ? (
          <div role="progressbar" aria-label="Loading the picture" className="pointer-events-none absolute inset-x-0 top-0 h-1 overflow-hidden bg-white/10">
            <span className="block h-full w-1/2 animate-pulse bg-gradient-to-r from-[#7c5cff] to-[#ff9cc4]" />
          </div>
        ) : null}
      </div>
      {clear ? <ShowTools onShow={() => setClear(false)} /> : (
        <div className="xp-hud" data-panel={side ? '' : undefined}>
          <header className="xp-top">
            <Tool label="Back to the Discovery Hub" onClick={onBack} data-testid="galaxy-back"><ArrowLeft aria-hidden /></Tool>
            <div className="xp-glass flex h-11 min-w-0 flex-col justify-center rounded-2xl px-3.5">
              <h1 className="truncate text-label font-semibold leading-tight text-text">{thing.name}</h1>
              <p className="truncate text-meta font-normal leading-tight text-[#ffd0e4]" data-testid="galaxy-truth">{under}</p>
            </div>
            <span className="!pointer-events-none flex-1" />
            <span role="radiogroup" aria-label="What to explore" className="xp-glass flex h-11 shrink-0 items-center rounded-2xl p-1">
              {MODES.map(([id, label, Icon]) => (
                <button key={id} type="button" role="radio" aria-checked={mode === id} aria-label={label} title={label} onClick={() => mode !== id && pick(ofMode(id)[0]!.id)} data-testid={`galaxy-${id}`} className={cn('flex h-9 items-center gap-1.5 rounded-xl px-2 text-label md:px-2.5', mode === id ? 'bg-[#6a3fd0] text-white' : 'text-text-muted hover:text-text')}>
                  <Icon aria-hidden className="size-4" /> <span className="xp-large">{label}</span>
                </button>
              ))}
            </span>
            <Tool className="xp-large" label={side ? 'Hide the information' : 'Show the information'} aria-expanded={side} onClick={() => setSide((n) => !n)} data-testid="galaxy-info"><PanelRight aria-hidden /></Tool>
            <ViewTools onClear={() => setClear(true)} />
          </header>

          <div ref={free} className="xp-free !pointer-events-none relative">
            {failed ? (
              <div role="alert" className="xp-glass !pointer-events-auto flex w-fit max-w-xs flex-wrap items-center gap-2 rounded-2xl px-4 py-3 text-label text-white">
                This picture could not be loaded.
                <button type="button" onClick={() => { setFailed(false); setAgain((n) => n + 1); }} className="min-h-9 rounded-xl bg-white/15 px-3 hover:bg-white/25">Try again</button>
              </div>
            ) : null}
          </div>

          {!side && !shut && !pop ? (
            <HudCard
              id={thing.id} data-testid="galaxy-card" title={thing.name} text={now} colour={thing.colour}
              stats={[['Kind', thing.kind], ...thing.figures.map(([a, b]): [string, string] => [a, b])]}
              facts={thing.facts.map(factOf)}
              onMore={() => { tour.stop(); setWords('open'); setSide(true); }}
              onClose={() => setShut(true)}
              save={item} tour={tour} length={things.length}
            />
          ) : null}

          {flat ? null : (
            <div className="xp-tools" role="group" aria-label="View">
              <Tool label="Zoom in" onClick={() => engine.current?.zoom(1.3)}><Plus aria-hidden /></Tool>
              <Tool label="Zoom out" onClick={() => engine.current?.zoom(0.77)}><Minus aria-hidden /></Tool>
              <Tool label="Reset the view" onClick={() => engine.current?.reset()}><RotateCcw aria-hidden /></Tool>
              <Tool label="View options" aria-expanded={pop} onClick={() => setPop((p) => !p)} data-testid="galaxy-options"><SlidersHorizontal aria-hidden /></Tool>
              <Tool className="xp-small" label={side ? 'Hide the information' : 'Show the information'} aria-expanded={side} onClick={() => setSide((n) => !n)} data-testid="galaxy-info"><PanelRight aria-hidden /></Tool>
              <HideTool className="xp-small" onHide={() => setClear(true)} />
              {pop ? (
                <div className="xp-pop xp-glass xp-rise space-y-3.5" role="group" aria-label="View options">
                  <div className="flex flex-wrap gap-1.5">
                    {([['names', 'Names'], ['spin', 'Move by itself']] as const).map(([k, label]) => (
                      <button key={k} type="button" role="checkbox" aria-checked={look[k]} onClick={() => change({ [k]: !look[k] })} className={cn(chip, look[k] ? 'border-transparent bg-[#6a3fd0] text-white' : 'border-border bg-surface text-text-muted')}>{label}</button>
                    ))}
                  </div>
                  <div className="space-y-1.5">
                    <p className="text-label text-text-muted">Picture quality</p>
                    <Choices label="Picture quality" value={look.quality} onChange={(q) => change({ quality: q })} options={[['auto', 'Automatic'], ['low', 'Simple'], ['high', 'Best']]} />
                  </div>
                </div>
              ) : null}
            </div>
          )}

          <div className="xp-dock">
            {flat ? (
              <p role="status" className="xp-glass rounded-2xl px-3 py-2 text-center text-meta font-normal text-text-muted">
                {deep ? 'This device can’t show 3D right now, so you see a flat picture. Everything else works. ' : 'The 3D picture is switched off here, so you see a flat picture. '}
                {deep ? <button type="button" className="underline" onClick={() => setAgain((n) => n + 1)}>Try 3D again</button> : null}
              </p>
            ) : null}
            <nav key={mode} aria-label={MODES.find((m) => m[0] === mode)![1]} className="xp-row xp-glass" data-testid="galaxy-dock">
              <button type="button" onClick={() => (tour.on ? tour.stop() : tour.start())} aria-pressed={tour.on} data-testid="galaxy-tour" className="xp-chip bg-gradient-to-br from-[#4b2aa8] to-[#a0467f]" style={{ '--xp-c': '#ff9cc4' } as React.CSSProperties}>
                <span className="flex h-7 items-center">{tour.on ? <X aria-hidden className="size-6" /> : <Footprints aria-hidden className="size-6" />}</span>
                <span className="text-meta">{tour.on ? 'End tour' : 'Tour'}</span>
              </button>
              {things.map((s) => (
                <button key={s.id} type="button" aria-pressed={open === s.id} onClick={(e) => { pick(s.id); e.currentTarget.scrollIntoView({ block: 'nearest', inline: 'center', behavior: motion === 'off' ? 'auto' : 'smooth' }); }} className="xp-chip !w-auto !min-w-20 shrink-0 !px-2.5" style={{ '--xp-c': s.colour } as React.CSSProperties}>
                  <span className="flex h-7 items-center"><Small thing={s} /></span>
                  <span className="max-w-36 truncate text-center text-meta">{s.name}</span>
                </button>
              ))}
            </nav>
            {thing.ends ? (
              <div className="xp-glass flex w-full max-w-xl items-center gap-3 rounded-2xl px-3 py-1.5" role="group" aria-label={`From ${thing.ends[0]} to ${thing.ends[1]}`}>
                {course ? (
                  <button type="button" aria-label={plays ? 'Pause' : 'Play'} title={plays ? 'Pause' : 'Play'} onClick={() => { if (!plays && part === 1) setPart(0); setPlays((p) => !p); }} data-testid="galaxy-play" className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-white/10 text-white hover:bg-white/25">{plays ? <Pause aria-hidden className="size-4.5" /> : <Play aria-hidden className="size-4.5" />}</button>
                ) : null}
                <span className="shrink-0 text-meta font-normal text-slate-200">{thing.ends[0]}</span>
                <input type="range" aria-label={`From ${thing.ends[0]} to ${thing.ends[1]}`} aria-valuetext={said} min={0} max={1000} value={Math.round(part * 1000)} onChange={(e) => { setPlays(false); setPart(Number(e.target.value) / 1000); }} className="sol-range min-w-0 flex-1" data-testid="galaxy-part" />
                <span className="shrink-0 text-right text-meta font-normal text-slate-200">{thing.ends[1]}</span>
                {mode === 'holes' ? <span className="w-28 shrink-0 text-right text-meta font-normal leading-tight text-[#ffd0e4]" data-testid="galaxy-far">You are<br />{farText(thing, part)} away</span> : null}
              </div>
            ) : null}
          </div>

          {side ? (
            <aside aria-label="Information" className="xp-panel sol-glass" data-tall={tall || undefined}>
              <div className="flex h-13 shrink-0 items-center gap-1 border-b border-border px-2">
                <div role="tablist" aria-label="Information" className="flex min-w-0 flex-1 gap-1 overflow-x-auto [scrollbar-width:none]">
                  {(Object.keys(WORDS) as Words[]).map((w) => {
                    const [label, Icon] = WORDS[w];
                    return (
                      <button key={w} type="button" role="tab" aria-selected={words === w} onClick={() => setWords(w)} className={cn('flex h-9 shrink-0 items-center gap-1.5 rounded-xl px-2.5 text-label', words === w ? 'bg-[#6a3fd0] text-white' : 'text-text-muted hover:text-text')}>
                        <Icon aria-hidden className="size-4" /> {label}
                      </button>
                    );
                  })}
                </div>
                <span className="xp-small"><Mini label={tall ? 'Smaller panel' : 'Larger panel'} onClick={() => setTall((t) => !t)}>{tall ? <ChevronDown aria-hidden /> : <ChevronUp aria-hidden />}</Mini></span>
                <Mini label="Close the panel" onClick={() => setSide(false)} data-testid="galaxy-close"><X aria-hidden /></Mini>
              </div>
              <div ref={panel} className="sol-scroll min-h-0 flex-1 space-y-3 p-3 md:p-4" data-testid="galaxy-panel">
                {words === 'open' ? (
                  <>
                    <h2 className="text-h2 text-text">{thing.name}</h2>
                    <Para>{thing.text}</Para>
                    {thing.steps ? (
                      <ol className="space-y-2">
                        {thing.steps.map((s, i) => (
                          <li key={s}>
                            <button type="button" aria-pressed={at === i} onClick={() => { setPlays(false); setPart(middleOf(thing, i)); }} style={{ '--sol-c': thing.colour } as React.CSSProperties} className="sol-card sol-press flex w-full gap-3 p-3 text-left text-body text-text aria-pressed:border-[var(--sol-c)]"><strong>{i + 1}</strong>{s}</button>
                          </li>
                        ))}
                      </ol>
                    ) : null}
                    <dl className="sol-card divide-y divide-[#2a3566]">
                      {rows(thing).map(([k, v]) => (
                        <div key={k} className="grid grid-cols-2 items-baseline gap-3 px-3.5 py-2.5">
                          <dt className="text-label font-normal text-text-muted">{k}</dt>
                          <dd className="text-right text-label font-semibold text-text">{v}</dd>
                        </div>
                      ))}
                    </dl>
                    {thing.photo ? (
                      <figure className="space-y-1.5">
                        <img src={learnFile(`/learn/galaxy/${thing.id}.webp`)} alt={`${thing.name}, the picture this shape is made from`} loading="lazy" className="w-full rounded-2xl" />
                        <figcaption className="text-meta font-normal text-text-subtle">
                          The picture this shape is made from: {thing.photo.credit}. <a href={thing.photo.page} target="_blank" rel="noreferrer" className="underline underline-offset-2 hover:text-text">{thing.photo.licence}</a>. Made smaller, its spots of light pulled apart into space.
                        </figcaption>
                      </figure>
                    ) : null}
                    <Head>Facts</Head>
                    {thing.facts.map((f) => (
                      <div key={f.text} className="sol-card space-y-1.5 p-3.5">
                        <Para>{f.text}</Para>
                        <p className="text-meta font-normal text-text-subtle">Source: <a href={GALAXY_SOURCES[f.src].url} target="_blank" rel="noreferrer" className="underline underline-offset-2 hover:text-text">{GALAXY_SOURCES[f.src].name}</a></p>
                      </div>
                    ))}
                  </>
                ) : null}
                {words === 'all' ? MODES.map(([m, label]) => (
                  <section key={m} className="space-y-2">
                    <Head>{label}</Head>
                    <ul className="space-y-2">
                      {ofMode(m).map((t) => (
                        <li key={t.id}>
                          <button type="button" onClick={() => pick(t.id)} aria-pressed={open === t.id} style={{ '--sol-c': t.colour } as React.CSSProperties} className="sol-card sol-press flex w-full items-center gap-3 p-3 text-left aria-pressed:border-[var(--sol-c)]">
                            <Small thing={t} big />
                            <span className="min-w-0"><span className="block text-body font-semibold text-text">{t.name}</span><span className="block text-label font-normal text-text-muted">{t.kind} · {t.figures[0]![1]}</span></span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </section>
                )) : null}
                {words === 'about' ? <About /> : null}
              </div>
            </aside>
          ) : null}
        </div>
      )}
    </Immersive>
  );
} // prettier-ignore

const middleOf = (t: GalaxyThing, i: number) =>
  t.id === 'sizes' || t.stars ? i / (t.steps!.length - 1) : (i + 0.5) / t.steps!.length;
const rows = (t: GalaxyThing): (readonly [string, string])[] => [
  ['Kind', t.kind],
  ...t.figures,
  ...(t.stars ?? []).map(
    ([name, , , ly]) => [name, `${Math.round(ly).toLocaleString('en')} light-years`] as const,
  ),
  ...(t.suns
    ? [['Across, from edge to edge', `about ${kmText(holeRadius(t.suns) * 2)}`] as const]
    : []),
];

const SHEET = GALAXY_THINGS.filter((t) => t.photo).map((t) => t.id);
/** The thing in small: out of the sheet with all pictures, or a sign. */
function Small({ thing, big }: { thing: GalaxyThing; big?: boolean }) {
  const size = big ? 'size-10' : 'size-7';
  const i = SHEET.indexOf(thing.id);
  if (i >= 0)
    return <span aria-hidden className={cn('shrink-0 rounded-full border-2 border-white/70', size)} style={{ backgroundImage: `url(${learnFile('/learn/galaxy/sheet.webp')})`, backgroundSize: '500% 400%', backgroundPosition: `${(i % 5) * 25}% ${(Math.floor(i / 5) / 3) * 100}%` }} />;
  if (thing.stars) return <Figure thing={thing} className={cn('shrink-0', size)} />;
  const c = thing.colour;
  return (
    <svg aria-hidden viewBox="0 0 28 28" className={cn('shrink-0', size)}>
      {thing.mode === 'holes' ? (
        <><ellipse cx="14" cy="14" rx="13" ry="4.2" fill="none" stroke={c} strokeWidth="2.4" /><circle cx="14" cy="14" r="7.6" fill="none" stroke={c} strokeWidth="1.6" /><circle cx="14" cy="14" r="6.4" fill="#000" /><path d="M1.6 15.2c5 4 20 4 24.8 0" fill="none" stroke={c} strokeWidth="2.4" /></>
      ) : thing.id === 'meeting' ? (
        <><ellipse cx="9" cy="17" rx="8" ry="3.4" transform="rotate(-24 9 17)" fill={c} opacity=".75" /><ellipse cx="19" cy="11" rx="8" ry="3.4" transform="rotate(28 19 11)" fill="#ffd9a0" opacity=".8" /></>
      ) : thing.id === 'sizes' ? (
        <><circle cx="3.5" cy="20" r="1.5" fill="#ffd98a" /><circle cx="9" cy="18.5" r="3" fill="#a9c6ff" /><circle cx="20" cy="13.5" r="8" fill={c} /></>
      ) : (
        <><circle cx="14" cy="14" r="12" fill={c} opacity=".28" /><circle cx="14" cy="14" r="7.5" fill={c} /></>
      )}
    </svg>
  );
} // prettier-ignore

/** A constellation as it stands in the sky. */
function Figure({ thing, className }: { thing: GalaxyThing; className?: string }) {
  const dec = thing.stars!.reduce((s, x) => s + x[2], 0) / thing.stars!.length;
  const raw = thing.stars!.map(([, ra, d]) => [-ra * Math.cos((dec * Math.PI) / 180), -d] as const);
  const [xs, ys] = [raw.map((p) => p[0]), raw.map((p) => p[1])];
  const wide = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
  const at = raw.map(([x, y]) => [14 + ((x - (Math.max(...xs) + Math.min(...xs)) / 2) / wide) * 22, 14 + ((y - (Math.max(...ys) + Math.min(...ys)) / 2) / wide) * 22] as const);
  return (
    <svg aria-hidden viewBox="0 0 28 28" className={className}>
      {thing.lines!.map((l, i) => <polyline key={i} points={l.map((k) => at[k]!.join(',')).join(' ')} fill="none" stroke="#7fb6ff" strokeWidth=".7" />)}
      {at.map(([x, y], i) => <circle key={i} cx={x} cy={y} r={2 - thing.stars![i]![4] * 0.25} fill={thing.stars![i]![5]} />)}
    </svg>
  );
} // prettier-ignore

function Mini({ label, children, ...rest }: { label: string } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button type="button" aria-label={label} title={label} {...rest} className="flex size-9 shrink-0 items-center justify-center rounded-xl text-text hover:bg-white/15 [&_svg]:size-4.5">
      {children}
    </button>
  );
} // prettier-ignore

/** The honest page: what is measured, what is worked out and what is drawn. */
function About() {
  const list = 'sol-card list-disc space-y-1.5 py-3 pl-8 pr-4 text-body text-[#dbe2fb]';
  return (
    <div className="space-y-3" data-testid="galaxy-about">
      <Head>Real</Head>
      <ul className={list}>
        <li>The colours and places of light in all galaxies and nebulae with a picture. They come from the Hubble, Webb, Roman and GALEX space telescopes and others. Many such pictures turn light that eyes cannot see into colours.</li>
        <li>Directions of the stars in the four constellations. Their distances are measured too, but for far stars sources differ by hundreds of light-years.</li>
        <li>The widths of the eight stars. For giants they are not exact.</li>
        <li>Every fact, with its source. Checked {dateText(GALAXY_CHECKED)}.</li>
      </ul>
      <Head>Worked out</Head>
      <ul className={list}>
        <li>Depth. A picture is flat, so nobody has seen these things from the side. Each kind gets the shape that astronomers found for it: a slanted disc, a ball, a tube of gas or two wings. In clouds the depth is only a likeness.</li>
        <li>How a black hole bends light, for one that does not turn. Real ones turn, which moves the picture a little.</li>
        <li>How two galaxies pull each other apart. It shows one way it could go, not a forecast.</li>
      </ul>
      <Head>Drawn</Head>
      <ul className={list}>
        <li>The lives of stars, their surfaces, the gas around black holes and its colours, and jets.</li>
        <li>The stars far behind everything.</li>
      </ul>
      <Para>Nothing here is live.</Para>
    </div>
  );
} // prettier-ignore

/** Without 3D: the picture itself, the constellation, or a sign. */
function Flat({ thing }: { thing: GalaxyThing }) {
  return (
    <div className="flex h-full items-center justify-center bg-[radial-gradient(circle_at_50%_40%,#1b1f4a,#02030a)]" data-testid="galaxy-flat">
      {thing.photo ? <img src={learnFile(`/learn/galaxy/${thing.id}.webp`)} alt={thing.name} className="size-full object-contain" /> : <span className="[&>*]:!size-64"><Small thing={thing} big /></span>}
    </div>
  );
} // prettier-ignore
