'use client';
import * as React from 'react';
import { inConnect } from '@/lib/connect-mode';
import { ArrowLeft, CalendarDays, Check, Lightbulb, Radio, RefreshCw, Rocket, Trophy } from 'lucide-react'; // prettier-ignore
import {
  LEARN_LEVELS, MISSION_STATES, SOLAR_BODIES, SOLAR_DWARFS, SOLAR_PLANETS, SOLAR_QUIZZES,
  SPACE_FACTS, SPACE_MILESTONES, SPACE_MYTHS, solarBody, spaceMissions, type LearnLevel,
  type MissionState, type SolarBody, type SolarQuizId, type SpaceMission,
} from '@sampledge/contracts'; // prettier-ignore
import { Button, cn } from '@sampledge/ui';
import { AU_KM, MEASURED, SKY_FROM, SKY_TO, distanceBetween, distanceCurve, type Distance, type Exactness } from '@/lib/solar-sky'; // prettier-ignore
import { Ring, useKit } from '../kit';
import { useMine } from '../me';
import { QUIZ_ICON, type RoundAsk } from '../quiz';
import { compareRows, differences } from './compare';
import { Photo } from './panels';
import { Choices, Globe, Head, Item, Keep, Para, Rows, Source, dateText, factText, fieldClass, lightTime, num, sourceOf } from './parts'; // prettier-ignore

// ─── distances ──────────────────────────────────────────────────────────────

