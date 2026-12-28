import { SOLAR_BODIES, SOLAR_MOONS, SOLAR_PLANETS, solarBody, solarWeight, type SolarBody } from './learning-solar.js'; // prettier-ignore
import { SPACE_MISSIONS, SPACE_PLACES } from './learning-space.js';

/**
 * Questions about space for the Learning Hub's rounds (docs/solar-system.md → Quizzes). Numbers in
 * a question are worked out from the same data as the pages, so the two can never disagree.
 */
export const SOLAR_QUIZZES = {
  planets: { label: 'Planets', text: 'Know them by sight, by clue and in order' },
  moons: { label: 'Moons and small worlds', text: 'Who goes round whom?' },
  distances: { label: 'Distances in space', text: 'Kilometres, light-minutes and weight' },
  cosmos: { label: 'Missions and galaxies', text: 'Probes, nebulae and the universe' },
} as const;
export type SolarQuizId = keyof typeof SOLAR_QUIZZES;
interface Draft {
  ask: string;
  why: string;
  body?: string;
  right: string;
  wrong: string[];
}
type Dice = () => number;

/** Two clues for each planet: an easy one and a harder one. */
const CLUES: Record<string, [string, string]> = {
  mercury: ['the smallest planet, closest to the Sun', 'the planet whose day, noon to noon, lasts two of its years'],
  venus: ['the hottest planet, wrapped in thick clouds', 'the planet that needs longer for one turn than for one year'],
  earth: ['the only planet known to have life', 'the densest planet in the solar system'],
  mars: ['the red planet', 'the planet with Olympus Mons, the largest volcano known'],
  jupiter: ['the largest planet, with a Great Red Spot', 'the planet with the shortest day'],
  saturn: ['the planet with the brightest rings', 'the planet that is less dense than water'],
  uranus: ['the planet that lies on its side', 'the first planet found with a telescope'],
  neptune: ['the farthest planet from the Sun', 'the planet that was found by mathematics'],
}; // prettier-ignore
const MOON_CLUES: Record<string, string> = {
  moon: 'the only other world people have walked on', io: 'the world with the most active volcanoes',
  europa: 'a smooth, icy moon of Jupiter with cracks and probably an ocean', ganymede: 'the largest moon in the solar system',
  callisto: 'the most cratered large body in the solar system', titan: 'the only moon with thick air',
  enceladus: 'the small white moon that sprays water into space', triton: 'the only large moon that goes round its planet the wrong way',
  phobos: 'the moon that goes round Mars three times a day', mimas: 'the small moon of Saturn with one enormous crater',
}; // prettier-ignore

const say = (n: number, digits = n < 100 ? 1 : 0) =>
  new Intl.NumberFormat('en', { maximumFractionDigits: digits }).format(n);
const inYears = (days: number) => (days > 700 ? `${say(days / 365.25, days > 7300 ? 0 : 1)} Earth years` : `${say(days, 0)} Earth days`); // prettier-ignore
const inLight = (km: number) => {
  const s = (km * 1e6) / 299_792.458;
  return s < 5400 ? `${say(s / 60, 0)} minutes` : `${say(s / 3600, 1)} hours`;
};

