/**
 * The Learning Hub's solar system (docs/solar-system.md): what is known about the Sun, the
 * planets, moons and small worlds, each with its source and the day somebody last compared it.
 * Positions are worked out in apps/web/lib/solar-sky.ts; missions, galaxies and facts are in
 * learning-space.ts. Lengths are kilometres, masses kilograms, times Earth hours and days.
 */

export interface SolarSource {
  name: string;
  url: string;
  licence: string;
  checked: string;
}
export const SOLAR_CHECKED = '2026-12-28';
const nasa = (name: string, path: string): SolarSource => ({
  name,
  url: `https://science.nasa.gov/${path}`,
  licence: 'Public domain (NASA)',
  checked: SOLAR_CHECKED,
});
export const SOLAR_SOURCES = {
  sheet: {
    name: 'NASA Planetary Fact Sheet',
    url: 'https://nssdc.gsfc.nasa.gov/planetary/factsheet/',
    licence: 'Public domain (NASA)',
    checked: SOLAR_CHECKED,
  },
  jplmoons: {
    name: 'NASA/JPL Solar System Dynamics, planetary satellites',
    url: 'https://ssd.jpl.nasa.gov/sats/phys_par/',
    licence: 'Public domain (NASA/JPL)',
    checked: SOLAR_CHECKED,
  },
  jplsmall: {
    name: 'NASA/JPL Small-Body Database',
    url: 'https://ssd.jpl.nasa.gov/tools/sbdb_lookup.html',
    licence: 'Public domain (NASA/JPL)',
    checked: SOLAR_CHECKED,
  },
  engine: {
    name: 'Astronomy Engine 2.1 (VSOP87 and other models)',
    url: 'https://github.com/cosinekitty/astronomy',
    licence: 'MIT',
    checked: SOLAR_CHECKED,
  },
  sun: nasa('NASA Science, Sun', 'sun/facts/'),
  mercury: nasa('NASA Science, Mercury', 'mercury/facts/'),
  venus: nasa('NASA Science, Venus', 'venus/venus-facts/'),
  earth: nasa('NASA Science, Earth', 'earth/facts/'),
  moon: nasa('NASA Science, Moon', 'moon/facts/'),
  mars: nasa('NASA Science, Mars', 'mars/facts/'),
  jupiter: nasa('NASA Science, Jupiter', 'jupiter/jupiter-facts/'),
  jupitermoons: nasa('NASA Science, Jupiter moons', 'jupiter/jupiter-moons/'),
  saturn: nasa('NASA Science, Saturn', 'saturn/facts/'),
  saturnmoons: nasa('NASA Science, Saturn moons', 'saturn/moons/'),
  uranus: nasa('NASA Science, Uranus', 'uranus/facts/'),
  uranusmoons: nasa('NASA Science, Uranus moons', 'uranus/moons/facts/'),
  neptune: nasa('NASA Science, Neptune', 'neptune/neptune-facts/'),
  neptunemoons: nasa('NASA Science, Neptune moons', 'neptune/moons/facts/'),
  dwarfs: nasa('NASA Science, Dwarf planets', 'dwarf-planets/'),
  small: nasa('NASA Science, Asteroids, comets and meteors', 'solar-system/asteroids-comets-meteors/'),
  iau: {
    name: 'International Astronomical Union, Pluto and the solar system',
    url: 'https://www.iau.org/public/themes/pluto/',
    licence: 'Facts, in our own words',
    checked: SOLAR_CHECKED,
  },
} satisfies Record<string, SolarSource>; // prettier-ignore
export type SolarSourceId = keyof typeof SOLAR_SOURCES;

export type SolarKind = 'star' | 'planet' | 'dwarf' | 'moon' | 'asteroid' | 'comet';
export interface SolarFact {
  text: string;
  src: SolarSourceId;
}
export interface SolarBody {
  id: string;
  name: string;
  kind: SolarKind;
  /** What sort of world it is. */
  type: string;
  /** What a moon goes round. */
  parent?: string;
  /** Its own two colours: a deep one behind white text, and a bright one for signs and lines. */
  deep: string;
  colour: string;
  /** Mean radius. */
  radius: number;
  /** Across at the equator, where it differs. */
  across?: number;
  mass: number;
  /** m/s² at the surface or cloud tops. */
  gravity?: number;
  /** °C, on average. */
  temp?: number;
  /** In words, when one number would mislead. */
  heat?: string;
  /** One turn, in hours, against the stars; below zero = the other way round. */
  spin?: number;
  /** Noon to noon, in hours. */
  day?: number;
  /** One trip round the Sun, in Earth days. */
  year?: number;
  /** Average distance from the Sun, million km; nearest and farthest. */
  far?: number;
  range?: [number, number];
  /** Average speed round the Sun, km/s. */
  speed?: number;
  /** Degrees the axis leans. */
  lean?: number;
  /** Degrees between its path and Earth's (or, for a moon, its planet's equator). */
  incl?: number;
  /** km/s to get away. */
  escape?: number;
  /** A moon: distance from the centre of its planet in km, and days for one trip. */
  from?: number;
  period?: number;
  /** Gas and its share in %; a share of null = a trace or not one number. */
  air?: [gas: string, share: number | null][];
  text: string;
  ground: string;
  airText?: string;
  orbit?: string;
  facts: SolarFact[];
  src: SolarSourceId;
  /** Ids in SPACE_MISSIONS. */
  missions?: string[];
  /** Its picture on the 3D ball: a map made of photos, or drawn because nobody has seen it close. */
  drawn?: true;
}

