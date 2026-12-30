'use client';
import * as React from 'react';
import { MapPin, Pause, Play } from 'lucide-react';
import type { ConnectPeoplePage, PeopleOption } from '@sampledge/contracts';
import { Button, Skeleton, cn } from '@sampledge/ui';
import { useConnectPages } from '@/lib/connect';
import { useNetwork } from '@/lib/network';
import { apiRequest } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { MainAction } from './connect';
import { Face } from './look';
import { FaceButton, NameButton, type OnMessage } from './look-lists';
import { metOf } from './look-homes';
import { MoreActions, headlineOf } from './person-card';
import { stageStyle } from './person-style';
import { LAND, WORLD_REGIONS, regionOfCountry } from './world-data';

/**
 * World (docs/discovery.md → Looks): a globe to turn, with a pin for every part of the world where
 * people show where they are. Only who shows their place to everybody counts, and never more than
 * the city is said.
 */

type Item = ConnectPeoplePage['items'][number];
interface Region {
  index: number;
  name: string;
  at: [number, number];
  count: number;
  /** The countries with people in them, most people first. */
  countries: string[];
}
const RAD = Math.PI / 180;
const SIZE = 400;
const R = 188;
/** Longitude and latitude on a globe that is turned: x, y and how far it faces you (1: the middle). */
const project = (lon: number, lat: number, turn: number, tilt: number) => {
  const l = (lon - turn) * RAD;
  const f = lat * RAD;
  const g = tilt * RAD;
  return [
    SIZE / 2 + R * Math.cos(f) * Math.sin(l),
    SIZE / 2 - R * (Math.cos(g) * Math.sin(f) - Math.sin(g) * Math.cos(f) * Math.cos(l)),
    Math.sin(g) * Math.sin(f) + Math.cos(g) * Math.cos(f) * Math.cos(l),
  ] as const;
};
/** The short way round from one longitude to another. */
const way = (from: number, to: number) => ((((to - from) % 360) + 540) % 360) - 180;

/** How many people show a country, by part of the world. */
function useRegions() {
  const { getAccessToken } = useAuth();
  const net = useNetwork();
  const [state, setState] = React.useState<{
    regions: Region[] | null;
    /** Who joined last, for a face on the pins. */
    recent: Item[];
    failed: boolean;
  }>({ regions: null, recent: [], failed: false });
  React.useEffect(() => {
    let on = true;
    const load = async () => {
      try {
        const token = await getAccessToken();
        const [list, recent] = await Promise.all([
          apiRequest<PeopleOption[]>('GET', '/v1/connect/people/options?field=countries', {
            token,
          }),
          apiRequest<ConnectPeoplePage>('GET', '/v1/connect/people?limit=48&sort=newest', {
            token,
          }).then(
            (p) => p.items,
            () => [],
          ),
        ]);
        if (!on) return;
        const by = new Map<number, Region>();
        for (const c of list) {
          const index = regionOfCountry(c.value);
          if (index === null) continue;
          const w = WORLD_REGIONS[index]!;
          const r = by.get(index) ?? { index, name: w.name, at: w.at, count: 0, countries: [] };
          r.count += c.count;
          r.countries.push(c.value.toUpperCase());
          by.set(index, r);
        }
        setState({
          regions: [...by.values()].sort((a, b) => b.count - a.count),
          recent,
          failed: false,
        });
      } catch {
        if (on) setState((s) => ({ ...s, failed: !s.regions }));
      }
    };
    void load();
    const off = net.subscribe(['blocks', 'config'], () => void load());
    return () => {
      on = false;
      off();
    };
  }, [getAccessToken, net]);
  return state;
}