/** `step` 0 to 3: the harder the level, the closer the choices and the lesser known the clues. */
export function solarQuestion(quiz: SolarQuizId, step: number, dice: Dice): Draft {
  const any = <T>(l: readonly T[]) => l[Math.floor(dice() * l.length)]!;
  const some = <T>(l: readonly T[], n: number): T[] => {
    const from = [...l];
    return Array.from({ length: Math.min(n, from.length) }, () => from.splice(Math.floor(dice() * from.length), 1)[0]!); // prettier-ignore
  };
  const names = (l: readonly SolarBody[]) => l.map((b) => b.name);
  const others = (b: SolarBody, from: readonly SolarBody[] = SOLAR_PLANETS, n = 3) => some(from.filter((x) => x.id !== b.id), n); // prettier-ignore
  const p = any(SOLAR_PLANETS);
  const inOrder = names(SOLAR_PLANETS).join(', ');
  /** The most of something among four. */
  const most = (word: string, of: (b: SolarBody) => number, show: (b: SolarBody) => string, from = SOLAR_PLANETS): Draft => {
    const four = some(from, 4).sort((a, b) => of(b) - of(a));
    return { ask: `Which of these ${word}?`, why: `${four.map((b) => `${b.name}: ${show(b)}`).join('. ')}.`, right: four[0]!.name, wrong: names(four.slice(1)) };
  }; // prettier-ignore

  const make: Record<SolarQuizId, (() => Draft)[]> = {
    planets: [
      () => ({ ask: 'Which planet is this?', body: p.id, why: `This is ${p.name}. ${p.text}`, right: p.name, wrong: names(others(p)) }),
      () => {
        const clue = CLUES[p.id]![step > 0 && dice() < 0.7 ? 1 : 0];
        return { ask: `Which is ${clue}?`, why: `${p.name} is ${clue}.`, right: p.name, wrong: names(others(p)) };
      },
      () => {
        const i = Math.floor(dice() * 8);
        const b = SOLAR_PLANETS[i]!;
        const nth = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth'][i]!;
        return { ask: `Which planet is the ${nth} from the Sun?`, why: `The order is ${inOrder}.`, right: b.name, wrong: names(others(b)) };
      },
      () => {
        const four = some(SOLAR_PLANETS, step > 1 ? 5 : 4).sort((a, b) => a.far! - b.far!);
        const line = (l: SolarBody[]) => names(l).join(' → ');
        const swap = (i: number, j: number) => {
          const l = [...four];
          [l[i], l[j]] = [l[j]!, l[i]!];
          return line(l);
        };
        return { ask: 'Which list goes from the Sun outwards?', why: `The order is ${inOrder}.`, right: line(four), wrong: [swap(0, 1), swap(1, 2), swap(2, 3)] };
      },
      () => most('is the largest', (b) => b.across!, (b) => `${say(b.across!)} km across`),
      () => {
        const b = any(step > 1 ? SOLAR_PLANETS : SOLAR_PLANETS.slice(0, 6));
        return { ask: `How long is a year on ${b.name}?`, body: b.id, why: `${b.name} goes round the Sun in ${inYears(b.year!)}.`, right: inYears(b.year!), wrong: others(b).map((x) => inYears(x.year!)) };
      },
      ...(step > 0
        ? [
            () => most('is the warmest on average', (b) => b.temp!, (b) => `${b.temp} °C`),
            () => most('has the strongest pull at its surface or cloud tops', (b) => b.gravity! + b.mass / 1e30, (b) => `${b.gravity} m/s²`, SOLAR_PLANETS.filter((b) => b.id !== 'mars')),
          ]
        : []),
    ],
    moons: [
      () => {
        const m = any(step > 1 ? SOLAR_MOONS : SOLAR_MOONS.filter((x) => x.id in MOON_CLUES));
        const home = solarBody(m.parent!)!;
        return { ask: `Which world does ${m.id === 'moon' ? 'the Moon' : m.name} go round?`, body: m.id, why: `${m.id === 'moon' ? 'The Moon' : m.name} goes round ${home.name} in about ${say(m.period!)} days.`, right: home.name, wrong: names(others(home, [...SOLAR_PLANETS.slice(2), solarBody('pluto')!])) };
      },
      () => {
        const id = any(Object.keys(MOON_CLUES));
        const m = solarBody(id)!;
        return { ask: `Which is ${MOON_CLUES[id]}?`, why: `${m.name}: ${m.text}`, right: m.name, wrong: names(others(m, SOLAR_MOONS.filter((x) => x.id in MOON_CLUES))) };
      },
      () => {
        const m = any(SOLAR_MOONS.filter((x) => ['moon', 'io', 'europa', 'titan', 'phobos', 'mimas', 'triton', 'ganymede'].includes(x.id)));
        return { ask: 'Which moon is this?', body: m.id, why: `This is ${m.name}. ${m.text}`, right: m.name, wrong: names(others(m, SOLAR_MOONS)) };
      },
      () => most('is the largest moon', (b) => b.radius, (b) => `${say(b.radius * 2, 0)} km across`, SOLAR_MOONS),
      () => {
        const dwarfs = SOLAR_BODIES.filter((b) => b.kind === 'dwarf');
        const b = any(dwarfs);
        return { ask: 'Which of these is a dwarf planet?', why: `${b.name} is a dwarf planet. The five recognised ones are ${names(dwarfs).join(', ')}.`, right: b.name, wrong: names([...some(SOLAR_PLANETS, 1), ...some(SOLAR_MOONS, 2)]) };
      },
      () => ({ ask: 'What is a meteor?', why: 'A rock in space is a meteoroid, the light in the air is a meteor, and what reaches the ground is a meteorite.', right: 'The streak of light when a small rock burns up in the air', wrong: ['A rock that lies on the ground', 'A rock that drifts through space', 'A star that falls'] }),
      () => ({ ask: 'Which way does a comet’s ion tail point?', why: 'The solar wind blows it straight away from the Sun, whichever way the comet flies.', right: 'Away from the Sun', wrong: ['Behind the comet on its path', 'Towards the Sun', 'Towards the nearest planet'] }),
      ...(step > 0
        ? [() => ({ ask: 'What has a planet done that a dwarf planet has not?', why: 'Both go round the Sun and are round. Only a planet has cleared its path of other bodies.', right: 'Cleared its path of other bodies', wrong: ['Become round', 'Gone round the Sun', 'Caught a moon'] })]
        : []),
    ],
    distances: [
      () => ({ ask: `How far is ${p.name} from the Sun on average?`, body: p.id, why: `${p.name} is ${say(p.far!)} million km from the Sun on average, or ${say(p.far! / 149.598, 2)} AU.`, right: `${say(p.far!, 0)} million km`, wrong: others(p).map((x) => `${say(x.far!, 0)} million km`) }),
      () => ({ ask: `How long does sunlight need to reach ${p.name}, on average?`, body: p.id, why: `Light covers ${say(p.far!)} million km in about ${inLight(p.far!)}.`, right: inLight(p.far!), wrong: others(p).map((x) => inLight(x.far!)) }),
      () => {
        const kg = any([40, 50, 60, 70, 80]);
        const b = any(SOLAR_PLANETS.filter((x) => !['earth', 'uranus', 'saturn', 'venus'].includes(x.id)));
        const w = (x: SolarBody) => `About ${say(solarWeight(kg, x.gravity!), 0)} kg`;
        return { ask: `Somebody has a mass of ${kg} kg. What would a scale made for Earth show on ${b.name}?`, body: b.id, why: `Gravity on ${b.name} is ${b.gravity} m/s² and on Earth 9.8. The mass stays ${kg} kg.`, right: w(b), wrong: [solarBody('earth')!, solarBody('moon')!, ...others(b)].map(w).filter((x) => x !== w(b)) };
      },
      () => ({ ask: 'What is one astronomical unit (AU)?', why: 'One AU is 149.6 million km, about the average distance between Earth and the Sun.', right: 'About the average distance from Earth to the Sun', wrong: ['The distance light travels in a year', 'The distance from Earth to the Moon', 'The width of the Sun'] }),
      () => ({ ask: 'Why does the distance between Earth and Mars keep changing?', why: 'Both go round the Sun at different speeds. They can be about 55 million km apart or about 400 million.', right: 'Both planets move round the Sun at different speeds', wrong: ['Mars is slowly flying away', 'Space between them stretches', 'Earth’s gravity pushes and pulls Mars'] }),
      () => ({ ask: 'What does a light-year measure?', why: 'It is how far light travels in one year: about 9.46 trillion km.', right: 'A distance', wrong: ['A time', 'A brightness', 'A speed'] }),
      () => most('is the farthest from the Sun on average', (b) => b.far!, (b) => `${say(b.far!, 0)} million km`),
    ],
    cosmos: [
      () => {
        const sent = SPACE_MISSIONS.filter((m) => !['webb', 'hubble', 'aditya', 'voyager1', 'voyager2'].includes(m.id));
        const m = any(sent);
        const wrong = some([...new Set(sent.map((x) => x.to))].filter((t) => t !== m.to && !t.includes(m.to.split(/[ ,]/)[0]!) && !m.to.includes(t.split(/[ ,]/)[0]!)), 3);
        return { ask: `Where did ${m.name} go?`, why: `${m.name} (${m.agency}): ${m.aim}`, right: m.to, wrong };
      },
      () => {
        const [a, b, c, d] = some(SPACE_MISSIONS, 4).sort((x, y) => x.launch.localeCompare(y.launch)) as [typeof SPACE_MISSIONS[number], typeof SPACE_MISSIONS[number], typeof SPACE_MISSIONS[number], typeof SPACE_MISSIONS[number]];
        return { ask: 'Which mission was launched first?', why: `${[a, b, c, d].map((m) => `${m.name}: ${m.launch.slice(0, 4)}`).join('. ')}.`, right: a.name, wrong: [b.name, c.name, d.name] };
      },
      () => {
        const list = SPACE_PLACES.filter((x) => x.at === 'object');
        const o = any(list);
        const kind = o.rows![0]![1];
        return { ask: `What is the ${o.name}?`, why: `${o.name}: ${o.text}`, right: kind, wrong: ['Star-forming nebula', 'Supernova remnant', 'Spiral galaxy', 'Dwarf planet'].filter((x) => !kind.includes(x) && !(o.id === 'pillars' && x.includes('nebula'))) };
      },
      () => ({ ask: 'Where in the Milky Way are we?', why: 'The solar system lies in the Orion Spur, about 26,700 light-years from the centre.', right: 'In the Orion Spur, more than halfway out', wrong: ['In the centre', 'In the halo above the disk', 'At the very edge'] }),
      () => ({ ask: 'What sits in the middle of the Milky Way?', why: 'Sagittarius A* has about 4.3 million times the mass of the Sun.', right: 'A black hole', wrong: ['The Sun', 'A neutron star', 'Nothing at all'] }),
      () => ({ ask: 'Which spacecraft was the first to reach the space between the stars?', why: 'Voyager 1 crossed the heliopause in August 2012, and Voyager 2 in November 2018.', right: 'Voyager 1', wrong: ['New Horizons', 'Cassini–Huygens', 'Juno'] }),
      () => ({ ask: 'How old is the universe, as far as we know?', why: 'Measurements of the oldest light give about 13.8 billion years.', right: 'About 13.8 billion years', wrong: ['About 4.6 billion years', 'About 65 million years', 'About 100 billion years'] }),
      () => ({ ask: 'Which of these is still an open question?', why: 'The effects of dark matter are measured, but nobody knows what it is made of.', right: 'What dark matter is made of', wrong: ['What makes the Sun shine', 'Whether other stars have planets', 'Whether Mars once had flowing water'] }),
      ...(step > 0
        ? [
            () => ({ ask: 'What gives us the cosmic background radiation?', why: 'It was set free about 380,000 years after the Big Bang, when space first became clear.', right: 'Light from about 380,000 years after the Big Bang', wrong: ['The black hole in our galaxy', 'The Sun’s corona', 'Exploding stars nearby'] }),
            () => ({ ask: 'What is a pulsar?', why: 'Its beams sweep over us as it turns, so we see regular pulses.', right: 'A spinning neutron star', wrong: ['A young planet', 'A black hole that turns', 'A comet with two tails'] }),
          ]
        : []),
    ],
  }; // prettier-ignore
  return any(make[quiz])();
}