export const SOLAR_BODIES: readonly SolarBody[] = [
  {
    id: 'sun', name: 'Sun', kind: 'star', type: 'Yellow dwarf star (G2V)', deep: '#7a2e05', colour: '#ffc857',
    radius: 695700, mass: 1.9885e30, gravity: 274, spin: 609.12, lean: 7.25, escape: 617.6,
    heat: 'About 5,500 °C at the surface, 15 million °C in the core',
    air: [['Hydrogen', 73.5], ['Helium', 24.9], ['Oxygen, carbon and others', 1.6]],
    airText: 'Shares are by mass at the surface. Above the surface lie the chromosphere and the corona, the thin outer air that is seen during a total eclipse. The corona is over a million degrees hot, far hotter than the surface, and why is still being studied.',
    text: 'The star at the centre, holding 99.8% of all the mass in the solar system. Everything else goes round it.',
    ground: 'There is no solid ground. What we see is the photosphere, a layer of hot plasma that boils in cells the size of a large country. Darker sunspots are places where strong magnetic fields hold the heat back.',
    orbit: 'The Sun turns faster at its equator, about once in 25 days, than near its poles, about once in 36 days. It carries the planets round the centre of the Milky Way once in about 230 million years.',
    facts: [
      { text: 'The Sun is about 4.6 billion years old and about halfway through its life. It has roughly 5 billion years left before it swells into a red giant.', src: 'sun' },
      { text: 'It would take about 1.3 million Earths to fill the Sun.', src: 'sun' },
      { text: 'In the core, hydrogen is pressed together into helium. This is nuclear fusion, and it is where sunlight comes from.', src: 'sun' },
      { text: 'Its activity rises and falls in a cycle of about 11 years.', src: 'sun' },
    ],
    src: 'sun', missions: ['parker', 'aditya'],
  },
  {
    id: 'mercury', name: 'Mercury', kind: 'planet', type: 'Rocky planet', deep: '#3f3a37', colour: '#c9b8a6',
    radius: 2439.7, across: 4879, mass: 3.3e23, gravity: 3.7, temp: 167, heat: 'From about -180 °C at night to 430 °C by day',
    spin: 1407.6, day: 4222.6, year: 88, far: 57.9, range: [46, 69.8], speed: 47.4, lean: 0.034, incl: 7, escape: 4.3,
    air: [['Oxygen', null], ['Sodium', null], ['Hydrogen', null], ['Helium', null], ['Potassium', null]],
    airText: 'There is almost no air, only an exosphere: single atoms knocked off the ground by sunlight and tiny impacts. It is too thin to carry heat or sound.',
    text: 'The smallest planet and the closest to the Sun, only a little larger than our Moon.',
    ground: 'Grey-brown rock covered in craters, much like the Moon. The Caloris Basin is about 1,550 km wide. Deep craters at the poles never see the Sun, and there is water ice in them.',
    orbit: 'Its path is the least round of all planets. It turns three times on its axis for every two trips round the Sun, so one day from noon to noon lasts two of its years.',
    facts: [
      { text: 'Mercury has the shortest year of all planets: 88 Earth days.', src: 'mercury' },
      { text: 'It is the closest planet to the Sun but not the hottest. Venus is, because of its thick air.', src: 'mercury' },
      { text: 'From Mercury, the Sun would look more than three times as large as it does from Earth.', src: 'mercury' },
      { text: 'Its metal core reaches out to about 85% of the planet’s radius.', src: 'mercury' },
    ],
    src: 'sheet', missions: ['messenger', 'bepicolombo'],
  },
  {
    id: 'venus', name: 'Venus', kind: 'planet', type: 'Rocky planet', deep: '#6b3b0c', colour: '#f2c879',
    radius: 6051.8, across: 12104, mass: 4.87e24, gravity: 8.9, temp: 464,
    spin: -5832.5, day: 2802, year: 224.7, far: 108.2, range: [107.5, 108.9], speed: 35, lean: 177.4, incl: 3.4, escape: 10.4,
    air: [['Carbon dioxide', 96.5], ['Nitrogen', 3.5]],
    airText: 'The air presses down about 92 times as hard as ours. Its carbon dioxide traps the Sun’s heat, which makes the ground hot enough to melt lead. The clouds are droplets of sulphuric acid.',
    text: 'Almost Earth’s size, and the hottest planet. Bright clouds hide its surface all the time.',
    ground: 'Volcanoes, wide plains of old lava and two large highlands, Ishtar Terra and Aphrodite Terra. Radar from the Magellan probe looked through the clouds and mapped them.',
    orbit: 'Venus turns backwards and very slowly: one turn takes longer than its year. On Venus the Sun would rise in the west.',
    facts: [
      { text: 'Venus is the hottest planet, with about 464 °C day and night.', src: 'venus' },
      { text: 'One turn on its axis takes 243 Earth days, longer than its year of 225.', src: 'venus' },
      { text: 'After the Moon, Venus is the brightest natural thing in our night sky.', src: 'venus' },
      { text: 'Its path is the closest to a perfect circle of all planets.', src: 'venus' },
    ],
    src: 'sheet', missions: ['magellan'],
  },
  {
    id: 'earth', name: 'Earth', kind: 'planet', type: 'Rocky planet', deep: '#0b3a78', colour: '#5fb7ff',
    radius: 6371, across: 12756, mass: 5.97e24, gravity: 9.8, temp: 15,
    spin: 23.9345, day: 24, year: 365.2, far: 149.6, range: [147.1, 152.1], speed: 29.8, lean: 23.4, incl: 0, escape: 11.2,
    air: [['Nitrogen', 78.08], ['Oxygen', 20.95], ['Argon', 0.93], ['Carbon dioxide', 0.04]],
    airText: 'The air shields us from most meteoroids and from much harmful light, keeps heat in, and carries the weather. The oxygen comes from living things.',
    text: 'Our home, and the only place where we know of life.',
    ground: 'Water covers about 71% of the surface. The land rides on plates that move a few centimetres a year and raise mountains and volcanoes.',
    orbit: 'The axis leans by 23.4 degrees. That lean, not the distance from the Sun, makes the seasons.',
    facts: [
      { text: 'Earth is the only planet known to have liquid water on its surface today, and the only one known to have life.', src: 'earth' },
      { text: 'Life is possible because several things come together: the right distance from the Sun for liquid water, air to breathe, and a magnetic field that turns away much of the solar wind.', src: 'earth' },
      { text: 'It is the densest planet in the solar system.', src: 'sheet' },
      { text: 'Sunlight needs about 8 minutes and 20 seconds to reach us.', src: 'earth' },
    ],
    src: 'sheet', missions: ['hubble', 'webb'],
  },
  {
    id: 'mars', name: 'Mars', kind: 'planet', type: 'Rocky planet', deep: '#6d2410', colour: '#ff8a5c',
    radius: 3389.5, across: 6792, mass: 6.42e23, gravity: 3.7, temp: -65,
    spin: 24.6229, day: 24.7, year: 687, far: 228, range: [206.7, 249.3], speed: 24.1, lean: 25.2, incl: 1.8, escape: 5,
    air: [['Carbon dioxide', 95.1], ['Nitrogen', 2.59], ['Argon', 1.94], ['Oxygen', 0.16], ['Carbon monoxide', 0.06]],
    airText: 'The air is less than 1% as thick as ours. Winds still lift enough fine dust to cover the whole planet in a storm now and then.',
    text: 'The red planet: cold, dry and dusty, and explored by more robots than any other.',
    ground: 'Olympus Mons is the largest volcano known, about 25 km high. Valles Marineris is a canyon more than 4,000 km long. Both poles have caps of water ice with frozen carbon dioxide on top. The red comes from rusted iron in the dust.',
    orbit: 'A day on Mars is only about 40 minutes longer than ours, and its lean is almost the same, so it has seasons too. They last nearly twice as long.',
    facts: [
      { text: 'Old river valleys and lake beds show that water flowed on Mars billions of years ago. Today there is ice at the poles and under the ground.', src: 'mars' },
      { text: 'Whether anything ever lived there is not known. Rovers have found chemicals that life could have used, and rocks worth a closer look, but no proof of life.', src: 'mars' },
      { text: 'Olympus Mons is about two and a half times as high as Mount Everest above the sea.', src: 'mars' },
      { text: 'You would weigh about 38% of what you weigh on Earth. Your mass would stay the same.', src: 'sheet' },
    ],
    src: 'sheet', missions: ['perseverance', 'curiosity', 'mangalyaan'],
  },
  {
    id: 'jupiter', name: 'Jupiter', kind: 'planet', type: 'Gas giant', deep: '#6a3a1a', colour: '#f0b98a',
    radius: 69911, across: 142984, mass: 1.898e27, gravity: 23.1, temp: -110,
    spin: 9.925, day: 9.9, year: 4331, far: 778.5, range: [740.6, 816.4], speed: 13.1, lean: 3.1, incl: 1.3, escape: 59.5,
    air: [['Hydrogen', 89.8], ['Helium', 10.2]],
    airText: 'Light zones and dark belts of cloud blow in opposite directions. The top clouds are frozen ammonia. The Great Red Spot, a storm wider than Earth, has been watched for well over 150 years and is slowly shrinking.',
    text: 'The largest planet: more than twice as heavy as all the others together.',
    ground: 'There is no solid ground. Deeper down the gas is pressed into a liquid, and further in hydrogen behaves like a metal and makes the strongest magnetic field of all planets.',
    orbit: 'Jupiter spins faster than any other planet, once in just under 10 hours. The spin makes it bulge at the equator.',
    facts: [
      { text: 'Jupiter is the largest planet. About 1,000 Earths would fit inside.', src: 'jupiter' },
      { text: 'It has rings too, made of dust and very faint. Voyager 1 discovered them in 1979.', src: 'jupiter' },
      { text: 'Its four largest moons were seen by Galileo Galilei in 1610 with a small telescope.', src: 'jupitermoons' },
      { text: 'It has the shortest day of all planets.', src: 'jupiter' },
    ],
    src: 'sheet', missions: ['juno', 'galileo', 'voyager1', 'voyager2'],
  },
  {
    id: 'saturn', name: 'Saturn', kind: 'planet', type: 'Gas giant', deep: '#5c4416', colour: '#f3dc9c',
    radius: 58232, across: 120536, mass: 5.68e26, gravity: 9, temp: -140,
    spin: 10.656, day: 10.7, year: 10747, far: 1432, range: [1357.6, 1506.5], speed: 9.7, lean: 26.7, incl: 2.5, escape: 35.5,
    air: [['Hydrogen', 96.3], ['Helium', 3.25], ['Methane', 0.45]],
    airText: 'Pale bands of ammonia cloud, with winds of up to about 1,800 km/h near the equator. At the north pole the clouds run in a six-sided pattern wider than Earth.',
    text: 'The planet with the brightest rings, and the only one less dense than water.',
    ground: 'Like Jupiter it has no solid ground: hydrogen and helium, thicker and hotter the deeper you go, around a dense core.',
    orbit: 'It leans almost as much as Earth, so we see its rings from above, from the edge and from below during its 29-year trip.',
    facts: [
      { text: 'The rings are pieces of ice and rock, from grains of dust to lumps as large as a house. They reach about 280,000 km across but are mostly only about 10 metres thick.', src: 'saturn' },
      { text: 'The widest gap in the rings is the Cassini Division, about 4,700 km wide.', src: 'saturn' },
      { text: 'Saturn is less dense than water.', src: 'saturn' },
      { text: 'Its moon Titan is larger than the planet Mercury.', src: 'saturnmoons' },
    ],
    src: 'sheet', missions: ['cassini', 'voyager1', 'voyager2'],
  },
  {
    id: 'uranus', name: 'Uranus', kind: 'planet', type: 'Ice giant', deep: '#0f4a57', colour: '#9be8ea',
    radius: 25362, across: 51118, mass: 8.68e25, gravity: 8.7, temp: -195,
    spin: -17.24, day: 17.2, year: 30589, far: 2867, range: [2732.7, 3001.4], speed: 6.8, lean: 97.8, incl: 0.8, escape: 21.3,
    air: [['Hydrogen', 82.5], ['Helium', 15.2], ['Methane', 2.3]],
    airText: 'Methane takes the red out of the sunlight, which leaves blue-green. The lowest temperature measured in its air is -224 °C.',
    text: 'The planet that lies on its side, pale blue-green and very cold.',
    ground: 'No solid ground: under the gas lies a hot, dense fluid of water, methane and ammonia around a small rocky core.',
    orbit: 'With a lean of almost 98 degrees it rolls along its path. Each pole has about 42 years of light and then 42 years of dark.',
    facts: [
      { text: 'Uranus is the only planet that turns on its side.', src: 'uranus' },
      { text: 'It was the first planet found with a telescope, by William Herschel in 1781.', src: 'uranus' },
      { text: 'It has 13 known rings, most of them narrow and dark.', src: 'uranus' },
      { text: 'Only one spacecraft has been there: Voyager 2, in January 1986.', src: 'uranus' },
    ],
    src: 'sheet', missions: ['voyager2'],
  },
  {
    id: 'neptune', name: 'Neptune', kind: 'planet', type: 'Ice giant', deep: '#152c86', colour: '#7fa4ff',
    radius: 24622, across: 49528, mass: 1.02e26, gravity: 11, temp: -200,
    spin: 16.11, day: 16.1, year: 59800, far: 4515, range: [4471.1, 4558.9], speed: 5.4, lean: 28.3, incl: 1.8, escape: 23.5,
    air: [['Hydrogen', 80], ['Helium', 19], ['Methane', 1.5]],
    airText: 'The windiest planet: more than 2,000 km/h. Dark storms as wide as Earth appear and vanish within years. Voyager 2 saw one in 1989, and it was gone by 1994.',
    text: 'The farthest planet, dark, cold and blown by the fastest winds.',
    ground: 'No solid ground: a hot, dense fluid of water, methane and ammonia over a small rocky core, much like Uranus.',
    orbit: 'It has finished only one trip round the Sun since it was found in 1846. That was in 2011.',
    facts: [
      { text: 'Neptune was found by mathematics: its pull on Uranus showed where to look.', src: 'neptune' },
      { text: 'Its winds are the fastest measured on any planet.', src: 'neptune' },
      { text: 'Sunlight needs about 4 hours to get there.', src: 'neptune' },
      { text: 'Photos often show it a deeper blue than it is. Corrected pictures from 2024 show a paler blue, close to Uranus.', src: 'neptune' },
    ],
    src: 'sheet', missions: ['voyager2'],
  },
  {
    id: 'pluto', name: 'Pluto', kind: 'dwarf', type: 'Dwarf planet in the Kuiper Belt', deep: '#50351f', colour: '#e8c9a4',
    radius: 1188.3, across: 2376, mass: 1.303e22, gravity: 0.62, temp: -225,
    spin: -153.3, year: 90560, far: 5906.4, range: [4436.8, 7375.9], speed: 4.7, lean: 119.5, incl: 17.2, escape: 1.2,
    air: [['Nitrogen', 99], ['Methane', 0.5], ['Carbon monoxide', null]],
    text: 'Called the ninth planet until 2006. It is smaller than our Moon.',
    ground: 'Mountains of water ice as high as the Rockies and a bright, heart-shaped plain of frozen nitrogen, Tombaugh Regio.',
    airText: 'A very thin air of nitrogen that comes from its ices and partly freezes again as Pluto moves away from the Sun.',
    orbit: 'Its path is long and leaning. For 20 years of each trip, most recently from 1979 to 1999, it is closer to the Sun than Neptune.',
    facts: [
      { text: 'Pluto and its largest moon, Charon, always show each other the same face.', src: 'dwarfs' },
      { text: 'It was found by Clyde Tombaugh in 1930.', src: 'dwarfs' },
      { text: 'New Horizons flew past in July 2015 and took the first close pictures.', src: 'dwarfs' },
    ],
    src: 'sheet', missions: ['newhorizons'],
  },
  {
    id: 'ceres', name: 'Ceres', kind: 'dwarf', type: 'Dwarf planet in the asteroid belt', deep: '#3d3a36', colour: '#cbbfae',
    radius: 469.7, across: 964, mass: 9.38e20, gravity: 0.28, spin: 9.07, year: 1680, far: 413.7, incl: 10.6, escape: 0.51,
    text: 'The largest thing in the asteroid belt and the only dwarf planet inside Neptune’s path.',
    ground: 'Dark, cratered ground with bright spots in the crater Occator. The spots are salt, left behind when salty water from below reached the surface and dried.',
    facts: [
      { text: 'Ceres holds about a quarter of all the mass in the asteroid belt or more.', src: 'dwarfs' },
      { text: 'It was the first asteroid to be found, by Giuseppe Piazzi in 1801.', src: 'dwarfs' },
      { text: 'The Dawn spacecraft circled it from 2015 to 2018.', src: 'dwarfs' },
    ],
    src: 'jplsmall', missions: ['dawn'],
  },
  {
    id: 'eris', name: 'Eris', kind: 'dwarf', type: 'Dwarf planet beyond the Kuiper Belt', deep: '#3a4252', colour: '#dfe7f2',
    radius: 1163, mass: 1.64e22, gravity: 0.82, year: 204000, far: 10150, incl: 44, escape: 1.38,
    text: 'About as large as Pluto but heavier. Finding it is what made astronomers decide what a planet is.',
    ground: 'Probably covered in bright frozen methane and nitrogen. No spacecraft has been there, so its picture here is drawn.',
    facts: [
      { text: 'Eris was found in 2005 and has one known moon, Dysnomia.', src: 'dwarfs' },
      { text: 'One trip round the Sun takes it about 557 years.', src: 'dwarfs' },
    ],
    src: 'jplsmall', drawn: true,
  },
  {
    id: 'haumea', name: 'Haumea', kind: 'dwarf', type: 'Dwarf planet in the Kuiper Belt', deep: '#4a4038', colour: '#f0e4d6',
    radius: 780, mass: 4.01e21, spin: 3.9, year: 103500, far: 6450, incl: 28.2,
    text: 'It spins so fast that it is stretched into the shape of an egg.',
    ground: 'Crystals of water ice on the surface. No spacecraft has been there, so its picture here is drawn.',
    facts: [
      { text: 'One turn takes about 4 hours, one of the fastest spins of any large body in the solar system.', src: 'dwarfs' },
      { text: 'It has two known moons, Hiʻiaka and Namaka, and a ring that was found in 2017.', src: 'dwarfs' },
    ],
    src: 'jplsmall', drawn: true,
  },
  {
    id: 'makemake', name: 'Makemake', kind: 'dwarf', type: 'Dwarf planet in the Kuiper Belt', deep: '#5a2c1e', colour: '#e9a98b',
    radius: 715, mass: 3.1e21, spin: 22.8, year: 111800, far: 6796, incl: 29,
    text: 'One of the brightest bodies in the Kuiper Belt, reddish and very cold.',
    ground: 'Frozen methane and ethane give it a red-brown colour. No spacecraft has been there, so its picture here is drawn.',
    facts: [
      { text: 'Makemake was found in 2005. Together with Eris it led to the word “dwarf planet” in 2006.', src: 'dwarfs' },
      { text: 'Hubble pictures showed a small dark moon in 2016.', src: 'dwarfs' },
    ],
    src: 'jplsmall', drawn: true,
  },
  {
    id: 'moon', name: 'Moon', kind: 'moon', type: 'Moon of Earth', parent: 'earth', deep: '#3b3f49', colour: '#dadfe8',
    radius: 1737.4, mass: 7.346e22, gravity: 1.62, from: 384400, period: 27.322, heat: 'From about -173 °C at night to 127 °C by day', incl: 5.1, escape: 2.38,
    text: 'Our only natural satellite, and the only other world people have walked on.',
    ground: 'Bright highlands full of craters and dark plains of old lava, called seas. There is water ice in craters at the poles that never see the Sun.',
    orbit: 'It turns once for every trip round Earth, so we always see the same side. It moves away by about 3.8 cm a year.',
    facts: [
      { text: 'Twelve people walked on the Moon between 1969 and 1972.', src: 'moon' },
      { text: 'It most likely formed about 4.5 billion years ago after a body the size of Mars hit the young Earth.', src: 'moon' },
      { text: 'Its pull makes most of our tides.', src: 'moon' },
    ],
    src: 'jplmoons', missions: ['apollo11', 'chandrayaan'],
  },
  {
    id: 'phobos', name: 'Phobos', kind: 'moon', type: 'Moon of Mars', parent: 'mars', deep: '#40352d', colour: '#b9a592',
    radius: 11.08, mass: 1.06e16, gravity: 0.0057, from: 9376, period: 0.319, incl: 1.1,
    text: 'The larger of Mars’s two small moons, shaped like a potato.',
    ground: 'Dusty and dark, with the crater Stickney, about 9 km wide, almost half as wide as the moon.',
    facts: [
      { text: 'It races round Mars three times a day, closer to its planet than any other known moon.', src: 'mars' },
      { text: 'It comes about 1.8 metres closer every hundred years. In some 50 million years it will hit Mars or break up into a ring.', src: 'mars' },
    ],
    src: 'jplmoons',
  },
  {
    id: 'deimos', name: 'Deimos', kind: 'moon', type: 'Moon of Mars', parent: 'mars', deep: '#453a2e', colour: '#cdbb9f',
    radius: 6.2, mass: 1.51e15, gravity: 0.003, from: 23463, period: 1.263, incl: 1.8,
    text: 'The smaller and outer moon of Mars, about 12 km across.',
    ground: 'Smoother than Phobos, because loose dust fills its craters.',
    facts: [
      { text: 'Asaph Hall found both moons of Mars in 1877.', src: 'mars' },
      { text: 'From Mars, Deimos would look like a bright star.', src: 'mars' },
    ],
    src: 'jplmoons',
  },
  {
    id: 'io', name: 'Io', kind: 'moon', type: 'Moon of Jupiter', parent: 'jupiter', deep: '#5e5208', colour: '#ffe66b',
    radius: 1821.5, mass: 8.932e22, gravity: 1.8, from: 421800, period: 1.769,
    text: 'The world with the most active volcanoes in the solar system.',
    ground: 'Yellow and orange sulphur, lakes of lava and hundreds of volcanoes. Some throw their plumes hundreds of kilometres high.',
    facts: [
      { text: 'Jupiter and the other moons squeeze and stretch Io, and that kneading heats it from inside.', src: 'jupitermoons' },
      { text: 'Voyager 1 saw its volcanoes erupt in 1979, the first active ones found away from Earth.', src: 'jupitermoons' },
    ],
    src: 'jplmoons', missions: ['galileo', 'juno', 'voyager1'],
  },
  {
    id: 'europa', name: 'Europa', kind: 'moon', type: 'Moon of Jupiter', parent: 'jupiter', deep: '#4b3b2e', colour: '#f1ddc4',
    radius: 1560.8, mass: 4.8e22, gravity: 1.31, from: 671100, period: 3.551,
    text: 'A bright shell of ice with, very likely, a salty ocean under it.',
    ground: 'One of the smoothest surfaces known, crossed by long reddish cracks.',
    facts: [
      { text: 'Its hidden ocean may hold about twice as much water as all of Earth’s oceans. This is worked out from measurements; nobody has reached it yet.', src: 'jupitermoons' },
      { text: 'NASA’s Europa Clipper was launched in October 2024 and is due at Jupiter in 2030.', src: 'jupitermoons' },
    ],
    src: 'jplmoons', missions: ['galileo', 'clipper'],
  },
  {
    id: 'ganymede', name: 'Ganymede', kind: 'moon', type: 'Moon of Jupiter', parent: 'jupiter', deep: '#3f3a35', colour: '#d3c6b4',
    radius: 2631.2, mass: 1.482e23, gravity: 1.43, from: 1070400, period: 7.155,
    text: 'The largest moon in the solar system, larger than the planet Mercury.',
    ground: 'Dark old regions full of craters and lighter ones with long grooves, all of ice and rock.',
    facts: [
      { text: 'Ganymede is the only moon known to make its own magnetic field.', src: 'jupitermoons' },
      { text: 'Hubble pictures of its polar lights gave strong evidence for a salty ocean deep under the ice.', src: 'jupitermoons' },
    ],
    src: 'jplmoons', missions: ['galileo', 'juno', 'juice'],
  },
  {
    id: 'callisto', name: 'Callisto', kind: 'moon', type: 'Moon of Jupiter', parent: 'jupiter', deep: '#33302e', colour: '#b8aa9a',
    radius: 2410.3, mass: 1.076e23, gravity: 1.24, from: 1882700, period: 16.689,
    text: 'The most cratered large body in the solar system.',
    ground: 'Very old, dark ice and rock, dotted with bright craters. The ring pattern Valhalla is about 3,800 km across.',
    facts: [
      { text: 'Callisto is almost as large as Mercury but has only about a third of its mass.', src: 'jupitermoons' },
      { text: 'It may also have a salty ocean deep below the ground.', src: 'jupitermoons' },
    ],
    src: 'jplmoons', missions: ['galileo', 'juice'],
  },
  {
    id: 'mimas', name: 'Mimas', kind: 'moon', type: 'Moon of Saturn', parent: 'saturn', deep: '#3a3f46', colour: '#d8dee6',
    radius: 198.2, mass: 3.75e19, gravity: 0.064, from: 186000, period: 0.942, incl: 1.6,
    text: 'A small icy moon with one enormous crater.',
    ground: 'The crater Herschel is about 130 km wide, a third of the whole moon.',
    facts: [{ text: 'Its pull helps to keep the Cassini Division in Saturn’s rings clear.', src: 'saturnmoons' }],
    src: 'jplmoons', missions: ['cassini'],
  },
  {
    id: 'enceladus', name: 'Enceladus', kind: 'moon', type: 'Moon of Saturn', parent: 'saturn', deep: '#2b4a5e', colour: '#e8f8ff',
    radius: 252.1, mass: 1.08e20, gravity: 0.113, from: 238400, period: 1.37,
    text: 'A small white moon that sprays its ocean into space.',
    ground: 'Fresh ice makes it the most reflecting body in the solar system. Four long cracks near the south pole are called tiger stripes.',
    facts: [
      { text: 'Cassini flew through its jets and found water vapour, ice, salt and simple organic molecules. They come from a global ocean under the ice.', src: 'saturnmoons' },
      { text: 'The jets feed Saturn’s wide, faint E ring.', src: 'saturnmoons' },
    ],
    src: 'jplmoons', missions: ['cassini'],
  },
  {
    id: 'titan', name: 'Titan', kind: 'moon', type: 'Moon of Saturn', parent: 'saturn', deep: '#6b430b', colour: '#f5b84a',
    radius: 2574.7, mass: 1.345e23, gravity: 1.35, temp: -179, from: 1221870, period: 15.945, incl: 0.3,
    air: [['Nitrogen', 95], ['Methane', 5]],
    airText: 'Its air is thicker than ours and full of orange haze. It is mostly nitrogen, like Earth’s.',
    text: 'The only moon with thick air, and the only other world known to have rivers and lakes.',
    ground: 'The rivers and lakes are liquid methane and ethane, not water. Dunes of dark grains cross the equator.',
    facts: [
      { text: 'The Huygens probe landed there on 14 January 2005, the farthest landing from Earth so far.', src: 'saturnmoons' },
      { text: 'NASA is building Dragonfly, a flying robot for Titan. It is to be launched no earlier than July 2028.', src: 'saturnmoons' },
    ],
    src: 'jplmoons', missions: ['cassini'],
  },
  {
    id: 'miranda', name: 'Miranda', kind: 'moon', type: 'Moon of Uranus', parent: 'uranus', deep: '#38434a', colour: '#cfdbe2',
    radius: 235.8, mass: 6.4e19, gravity: 0.079, from: 129900, period: 1.413, incl: 4.4,
    text: 'A small moon that looks as if it were put together from pieces.',
    ground: 'Verona Rupes may be the highest cliff known, up to about 20 km.',
    facts: [{ text: 'Only Voyager 2 has seen it close, in 1986, and only its southern half.', src: 'uranusmoons' }],
    src: 'jplmoons', missions: ['voyager2'],
  },
  {
    id: 'titania', name: 'Titania', kind: 'moon', type: 'Moon of Uranus', parent: 'uranus', deep: '#41403f', colour: '#cfc7bf',
    radius: 788.9, mass: 3.4e21, gravity: 0.37, from: 436300, period: 8.706, incl: 0.1,
    text: 'The largest moon of Uranus, about half ice and half rock.',
    ground: 'Grey, with long valleys that opened when the inside froze and grew.',
    facts: [{ text: 'William Herschel found it in 1787. Most moons of Uranus are named after characters from Shakespeare.', src: 'uranusmoons' }],
    src: 'jplmoons', missions: ['voyager2'],
  },
  {
    id: 'triton', name: 'Triton', kind: 'moon', type: 'Moon of Neptune', parent: 'neptune', deep: '#4a3a44', colour: '#f3d3d6',
    radius: 1353.4, mass: 2.14e22, gravity: 0.78, temp: -235, from: 354800, period: 5.877, incl: 157,
    text: 'The only large moon that goes round its planet the wrong way.',
    ground: 'Pinkish frozen nitrogen, ground that looks like the skin of a melon, and geysers that Voyager 2 saw in 1989.',
    facts: [
      { text: 'Its backward path shows that it was probably captured: it seems to come from the Kuiper Belt.', src: 'neptunemoons' },
      { text: 'William Lassell found it 17 days after Neptune itself was found in 1846.', src: 'neptunemoons' },
      { text: 'With about -235 °C it is one of the coldest places known in the solar system.', src: 'neptunemoons' },
    ],
    src: 'jplmoons', missions: ['voyager2'],
  },
  {
    id: 'charon', name: 'Charon', kind: 'moon', type: 'Moon of Pluto', parent: 'pluto', deep: '#3f3b3d', colour: '#cfc4c4',
    radius: 606, mass: 1.59e21, gravity: 0.29, from: 19596, period: 6.387,
    text: 'Half as wide as Pluto itself, so the two circle a point between them.',
    ground: 'Grey ice with a dark red cap at the north pole and a belt of canyons.',
    facts: [{ text: 'James Christy found it in 1978, as a bump on pictures of Pluto.', src: 'dwarfs' }],
    src: 'jplmoons', missions: ['newhorizons'],
  },
  {
    id: 'vesta', name: 'Vesta', kind: 'asteroid', type: 'Asteroid', deep: '#40372f', colour: '#d9c8b2',
    radius: 262.7, mass: 2.59e20, gravity: 0.25, spin: 5.34, year: 1325, far: 353.3, incl: 7.1,
    text: 'The second-heaviest body of the asteroid belt after Ceres, and the brightest seen from Earth.',
    ground: 'Rock and old lava. The basin Rheasilvia at its south pole is about 500 km wide, with a peak in the middle more than 20 km high.',
    facts: [
      { text: 'About one in 20 meteorites found on Earth comes from Vesta.', src: 'small' },
      { text: 'The Dawn spacecraft circled it in 2011 and 2012.', src: 'small' },
    ],
    src: 'jplsmall', missions: ['dawn'],
  },
  {
    id: 'halley', name: 'Halley’s Comet', kind: 'comet', type: 'Comet with a period of about 76 years', deep: '#123c4f', colour: '#9fe9ff',
    radius: 5.5, mass: 2.2e14, incl: 162.2,
    text: 'The most famous comet. It was last near the Sun in 1986 and comes back in 2061.',
    ground: 'A dark, icy nucleus of about 15 by 8 km. Europe’s Giotto probe photographed it in 1986.',
    facts: [{ text: 'Edmond Halley saw that the comets of 1531, 1607 and 1682 were the same one, and predicted its return.', src: 'small' }],
    src: 'jplsmall',
  },
  {
    id: 'encke', name: 'Comet Encke', kind: 'comet', type: 'Comet with a period of 3.3 years', deep: '#16423a', colour: '#a5f3d9',
    radius: 2.4, mass: 7e13, incl: 11.4,
    text: 'It returns more often than any other bright comet, every 3.3 years. It is next closest to the Sun on 10 February 2027.',
    ground: 'A small icy nucleus, about 4.8 km across.',
    facts: [{ text: 'Dust it leaves behind makes the Taurid meteor showers in October and November.', src: 'small' }],
    src: 'jplsmall',
  },
]; // prettier-ignore

