'use client';
import * as React from 'react';
import { RotateCcw } from 'lucide-react';
import {
  MISSION_STATES, SOLAR_BODIES, SOLAR_MOON_COUNTS, SPACE_MISSIONS, solarMoons, spaceMissions,
  type LearnPolicy, type MissionState,
} from '@sampledge/contracts'; // prettier-ignore
import { Button, Field, Input, Textarea } from '@sampledge/ui';

type Solar = LearnPolicy['solar'];
const without = <T,>(all: Record<string, T>, id: string) =>
  Object.fromEntries(Object.entries(all).filter(([k]) => k !== id));
const WORLDS = SOLAR_BODIES.filter((b) => SOLAR_MOON_COUNTS[b.id]);

/**
 * Numbers of the solar system that change (docs/solar-system.md → Keeping it right): new moons and
 * what a mission does now. An older entry than the one that came with the app is not used.
 */
export function SpaceNumbers({ policy, onChange, select, card }: { policy: LearnPolicy; onChange: (s: Solar) => void; select: string; card: string }) {
  const [world, setWorld] = React.useState('jupiter');
  const [mission, setMission] = React.useState(SPACE_MISSIONS[0]!.id);
  const { moons, missions } = policy.solar;
  const now = solarMoons(policy, world)!;
  const m = spaceMissions(policy).find((x) => x.id === mission)!;
  const today = new Date().toISOString().slice(0, 10);
  const setMoons = (p: Partial<Solar['moons'][string]>) =>
    onChange({ missions, moons: { ...moons, [world]: { n: now.n, url: now.url, asOf: today.slice(0, 7), ...moons[world], ...p } } });
  const setState = (p: Partial<Solar['missions'][string]>) =>
    onChange({ moons, missions: { ...missions, [mission]: { state: m.state, now: m.now, asOf: today, ...missions[mission], ...p } } });
  const id = React.useId();
  const own = moons[world];
  const said = missions[mission];
  return (
    <section className={card} data-testid="space-numbers">
      <h2 className="text-h3 text-text">Solar Explorer numbers</h2>
      <p className="mt-1 text-label font-normal text-text-muted">
        Moons are still being found and missions go on. Enter only what the source says, with the date you checked it.
      </p>
      <div className="mt-3 grid gap-5 lg:grid-cols-2">
        <div className="space-y-3">
          <Field label="Known moons of" htmlFor={`${id}1`}>
            <select id={`${id}1`} className={`${select} w-full`} value={world} onChange={(e) => setWorld(e.target.value)}>
              {WORLDS.map((b) => <option key={b.id} value={b.id}>{b.name}{moons[b.id] ? ' (changed)' : ''}</option>)}
            </select>
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Number" htmlFor={`${id}2`}><Input id={`${id}2`} type="number" min={0} max={5000} value={own?.n ?? now.n} onChange={(e) => setMoons({ n: Math.max(0, Math.min(5000, Math.round(Number(e.target.value)))) })} /></Field>
            <Field label="Month checked" htmlFor={`${id}3`}><Input id={`${id}3`} type="month" max={today.slice(0, 7)} value={own?.asOf ?? now.asOf.slice(0, 7)} onChange={(e) => e.target.value && setMoons({ asOf: e.target.value })} /></Field>
          </div>
          <Field label="Source, a full https address" htmlFor={`${id}4`}><Input id={`${id}4`} type="url" value={own?.url ?? now.url} onChange={(e) => setMoons({ url: e.target.value })} /></Field>
          {own ? <Button size="sm" variant="ghost" onClick={() => onChange({ missions, moons: without(moons, world) })}><RotateCcw aria-hidden /> Use the number that came with the app</Button> : null}
        </div>
        <div className="space-y-3">
          <Field label="Mission" htmlFor={`${id}5`}>
            <select id={`${id}5`} className={`${select} w-full`} value={mission} onChange={(e) => setMission(e.target.value)}>
              {SPACE_MISSIONS.map((x) => <option key={x.id} value={x.id}>{x.name}{missions[x.id] ? ' (changed)' : ''}</option>)}
            </select>
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Status" htmlFor={`${id}6`}>
              <select id={`${id}6`} className={`${select} w-full`} value={said?.state ?? m.state} onChange={(e) => setState({ state: e.target.value as MissionState })}>
                {Object.entries(MISSION_STATES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </Field>
            <Field label="Day checked" htmlFor={`${id}7`}><Input id={`${id}7`} type="date" max={today} value={said?.asOf ?? m.asOf} onChange={(e) => e.target.value && setState({ asOf: e.target.value })} /></Field>
          </div>
          <Field label="What it does now" htmlFor={`${id}8`}><Textarea id={`${id}8`} rows={3} maxLength={300} value={said?.now ?? m.now} onChange={(e) => setState({ now: e.target.value })} /></Field>
          {said ? <Button size="sm" variant="ghost" onClick={() => onChange({ moons, missions: without(missions, mission) })}><RotateCcw aria-hidden /> Use the text that came with the app</Button> : null}
        </div>
      </div>
    </section>
  );
} // prettier-ignore
