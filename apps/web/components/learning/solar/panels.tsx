'use client';
import * as React from 'react';
import { ArrowLeft, CloudOff, Globe2, ZoomIn } from 'lucide-react';
import {
  LEARN_MISSING, MASS_AND_WEIGHT, SOLAR_BODIES, SOLAR_DWARFS, SOLAR_MOONS, SOLAR_PLANETS,
  SOLAR_RINGS, SOLAR_RING_TEXT, SPACE_CERTAINTY, SPACE_PLACES, solarBody, solarMoons, solarWeight,
  spaceMissions, type SolarBody, type SpacePlace,
} from '@sampledge/contracts'; // prettier-ignore
import { Button } from '@sampledge/ui';
import { distanceBetween } from '@/lib/solar-sky';
import { Tabs, useKit } from '../kit';
import { Pic } from '../library';
import { PHOTOS, SOLAR_MAPS, SPACE_PHOTOS } from './maps';
import { Globe, Head, Item, Keep, Para, Rows, Source, big, dateText, fieldClass, lightTime, num, sourceOf, spinText, worldVars, yearText } from './parts'; // prettier-ignore
import { compareRows } from './compare';

export function Photo({ id, alt }: { id: string; alt: string }) {
  const nasa = SPACE_PHOTOS[id];
  if (nasa)
    return (
      <figure data-testid="solar-photo">
        {/* A small ready-made file: next/image would only add work for the server. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={`/learn/solar/photos/${nasa.file ?? id}.webp`}
          alt={nasa.shows}
          loading="lazy"
          decoding="async"
          className="w-full rounded-2xl bg-black object-cover"
          style={{ aspectRatio: nasa.shape ?? 1.5 }}
        />
        <figcaption className="mt-1.5 text-meta font-normal text-text-muted">
          {nasa.art ? 'Painted, not a photo. ' : ''}
          {nasa.shows}{' '}
          <a
            href={`https://images.nasa.gov/details/${nasa.nasa}`}
            target="_blank"
            rel="noreferrer"
            className="underline"
          >
            {nasa.art ? 'Picture' : 'Photo'}: {nasa.by}
          </a>
        </figcaption>
      </figure>
    );
  const q = PHOTOS[id];
  if (!q) return null;
  return (
    <Pic q={q} kind="moon" alt={alt} credit only className="aspect-[3/2] w-full rounded-2xl" />
  );
}

// ─── one world ──────────────────────────────────────────────────────────────

export const BODY_TABS = {
  overview: 'Overview',
  physical: 'Physical',
  air: 'Atmosphere',
  moons: 'Moons & rings',
  orbit: 'Orbit & rotation',
  missions: 'Missions',
  facts: 'Amazing facts',
  compare: 'Compare',
} as const;
export type BodyTab = keyof typeof BODY_TABS;
const tabsOf = (b: SolarBody): BodyTab[] =>
  (Object.keys(BODY_TABS) as BodyTab[]).filter(
    (t) =>
      (t !== 'air' || b.air || b.airText || b.kind === 'planet') &&
      (t !== 'moons' || ['planet', 'dwarf'].includes(b.kind)) &&
      (t !== 'missions' || b.missions?.length || b.kind === 'planet') &&
      (t !== 'compare' || !['star', 'comet'].includes(b.kind)),
  );

export interface BodyProps {
  b: SolarBody;
  tab: BodyTab;
  onTab: (t: BodyTab) => void;
  /** The moment the picture shows. */
  ms: number;
  close: boolean;
  onClose: () => void;
  bare: boolean;
  onBare: () => void;
  onBack: () => void;
  onBody: (id: string) => void;
  onPlace: (id: string) => void;
  onMission: (id: string) => void;
  onCompare: (ids: string[]) => void;
}
export function BodyPanel(p: BodyProps) {
  const { b, tab } = p;
  const tabs = tabsOf(b);
  const now = tabs.includes(tab) ? tab : 'overview';
  return (
    <div style={worldVars(b.id)} data-testid="solar-body">
      <div className="sol-tint flex items-start gap-3 rounded-2xl p-4">
        <div className="min-w-0 flex-1">
          <h2 className="text-h1 text-white">{b.name}</h2>
          <p className="mt-0.5 text-label font-normal text-white/90">{b.type}</p>
        </div>
        <Keep id={b.id} name={b.name} />
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button size="sm" onClick={p.onClose} aria-pressed={p.close} className="bg-[#5b3cc4] text-white hover:bg-[#6d4cdb]">
          <ZoomIn aria-hidden /> {p.close ? 'Step back' : 'Explore more'}
        </Button>
        {b.id === 'venus' || b.id === 'titan' ? (
          <Button size="sm" variant="secondary" onClick={p.onBare} aria-pressed={p.bare}>
            <CloudOff aria-hidden /> {p.bare ? 'Show the clouds' : 'See under the clouds'}
          </Button>
        ) : null}
        <Button size="sm" variant="secondary" onClick={p.onBack}>
          <ArrowLeft aria-hidden /> Back to Solar System
        </Button>
      </div>
      <Tabs label={`About ${b.name}`} value={now} onChange={p.onTab} tabs={tabs.map((id) => ({ id, label: BODY_TABS[id] }))} className="sol-tabs mt-3" />
      <div key={`${b.id}${now}`} role="tabpanel" aria-label={BODY_TABS[now]} className="lh-page mt-3 space-y-3">
        <Tab {...p} tab={now} />
      </div>
    </div>
  );
} // prettier-ignore

function Tab(p: BodyProps) {
  const { b, tab } = p;
  if (tab === 'physical') return <Physical b={b} />;
  if (tab === 'air') return <Air b={b} />;
  if (tab === 'moons') return <MoonsRings {...p} />;
  if (tab === 'orbit') return <Orbit {...p} />;
  if (tab === 'missions') return <Missions {...p} />;
  if (tab === 'facts')
    return (
      <>
        {b.facts.map((f) => (
          <div key={f.text} className="sol-card flex items-start gap-3 p-3.5">
            <div className="min-w-0 flex-1">
              <Para>{f.text}</Para>
              <Source s={sourceOf(f.src)} className="mt-1.5" />
            </div>
            <Keep small id={`fact:${b.id}:${b.facts.indexOf(f)}`} name={f.text} />
          </div>
        ))}
      </>
    );
  if (tab === 'compare') return <Quick {...p} />;
  return <Overview {...p} />;
}

const known = (v: React.ReactNode, has: unknown) => (has === undefined ? LEARN_MISSING : v);
const across = (b: SolarBody) => b.across ?? b.radius * 2;

function Overview({ b, ms, onPlace }: BodyProps) {
  const { policy } = useKit();
  const moons = solarMoons(policy, b.id);
  const home = b.parent ? solarBody(b.parent)! : null;
  const map = SOLAR_MAPS[b.id === 'venus' ? 'venus-surface' : b.id];
  const inner = b.kind === 'star' ? SPACE_PLACES.filter((x) => x.at === 'sun') : [];
  return (
    <>
      <Para>{b.text}</Para>
      <Rows
        rows={[
          ['Diameter', `${num(across(b), 0)} km`, b.across ? 'At the equator' : 'Average'],
          home ? ['Goes round', home.name, `${num(b.from!, 0)} km away on average`] : null,
          b.far !== undefined ? ['Average distance from the Sun', `${num(b.far)} million km`, `${num(b.far / 149.598, 2)} AU`] : null,
          b.kind !== 'star' && !home ? ['Distance from the Sun at this moment', `${num(distanceBetween('sun', b.id, ms).km / 1e6)} million km`, 'Calculated for the date in the picture'] : null,
          b.day !== undefined ? ['One day, noon to noon', spinText(b.day)] : null,
          b.year !== undefined ? ['One year', yearText(b.year)] : null,
          b.temp !== undefined ? ['Average temperature', `${num(b.temp, 0)} °C`, b.heat] : b.heat ? ['Temperature', b.heat] : null,
          moons ? ['Known moons', num(moons.n), `${moons.name}, ${dateText(moons.asOf)}`] : null,
          b.id === 'sun' ? ['Age', 'About 4.6 billion years', 'About 5 billion years of steady shining are left'] : null,
          b.id === 'sun' ? ['Light to Earth', 'About 8 min 19 s', 'At the average distance'] : null,
        ]}
      />
      <Photo id={b.id} alt={`A photo of ${b.name}`} />
      <Head>{b.kind === 'star' ? 'What we see' : 'The surface'}</Head>
      <Para>{b.ground}</Para>
      {inner.length ? (
        <>
          <Head>Look closer</Head>
          {inner.map((x) => (
            <Item key={x.id} title={x.name} text={x.text} colour={x.colour} onClick={() => onPlace(x.id)} />
          ))}
        </>
      ) : null}
      <Source s={sourceOf(b.src)} />
      <p className="text-meta font-normal text-text-subtle">
        {map ? (
          <>
            Map on the ball:{' '}
            <a href={map.url} target="_blank" rel="noreferrer" className="underline underline-offset-2">{map.by}</a>, {map.free}. {map.note}
          </>
        ) : (
          'The ball is drawn from its measured colours. No spacecraft has mapped it.'
        )}
        {b.id === 'venus' ? ' Its clouds are drawn.' : ''}
      </p>
    </>
  );
} // prettier-ignore

function Physical({ b }: { b: SolarBody }) {
  const [kg, setKg] = React.useState(60);
  const volume = (4 / 3) * Math.PI * b.radius ** 3;
  const earth = solarBody('earth')!;
  const id = React.useId();
  return (
    <>
      <Rows
        rows={[
          ['Diameter', `${num(across(b), 0)} km`, `${num(across(b) / across(earth), 2)} times Earth`],
          ['Average radius', `${num(b.radius, 1)} km`],
          ['Mass', `${big(b.mass)} kg`, b.id === 'earth' ? undefined : b.mass > earth.mass / 100 ? `${num(b.mass / earth.mass, 2)} times Earth` : undefined],
          b.kind === 'comet' ? null : ['Average density', `${num(b.mass / (volume * 1e12), 2)} g/cm³`, 'Water is 1. Worked out from mass and radius'],
          ['Gravity', known(`${num(b.gravity ?? 0, 2)} m/s²`, b.gravity), b.gravity ? `${num((b.gravity / 9.80665) * 100, b.gravity < 1 ? 1 : 0)}% of Earth’s` : undefined],
          ['Average temperature', b.temp !== undefined ? `${num(b.temp, 0)} °C` : (b.heat ?? LEARN_MISSING), b.temp !== undefined ? b.heat : undefined],
          b.escape !== undefined ? ['Speed needed to escape', `${num(b.escape, 1)} km/s`] : null,
        ]}
      />
      {b.gravity ? (
        <div className="sol-card space-y-3 p-3.5">
          <label htmlFor={id} className="block text-label text-text">
            What would a scale show on {b.name}?
          </label>
          <input id={id} type="range" min={20} max={150} value={kg} onChange={(e) => setKg(Number(e.target.value))} className="sol-range w-full" />
          <p className="text-body text-text" aria-live="polite">
            A person with a mass of <strong>{kg} kg</strong> would weigh as much there as{' '}
            <strong className="sol-ink">{num(solarWeight(kg, b.gravity), 1)} kg</strong> does on Earth.
          </p>
          <p className="text-meta font-normal text-text-muted">
            {MASS_AND_WEIGHT}{b.kind === 'planet' && b.mass > 5e25 || b.kind === 'star' ? ' There is no ground to stand on here; this is for the height of the cloud tops or visible surface.' : ''}
          </p>
        </div>
      ) : null}
      <Head>What it is made of</Head>
      <Para>{b.ground}</Para>
      <Source s={sourceOf(b.src)} />
    </>
  );
} // prettier-ignore

function Air({ b }: { b: SolarBody }) {
  return (
    <>
      {b.airText ? <Para>{b.airText}</Para> : null}
      {b.air ? (
        <div className="sol-card space-y-3 p-3.5" role="img" aria-label={b.air.map(([g, s]) => `${g}${s === null ? '' : ` ${s}%`}`).join(', ')}>
          {b.air.map(([gas, share], i) => (
            <div key={gas}>
              <p className="flex justify-between gap-3 text-label text-text">
                <span>{gas}</span>
                <span className="tabular-nums text-text-muted">{share === null ? 'Traces' : `${num(share, 2)}%`}</span>
              </p>
              <span className="mt-1 block h-2 overflow-hidden rounded-full bg-[#0a1026]">
                <span className="sol-grow block h-full rounded-full" style={{ width: `${Math.max(1, share ?? 0.6)}%`, background: 'var(--sol-c)', animationDelay: `${i * 90}ms` }} />
              </span>
            </div>
          ))}
        </div>
      ) : (
        <Para>{LEARN_MISSING}</Para>
      )}
      <Source s={sourceOf(b.src)} />
    </>
  );
} // prettier-ignore

function MoonsRings({ b, onBody }: BodyProps) {
  const { policy } = useKit();
  const moons = solarMoons(policy, b.id);
  const shown = SOLAR_MOONS.filter((m) => m.parent === b.id);
  const rings = SOLAR_RING_TEXT[b.id];
  return (
    <>
      <div className="sol-card flex items-center gap-4 p-4">
        <span className="sol-ink text-display tabular-nums">{moons ? num(moons.n) : '–'}</span>
        <div className="min-w-0">
          <p className="text-body font-semibold text-text">{moons?.n === 1 ? 'known moon' : 'known moons'}</p>
          {moons ? <p className="text-meta font-normal text-text-muted">Counted in {dateText(moons.asOf)}. {moons.n > 20 ? 'New small ones are still being found.' : ''}</p> : null}
        </div>
      </div>
      {shown.map((m) => (
        <Item key={m.id} art={<Globe id={m.id} size={36} />} title={m.name} text={m.text} onClick={() => onBody(m.id)} />
      ))}
      <Head>Rings</Head>
      <Para>{rings ?? (b.id === 'haumea' ? 'A thin ring was found in 2017, when Haumea passed in front of a star.' : `No rings are known around ${b.name}.`)}</Para>
      {rings ? <Rows rows={[['Inner edge', `${num(SOLAR_RINGS[b.id]!.bands[0]![0], 0)} km`, 'From the centre of the planet'], ['Outer edge shown', `${num(SOLAR_RINGS[b.id]!.bands.at(-1)![1], 0)} km`]]} /> : null}
      {moons ? <Source s={{ name: moons.name, url: moons.url }} /> : null}
    </>
  );
} // prettier-ignore

/** How far the axis leans, drawn to the real angle. */
function Lean({ b }: { b: SolarBody }) {
  const back = (b.spin ?? 1) < 0 || (b.lean ?? 0) > 90;
  return (
    <svg viewBox="0 0 300 130" className="sol-card w-full" role="img" aria-label={`The axis leans by ${num(b.lean!, 1)} degrees`}>
      <line x1="20" x2="280" y1="65" y2="65" stroke="#43529a" strokeDasharray="4 5" />
      <line x1="150" x2="150" y1="12" y2="118" stroke="#43529a" strokeDasharray="4 5" />
      <g transform={`rotate(${b.lean} 150 65)`}>
        <circle cx="150" cy="65" r="33" fill="var(--sol-d)" stroke="var(--sol-c)" strokeWidth="2" />
        <ellipse cx="150" cy="65" rx="33" ry="8" fill="none" stroke="var(--sol-c)" strokeWidth="1.5" opacity=".8" />
        <line x1="150" x2="150" y1="14" y2="116" stroke="#ffc857" strokeWidth="2.5" strokeLinecap="round" />
        <text x="150" y="11" textAnchor="middle" fontSize="11" fontWeight="700" fill="#ffc857">N</text>
      </g>
      <text x="282" y="82" textAnchor="end" fontSize="11" fill="#b9c4e8">Plane of its path</text>
      <text x="18" y="24" fontSize="13" fontWeight="700" fill="#f5f7ff">{num(b.lean!, 1)}°</text>
      <text x="18" y="40" fontSize="11" fill="#b9c4e8">{back ? 'Turns backwards' : 'Lean of the axis'}</text>
    </svg>
  );
} // prettier-ignore

function Orbit({ b, ms }: BodyProps) {
  const sun = b.kind !== 'star' && !b.parent ? distanceBetween('sun', b.id, ms) : null;
  return (
    <>
      {b.orbit ? <Para>{b.orbit}</Para> : null}
      {b.lean !== undefined ? <Lean b={b} /> : null}
      <Rows
        rows={[
          b.spin !== undefined ? ['One turn against the stars', spinText(b.spin), b.spin < 0 ? 'The other way round from most planets' : undefined] : b.parent ? ['One turn', `${num(b.period!, 2)} days`, 'It keeps one face to its planet'] : null,
          b.day !== undefined ? ['Noon to noon', spinText(b.day)] : null,
          b.year !== undefined ? ['One trip round the Sun', yearText(b.year), b.year < 700 ? undefined : `${num(b.year, 0)} days`] : null,
          b.period !== undefined ? ['One trip round its planet', `${num(b.period, 2)} Earth days`] : null,
          b.from !== undefined ? ['Average distance from its planet', `${num(b.from, 0)} km`] : null,
          b.far !== undefined ? ['Average distance from the Sun', `${num(b.far)} million km`] : null,
          b.range ? ['Nearest and farthest', `${num(b.range[0])} to ${num(b.range[1])} million km`] : null,
          sun ? ['At this moment', `${num(sun.km / 1e6, 2)} million km`, `Sunlight needs ${lightTime(sun.light)}`] : null,
          b.speed !== undefined ? ['Average speed', `${num(b.speed, 1)} km/s`] : null,
          b.incl !== undefined ? [b.parent ? 'Tilt of its path' : 'Path tilted to Earth’s', `${num(b.incl, 1)}°`] : null,
        ]}
      />
      {sun ? (
        <p className="text-label font-normal text-text-muted">
          Paths are ellipses, so the distance keeps changing. The average is one fixed number; the
          distance at this moment is worked out for the date in the picture.
        </p>
      ) : null}
      {b.parent && !['moon', 'io', 'europa', 'ganymede', 'callisto'].includes(b.id) ? (
        <p className="text-label font-normal text-text-muted">
          The size, tilt and speed of its path are right. Where on the path it stands today is only an illustration.
        </p>
      ) : null}
      <Source s={sourceOf(b.src)} />
      {sun ? <Source s={sourceOf(b.kind === 'planet' || b.id === 'pluto' ? 'engine' : 'jplsmall')} /> : null}
    </>
  );
} // prettier-ignore

function Missions({ b, onMission }: BodyProps) {
  const { policy } = useKit();
  const list = spaceMissions(policy).filter((m) => b.missions?.includes(m.id));
  if (!list.length) return <Para>No mission to {b.name} is in our list yet.</Para>;
  return (
    <>
      {list.map((m) => (
        <Item key={m.id} title={m.name} text={`${m.agency} · ${m.launch.slice(0, 4)}. ${m.now}`} colour={m.colour} onClick={() => onMission(m.id)} />
      ))}
    </>
  );
} // prettier-ignore

function Quick({ b, onCompare }: BodyProps) {
  const [other, setOther] = React.useState(b.id === 'earth' ? 'mars' : 'earth');
  const o = solarBody(other)!;
  const { policy } = useKit();
  const id = React.useId();
  return (
    <>
      <label htmlFor={id} className="block text-label text-text">
        Compare {b.name} with
      </label>
      <select id={id} value={other} onChange={(e) => setOther(e.target.value)} className={fieldClass}>
        {[...SOLAR_PLANETS, ...SOLAR_DWARFS, solarBody('moon')!].filter((x) => x.id !== b.id).map((x) => (
          <option key={x.id} value={x.id}>{x.name}</option>
        ))}
      </select>
      <div className="flex items-end justify-around rounded-2xl bg-black/30 p-4">
        {[b, o].map((x) => (
          <div key={x.id} className="flex flex-col items-center gap-2">
            <Globe id={x.id} turn size={Math.max(6, (110 * across(x)) / Math.max(across(b), across(o)))} className={x.id === 'saturn' ? 'mx-10' : ''} />
            <span className="text-label text-text">{x.name}</span>
          </div>
        ))}
      </div>
      <Rows rows={compareRows(policy).map((r) => [r.label, <span key="v" className="grid grid-cols-2 gap-2"><span>{r.show(b)}</span><span>{r.show(o)}</span></span>] as const)} />
      <Button className="w-full bg-[#5b3cc4] text-white hover:bg-[#6d4cdb]" onClick={() => onCompare([b.id, other])}>
        <Globe2 aria-hidden /> See them side by side in 3D
      </Button>
    </>
  );
} // prettier-ignore

// ─── a place, an idea, an object ────────────────────────────────────────────

export function Sure({ sure }: { sure: SpacePlace['sure'] }) {
  const s = SPACE_CERTAINTY[sure];
  const tone = { seen: '#48e0d0', model: '#42b9ff', open: '#ffc857' }[sure];
  return (
    <p className="flex items-start gap-2 text-label font-normal text-text-muted">
      <span
        aria-hidden
        className="mt-1.5 size-2.5 shrink-0 rounded-full"
        style={{ background: tone }}
      />
      <span>
        <strong style={{ color: tone }}>{s.label}.</strong> {s.text}.
      </span>
    </p>
  );
}
export function PlacePanel({ p, onBack, backTo }: { p: SpacePlace; onBack: () => void; backTo: string }) {
  return (
    <div className="lh-page space-y-3" style={{ '--sol-c': p.colour } as React.CSSProperties} data-testid="solar-place">
      <Button size="sm" variant="secondary" onClick={onBack}>
        <ArrowLeft aria-hidden /> {backTo}
      </Button>
      <div className="flex items-start gap-3">
        <h2 className="min-w-0 flex-1 text-h1" style={{ color: p.colour }}>{p.name}</h2>
        <Keep id={p.id} name={p.name} />
      </div>
      <p className="text-h3 font-normal text-text">{p.text}</p>
      <Photo id={p.id} alt={`A photo of the ${p.name}`} />
      {p.rows?.length ? <Rows rows={p.rows} /> : null}
      <Para>{p.more}</Para>
      <Sure sure={p.sure} />
      <Source s={sourceOf(p.src)} />
    </div>
  );
} // prettier-ignore

// ─── lists ──────────────────────────────────────────────────────────────────

const group = (title: string, list: readonly SolarBody[]) => ({ title, list });
export function BodyList({ kind, onBody, onPlace }: { kind: 'system' | 'planets' | 'moons' | 'small' | 'dwarfs'; onBody: (id: string) => void; onPlace: (id: string) => void }) {
  const { policy } = useKit();
  const sets =
    kind === 'system' ? [group('The star', [solarBody('sun')!]), group('Planets', SOLAR_PLANETS)]
    : kind === 'planets' ? [group('', SOLAR_PLANETS)]
    : kind === 'moons' ? [...new Set(SOLAR_MOONS.map((m) => m.parent!))].map((p) => group(`Around ${solarBody(p)!.name}`, SOLAR_MOONS.filter((m) => m.parent === p)))
    : kind === 'dwarfs' ? [group('The five recognised ones', SOLAR_DWARFS)]
    : [group('Fly to one', SOLAR_BODIES.filter((b) => b.kind === 'asteroid' || b.kind === 'comet'))];
  const places = SPACE_PLACES.filter((p) => (kind === 'small' ? p.at === 'small' : kind === 'dwarfs' ? p.at === 'region' : false));
  const line = (b: SolarBody) => {
    const n = b.kind === 'planet' ? solarMoons(policy, b.id) : null;
    return kind === 'planets' || kind === 'system'
      ? b.kind === 'planet' ? `${b.type}. ${num(b.far!)} million km from the Sun. ${n?.n ? `${n.n} known moon${n.n === 1 ? '' : 's'}.` : 'No moons.'}` : b.text
      : b.text;
  };
  return (
    <div className="space-y-3">
      {places.map((p) => <Item key={p.id} title={p.name} text={p.text} colour={p.colour} onClick={() => onPlace(p.id)} />)}
      {sets.map((s) => (
        <React.Fragment key={s.title}>
          {s.title ? <Head>{s.title}</Head> : null}
          {s.list.map((b) => <Item key={b.id} art={<Globe id={b.id} size={b.id === 'saturn' ? 24 : 40} />} title={b.name} text={line(b)} onClick={() => onBody(b.id)} />)}
        </React.Fragment>
      ))}
    </div>
  );
} // prettier-ignore

export function PlaceList({ at, onPlace }: { at: 'galaxy' | 'universe'; onPlace: (id: string) => void }) {
  const list = SPACE_PLACES.filter((p) => (at === 'galaxy' ? p.at === 'galaxy' : p.at === 'object' || p.at === 'idea'));
  const sets = at === 'galaxy' ? [['', list] as const] : ([['Objects in their real direction', list.filter((p) => p.at === 'object')], ['Big ideas', list.filter((p) => p.at === 'idea')]] as const);
  return (
    <div className="space-y-3">
      {at === 'galaxy' ? (
        <Para>Our galaxy, seen from outside. Nobody has photographed it like this: the arms stand where astronomers have measured them, and the rest is a model.</Para>
      ) : (
        <Para>Every step outwards is ten times farther than the one before. Without that, nothing but the edge could be seen.</Para>
      )}
      {sets.map(([title, l]) => (
        <React.Fragment key={title}>
          {title ? <Head>{title}</Head> : null}
          {l.map((p) => <Item key={p.id} title={p.name} text={p.text} colour={p.colour} onClick={() => onPlace(p.id)} />)}
        </React.Fragment>
      ))}
    </div>
  );
} // prettier-ignore