const BY_ID = new Map(SOLAR_BODIES.map((b) => [b.id, b]));
export const solarBody = (id: string): SolarBody | undefined => BY_ID.get(id);
export const SOLAR_PLANETS = SOLAR_BODIES.filter((b) => b.kind === 'planet');
export const SOLAR_MOONS = SOLAR_BODIES.filter((b) => b.kind === 'moon');
export const SOLAR_DWARFS = SOLAR_BODIES.filter((b) => b.kind === 'dwarf');

/** One ellipse a body follows: AU and degrees, in the plane of Earth's orbit of 2000. */
export interface SolarOrbit {
  epoch: string;
  a: number;
  e: number;
  i: number;
  node: number;
  peri: number;
  /** Mean anomaly on the epoch. */
  m: number;
}
/**
 * JPL's Small-Body Database. The comets' ellipses run from their last passage by the Sun to the
 * next one that JPL predicts, because planets pull them a little off every time.
 */
export const SOLAR_ORBITS: Record<string, SolarOrbit> = {
  ceres: { epoch: '2026-06-09T00:00:00Z', a: 2.7655526, e: 0.0796923, i: 10.5880278, node: 80.2486268, peri: 73.2942145, m: 274.4193464 },
  eris: { epoch: '2026-06-09T00:00:00Z', a: 67.9339469, e: 0.4382385, i: 43.9258279, node: 36.0047704, peri: 150.7949236, m: 211.7744343 },
  haumea: { epoch: '2026-06-09T00:00:00Z', a: 43.0602902, e: 0.194443, i: 28.2084739, node: 121.7860561, peri: 240.6905472, m: 223.2104119 },
  makemake: { epoch: '2026-06-09T00:00:00Z', a: 45.5709332, e: 0.158889, i: 29.027856, node: 79.2948338, peri: 297.0922733, m: 169.9379962 },
  vesta: { epoch: '2020-01-01T00:00:00Z', a: 2.3619087, e: 0.0885726, i: 7.1418149, node: 103.8092892, peri: 150.8357762, m: 163.3754032 },
  halley: { epoch: '1986-02-09T11:01:00Z', a: 17.8575316, e: 0.9678083, i: 162.1905300, node: 59.0989472, peri: 112.2414315, m: 0 },
  encke: { epoch: '2023-10-22T12:40:00Z', a: 2.2181982, e: 0.8469873, i: 11.3396124, node: 334.0138094, peri: 187.2834305, m: 0 },
}; // prettier-ignore