function Globe({
  regions,
  chosen,
  faces,
  onChoose,
}: {
  regions: Region[];
  chosen: number;
  faces: Map<number, Item['person']>;
  onChoose: (index: number) => void;
}) {
  const box = React.useRef<HTMLDivElement>(null);
  const land = React.useRef<SVGPathElement>(null);
  const pins = React.useRef(new Map<number, HTMLButtonElement>());
  const still = React.useMemo(
    () =>
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    [],
  );
  const target = regions.find((r) => r.index === chosen);
  const at = React.useRef({ turn: (target?.at[0] ?? 60) - (still ? 0 : 70), tilt: 18 });
  const goal = React.useRef<{ turn: number; tilt: number } | null>(null);
  const [spin, setSpin] = React.useState(!still);
  const held = React.useRef<{ x: number; y: number; moved: boolean } | null>(null);
  const over = React.useRef(false);
  const latest = React.useRef({ regions, chosen });
  latest.current = { regions, chosen };

  const draw = React.useCallback(() => {
    const { turn, tilt } = at.current;
    let d = '';
    for (let i = 0; i < LAND.length; i += 2) {
      const [x, y, z] = project(LAND[i]!, LAND[i + 1]!, turn, tilt);
      if (z > 0.04) d += `M${x.toFixed(1)} ${y.toFixed(1)}h.01`;
    }
    land.current?.setAttribute('d', d);
    const width = box.current?.clientWidth ?? SIZE;
    const k = width / SIZE;
    // Pins that would lie on another one step back, so none ever covers a second.
    const placed: [number, number, number][] = [];
    const now = latest.current;
    const order = now.regions
      .map((r) => ({ r, p: project(r.at[0], r.at[1], turn, tilt) }))
      .sort(
        (a, b) =>
          Number(b.r.index === now.chosen) - Number(a.r.index === now.chosen) || b.p[2] - a.p[2],
      );
    for (const { r, p } of order) {
      const el = pins.current.get(r.index);
      if (!el) continue;
      const half = el.offsetWidth / 2 + 7;
      const [x, y] = [p[0] * k, p[1] * k];
      const free = p[2] > 0.2 && placed.every(([a, b, c]) => Math.hypot(a - x, b - y) > half + c);
      if (free) placed.push([x, y, half]);
      el.style.left = `${x}px`;
      el.style.top = `${y}px`;
      el.dataset.away = free ? '' : 'true';
    }
  }, []);

  // A choice turns the globe to it.
  React.useEffect(() => {
    const r = latest.current.regions.find((x) => x.index === chosen);
    if (!r) return;
    goal.current = { turn: r.at[0], tilt: Math.max(-30, Math.min(40, r.at[1] * 0.7)) };
    if (still) {
      at.current = goal.current;
      goal.current = null;
      draw();
    }
  }, [chosen, still, draw]);

  React.useEffect(() => {
    draw();
    const o = new ResizeObserver(draw);
    if (box.current) o.observe(box.current);
    return () => o.disconnect();
  }, [draw, regions, faces]);

  React.useEffect(() => {
    if (still) return;
    let id = 0;
    let before = performance.now();
    let seen = true;
    const eye = new IntersectionObserver(([e]) => (seen = !!e?.isIntersecting));
    if (box.current) eye.observe(box.current);
    const step = (now: number) => {
      const dt = Math.min(60, now - before);
      before = now;
      id = requestAnimationFrame(step);
      if (!seen || held.current) return;
      const g = goal.current;
      if (g) {
        const left = way(at.current.turn, g.turn);
        const up = g.tilt - at.current.tilt;
        const f = 1 - Math.exp(-dt / 260);
        at.current = { turn: at.current.turn + left * f, tilt: at.current.tilt + up * f };
        if (Math.abs(left) < 0.3 && Math.abs(up) < 0.3) goal.current = null;
        draw();
      } else if (spin && !over.current) {
        at.current = { ...at.current, turn: at.current.turn + dt * 0.0045 };
        draw();
      }
    };
    id = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(id);
      eye.disconnect();
    };
  }, [still, spin, draw]);

  return (
    <div className="relative mx-auto w-full max-w-[300px] @3xl:max-w-[540px]">
      <div
        ref={box}
        role="group"
        aria-label="Globe. Choose a part of the world."
        className="relative aspect-square w-full cursor-grab touch-pan-y select-none active:cursor-grabbing"
        onPointerEnter={() => (over.current = true)}
        onPointerLeave={() => (over.current = false)}
        onPointerDown={(e) => {
          if (e.isPrimary) held.current = { x: e.clientX, y: e.clientY, moved: false };
        }}
        onPointerMove={(e) => {
          const h = held.current;
          if (!h) return;
          const [dx, dy] = [e.clientX - h.x, e.clientY - h.y];
          if (!h.moved && Math.hypot(dx, dy) < 6) return;
          if (!h.moved) e.currentTarget.setPointerCapture(e.pointerId);
          goal.current = null;
          const f = 90 / ((box.current?.clientWidth ?? SIZE) / 2);
          at.current = {
            turn: at.current.turn - dx * f * 0.8,
            tilt: Math.max(-60, Math.min(60, at.current.tilt + dy * f * 0.6)),
          };
          held.current = { x: e.clientX, y: e.clientY, moved: true };
          draw();
        }}
        onPointerUp={() => (held.current = null)}
        onPointerCancel={() => (held.current = null)}
      >
        <svg viewBox={`0 0 ${SIZE} ${SIZE}`} aria-hidden className="block size-full">
          <defs>
            <radialGradient id="net-globe" cx=".35" cy=".28">
              <stop offset="0" stopColor="#48b8ff" />
              <stop offset=".55" stopColor="#1b62c9" />
              <stop offset="1" stopColor="#0b2a78" />
            </radialGradient>
          </defs>
          <circle cx={SIZE / 2} cy={SIZE / 2} r={R + 10} fill="#5cc4ff" opacity=".14" />
          <circle cx={SIZE / 2} cy={SIZE / 2} r={R} fill="url(#net-globe)" />
          <path ref={land} fill="none" stroke="#c9f7e8" strokeWidth="3.3" strokeLinecap="round" />
        </svg>
        {regions.map((r) => {
          const on = r.index === chosen;
          const face = faces.get(r.index);
          return (
            <button
              key={r.index}
              ref={(el) => {
                if (el) pins.current.set(r.index, el);
                else pins.current.delete(r.index);
              }}
              type="button"
              aria-pressed={on}
              onClick={() => onChoose(r.index)}
              data-testid="world-pin"
              className={cn(
                'absolute grid -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border-[3px] border-white bg-white transition-opacity focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-white/60',
                'data-[away=true]:pointer-events-none data-[away=true]:invisible data-[away=true]:opacity-0',
                on ? 'z-[1] border-[#ffd36b] size-12 @3xl:size-[76px]' : 'size-10 @3xl:size-[60px]',
              )}
            >
              {/* Not an aria-label: a pin shows initials and a number. */}
              <span className="sr-only">
                {`${r.name}, ${r.count} ${r.count === 1 ? 'person' : 'people'}`}
              </span>
              {face ? (
                <span aria-hidden className="contents">
                  <Face person={face} presence={false} mark={false} className="size-full" />
                  <span className="absolute -bottom-1.5 -end-1.5 grid h-[22px] min-w-[22px] place-items-center rounded-full bg-white px-1 text-[12px] font-extrabold leading-none text-[#16325c] shadow">
                    {r.count > 999 ? '999+' : r.count}
                  </span>
                </span>
              ) : (
                <span aria-hidden className="font-display text-label font-extrabold text-[#16325c]">
                  {r.count > 999 ? '999+' : r.count}
                </span>
              )}
            </button>
          );
        })}
      </div>
      {still ? null : (
        <button
          type="button"
          aria-pressed={!spin}
          aria-label={spin ? 'Stop the globe' : 'Turn the globe'}
          title={spin ? 'Stop the globe' : 'Turn the globe'}
          onClick={() => setSpin((s) => !s)}
          className="absolute bottom-0 end-0 grid size-10 place-items-center rounded-full bg-white/15 text-white transition-colors hover:bg-white/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
        >
          {spin ? (
            <Pause className="size-4" aria-hidden />
          ) : (
            <Play className="size-4" aria-hidden />
          )}
        </button>
      )}
    </div>
  );
}

