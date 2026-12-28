import {
  LEARN_MISSING, solarMoons, solarBody, type LearnPolicy, type SolarBody,
} from '@sampledge/contracts'; // prettier-ignore
import { big, num, spinText, yearText } from './parts';

/** What two or more worlds are compared by, and why some pairs turned out so different. */
export interface CompareRow {
  id: string;
  label: string;
  value: (b: SolarBody) => number | undefined;
  show: (b: SolarBody) => string;
  /** Worth a bar: a longer bar means more. */
  bar?: true;
}
const row = (id: string, label: string, value: CompareRow['value'], show: (n: number, b: SolarBody) => string, bar?: true): CompareRow => ({
  id, label, value, bar,
  show: (b) => { const n = value(b); return n === undefined ? LEARN_MISSING : show(n, b); },
}); // prettier-ignore
export const compareRows = (policy: LearnPolicy): CompareRow[] => [
  row('size', 'Diameter', (b) => b.across ?? b.radius * 2, (n) => `${num(n, 0)} km`, true),
  row('mass', 'Mass', (b) => b.mass, (n) => `${big(n)} kg`, true),
  row('gravity', 'Gravity', (b) => b.gravity, (n) => `${num(n, 2)} m/s²`, true),
  row('temp', 'Average temperature', (b) => b.temp, (n) => `${num(n, 0)} °C`),
  row('far', 'Average distance from the Sun', (b) => b.far ?? (b.parent ? solarBody(b.parent)?.far : undefined), (n) => `${num(n)} million km`, true),
  row('spin', 'One turn', (b) => b.spin ?? (b.period ? b.period * 24 : undefined), (n) => `${spinText(n)}${n < 0 ? ', backwards' : ''}`),
  row('year', 'One trip round the Sun', (b) => b.year ?? (b.parent ? solarBody(b.parent)?.year : undefined), (n) => yearText(n), true),
  row('moons', 'Known moons', (b) => (b.kind === 'moon' ? 0 : solarMoons(policy, b.id)?.n), (n) => num(n, 0), true),
  { id: 'air', label: 'Atmosphere', value: () => undefined, show: (b) => b.air?.filter(([, s]) => s === null || s >= 1).slice(0, 2).map(([g, s]) => (s === null ? g : `${g} ${num(s, 0)}%`)).join(', ') || (b.kind === 'moon' || b.mass < 5e21 ? 'Almost none' : LEARN_MISSING) },
]; // prettier-ignore

/** Why: written for pairs people ask about. Keys are two ids in the order of the solar system. */
const WHY: Record<string, string> = {
  'earth mars': 'Mars has only about a tenth of Earth’s mass, so its pull is weaker and it cooled faster inside. Its magnetic field died early, and over billions of years the solar wind carried most of its air away. With little air to hold warmth, Mars became the cold, dry desert it is now.',
  'venus earth': 'They are almost twins in size. But Venus is closer to the Sun and has about 90 times as much air, nearly all of it carbon dioxide. That traps heat so well that lead would melt on the ground. Earth kept its water as oceans, which locked much of its carbon into rock.',
  'jupiter saturn': 'Both are mostly hydrogen and helium. Jupiter has more than three times the mass of Saturn but is only a little wider, because its own weight presses it together. Saturn is so loosely packed that on average it is less dense than water.',
  'uranus neptune': 'They are close in size and made of much the same stuff. Uranus was probably knocked over by a huge collision and lies on its side. Neptune gives off more than twice the heat it gets from the Sun, which helps drive the fastest winds known on any planet. Uranus gives off very little.',
  'mercury venus': 'Mercury is closer to the Sun, yet Venus is hotter. Mercury has almost no air, so its heat escapes at night. The thick air of Venus keeps it in, day and night.',
  'earth moon': 'The Moon has about an 81st of Earth’s mass. Its pull is too weak to hold air, so it has no weather, and craters stay for billions of years.',
  'mercury moon': 'They look alike because neither has air or flowing water to wear craters away. Mercury is much heavier: a huge iron core fills most of it.',
  'earth jupiter': 'Earth is a ball of rock and metal. Jupiter formed farther out, where it was cold enough for ice, grew fast and pulled in huge amounts of hydrogen and helium before the young Sun blew the gas away.',
  'neptune pluto': 'Neptune cleared its surroundings and is a planet. Pluto is smaller than our Moon and shares its part of the solar system with many other icy bodies, so it is a dwarf planet.',
}; // prettier-ignore

export function differences(a: SolarBody, b: SolarBody, policy: LearnPolicy): { why?: string; lines: string[] } {
  const lines: string[] = [];
  const times = (x: number) => (x < 1.95 ? `${num((x - 1) * 100, 0)}% ` : `${num(x, x < 10 ? 1 : 0)} times as `);
  const say = (get: (b: SolarBody) => number | undefined, most: string, more: string) => {
    const [x, y] = [get(a), get(b)];
    if (!x || !y || x <= 0 || y <= 0) return;
    const [big1, small] = x >= y ? [a, b] : [b, a];
    const k = Math.max(x, y) / Math.min(x, y);
    if (k < 1.03) return void lines.push(`${a.name} and ${b.name} are almost equally ${most}.`);
    lines.push(`${big1.name} is ${times(k)}${k < 1.95 ? more : most} ${k < 1.95 ? 'than' : 'as'} ${small.name}.`);
  };
  say((x) => x.across ?? x.radius * 2, 'wide', 'wider');
  say((x) => x.mass, 'heavy', 'heavier');
  if (a.temp !== undefined && b.temp !== undefined && a.temp !== b.temp) {
    const [hot, cold] = a.temp > b.temp ? [a, b] : [b, a];
    lines.push(`${hot.name} is ${num(hot.temp! - cold.temp!, 0)} °C warmer than ${cold.name} on average.`);
  }
  const moons = [a, b].map((x) => solarMoons(policy, x.id)?.n);
  if (moons[0] !== undefined && moons[1] !== undefined && moons[0] !== moons[1]) {
    const [m, f] = moons[0] > moons[1] ? [a, b] : [b, a];
    lines.push(`${m.name} has ${num(Math.max(moons[0], moons[1]), 0)} known moon${Math.max(moons[0], moons[1]) === 1 ? '' : 's'}, ${f.name} ${Math.min(moons[0], moons[1]) || 'none'}.`);
  }
  return { why: WHY[`${a.id} ${b.id}`] ?? WHY[`${b.id} ${a.id}`], lines };
} // prettier-ignore