const EXACT: Record<Exactness, [label: string, text: string]> = {
  model: ['Precise to within about 0.1%', 'Calculated on this device from a tested model of how the planets move, and rounded to match. It is not measured live.'],
  ellipse: ['Approximate', 'From one fixed path that JPL published. The pull of the planets is left out, so it grows less exact far from 2026.'],
  parent: ['Approximate', 'Where this moon stands on its path is only an illustration.'],
}; // prettier-ignore
const localInput = (ms: number) => {
  const d = new Date(ms);
  return new Date(ms - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
};
/** No more digits than the calculation is good for. */
const honest = (n: number, d: Distance) =>
  num(Number(n.toPrecision(d.exact === 'model' ? 5 : 3)), n < 100 ? 4 : 0);
/** What a distance is like, in things people know. */
function likeWhat(km: number): string {
  const moon = km / 384_400;
  const years = km / (900 * 24 * 365.25);
  return `${num(moon, moon < 10 ? 1 : 0)} times the average distance to the Moon. A passenger jet at 900 km/h would need about ${years < 1 ? `${num(years * 365.25, 0)} days` : `${num(years, 0)} years`}.`;
}

export interface DistanceState {
  a: string;
  b: string;
  mode: 'now' | 'date';
  at: number;
}
export function DistancePanel({ value, onChange }: { value: DistanceState; onChange: (v: DistanceState) => void }) {
  const [tick, setTick] = React.useState(() => Date.now());
  React.useEffect(() => {
    if (value.mode !== 'now') return;
    const t = setInterval(() => setTick(Date.now()), 5000);
    return () => clearInterval(t);
  }, [value.mode]);
  const { a, b } = value;
  const ms = value.mode === 'now' ? tick : value.at;
  const d = React.useMemo(() => (a === b ? null : distanceBetween(a, b, ms)), [a, b, ms]);
  const day = Math.floor(ms / 864e5) * 864e5;
  const curve = React.useMemo(() => (a === b ? null : distanceCurve(a, b, day)), [a, b, day]);
  const names = [solarBody(a)!, solarBody(b)!] as const;
  const id = React.useId();
  const pick = (k: 'a' | 'b', label: string) => (
    <div>
      <label htmlFor={`${id}${k}`} className="mb-1 block text-label text-text">{label}</label>
      <select id={`${id}${k}`} value={value[k]} onChange={(e) => onChange({ ...value, [k]: e.target.value })} className={fieldClass} data-testid={`solar-distance-${k}`}>
        {MEASURED.map((x) => <option key={x} value={x}>{solarBody(x)!.name}</option>)}
      </select>
    </div>
  );
  return (
    <div className="space-y-3" data-testid="solar-distance">
      <div className="grid grid-cols-2 gap-3">
        {pick('a', 'From')}
        {pick('b', 'To')}
      </div>
      <Choices label="When" value={value.mode} onChange={(mode) => onChange({ ...value, mode, at: mode === 'date' ? ms : value.at })} options={[['now', 'Current distance'], ['date', 'Custom date']]} />
      {value.mode === 'date' ? (
        <div>
          <label htmlFor={`${id}t`} className="mb-1 block text-label text-text">Date and time on your clock</label>
          <input id={`${id}t`} type="datetime-local" value={localInput(value.at)} min="1900-01-02T00:00" max="2099-12-31T00:00" onChange={(e) => { const t = new Date(e.target.value).getTime(); if (t >= SKY_FROM && t <= SKY_TO) onChange({ ...value, at: t }); }} className={fieldClass} data-testid="solar-distance-date" />
        </div>
      ) : null}
      {!d ? (
        <Para>Choose two different worlds.</Para>
      ) : (
        <>
          <div className="sol-card p-4" aria-live="polite">
            <p className="text-label font-normal text-text-muted">{names[0].name} to {names[1].name}, {new Date(ms).toLocaleString('en', { dateStyle: 'long', timeStyle: 'short' })}</p>
            <p className="mt-1 text-h1 tabular-nums text-[#48e0d0]" data-testid="solar-distance-km">{honest(d.km, d)} km</p>
            <p className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-label text-text">
              <Check aria-hidden className="size-3.5" /> {EXACT[d.exact][0]}
            </p>
            <p className="mt-2 text-meta font-normal text-text-muted">{EXACT[d.exact][1]}</p>
          </div>
          <Rows rows={[['Astronomical units', `${honest(d.au, d)} AU`, '1 AU is 149.6 million km, about the average from Earth to the Sun'], ['Miles', `${honest(d.miles, d)} miles`], ['Light needs', lightTime(d.light), 'So a radio signal takes as long, one way']]} />
          <Beam pair={names} d={d} />
          {curve ? <Curve curve={curve} ms={ms} /> : null}
          <Head>What does it mean?</Head>
          <Para>{likeWhat(d.km)}</Para>
          <Para>Both worlds move at their own speed, so the distance is different every day. It is measured between their centres.</Para>
          <Source s={sourceOf(d.exact === 'model' ? 'engine' : 'jplsmall')} />
        </>
      )}
    </div>
  );
} // prettier-ignore

/** A pulse of light on its way from one to the other. */
function Beam({ pair, d }: { pair: readonly [SolarBody, SolarBody]; d: Distance }) {
  return (
    <figure className="sol-card p-4">
      <div className="flex items-center gap-3">
        <Globe id={pair[0].id} size={30} turn />
        <span aria-hidden className="relative h-6 flex-1">
          <span className="absolute inset-x-0 top-1/2 border-t border-dashed border-[#48e0d0]/60" />
          <span className="sol-ray absolute top-1/2 h-1.5 w-8 -translate-x-1/2 -translate-y-1/2 rounded-full bg-gradient-to-r from-transparent to-white" />
        </span>
        <Globe id={pair[1].id} size={30} turn />
      </div>
      <figcaption className="mt-2 text-center text-meta font-normal text-text-muted">
        Light really needs {lightTime(d.light)}. Here it is speeded up, and the balls are not to scale.
      </figcaption>
    </figure>
  );
} // prettier-ignore

function Curve({ curve, ms }: { curve: ReturnType<typeof distanceCurve>; ms: number }) {
  const { list, near, far } = curve;
  const [t0, t1] = [list[0]!.t, list.at(-1)!.t];
  const top = far.au * 1.08;
  const x = (t: number) => 8 + ((t - t0) / (t1 - t0)) * 304;
  const y = (au: number) => 104 - (au / top) * 92;
  const day = (t: number) => dateText(new Date(t).toISOString());
  const here = list.reduce((m, p) => (Math.abs(p.t - ms) < Math.abs(m.t - ms) ? p : m));
  return (
    <figure className="sol-card p-3.5">
      <figcaption className="text-label text-text">How it changes over two years</figcaption>
      <svg viewBox="0 0 320 112" className="mt-2 w-full" role="img" aria-label={`Nearest ${num(near.au, 2)} AU on ${day(near.t)}, farthest ${num(far.au, 2)} AU on ${day(far.t)}`}>
        <line x1="8" x2="312" y1="104" y2="104" stroke="#43529a" />
        <path d={`M${list.map((p) => `${x(p.t).toFixed(1)} ${y(p.au).toFixed(1)}`).join('L')}L312 104L8 104Z`} fill="#42b9ff" opacity=".14" />
        <path d={`M${list.map((p) => `${x(p.t).toFixed(1)} ${y(p.au).toFixed(1)}`).join('L')}`} fill="none" stroke="#42b9ff" strokeWidth="2" />
        <circle cx={x(near.t)} cy={y(near.au)} r="4" fill="#48e0d0" />
        <circle cx={x(far.t)} cy={y(far.au)} r="4" fill="#ffc857" />
        <line x1={x(ms)} x2={x(ms)} y1="8" y2="104" stroke="#f5f7ff" strokeDasharray="3 3" />
        <circle cx={x(ms)} cy={y(here.au)} r="4.5" fill="#f5f7ff" />
      </svg>
      <ul className="mt-2 space-y-1 text-label font-normal text-text-muted">
        <li><span aria-hidden className="mr-2 inline-block size-2.5 rounded-full bg-[#48e0d0]" />Nearest in this time: about {num((near.au * AU_KM) / 1e6)} million km, {day(near.t)}</li>
        <li><span aria-hidden className="mr-2 inline-block size-2.5 rounded-full bg-[#ffc857]" />Farthest in this time: about {num((far.au * AU_KM) / 1e6)} million km, {day(far.t)}</li>
      </ul>
    </figure>
  );
} // prettier-ignore

// ─── side by side ───────────────────────────────────────────────────────────

export const COMPARABLE = [...SOLAR_PLANETS, ...SOLAR_DWARFS, solarBody('moon')!];
const MOST = 4;
export function ComparePanel({ ids, onChange, onBody }: { ids: string[]; onChange: (ids: string[]) => void; onBody: (id: string) => void }) {
  const { policy } = useKit();
  const list = ids.map((id) => solarBody(id)!).filter(Boolean);
  const pairs = list.length === 2 ? differences(list[0]!, list[1]!, policy) : null;
  return (
    <div className="space-y-3" data-testid="solar-compare">
      <Para>Choose two to four worlds. The picture shows them at one common scale.</Para>
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Worlds to compare">
        {COMPARABLE.map((b) => {
          const on = ids.includes(b.id);
          return (
            <button key={b.id} type="button" aria-pressed={on} disabled={on ? ids.length <= 2 : ids.length >= MOST} onClick={() => onChange(on ? ids.filter((x) => x !== b.id) : [...ids, b.id])} className={cn('inline-flex min-h-9 items-center gap-2 rounded-full border px-3 text-label disabled:cursor-not-allowed', on ? 'border-transparent bg-[#5b3cc4] text-white' : 'border-border bg-surface text-text-muted hover:text-text disabled:opacity-45')}>
              <Globe id={b.id} size={b.id === 'saturn' ? 10 : 14} /> {b.name}
            </button>
          );
        })}
      </div>
      {compareRows(policy).map((r) => {
        const top = Math.max(...list.map((b) => r.value(b) ?? 0));
        return (
          <section key={r.id} className="sol-card p-3.5" aria-label={r.label}>
            <h3 className="text-label text-text">{r.label}</h3>
            <ul className="mt-2 space-y-2">
              {list.map((b, i) => (
                <li key={b.id}>
                  <p className="flex items-baseline justify-between gap-3 text-label font-normal text-text-muted">
                    <button type="button" onClick={() => onBody(b.id)} className="hover:text-text hover:underline">{b.name}</button>
                    <span className="text-right font-semibold tabular-nums text-text">{r.show(b)}</span>
                  </p>
                  {r.bar ? (
                    <span aria-hidden className="mt-1 block h-2 overflow-hidden rounded-full bg-[#0a1026]">
                      <span key={ids.join()} className="sol-grow block h-full min-w-[2px] rounded-full" style={{ width: `${((r.value(b) ?? 0) / (top || 1)) * 100}%`, background: b.colour, animationDelay: `${i * 80}ms` }} />
                    </span>
                  ) : null}
                </li>
              ))}
            </ul>
          </section>
        );
      })}
      {pairs ? (
        <>
          <Head>What makes them different</Head>
          {pairs.why ? <Para>{pairs.why}</Para> : null}
          <ul className="sol-card list-disc space-y-1.5 py-3 pl-8 pr-4 text-body text-[#dbe2fb]">
            {pairs.lines.map((l) => <li key={l}>{l}</li>)}
          </ul>
        </>
      ) : null}
      <p className="text-meta font-normal text-text-subtle">Bars start at zero. Mass is how much matter there is; gravity is how strongly it pulls.</p>
      <Source s={sourceOf('sheet')} />
    </div>
  );
} // prettier-ignore

// ─── missions ───────────────────────────────────────────────────────────────

const STATE_TONE: Record<MissionState, string> = { active: '#48e0d0', travelling: '#42b9ff', ended: '#b9c4e8' }; // prettier-ignore
const State = ({ m }: { m: SpaceMission }) => (
  <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-1 text-meta" style={{ color: STATE_TONE[m.state] }}>
    <Radio aria-hidden className="size-3" /> {MISSION_STATES[m.state]}
  </span>
); // prettier-ignore
export function MissionsPanel({ open, onOpen, onBody }: { open: string | null; onOpen: (id: string | null) => void; onBody: (id: string) => void }) {
  const { policy } = useKit();
  const all = React.useMemo(() => spaceMissions(policy).sort((a, b) => a.launch.localeCompare(b.launch)), [policy]);
  const [show, setShow] = React.useState<'all' | MissionState | 'time'>('all');
  const m = all.find((x) => x.id === open);
  if (m) {
    const worlds = SOLAR_BODIES.filter((b) => b.missions?.includes(m.id));
    return (
      <div className="lh-page space-y-3" style={{ '--sol-c': m.colour } as React.CSSProperties} data-testid="solar-mission">
        <Button size="sm" variant="secondary" onClick={() => onOpen(null)}><ArrowLeft aria-hidden /> All missions</Button>
        <div className="flex items-start gap-3">
          <h2 className="min-w-0 flex-1 text-h1" style={{ color: m.colour }}>{m.name}</h2>
          <Keep id={`mission:${m.id}`} name={m.name} />
        </div>
        <State m={m} />
        <Photo id={m.id} alt={m.name} />
        <Rows rows={[['Agency', m.agency], ['Launched', dateText(m.launch)], ['Destination', m.to], ['Status', MISSION_STATES[m.state], `Checked ${dateText(m.asOf)}`]]} />
        <Head>What it was made for</Head>
        <Para>{m.aim}</Para>
        <Head>Now</Head>
        <Para>{m.now}</Para>
        <Head>{m.state === 'travelling' ? 'So far' : 'What it found'}</Head>
        <ul className="sol-card list-disc space-y-1.5 py-3 pl-8 pr-4 text-body text-[#dbe2fb]">{m.found.map((f) => <li key={f}>{f}</li>)}</ul>
        {worlds.length ? <Head>Worlds it studied</Head> : null}
        <div className="flex flex-wrap gap-2">
          {worlds.map((b) => <Button key={b.id} size="sm" variant="secondary" onClick={() => onBody(b.id)}><Globe id={b.id} size={b.id === 'saturn' ? 10 : 14} /> {b.name}</Button>)}
        </div>
        <Source s={sourceOf(m.src)} />
      </div>
    );
  }
  const list = all.filter((x) => show === 'all' || x.state === show);
  const steps = [...SPACE_MILESTONES.map((x) => ({ at: x.day ?? `${x.year}`, text: x.text, id: '' })), ...all.map((x) => ({ at: x.launch, text: `${x.name} is launched.`, id: x.id }))].sort((a, b) => a.at.localeCompare(b.at));
  return (
    <div className="space-y-3" data-testid="solar-missions">
      <Choices label="Show" value={show} onChange={setShow} options={[['all', 'All'], ['active', 'Working'], ['travelling', 'On its way'], ['ended', 'Ended'], ['time', 'Timeline']]} />
      {show === 'time' ? (
        <ol className="relative ml-2 space-y-4 border-l-2 border-[#43529a] pl-5">
          {steps.map((s) => (
            <li key={s.at + s.text} className="relative">
              <span aria-hidden className={cn('absolute -left-[27px] top-1 size-3 rounded-full border-2 border-[#050816]', s.id ? 'bg-[#42b9ff]' : 'bg-[#ffc857]')} />
              <p className="text-label text-[#ffc857]">{s.at.length > 4 ? dateText(s.at) : s.at}</p>
              {s.id ? <button type="button" onClick={() => onOpen(s.id)} className="text-left text-body text-text underline decoration-[#43529a] underline-offset-4 hover:decoration-current">{s.text}</button> : <p className="text-body text-text">{s.text}</p>}
            </li>
          ))}
        </ol>
      ) : (
        list.map((x) => (
          <Item key={x.id} title={x.name} text={`${x.agency}, ${x.launch.slice(0, 4)}. ${x.to}.`} colour={x.colour} onClick={() => onOpen(x.id)} end={<State m={x} />} />
        ))
      )}
      <p className="text-meta font-normal text-text-subtle">Each status shows the day it was last checked. It is not live.</p>
    </div>
  );
} // prettier-ignore

// ─── discover ───────────────────────────────────────────────────────────────

export function DiscoverPanel({ onOpen }: { onOpen: (id: string) => void }) {
  const day = Math.floor((Date.now() - new Date().getTimezoneOffset() * 60_000) / 864e5);
  const today = SPACE_FACTS[day % SPACE_FACTS.length]!;
  const planet = SOLAR_PLANETS[(day * 3) % 8]!;
  const did = planet.facts[day % planet.facts.length]!;
  const [at, setAt] = React.useState(() => Math.floor(Math.random() * SPACE_FACTS.length));
  const [told, setTold] = React.useState(false);
  const [myth, setMyth] = React.useState(0);
  const { me } = useMine();
  const saved = me.saved.filter((s) => s.kind === 'space');
  const f = SPACE_FACTS[at]!;
  const m = SPACE_MYTHS[myth]!;
  const open = (id?: string) => (id ? <Button size="sm" variant="secondary" onClick={() => onOpen(id)}>See it</Button> : null);
  return (
    <div className="space-y-4" data-testid="solar-discover">
      <section className="sol-card space-y-2 p-4">
        <p className="flex items-center gap-2 text-label text-[#ffc857]"><CalendarDays aria-hidden className="size-4" /> Fact of the day</p>
        <p className="text-h3 text-text">{today.ask}</p>
        <Para>{today.text}</Para>
        <div className="flex items-center justify-between gap-2">{open(today.open)}<Keep small id={`fact:${today.id}`} name={`${today.ask} ${today.text}`} /></div>
        <Source s={sourceOf(today.src)} />
      </section>
      <button type="button" onClick={() => onOpen(planet.id)} className="sol-card sol-press flex w-full items-center gap-4 p-4 text-left">
        <Globe id={planet.id} size={64} turn className={planet.id === 'saturn' ? 'mx-6' : ''} />
        <span className="min-w-0">
          <span className="block text-label text-[#48e0d0]">Planet of the day</span>
          <span className="block text-h2 text-text">{planet.name}</span>
          <span className="block text-label font-normal text-text-muted">Did you know? {did.text}</span>
        </span>
      </button>
      <section className="sol-card space-y-2 p-4">
        <p className="flex items-center gap-2 text-label text-[#42b9ff]"><Lightbulb aria-hidden className="size-4" /> Guess first</p>
        <p className="text-h3 text-text">{f.ask}</p>
        <div className="min-h-20" aria-live="polite">{told ? <><Para>{f.text}</Para><Source s={sourceOf(f.src)} className="mt-1" /></> : null}</div>
        <div className="flex flex-wrap items-center gap-2">
          {told ? open(f.open) : <Button size="sm" onClick={() => setTold(true)}>Show the answer</Button>}
          <Button size="sm" variant="secondary" onClick={() => { setAt((n) => (n + 1 + Math.floor(Math.random() * (SPACE_FACTS.length - 1))) % SPACE_FACTS.length); setTold(false); }}><RefreshCw aria-hidden /> Another</Button>
          <span className="ml-auto"><Keep small id={`fact:${f.id}`} name={`${f.ask} ${f.text}`} /></span>
        </div>
      </section>
      <section className="sol-card space-y-2 p-4">
        <p className="text-label text-[#ff9dbc]">Myth or science</p>
        <p className="text-h3 text-text">“{m.myth}”</p>
        <Para><strong>What science says:</strong> {m.truth}</Para>
        <div className="flex flex-wrap gap-2">{open(m.open)}<Button size="sm" variant="secondary" onClick={() => setMyth((n) => (n + 1) % SPACE_MYTHS.length)}>Next myth</Button></div>
        <Source s={sourceOf(m.src)} />
      </section>
      <Head>Latest milestones</Head>
      <ul className="space-y-2">
        {[...SPACE_MILESTONES].reverse().slice(0, 4).map((x) => (
          <li key={x.text} className="sol-card p-3.5"><p className="text-label text-[#ffc857]">{x.day ? dateText(x.day) : x.year}</p><p className="text-body text-text">{x.text}</p></li>
        ))}
      </ul>
      <Head>Your favourites</Head>
      {saved.length ? (
        saved.map((s) => (
          <div key={s.id} className="sol-card flex items-center gap-3 p-3.5">
            <p className="min-w-0 flex-1 text-body text-text">{factText(s.id) ?? s.name}</p>
            {s.id.startsWith('fact:') ? null : <Button size="sm" variant="secondary" onClick={() => onOpen(s.id)}>Open</Button>}
            <Keep small id={s.id} name={s.name} />
          </div>
        ))
      ) : (
        <Para>Press the heart beside a world, a mission or a fact to keep it here.</Para>
      )}
    </div>
  );
} // prettier-ignore

// ─── quizzes ────────────────────────────────────────────────────────────────

export function QuizPanel({ onRound }: { onRound: (a: RoundAsk) => void }) {
  const { me, call } = useMine();
  const [level, setLevel] = React.useState<LearnLevel>('beginner');
  const ids = Object.keys(SOLAR_QUIZZES) as SolarQuizId[];
  const mine = me.results.filter((r) => r.quiz in SOLAR_QUIZZES);
  const right = mine.reduce((n, r) => n + r.right, 0);
  const total = mine.reduce((n, r) => n + r.total, 0);
  const points = mine.reduce((n, r) => n + r.right * LEARN_LEVELS[r.level].points, 0);
  const done = ids.filter((q) => mine.some((r) => r.quiz === q)).length;
  return (
    <div className="space-y-3" data-testid="solar-quizzes">
      {call ? (
        <div className="sol-card flex items-center gap-4 p-4">
          <Ring part={done / ids.length} size={76} label={`${done} of ${ids.length} space quizzes finished`}>{done}/{ids.length}</Ring>
          <dl className="grid min-w-0 flex-1 grid-cols-2 gap-x-3 gap-y-1.5 text-label">
            {[['Rounds', num(mine.length, 0)], ['Correct', `${right} of ${total}`], ['Accuracy', total ? `${num((right / total) * 100, 0)}%` : '–'], ['Points', num(points, 0)]].map(([k, v]) => (
              <div key={k}><dt className="font-normal text-text-muted">{k}</dt><dd className="tabular-nums text-text">{v}</dd></div>
            ))}
          </dl>
        </div>
      ) : (
        <Para>You can practise here without an account. Sign in to collect points and badges.</Para>
      )}
      <Choices label="Level" value={level} onChange={setLevel} options={(Object.keys(LEARN_LEVELS) as LearnLevel[]).map((l) => [l, LEARN_LEVELS[l].label] as const)} />
      {ids.map((q) => {
        const Icon = QUIZ_ICON[q];
        const best = Math.max(0, ...mine.filter((r) => r.quiz === q && r.level === level).map((r) => r.right));
        return (
          <Item key={q} title={SOLAR_QUIZZES[q].label} text={SOLAR_QUIZZES[q].text} art={<span className="lh-fill flex size-11 items-center justify-center rounded-xl"><Icon aria-hidden className="size-5" /></span>} onClick={() => onRound({ quiz: q, level })} end={best ? <span className="flex items-center gap-1 text-label text-[#ffc857]"><Trophy aria-hidden className="size-4" /> {best}/10</span> : <Rocket aria-hidden className="size-5 text-text-muted" />} />
        );
      })}
      {call ? <p className="text-meta font-normal text-text-subtle">From your last {me.results.length} rounds in {inConnect('My Learning Hub')}. Points, streak and badges are the same ones as in the rest of My Learning Hub.</p> : null}
    </div>
  );
} // prettier-ignore