export default function WorldHome({
  onMessage,
  onCountries,
}: {
  onMessage: OnMessage;
  /** Everybody of these countries, as a search. */
  onCountries: (codes: string[]) => void;
}) {
  const { regions, recent, failed } = useRegions();
  const [picked, setPicked] = React.useState<number | null>(null);
  const region = regions?.find((r) => r.index === picked) ?? regions?.[0];
  const countries = region?.countries.slice(0, 60).join(',') ?? '';
  const { items, reload } = useConnectPages<Item, ConnectPeoplePage>(
    `people?limit=6&sort=newest${countries ? `&countries=${encodeURIComponent(countries)}` : ''}`,
  );
  const net = useNetwork();
  React.useEffect(
    () => net.subscribe(['connections', 'requests', 'blocks'], () => void reload()),
    [net, reload],
  );
  // A face for a pin: somebody of that part of the world, a photo first.
  const faces = React.useMemo(() => {
    const by = new Map<number, Item['person']>();
    for (const i of [...recent, ...(items ?? [])]) {
      const r = i.card.country ? regionOfCountry(i.card.country) : null;
      // Who shows a photo comes first; without one their own colours stand on the pin.
      const had = r === null ? null : by.get(r);
      if (r !== null && (!had || (!had.avatarUrl && i.person.avatarUrl))) by.set(r, i.person);
    }
    return by;
  }, [recent, items]);
  const list = (items ?? [])
    .filter((i) => i.card.country && region?.countries.includes(i.card.country.toUpperCase()))
    .slice(0, 6);
  if (failed) return null;
  return (
    <section
      aria-label="World"
      data-testid="world"
      style={stageStyle('#0a2456')}
      className="world-stage grid items-center gap-x-7 gap-y-3 overflow-hidden rounded-[2rem] p-4 @3xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] @3xl:p-8"
    >
      {!regions ? (
        <Skeleton className="mx-auto aspect-square w-full max-w-[300px] rounded-full opacity-20 @3xl:max-w-[540px]" />
      ) : (
        <Globe regions={regions} chosen={region?.index ?? -1} faces={faces} onChoose={setPicked} />
      )}
      <div className="min-w-0">
        {region ? (
          <>
            <h2 className="font-display text-h1 font-extrabold leading-tight text-white @3xl:text-display">
              {region.name}
            </h2>
            <p className="mt-0.5 text-label font-normal text-text-muted" aria-live="polite">
              {region.count.toLocaleString()} {region.count === 1 ? 'person shows' : 'people show'}{' '}
              their place here
            </p>
            <ul className="mt-3 flex min-h-[8rem] flex-col gap-2">
              {list.map((i) => {
                const m = metOf(i);
                return (
                  <li
                    key={m.person.userId}
                    aria-label={m.person.displayName}
                    className="flex animate-[net-rise_300ms_ease-out] items-center gap-3 rounded-2xl border border-white/20 bg-white/10 p-2 motion-reduce:animate-none"
                  >
                    <FaceButton person={m.person} face="size-14" />
                    <div className="min-w-0 flex-1">
                      <NameButton person={m.person} />
                      <p className="truncate text-meta text-text-muted">
                        {[m.card?.city || m.card?.region, headlineOf(m.person, m.card)]
                          .filter(Boolean)
                          .join(' · ') || `@${m.person.handle}`}
                      </p>
                    </div>
                    <MainAction
                      person={m.person}
                      relation={m.relation}
                      onMessage={onMessage}
                      iconOnly
                      iconClass="size-11"
                    />
                    <MoreActions person={m.person} relation={m.relation} />
                  </li>
                );
              })}
            </ul>
            {region.count > list.length && list.length ? (
              <Button
                className="mt-3 h-11 rounded-full px-5 font-bold"
                onClick={() => onCountries(region.countries.slice(0, 60))}
                data-testid="world-all"
              >
                See all {region.count.toLocaleString()}
              </Button>
            ) : null}
          </>
        ) : regions ? (
          <p className="flex items-center gap-2 text-label font-normal text-text-muted">
            <MapPin className="size-5 shrink-0" aria-hidden /> Nobody shows where they are yet. Add
            your country to your profile and be the first on the map.
          </p>
        ) : null}
      </div>
    </section>
  );
}
