'use client';
import * as React from 'react';
import {
  ArrowLeft, ChevronDown, ChevronUp, Cog, Footprints, Info, Leaf, List, Minus, PanelRight, Pause, Play, Plus,
  RotateCcw, SlidersHorizontal, Thermometer, Waves, X, type LucideIcon,
} from 'lucide-react'; // prettier-ignore
import {
  CLIMATE_CHECKED, CLIMATE_FROM, CLIMATE_ICE, CLIMATE_ICE_FROM, CLIMATE_SEA_TOP, CLIMATE_SOURCES, CLIMATE_THINGS,
  CLIMATE_WARMER, climateMetres, climateThing, learnFile,
  type ClimateFact, type ClimateMode, type ClimateThing, type LearnItem,
} from '@sampledge/contracts'; // prettier-ignore
import { webglSupport } from '@sampledge/game-boards/three';
import { cn } from '@sampledge/ui';
import { HideTool, HudCard, Immersive, ShowTools, Tool, ViewTools, useInset, useTour } from '../immersive'; // prettier-ignore
import { useKit } from '../kit';
import { useMine } from '../me';
import { Choices, Head, Para, dateText } from '../solar/parts';
import type { ClimateEngine } from './engine';
import { MONTH_WORDS, iceText, metresText, middleOf, monthText, sayAt, stepAt, warmText } from './words'; // prettier-ignore

/**
 * Climate Explorer (docs/climate-explorer.md): a warming Earth, its year, rising seas and how the
 * climate works. It stands on the same full-screen frame as Solar Explorer.
 */
type Words = 'open' | 'all' | 'about';
const WORDS: Record<Words, readonly [string, LucideIcon]> = {
  open: ['This one', Thermometer],
  all: ['All', List],
  about: ['What is real', Info],
};
const MODES: readonly (readonly [ClimateMode, string, LucideIcon])[] = [
  ['years', 'Warming', Thermometer],
  ['seasons', 'The year', Leaf],
  ['sea', 'Rising sea', Waves],
  ['works', 'How it works', Cog],
];
const LOOK = 'sc.learn.climate.look';
interface Look {
  names: boolean;
  spin: boolean;
  quality: 'auto' | 'low' | 'high';
}
const FIRST: Look = { names: true, spin: true, quality: 'auto' };
const ofMode = (m: ClimateMode) => CLIMATE_THINGS.filter((t) => t.mode === m);
const factOf = (f: ClimateFact) => ({ text: f.text, source: CLIMATE_SOURCES[f.src].name });
export interface ClimatePageProps {
  onBack: () => void;
  /** 3D may be used (the console's and the organisation's switch). */
  deep: boolean;
  start?: string;
}