/**
 * Numbers that change as more is found. The console can put a newer one in place, with its source
 * and date, without a new version of the app (LearnPolicy.solar).
 */
export interface SolarCount {
  n: number;
  /** When the source gave this number. */
  asOf: string;
  src: SolarSourceId;
}
export const SOLAR_MOON_COUNTS: Record<string, SolarCount> = {
  mercury: { n: 0, asOf: '2026-08', src: 'mercury' },
  venus: { n: 0, asOf: '2026-08', src: 'venus' },
  earth: { n: 1, asOf: '2026-08', src: 'moon' },
  mars: { n: 2, asOf: '2026-08', src: 'mars' },
  jupiter: { n: 115, asOf: '2026-08', src: 'jupitermoons' },
  saturn: { n: 293, asOf: '2026-08', src: 'saturnmoons' },
  uranus: { n: 29, asOf: '2026-08', src: 'uranusmoons' },
  neptune: { n: 16, asOf: '2026-08', src: 'neptunemoons' },
  pluto: { n: 5, asOf: '2026-08', src: 'dwarfs' },
  ceres: { n: 0, asOf: '2026-08', src: 'dwarfs' },
  eris: { n: 1, asOf: '2026-08', src: 'dwarfs' },
  haumea: { n: 2, asOf: '2026-08', src: 'dwarfs' },
  makemake: { n: 1, asOf: '2026-08', src: 'dwarfs' },
};

/** Rings by their real distance from the centre in km, and how much light they stop (0 to 1). */
export const SOLAR_RINGS: Record<string, { tint: string; bands: [from: number, to: number, thick: number][] }> = {
  jupiter: { tint: '#c9a789', bands: [[92000, 122500, 0.02], [122500, 129000, 0.09]] },
  saturn: {
    tint: '#ead7ae',
    bands: [
      [66900, 74510, 0.05], [74658, 92000, 0.28], [92000, 99000, 0.72], [99000, 104500, 0.88],
      [104500, 117580, 0.96], [117580, 122170, 0.09], [122170, 133423, 0.68], [133423, 133748, 0.03],
      [133748, 136487, 0.62], [136487, 136522, 0.03], [136522, 136775, 0.55], [139900, 140400, 0.16],
    ],
  },
  uranus: {
    tint: '#8fa3ad',
    bands: [[41837, 41937, 0.2], [42234, 42334, 0.2], [42571, 42671, 0.2], [44718, 44818, 0.25], [45661, 45761, 0.25], [47176, 47276, 0.2], [47627, 47727, 0.22], [48300, 48400, 0.25], [51099, 51249, 0.55]],
  },
  neptune: { tint: '#8f9ac2', bands: [[41900, 43900, 0.04], [53150, 53350, 0.16], [53350, 57200, 0.03], [62850, 63000, 0.2]] },
}; // prettier-ignore

export const SOLAR_RING_TEXT: Record<string, string> = {
  jupiter: 'Three faint rings of fine dust, knocked off small inner moons by meteoroids. Voyager 1 found them in 1979.',
  saturn: 'Billions of pieces of nearly pure water ice, from grains to blocks as large as a house. The rings are more than 270,000 km across and in most places only about 10 m thick. The wide dark gap is the Cassini Division.',
  uranus: 'Thirteen known rings, narrow and dark. Most of the inner ones were found in 1977, when Uranus passed in front of a star.',
  neptune: 'Five main rings, faint and dusty. In the outer one, called Adams, the dust is bunched up into arcs.',
}; // prettier-ignore

/** Kilograms, metres a second squared: what a scale would show there for somebody of this mass. */
export const solarWeight = (kg: number, gravity: number) => (kg * gravity) / 9.80665;