export default function ClimatePage({ onBack, deep, start }: ClimatePageProps) {
  const { motion } = useKit();
  const { visit } = useMine();
  const [open, setOpen] = React.useState(() => climateThing(start ?? '')?.id ?? 'warming');
  const thing = climateThing(open)!;
  const { mode } = thing;
  const [look, setLook] = React.useState<Look>(FIRST);
  const [part, setPart] = React.useState(() => (motion === 'off' ? resting(thing) : 0));
  const [plays, setPlays] = React.useState(motion !== 'off' && mode !== 'sea');
  /** What the picture itself says about its place on the slider. */
  const [said, setSaid] = React.useState('');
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
  const engine = React.useRef<ClimateEngine | null>(null);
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
      const t = climateThing(id)!;
      setPart(motion === 'off' ? resting(t) : 0);
      setPlays(motion !== 'off' && t.mode !== 'sea');
      setSaid('');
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
      ({ createClimate }) => {
        if (!live) return;
        try {
          engine.current = createClimate({
            host: el, quality, still: motion === 'off',
            onLoading: (b) => live && setLoading(b),
            onFail: () => live && setFailed(true),
            onLost: () => live && setWorks('no'),
            onSay: (w) => live && setSaid(w),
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
  // It plays once by itself, sixteen seconds from end to end; the sea rises only when it is asked to.
  React.useEffect(() => {
    if (!plays || works === 'wait' || loading) return;
    const t = setInterval(() => setPart((p) => Math.min(1, p + 1 / 320)), 50);
    return () => clearInterval(t);
  }, [open, plays, works, loading]);
  React.useEffect(() => {
    if (part === 1) setPlays(false);
  }, [part]);
  React.useEffect(() => {
    engine.current?.look({ names, spin });
  }, [names, spin, works]);
  React.useEffect(() => {
    if (panel.current) panel.current.scrollTop = 0;
  }, [words, open]);
  const item: LearnItem = { kind: 'climate', id: thing.id, name: thing.name, shelf: 'climate' };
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
  const now = sayAt(thing, part);
  const under = mode === 'years' ? 'Measured, NASA' : mode === 'seasons' ? 'Satellite data of 2024, NASA' : mode === 'sea' ? 'Real heights, the rise is drawn' : 'A drawn model, not to scale'; // prettier-ignore
  const chip = 'min-h-9 rounded-full border px-3 text-label';
  const where = said || whereText(thing, part);

  return (
    <Immersive ref={root} className="sol" data-testid="learn-climate" onEscape={() => (pop ? setPop(false) : clear ? setClear(false) : setSide(false))}>
      <div className="absolute inset-0">
        {flat ? <Flat thing={thing} /> : null}
        <div
          ref={host}
          hidden={flat}
          tabIndex={0}
          role="application"
          aria-label={`3D picture: ${thing.name}. Arrow keys turn, plus and minus zoom, 0 goes back to the start, H hides the controls.`}
          onKeyDown={keys}
          data-testid="climate-picture"
          className="absolute inset-0 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#42b9ff]"
        />
        {(works === 'wait' || loading) && !flat ? (
          <div role="progressbar" aria-label="Loading the picture" className="pointer-events-none absolute inset-x-0 top-0 h-1 overflow-hidden bg-white/10">
            <span className="block h-full w-1/2 animate-pulse bg-gradient-to-r from-[#2fbf8f] to-[#ffb36b]" />
          </div>
        ) : null}
      </div>
      {clear ? <ShowTools onShow={() => setClear(false)} /> : (
        <div className="xp-hud" data-panel={side ? '' : undefined}>
          <header className="xp-top">
            <Tool label="Back to the Discovery Hub" onClick={onBack} data-testid="climate-back"><ArrowLeft aria-hidden /></Tool>
            <div className="xp-glass flex h-11 min-w-0 flex-col justify-center rounded-2xl px-3.5">
              <h1 className="truncate text-label font-semibold leading-tight text-text">{thing.name}</h1>
              <p className="truncate text-meta font-normal leading-tight text-[#ffe0bd]" data-testid="climate-truth">{under}</p>
            </div>
            <span className="!pointer-events-none flex-1" />
            <span role="radiogroup" aria-label="What to explore" className="xp-glass flex h-11 shrink-0 items-center rounded-2xl p-1">
              {MODES.map(([id, label, Icon]) => (
                <button key={id} type="button" role="radio" aria-checked={mode === id} aria-label={label} title={label} onClick={() => mode !== id && pick(ofMode(id)[0]!.id)} data-testid={`climate-${id}`} className={cn('flex h-9 items-center gap-1.5 rounded-xl px-2 text-label md:px-2.5', mode === id ? 'bg-[#1f7a5c] text-white' : 'text-text-muted hover:text-text')}>
                  <Icon aria-hidden className="size-4" /> <span className="xp-large">{label}</span>
                </button>
              ))}
            </span>
            <Tool className="xp-large" label={side ? 'Hide the information' : 'Show the information'} aria-expanded={side} onClick={() => setSide((n) => !n)} data-testid="climate-info"><PanelRight aria-hidden /></Tool>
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
              id={thing.id} data-testid="climate-card" title={thing.name} text={now.text} colour={thing.colour}
              stats={[['Kind', thing.kind], ...thing.figures.map(([a, b]): [string, string] => [a, b])]}
              facts={[...(now.src ? [factOf({ text: now.text, src: now.src })] : []), ...thing.facts.map(factOf)]}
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
              <Tool label="View options" aria-expanded={pop} onClick={() => setPop((p) => !p)} data-testid="climate-options"><SlidersHorizontal aria-hidden /></Tool>
              <Tool className="xp-small" label={side ? 'Hide the information' : 'Show the information'} aria-expanded={side} onClick={() => setSide((n) => !n)} data-testid="climate-info"><PanelRight aria-hidden /></Tool>
              <HideTool className="xp-small" onHide={() => setClear(true)} />
              {pop ? (
                <div className="xp-pop xp-glass xp-rise space-y-3.5" role="group" aria-label="View options">
                  <div className="flex flex-wrap gap-1.5">
                    {([['names', 'Names'], ['spin', 'Move by itself']] as const).map(([k, label]) => (
                      <button key={k} type="button" role="checkbox" aria-checked={look[k]} onClick={() => change({ [k]: !look[k] })} className={cn(chip, look[k] ? 'border-transparent bg-[#1f7a5c] text-white' : 'border-border bg-surface text-text-muted')}>{label}</button>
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
            <nav key={mode} aria-label={MODES.find((m) => m[0] === mode)![1]} className="xp-row xp-glass" data-testid="climate-dock">
              <button type="button" onClick={() => (tour.on ? tour.stop() : tour.start())} aria-pressed={tour.on} data-testid="climate-tour" className="xp-chip bg-gradient-to-br from-[#146b5a] to-[#c2682d]" style={{ '--xp-c': '#ffb36b' } as React.CSSProperties}>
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
            <div className="xp-glass flex w-full max-w-2xl flex-col gap-0.5 rounded-2xl px-3 py-1.5" role="group" aria-label={`From ${thing.ends[0]} to ${thing.ends[1]}`}>
              <div className="flex items-center gap-3">
                <button type="button" aria-label={plays ? 'Pause' : 'Play'} title={plays ? 'Pause' : 'Play'} onClick={() => { if (!plays && part === 1) setPart(0); setPlays((p) => !p); }} data-testid="climate-play" className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-white/10 text-white hover:bg-white/25">{plays ? <Pause aria-hidden className="size-4.5" /> : <Play aria-hidden className="size-4.5" />}</button>
                <span className="shrink-0 text-meta font-normal text-slate-200">{thing.ends[0]}</span>
                <input type="range" aria-label={`From ${thing.ends[0]} to ${thing.ends[1]}`} aria-valuetext={where} min={0} max={1000} value={Math.round(part * 1000)} onChange={(e) => { setPlays(false); setPart(Number(e.target.value) / 1000); }} className="sol-range min-w-0 flex-1" data-testid="climate-part" />
                <span className="shrink-0 text-right text-meta font-normal text-slate-200">{thing.ends[1]}</span>
              </div>
              <p className="flex items-center justify-center gap-2 text-center text-meta font-normal text-[#ffe0bd]">
                <span data-testid="climate-where">{where}</span>
                {open === 'warming' ? <Scale /> : null}
              </p>
            </div>
          </div>

          {side ? (
            <aside aria-label="Information" className="xp-panel sol-glass" data-tall={tall || undefined}>
              <div className="flex h-13 shrink-0 items-center gap-1 border-b border-border px-2">
                <div role="tablist" aria-label="Information" className="flex min-w-0 flex-1 gap-1 overflow-x-auto [scrollbar-width:none]">
                  {(Object.keys(WORDS) as Words[]).map((w) => {
                    const [label, Icon] = WORDS[w];
                    return (
                      <button key={w} type="button" role="tab" aria-selected={words === w} onClick={() => setWords(w)} className={cn('flex h-9 shrink-0 items-center gap-1.5 rounded-xl px-2.5 text-label', words === w ? 'bg-[#1f7a5c] text-white' : 'text-text-muted hover:text-text')}>
                        <Icon aria-hidden className="size-4" /> {label}
                      </button>
                    );
                  })}
                </div>
                <span className="xp-small"><Mini label={tall ? 'Smaller panel' : 'Larger panel'} onClick={() => setTall((t) => !t)}>{tall ? <ChevronDown aria-hidden /> : <ChevronUp aria-hidden />}</Mini></span>
                <Mini label="Close the panel" onClick={() => setSide(false)} data-testid="climate-close"><X aria-hidden /></Mini>
              </div>
              <div ref={panel} className="sol-scroll min-h-0 flex-1 space-y-3 p-3 md:p-4" data-testid="climate-panel">
                {words === 'open' ? (
                  <>
                    <h2 className="text-h2 text-text">{thing.name}</h2>
                    <Para>{thing.text}</Para>
                    {steps(thing).length ? (
                      <ol className="space-y-2">
                        {steps(thing).map(([to, title, text], i) => (
                          <li key={title}>
                            <button type="button" aria-pressed={thing.steps ? at === i : Math.abs(part - to) < 0.02} onClick={() => { setPlays(false); setPart(to); }} style={{ '--sol-c': thing.colour } as React.CSSProperties} className="sol-card sol-press flex w-full gap-3 p-3 text-left text-body text-text aria-pressed:border-[var(--sol-c)]"><strong className="shrink-0">{title}</strong>{text}</button>
                          </li>
                        ))}
                      </ol>
                    ) : null}
                    <dl className="sol-card divide-y divide-[#2a3566]">
                      {([['Kind', thing.kind], ...thing.figures] as const).map(([k, v]) => (
                        <div key={k} className="grid grid-cols-2 items-baseline gap-3 px-3.5 py-2.5">
                          <dt className="text-label font-normal text-text-muted">{k}</dt>
                          <dd className="text-right text-label font-semibold text-text">{v}</dd>
                        </div>
                      ))}
                    </dl>
                    {thing.mode === 'years' ? <Bars thing={thing} part={part} onPick={(p) => { setPlays(false); setPart(p); }} /> : null}
                    {thing.mode === 'sea' ? <Para>The raised sea fills every place that lies lower, also behind dikes and walls. Tides, storms and sinking land are left out. The heights can be wrong by several metres, so this is no flood map.</Para> : null}
                    <Head>Facts</Head>
                    {thing.facts.map((f) => (
                      <div key={f.text} className="sol-card space-y-1.5 p-3.5">
                        <Para>{f.text}</Para>
                        <p className="text-meta font-normal text-text-subtle">Source: <a href={CLIMATE_SOURCES[f.src].url} target="_blank" rel="noreferrer" className="underline underline-offset-2 hover:text-text">{CLIMATE_SOURCES[f.src].name}</a></p>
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
                            <span className="min-w-0"><span className="block text-body font-semibold text-text">{t.name}</span><span className="block text-label font-normal text-text-muted">{t.kind}</span></span>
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

/** Where it stands when nothing moves by itself. */
const resting = (t: ClimateThing) => (t.mode === 'years' || t.id === 'greenhouse' ? 1 : t.mode === 'works' ? 0.5 : t.mode === 'seasons' ? 8 / 11 : 0); // prettier-ignore
const years = (t: ClimateThing) => t.id === 'warming' ? ([CLIMATE_FROM, CLIMATE_WARMER, warmText] as const) : ([CLIMATE_ICE_FROM, CLIMATE_ICE, iceText] as const); // prettier-ignore
/** The same words as the 3D picture says, for when there is none. */
function whereText(t: ClimateThing, part: number) {
  if (t.mode === 'years') {
    const [from, list, text] = years(t);
    return text(from + Math.round(part * (list.length - 1)));
  }
  if (t.mode === 'seasons') return monthText(Math.round(part * 11));
  if (t.mode === 'sea') return metresText(climateMetres(part));
  return `Step ${stepAt(t, part) + 1} of ${t.steps!.length}`;
}
const steps = (t: ClimateThing): (readonly [to: number, title: string, text: string])[] =>
  t.steps
    ? t.steps.map((s, i) => [middleOf(t, i), `${i + 1}`, s])
    : t.mode === 'sea'
      ? ([[0, 'as it is'], [1, 'about the most that is likely by 2100'], [7, 'all ice of Greenland'], [CLIMATE_SEA_TOP, 'all ice on land']] as const).map(([m, s]) => [Math.cbrt(m / CLIMATE_SEA_TOP), metresText(m), s])
      : (MONTH_WORDS[t.id] ?? []).map((s, i) => [i / 11, s.split(':')[0]!.slice(0, 3), s.split(': ')[1]!]); // prettier-ignore

/** Every year as a bar; a press goes there. */
function Bars({ thing, part, onPick }: { thing: ClimateThing; part: number; onPick: (part: number) => void }) {
  const [from, list, text] = years(thing);
  const top = Math.max(...list);
  const low = Math.min(0, ...list);
  const now = Math.round(part * (list.length - 1));
  return (
    <figure className="sol-card space-y-2 p-3.5">
      <figcaption className="text-label font-normal text-text-muted">{thing.id === 'warming' ? 'Degrees warmer than the average of the 1980s, whole Earth' : 'Sea with ice in September, million square kilometres'}</figcaption>
      <div className="flex h-28 items-stretch gap-px" role="group" aria-label="Years">
        {list.map((v, i) => (
          <button key={i} type="button" tabIndex={-1} aria-label={text(from + i)} title={text(from + i)} onClick={() => onPick(i / (list.length - 1))} className="relative min-w-0 flex-1 hover:bg-white/10">
            <span className="absolute inset-x-0 rounded-sm" style={{ bottom: `${((Math.min(0, v) - low) / (top - low)) * 100}%`, height: `${Math.max(1.5, (Math.abs(v) / (top - low)) * 100)}%`, background: i === now ? '#fff' : thing.id === 'ice' ? '#7cc8f5' : v < 0 ? '#5aa2ff' : v > 0.5 ? '#ff6a4a' : '#ffb35c' }} />
          </button>
        ))}
      </div>
      <p className="text-meta font-normal text-text-subtle">{text(from + now)}. Worked out from <a href="https://www.earthdata.nasa.gov/engage/open-data-services-software/earthdata-developer-portal/gibs-api" target="_blank" rel="noreferrer" className="underline underline-offset-2 hover:text-text">NASA GIBS</a> maps: {thing.id === 'warming' ? 'MERRA-2, air 2 metres above the ground' : 'AMSR-E and AMSR2, five days of each September'}.</p>
    </figure>
  );
} // prettier-ignore

/** What the colours of the warming Earth mean. */
const Scale = () => (
  <span className="flex items-center gap-1.5 text-slate-200" data-testid="climate-scale">
    −1° <span aria-hidden className="h-2 w-28 rounded-full" style={{ background: 'linear-gradient(90deg,#3a68f2,#8cd9ff 18%,#8a94a6 25%,#ffdb6b 32%,#ff8c29 50%,#e6211a 74%,#730538)' }} /> +3°
  </span>
); // prettier-ignore

/** The thing in small: a coast out of its picture, or a sign. */
function Small({ thing, big }: { thing: ClimateThing; big?: boolean }) {
  const size = big ? 'size-10' : 'size-7';
  if (thing.mode === 'sea')
    return <span aria-hidden className={cn('shrink-0 rounded-full border-2 border-white/70 bg-cover bg-center', size)} style={{ backgroundImage: `url(${learnFile('/learn/climate/sheet.webp')})`, backgroundSize: '300% 300%', backgroundPosition: `${(COASTS.indexOf(thing.id) % 3) * 50}% ${Math.floor(COASTS.indexOf(thing.id) / 3) * 50}%` }} />;
  const c = thing.colour;
  return (
    <svg aria-hidden viewBox="0 0 28 28" className={cn('shrink-0', size)}>
      {thing.id === 'cyclone' ? (
        <><path d="M14 14m-3 0a3 3 0 1 0 6 0a3 3 0 1 0-6 0M11 14C9 6 17 2 24 6M17 14c2 8-6 12-13 8" fill="none" stroke={c} strokeWidth="2.6" strokeLinecap="round" /></>
      ) : thing.id === 'water' ? (
        <path d="M14 3c4 6 8 9 8 14a8 8 0 0 1-16 0c0-5 4-8 8-14z" fill={c} />
      ) : (
        <><circle cx="14" cy="14" r="11" fill="#1c5f8f" /><path d="M8 8c4-3 6 0 9 0s2 4-1 5-2 4-5 4-5-6-3-9zM18 17c3-1 4 0 4 2s-3 4-5 3 0-4 1-5z" fill="#4fae62" /><circle cx="14" cy="14" r="12" fill="none" stroke={c} strokeWidth="2.4" />{thing.id === 'ice' || thing.id === 'polar' ? <path d="M5.5 7a11 11 0 0 1 17 0c-4 3-13 3-17 0z" fill="#fff" /> : null}</>
      )}
    </svg>
  );
} // prettier-ignore
const COASTS = CLIMATE_THINGS.filter((t) => t.mode === 'sea').map((t) => t.id);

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
    <div className="space-y-3" data-testid="climate-about">
      <Head>Measured</Head>
      <ul className={list}>
        <li>How much warmer or colder each place is than in the 1980s: NASA’s MERRA-2, which joins measurements of the whole Earth with a weather model. The colours show the average of five years, the number below the slider one year. NASA’s record of thermometers gives slightly other numbers, and over India this map shows less warming than measurements there do.</li>
        <li>Ice on the Arctic Ocean: satellites that see through clouds and night, five days of every September. Right over the pole they see nothing, so ice is filled in there.</li>
        <li>Snow, ice and plants of the twelve months of 2024: NASA’s Terra satellite and AMSR2. In the polar night of December and January the far north takes the snow of the month beside it.</li>
        <li>Heights of the coasts: Terrain Tiles, from radar and other surveys. They can be wrong by several metres and may show roofs and trees. The pictures are Landsat’s of about 1999.</li>
        <li>Every fact, with its source. Checked {dateText(CLIMATE_CHECKED)}.</li>
      </ul>
      <Head>Worked out</Head>
      <ul className={list}>
        <li>The raised sea. It fills all land that lies lower, as in a bath. A real sea is held back by dikes, rises more slowly, and comes further in a storm. It is no forecast and no flood map.</li>
        <li>Between two years or two months the picture is mixed.</li>
      </ul>
      <Head>Drawn</Head>
      <ul className={list}>
        <li>Hills on the warming Earth, the thickness and the cracks of the ice. Low land on the coasts is drawn much too tall, high mountains too low.</li>
        <li>The greenhouse effect, the water cycle and the cyclone. Their sizes and speeds are not to scale.</li>
      </ul>
      <Para>Nothing here is live.</Para>
    </div>
  );
} // prettier-ignore

/** Without 3D: the map or picture itself. */
function Flat({ thing }: { thing: ClimateThing }) {
  const picture = thing.mode === 'sea' ? `/learn/climate/${thing.id}.webp` : thing.mode === 'seasons' ? '/learn/climate/month-09.webp' : thing.mode === 'years' ? '/learn/img/satellite-2048.webp' : null;
  return (
    <div className="flex h-full items-center justify-center bg-[radial-gradient(circle_at_50%_40%,#123a44,#03070c)]" data-testid="climate-flat">
      {picture ? <img src={learnFile(picture)} alt={thing.name} className="size-full object-contain" /> : <span className="[&>*]:!size-64"><Small thing={thing} big /></span>}
    </div>
  );
} // prettier-ignore
