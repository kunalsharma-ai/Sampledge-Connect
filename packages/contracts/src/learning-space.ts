import { SOLAR_CHECKED, type SolarSource } from './learning-solar.js';

/**
 * Beyond the planets (docs/solar-system.md → Content): places in the Milky Way, known objects, the
 * big ideas about the universe, missions, milestones, facts and myths. Every entry has a source and
 * says how sure science is of it.
 */
const src = (name: string, url: string, licence = 'Public domain (NASA)'): SolarSource => ({
  name,
  url,
  licence,
  checked: SOLAR_CHECKED,
});
const OWN = 'Facts, in our own words';
export const SPACE_SOURCES = {
  universe: src('NASA Science, Universe', 'https://science.nasa.gov/universe/'),
  galaxies: src('NASA Science, Galaxies', 'https://science.nasa.gov/universe/galaxies/'),
  stars: src('NASA Science, Stars', 'https://science.nasa.gov/universe/stars/'),
  holes: src('NASA Science, Black holes', 'https://science.nasa.gov/universe/black-holes/'),
  dark: src('NASA Science, Dark matter and dark energy', 'https://science.nasa.gov/dark-matter/'),
  exo: src('NASA Exoplanet Archive', 'https://exoplanetarchive.ipac.caltech.edu/'),
  hubble: src('NASA Science, Hubble’s Messier catalogue', 'https://science.nasa.gov/mission/hubble/science/explore-the-night-sky/hubble-messier-catalog/'),
  planck: src('ESA, Planck', 'https://www.esa.int/Science_Exploration/Space_Science/Planck', OWN),
  reid: src('Reid and others 2019, The Astrophysical Journal 885:131', 'https://doi.org/10.3847/1538-4357/ab4a11', OWN),
  gravity: src('GRAVITY Collaboration 2019, distance to the galactic centre', 'https://doi.org/10.1051/0004-6361/201935656', OWN),
  missions: src('NASA Science, Missions', 'https://science.nasa.gov/science-missions/'),
  isro: src('ISRO', 'https://www.isro.gov.in', OWN),
  esa: src('ESA, Missions', 'https://www.esa.int/ESA/Our_Missions', OWN),
  voyager: src('NASA, Voyager 1 reaches one light-day', 'https://www.nasa.gov/news-release/nasas-voyager-1-makes-history-reaching-one-light-day-from-earth/'),
  meteors: src('NASA Science, Meteors and meteorites', 'https://science.nasa.gov/solar-system/meteors-meteorites/'),
  comets: src('NASA Science, Comets', 'https://science.nasa.gov/solar-system/comets/'),
  asteroids: src('NASA Science, Asteroids', 'https://science.nasa.gov/solar-system/asteroids/'),
  kuiper: src('NASA Science, Kuiper Belt', 'https://science.nasa.gov/solar-system/kuiper-belt/'),
  oort: src('NASA Science, Oort Cloud', 'https://science.nasa.gov/solar-system/oort-cloud/'),
  iau: src('International Astronomical Union, resolution B5 of 2006', 'https://www.iau.org/static/resolutions/Resolution_GA26-5-6.pdf', OWN),
  solar: src('NASA Science, Sun', 'https://science.nasa.gov/sun/facts/'),
  planets: src('NASA Science, Solar system', 'https://science.nasa.gov/solar-system/'),
} satisfies Record<string, SolarSource>; // prettier-ignore
export type SpaceSourceId = keyof typeof SPACE_SOURCES;

/** How sure science is. */
export const SPACE_CERTAINTY = {
  seen: { label: 'Observed', text: 'Measured or photographed, by more than one team' },
  model: { label: 'Well tested theory', text: 'Explains what is observed, and keeps passing tests' },
  open: { label: 'Open question', text: 'Scientists have ideas but no settled answer' },
} as const; // prettier-ignore
export type SpaceCertainty = keyof typeof SPACE_CERTAINTY;

/** A page of its own in the Sun, small bodies, Milky Way and universe sections. */
export interface SpacePlace {
  id: string;
  name: string;
  at: 'sun' | 'small' | 'region' | 'galaxy' | 'object' | 'idea';
  colour: string;
  text: string;
  more: string;
  rows?: [label: string, value: string][];
  sure: SpaceCertainty;
  src: SpaceSourceId;
  /** Objects: right ascension and declination in degrees, light-years away. */
  sky?: [number, number];
  ly?: number;
  /** The 3D model shown with it, when it isn't its own id. */
  model?: string;
}
export const SPACE_PLACES: readonly SpacePlace[] = [
  // ─── the Sun ───
  { id: 'fusion', name: 'How the Sun makes energy', at: 'sun', colour: '#ffc857', sure: 'seen', src: 'solar',
    text: 'In the core, at about 15 million °C, the nuclei of hydrogen join to make helium. This is nuclear fusion.',
    more: 'Four hydrogen nuclei weigh a little more than the helium they become. The missing mass, about 4 million tonnes every second, turns into energy. Particles called neutrinos, made in the same reaction, have been caught on Earth, so we know that this is really what happens. The light takes many thousands of years to work its way out to the surface, and then only 8 minutes to reach us.' },
  { id: 'photosphere', name: 'Surface', at: 'sun', colour: '#ffb347', sure: 'seen', src: 'solar',
    text: 'The photosphere is the layer whose light we see, at about 5,500 °C. It is gas, not solid ground.',
    more: 'It looks grainy because hot plasma rises, cools and sinks again. Each grain is about 1,000 km wide and lasts for some minutes.' },
  { id: 'sunspots', name: 'Sunspots', at: 'sun', colour: '#c96a2a', sure: 'seen', src: 'solar',
    text: 'Dark patches where strong magnetic fields keep hot gas from rising. They are cooler than their surroundings but still thousands of degrees hot.',
    more: 'Many are larger than Earth. Their number goes up and down in about 11 years. They appear in two belts on both sides of the equator.' },
  { id: 'flares', name: 'Solar flares', at: 'sun', colour: '#fff0b8', sure: 'seen', src: 'solar',
    text: 'Sudden bursts of light when twisted magnetic fields snap into a new shape.',
    more: 'Their light reaches Earth in 8 minutes and can disturb radio. Often a cloud of plasma is thrown out too, a coronal mass ejection. It needs one to three days to get here and can cause strong polar lights.' },
  { id: 'prominences', name: 'Prominences', at: 'sun', colour: '#ff7a45', sure: 'seen', src: 'solar',
    text: 'Huge loops of cooler, glowing gas, held up by magnetic fields over the edge of the Sun.',
    more: 'They can be many times larger than Earth and hang there for days or months.' },
  { id: 'corona', name: 'Corona and solar atmosphere', at: 'sun', colour: '#ffe9c4', sure: 'open', src: 'solar',
    text: 'The outer atmosphere, visible as a white crown during a total eclipse. It is more than a million degrees hot.',
    more: 'That it is so much hotter than the surface below is measured. Why it is so hot is still an open question. Waves and many small flares in the magnetic field are the leading ideas, and Parker Solar Probe and Aditya-L1 are looking for the answer.' },
  { id: 'solar-wind', name: 'Solar wind', at: 'sun', colour: '#9bd8ff', sure: 'seen', src: 'solar',
    text: 'A stream of charged particles that blows from the Sun in all directions, at roughly 300 to 800 km every second.',
    more: 'It gives comets their gas tails, makes polar lights when it meets our air, and blows a bubble round the whole solar system: the heliosphere.' },
  { id: 'solar-magnetism', name: 'Magnetic activity', at: 'sun', colour: '#c8a2ff', sure: 'model', src: 'solar',
    text: 'Moving plasma makes the Sun’s magnetic field. It drives spots, flares and prominences.',
    more: 'The equator turns faster than the poles, which winds the field up. About every 11 years, when the Sun is most active, its north and south magnetic poles change places.' },
  // ─── small bodies ───
  { id: 'asteroid-belt', name: 'Asteroid belt', at: 'small', colour: '#cdb89c', sure: 'seen', src: 'asteroids', model: 'system',
    text: 'Rocks between the paths of Mars and Jupiter, from pebbles to the dwarf planet Ceres.',
    more: 'More than a million are known to be over 1 km across, yet all of them together weigh less than our Moon. The belt is almost empty: probes fly through it without meeting anything. In our picture the dots are far larger and closer together than the real rocks.' },
  { id: 'asteroids', name: 'What asteroids are made of', at: 'small', colour: '#d9c8b2', sure: 'seen', src: 'asteroids', model: 'system',
    text: 'Three main kinds: dark ones with clay and carbon (C-type), stony ones (S-type) and metal ones of nickel and iron (M-type).',
    more: 'They are left over from the time the planets formed, about 4.6 billion years ago. Probes have brought pieces of Itokawa, Ryugu and Bennu to Earth.' },
  { id: 'comet', name: 'Comets', at: 'small', colour: '#9fe9ff', sure: 'seen', src: 'comets',
    text: 'Balls of ice, dust and rock, a few kilometres across. Near the Sun the ice turns to gas and they grow a coma and two tails.',
    more: 'The coma is a cloud round the nucleus that can be wider than a planet. The dust tail is curved and yellowish. The ion tail is gas with an electric charge: it is bluish and points straight away from the Sun, whichever way the comet flies.' },
  { id: 'meteor', name: 'Meteoroids, meteors, meteorites', at: 'small', colour: '#a5f3d9', sure: 'seen', src: 'meteors',
    text: 'A meteoroid is a small rock in space. A meteor is the streak of light when it burns up in the air. A meteorite is a piece that reaches the ground.',
    more: 'Most meteors are made by grains no larger than sand or a pea, about 80 to 120 km above us, and never reach the ground. Meteors only exist where there is air: a rock in empty space does not glow. The streaks in our view of the solar system are decoration.' },
  { id: 'showers', name: 'Meteor showers', at: 'small', colour: '#c6f4ff', sure: 'seen', src: 'meteors', model: 'meteor',
    text: 'When Earth crosses the dust left behind by a comet, many meteors seem to come from one point in the sky.',
    more: 'The Perseids in August come from Comet Swift–Tuttle, the Geminids in December from the asteroid Phaethon, and the Orionids in October from Halley’s Comet.' },
  { id: 'meteorites', name: 'Famous meteorites', at: 'small', colour: '#ffcf8f', sure: 'seen', src: 'meteors', model: 'meteor',
    text: 'Hoba in Namibia is the largest found, about 60 tonnes of iron. It still lies where it landed.',
    more: 'Allende fell in Mexico in 1969 and holds some of the oldest solid grains of the solar system. ALH84001, found in Antarctica in 1984, comes from Mars. In 2013 a rock about 20 metres wide exploded over Chelyabinsk in Russia; the pressure wave broke windows and hurt more than 1,000 people. Such large ones are rare.' },
  // ─── regions ───
  { id: 'planet-or-dwarf', name: 'Planet or dwarf planet?', at: 'region', colour: '#e8c9a4', sure: 'seen', src: 'iau', model: 'system',
    text: 'Both go round the Sun and are round. A planet has also cleared its path of other bodies. A dwarf planet has not.',
    more: 'The International Astronomical Union agreed on these three rules in August 2006. Pluto shares its region with many Kuiper Belt bodies, so it became a dwarf planet. Five are recognised so far: Ceres, Pluto, Haumea, Makemake and Eris. More are likely: 2026 ED138, announced in October 2026, is one candidate.' },
  { id: 'kuiper-belt', name: 'Kuiper Belt', at: 'region', colour: '#8fb0d6', sure: 'seen', src: 'kuiper', model: 'system',
    text: 'A wide ring of icy bodies beyond Neptune, from about 30 to 50 times as far from the Sun as Earth.',
    more: 'Pluto, Haumea and Makemake belong to it, and many short-period comets come from it. New Horizons flew past one of its small bodies, Arrokoth, on 1 January 2019.' },
  { id: 'heliopause', name: 'Heliopause', at: 'region', colour: '#9bb8ff', sure: 'seen', src: 'voyager', model: 'system',
    text: 'The edge of the Sun’s wind, about 120 times as far away as Earth. Outside lies the space between the stars.',
    more: 'Voyager 1 crossed it in August 2012 and Voyager 2 in November 2018. The Sun’s gravity reaches much farther, so both are still inside the solar system in that sense. Its real shape is not a perfect ball, as our picture shows it.' },
  { id: 'oort-cloud', name: 'Oort Cloud', at: 'region', colour: '#c4d6ff', sure: 'model', src: 'oort', model: 'system',
    text: 'A huge shell of icy bodies thought to surround everything else, perhaps from 2,000 to 100,000 times as far as Earth.',
    more: 'Nobody has seen anything in it directly. Astronomers worked out that it must be there from the paths of comets that arrive from all directions. Voyager 1 will need about 300 years to reach its inner edge.' },
  // ─── Milky Way ───
  { id: 'mw-sun', name: 'Our place in the galaxy', at: 'galaxy', colour: '#ffc857', sure: 'seen', src: 'gravity',
    text: 'The solar system lies in the Orion Spur, about 26,700 light-years from the centre, more than halfway out.',
    more: 'We travel round the centre at roughly 230 km every second. One trip takes about 230 million years. The last time we were here, the first dinosaurs lived.',
    rows: [['From the centre', 'About 26,700 light-years'], ['Speed', 'About 230 km/s'], ['One trip', 'About 230 million years']] },
  { id: 'milky-way', name: 'Milky Way', at: 'galaxy', colour: '#ffe2b0', sure: 'seen', src: 'galaxies', model: 'galaxy',
    text: 'Our galaxy: a flat spiral with a bar across its middle, about 100,000 light-years wide.',
    more: 'A galaxy is stars, gas, dust and dark matter held together by gravity. Nobody can photograph ours from outside. Its shape is worked out from distances measured from inside, so the far side is less certain. It holds an estimated 100 to 400 billion stars; the number can’t be counted directly.',
    rows: [['Kind', 'Barred spiral'], ['Across', 'About 100,000 light-years'], ['Stars', '100 to 400 billion (estimate)'], ['Age of its oldest stars', 'About 13 billion years']] },
  { id: 'mw-birth', name: 'How the Milky Way formed', at: 'galaxy', colour: '#c8b6ff', sure: 'model', src: 'galaxies', model: 'galaxy',
    text: 'It began to grow more than 13 billion years ago, as gas collected in a clump of dark matter, and it swallowed smaller galaxies.',
    more: 'Streams of stars that move differently are the leftovers of such meetings. It is swallowing the Sagittarius Dwarf galaxy now. The rough story is well supported, and the details are still being worked out.' },
  { id: 'mw-centre', name: 'Galactic centre', at: 'galaxy', colour: '#ffe2b0', sure: 'seen', src: 'gravity',
    text: 'A black hole of about 4.3 million Suns, Sagittarius A*, sits in the middle.',
    more: 'Stars race round it, and from their paths its mass was measured. In 2022 the Event Horizon Telescope published the first picture of its shadow. Thick dust hides the centre from our eyes, but infrared and radio get through.' },
  { id: 'mw-bar', name: 'Bar and bulge', at: 'galaxy', colour: '#ffd9a0', sure: 'seen', src: 'galaxies',
    text: 'The crowded middle, full of old, yellowish stars. It is stretched into a bar.',
    more: 'One end of the bar points roughly towards us, which makes its exact length hard to measure.' },
  { id: 'mw-spur', name: 'Orion Spur', at: 'galaxy', colour: '#8fd3ff', sure: 'seen', src: 'reid',
    text: 'A smaller branch between the Sagittarius and Perseus arms. We live in it.',
    more: 'It is also called the Local Arm. Most stars you can see without a telescope are in it or close to it. The Orion Nebula is part of it too.' },
  { id: 'mw-scutum', name: 'Scutum–Centaurus Arm', at: 'galaxy', colour: '#a9c6ff', sure: 'seen', src: 'reid',
    text: 'One of the main arms, between us and the centre.',
    more: 'Arms are not fixed groups of stars. They are more like traffic jams that stars and gas pass through, and where new stars are born.' },
  { id: 'mw-perseus', name: 'Perseus Arm', at: 'galaxy', colour: '#a9c6ff', sure: 'seen', src: 'reid',
    text: 'The next large arm outside ours.',
    more: 'The Crab Nebula lies in it or near it, about 6,500 light-years from here.' },
  { id: 'mw-sagittarius', name: 'Sagittarius–Carina Arm', at: 'galaxy', colour: '#a9c6ff', sure: 'seen', src: 'reid',
    text: 'The next arm towards the centre, rich in places where stars are born.',
    more: 'The Eagle Nebula with the Pillars of Creation is in this arm.' },
  { id: 'mw-norma', name: 'Norma and Outer Arm', at: 'galaxy', colour: '#a9c6ff', sure: 'seen', src: 'reid',
    text: 'An arm that starts near the centre and can be followed far outside our own path.',
    more: 'How the inner and outer parts join is less certain than for the nearer arms.' },
  { id: 'mw-disk', name: 'Galactic disk', at: 'galaxy', colour: '#cbd8ff', sure: 'seen', src: 'galaxies',
    text: 'The flat part with most of the stars, gas and dust. For its width it is as thin as a coin.',
    more: 'The band of light across a dark sky is this disk, seen from inside.' },
  { id: 'mw-halo', name: 'Galactic halo', at: 'galaxy', colour: '#b0a8ff', sure: 'model', src: 'dark',
    text: 'A huge, nearly empty ball around the disk, with a few old stars and most of the galaxy’s dark matter.',
    more: 'The stars and clusters in it are seen. The dark matter is worked out from how fast the disk turns.' },
  { id: 'mw-globulars', name: 'Globular clusters', at: 'galaxy', colour: '#ffe7b0', sure: 'seen', src: 'hubble', model: 'star-clusters',
    text: 'Tight balls of up to a million very old stars. More than 150 are known around our galaxy.',
    more: 'In 1918 Harlow Shapley used them to show that the Sun is not in the middle of the galaxy.' },
  { id: 'mw-dust', name: 'Interstellar dust', at: 'galaxy', colour: '#c8a58c', sure: 'seen', src: 'galaxies',
    text: 'Tiny grains of carbon, silicates and ice between the stars. They hide what lies behind them.',
    more: 'The dark gaps in the band of the Milky Way are dust, not places without stars. New stars and planets form from it.' },
  { id: 'mw-nursery', name: 'Star-forming regions', at: 'galaxy', colour: '#ff9cc4', sure: 'seen', src: 'stars', model: 'nebulae',
    text: 'Clouds of cold gas that fall together and light up as new stars. Hot young stars make the gas glow pink.',
    more: 'The Milky Way makes only a few new stars a year.' },
  // ─── known objects ───
  { id: 'orion-nebula', name: 'Orion Nebula', at: 'object', colour: '#ff9cc4', sure: 'seen', src: 'hubble', sky: [83.82, -5.39], ly: 1344, model: 'universe',
    text: 'The nearest large cloud where stars are born. You can see it without a telescope, in Orion’s sword.',
    more: 'Hundreds of young stars were found in it, some with disks of dust in which planets may form.',
    rows: [['Kind', 'Star-forming nebula'], ['Distance', 'About 1,340 light-years'], ['Catalogue', 'Messier 42']] },
  { id: 'crab-nebula', name: 'Crab Nebula', at: 'object', colour: '#ffa36b', sure: 'seen', src: 'hubble', sky: [83.63, 22.01], ly: 6500, model: 'universe',
    text: 'The remains of a star that exploded. People in China wrote it down as a “guest star” in the year 1054.',
    more: 'In the middle a neutron star spins about 30 times a second.',
    rows: [['Kind', 'Supernova remnant'], ['Distance', 'About 6,500 light-years'], ['Catalogue', 'Messier 1']] },
  { id: 'eagle-nebula', name: 'Eagle Nebula', at: 'object', colour: '#c4e59a', sure: 'seen', src: 'hubble', sky: [274.7, -13.81], ly: 7000, model: 'universe',
    text: 'A cloud with a cluster of young stars that carve shapes into the gas.',
    more: 'The best known of those shapes are the Pillars of Creation.',
    rows: [['Kind', 'Star-forming nebula and cluster'], ['Distance', 'About 7,000 light-years'], ['Catalogue', 'Messier 16']] },
  { id: 'pillars', name: 'Pillars of Creation', at: 'object', colour: '#d9b27a', sure: 'seen', src: 'hubble', sky: [279.5, -8.2], ly: 7000, model: 'universe',
    text: 'Columns of cold gas and dust in the Eagle Nebula, several light-years high. New stars form in them.',
    more: 'Hubble photographed them in 1995 and again in 2014, and Webb looked through much of the dust in 2022. In our 3D view they stand a little beside the Eagle Nebula so that both can be seen.',
    rows: [['Kind', 'Part of the Eagle Nebula'], ['Height', 'About 4 to 5 light-years'], ['Distance', 'About 7,000 light-years']] },
  { id: 'andromeda', name: 'Andromeda Galaxy', at: 'object', colour: '#bcd0ff', sure: 'seen', src: 'hubble', sky: [10.68, 41.27], ly: 2.5e6, model: 'universe',
    text: 'The nearest large galaxy, and the farthest thing most people can see without a telescope.',
    more: 'It comes towards us at about 110 km/s. Whether it will really meet the Milky Way is less sure than was long thought: a study of 2025 gives it about an even chance within the next 10 billion years.',
    rows: [['Kind', 'Spiral galaxy'], ['Distance', 'About 2.5 million light-years'], ['Catalogue', 'Messier 31']] },
  { id: 'sombrero', name: 'Sombrero Galaxy', at: 'object', colour: '#ffe2b0', sure: 'seen', src: 'hubble', sky: [190, -11.62], ly: 3e7, model: 'universe',
    text: 'A galaxy with a bright middle and a dark ring of dust, seen almost from its edge, like a hat.',
    more: 'A black hole of about a billion Suns lies in its centre.',
    rows: [['Kind', 'Spiral galaxy'], ['Distance', 'About 30 million light-years'], ['Catalogue', 'Messier 104']] },
  // ─── the big ideas ───
  { id: 'observable-universe', name: 'Observable universe', at: 'idea', colour: '#9bb8ff', sure: 'model', src: 'universe',
    text: 'Everything whose light has had time to reach us: a ball about 93 billion light-years wide with us in the middle.',
    more: 'The universe is about 13.8 billion years old, but space has stretched while the light was on its way, so the edge is now about 46 billion light-years away. Everyone everywhere is in the middle of their own observable universe. What lies beyond, we cannot see.' },
  { id: 'galaxies', name: 'Galaxies', at: 'idea', colour: '#c9dcff', sure: 'seen', src: 'galaxies',
    text: 'Systems of millions to trillions of stars. They come in three main shapes: spiral, elliptical and irregular.',
    more: 'Estimates of how many there are in the observable universe run from a few hundred billion to two trillion.' },
  { id: 'spiral', name: 'Spiral galaxies', at: 'idea', colour: '#a9c6ff', sure: 'seen', src: 'galaxies',
    text: 'Flat, turning disks with arms full of gas and young blue stars, and older yellow stars in the middle.',
    more: 'The Milky Way and Andromeda are spirals. Many, ours too, have a bar across the middle.' },
  { id: 'elliptical', name: 'Elliptical galaxies', at: 'idea', colour: '#ffd3a0', sure: 'seen', src: 'galaxies',
    text: 'Round or egg-shaped crowds of old, reddish stars with little gas to make new ones.',
    more: 'The largest galaxies known are of this kind. Many seem to form when galaxies merge.' },
  { id: 'irregular', name: 'Irregular galaxies', at: 'idea', colour: '#ffb0cc', sure: 'seen', src: 'galaxies',
    text: 'Galaxies without a clear shape, often small and pulled apart by a neighbour.',
    more: 'The Large and Small Magellanic Clouds, which can be seen from the southern half of Earth, are often counted among them.' },
  { id: 'black-holes', name: 'Black holes', at: 'idea', colour: '#ff9a4a', sure: 'seen', src: 'holes',
    text: 'So much mass in so little space that not even light gets away once it is too close.',
    more: 'Some form when heavy stars collapse. Others, with millions to billions of Suns, sit in the middle of galaxies. They do not suck everything in: from far away they pull like any other body of the same mass. The bright ring is hot gas around them, and gravity bends its light over and under the dark middle. What happens inside is not known.' },
  { id: 'nebulae', name: 'Nebulae', at: 'idea', colour: '#ff8fb8', sure: 'seen', src: 'stars',
    text: 'Clouds of gas and dust. Stars are born in some, and others are what a dying star has blown off.',
    more: 'Colours in photos are often chosen to show different gases, and are not always what an eye would see.' },
  { id: 'star-clusters', name: 'Star clusters', at: 'idea', colour: '#ffe7b0', sure: 'seen', src: 'stars',
    text: 'Stars that were born together. Open clusters are young and loose, globular clusters old and tightly packed.',
    more: 'The Pleiades, or Seven Sisters, are an open cluster that you can see without a telescope.' },
  { id: 'supernovae', name: 'Supernovae', at: 'idea', colour: '#ff8a5c', sure: 'seen', src: 'stars',
    text: 'Exploding stars. For some weeks one can shine as brightly as a whole galaxy.',
    more: 'Heavy stars explode when their core collapses. White dwarfs can explode when they gather too much mass. The blasts spread elements such as oxygen and iron, which later become part of planets and people.' },
  { id: 'neutron-stars', name: 'Neutron stars', at: 'idea', colour: '#8fd3ff', sure: 'seen', src: 'stars',
    text: 'The leftover core of an exploded star: more mass than the Sun in a ball about 20 km wide.',
    more: 'A teaspoon of it would weigh billions of tonnes. When their beams sweep over us we see regular pulses and call them pulsars. Jocelyn Bell Burnell found the first one in 1967.' },
  { id: 'exoplanets', name: 'Exoplanets', at: 'idea', colour: '#ffb98a', sure: 'seen', src: 'exo',
    text: 'Planets of other stars. 6,488 were confirmed on 17 December 2026.',
    more: 'Most are found when a star dims a little as a planet passes in front of it. Our model shows TRAPPIST-1, a small red star about 40 light-years away with seven rocky planets. Their colours are drawn: nobody has seen their surfaces. No life has been found on any planet but ours.' },
  { id: 'dark-matter', name: 'Dark matter', at: 'idea', colour: '#b7a4ff', sure: 'open', src: 'dark',
    text: 'Something with gravity that gives no light. There seems to be about five times as much of it as of normal matter.',
    more: 'Its effects are measured: galaxies turn too fast for the mass we can see, and light bends too much around clusters. What it is made of is unknown. No detector has caught a particle of it.' },
  { id: 'dark-energy', name: 'Dark energy', at: 'idea', colour: '#9b8cff', sure: 'open', src: 'dark',
    text: 'A name for whatever makes the universe grow faster and faster. It would be about 68% of everything.',
    more: 'That space expands ever faster was found in 1998 with distant supernovae. The reason is unknown. Surveys published since 2024 hint that its strength may change with time, and that is being tested.' },
  { id: 'cmb', name: 'Cosmic background radiation', at: 'idea', colour: '#ffb48a', sure: 'seen', src: 'planck',
    text: 'The oldest light there is, set free about 380,000 years after the Big Bang. It comes from every direction.',
    more: 'Arno Penzias and Robert Wilson found it by accident in 1964. Its temperature is 2.7 degrees above absolute zero and differs by only a few parts in 100,000 from place to place. Those tiny differences later became galaxies. The pattern in our model is drawn, not the measured map.' },
]; // prettier-ignore
export const spacePlace = (id: string) => SPACE_PLACES.find((p) => p.id === id);

// ─── missions ───────────────────────────────────────────────────────────────

export const MISSION_STATES = {
  active: 'Working',
  travelling: 'On its way',
  ended: 'Ended',
} as const;
export type MissionState = keyof typeof MISSION_STATES;
export interface SpaceMission {
  id: string;
  name: string;
  agency: string;
  launch: string;
  /** What it was made for. */
  aim: string;
  to: string;
  state: MissionState;
  /** What it is doing, or when it ended. */
  now: string;
  /** The date the state was checked. */
  asOf: string;
  found: string[];
  colour: string;
  src: SpaceSourceId;
}
const DEC = '2026-12-28';
export const SPACE_MISSIONS: readonly SpaceMission[] = [
  { id: 'voyager1', name: 'Voyager 1', agency: 'NASA', launch: '1977-09-05', to: 'Jupiter, Saturn, then beyond', colour: '#48e0d0', state: 'active', asOf: DEC, src: 'voyager',
    aim: 'Fly past Jupiter and Saturn.', now: 'The farthest thing people have made. On 18 November 2026 it was one light-day away: a radio signal needed 24 hours to reach it.',
    found: ['Active volcanoes on Io', 'Jupiter’s faint rings', 'First to enter the space between the stars, in August 2012'] },
  { id: 'voyager2', name: 'Voyager 2', agency: 'NASA', launch: '1977-08-20', to: 'Jupiter, Saturn, Uranus, Neptune', colour: '#48e0d0', state: 'active', asOf: DEC, src: 'missions',
    aim: 'Visit all four giant planets.', now: 'Still sending data from outside the heliosphere, which it left in November 2018.',
    found: ['The only close look at Uranus and Neptune so far', 'Geysers on Triton', 'Eleven new moons of Uranus'] },
  { id: 'cassini', name: 'Cassini–Huygens', agency: 'NASA, ESA and Italy’s ASI', launch: '1997-10-15', to: 'Saturn and Titan', colour: '#f3dc9c', state: 'ended', asOf: DEC, src: 'missions',
    aim: 'Study Saturn, its rings and moons, and land on Titan.', now: 'Ended on 15 September 2017, when it was steered into Saturn so that it could never touch a moon that might hold life.',
    found: ['An ocean under the ice of Enceladus', 'Lakes of methane on Titan', 'The Huygens landing of 14 January 2005'] },
  { id: 'juno', name: 'Juno', agency: 'NASA', launch: '2011-08-05', to: 'Jupiter', colour: '#f0b98a', state: 'active', asOf: DEC, src: 'missions',
    aim: 'Find out how Jupiter formed and what is inside it.', now: 'Going round Jupiter since July 2016. Its mission has been extended.',
    found: ['Jupiter’s core is spread out, not a tight ball', 'Groups of storms round both poles', 'Close pictures of Ganymede, Europa and Io'] },
  { id: 'newhorizons', name: 'New Horizons', agency: 'NASA', launch: '2006-01-19', to: 'Pluto and the Kuiper Belt', colour: '#e8c9a4', state: 'active', asOf: DEC, src: 'missions',
    aim: 'Take the first close look at Pluto.', now: 'Woke up in good health in June 2026 after 321 days asleep, about 9.5 billion km from Earth.',
    found: ['Mountains of ice and a nitrogen plain on Pluto, July 2015', 'Arrokoth, the farthest body visited, 1 January 2019'] },
  { id: 'perseverance', name: 'Perseverance', agency: 'NASA', launch: '2020-07-30', to: 'Mars, Jezero Crater', colour: '#ff8a5c', state: 'active', asOf: DEC, src: 'missions',
    aim: 'Look for signs of past life and collect samples.', now: 'Driving since 18 February 2021, more than 45 km so far, farther than any other rover on another world.',
    found: ['Rocks from an old lake and river delta', 'A rock with spots that could, but need not, come from ancient microbes', 'With it flew Ingenuity, the first helicopter on another planet'] },
  { id: 'curiosity', name: 'Curiosity', agency: 'NASA', launch: '2011-11-26', to: 'Mars, Gale Crater', colour: '#ff8a5c', state: 'active', asOf: DEC, src: 'missions',
    aim: 'Find out whether Mars could once have supported life.', now: 'Climbing Mount Sharp. It landed on 6 August 2012 (UTC).',
    found: ['Gale Crater held a lake with water one could have drunk', 'Organic molecules in old mudstone', 'Methane that comes and goes'] },
  { id: 'webb', name: 'James Webb Space Telescope', agency: 'NASA, ESA and Canada’s CSA', launch: '2021-12-25', to: '1.5 million km from Earth (L2)', colour: '#ffc857', state: 'active', asOf: DEC, src: 'missions',
    aim: 'See the first galaxies in infrared light.', now: 'Doing science since July 2022.',
    found: ['Galaxies from less than 300 million years after the Big Bang', 'Carbon dioxide in the air of an exoplanet', 'A new small moon of Uranus, in 2025'] },
  { id: 'hubble', name: 'Hubble Space Telescope', agency: 'NASA and ESA', launch: '1990-04-24', to: 'Earth orbit', colour: '#5fb7ff', state: 'active', asOf: DEC, src: 'missions',
    aim: 'See clearly from above the air.', now: 'Still working, with one gyroscope pointing it. Its orbit slowly sinks.',
    found: ['Helped to fix the age of the universe at about 13.8 billion years', 'Helped to show that the universe expands faster and faster', 'Large black holes in the middle of most large galaxies'] },
  { id: 'parker', name: 'Parker Solar Probe', agency: 'NASA', launch: '2018-08-12', to: 'The Sun', colour: '#ffb347', state: 'active', asOf: DEC, src: 'missions',
    aim: 'Fly through the Sun’s corona.', now: 'It passed the Sun for the 30th time in December 2026.',
    found: ['First spacecraft in the corona, in April 2021', 'Closest ever to the Sun, 6.1 million km from its surface, on 24 December 2024', 'The fastest thing people have made, about 690,000 km/h'] },
  { id: 'chandrayaan', name: 'Chandrayaan missions', agency: 'ISRO', launch: '2008-10-22', to: 'Moon', colour: '#ff9f5a', state: 'active', asOf: DEC, src: 'isro',
    aim: 'Map the Moon, then land on it.', now: 'Chandrayaan-1 flew from 2008 to 2009. Chandrayaan-2 has been in orbit since 2019; its lander crashed. Chandrayaan-3 landed on 23 August 2023 and worked for one lunar day.',
    found: ['Chandrayaan-1 helped to find water molecules on the Moon', 'Chandrayaan-3 made India the fourth country to land softly, and the first near the south pole', 'Sulphur in the ground there'] },
  { id: 'aditya', name: 'Aditya-L1', agency: 'ISRO', launch: '2023-09-02', to: '1.5 million km from Earth (L1)', colour: '#ffc857', state: 'active', asOf: DEC, src: 'isro',
    aim: 'Watch the Sun without a break.', now: 'Watching the Sun from L1 since 6 January 2024.',
    found: ['Pictures of the whole Sun in ultraviolet', 'Measurements of flares and of the solar wind'] },
  { id: 'galileo', name: 'Galileo', agency: 'NASA', launch: '1989-10-18', to: 'Jupiter', colour: '#f0b98a', state: 'ended', asOf: DEC, src: 'missions',
    aim: 'The first to go round Jupiter.', now: 'Ended on 21 September 2003 in Jupiter’s air.',
    found: ['Strong evidence for an ocean on Europa', 'Ganymede’s magnetic field', 'A probe that fell into Jupiter’s clouds in 1995'] },
  { id: 'clipper', name: 'Europa Clipper', agency: 'NASA', launch: '2024-10-14', to: 'Europa', colour: '#f1ddc4', state: 'travelling', asOf: DEC, src: 'missions',
    aim: 'Find out whether Europa could support life.', now: 'Due at Jupiter in April 2030.', found: [] },
  { id: 'juice', name: 'Juice', agency: 'ESA', launch: '2023-04-14', to: 'Ganymede, Callisto and Europa', colour: '#d3c6b4', state: 'travelling', asOf: DEC, src: 'esa',
    aim: 'Study Jupiter’s icy moons.', now: 'Due at Jupiter in July 2031. Later it is to go round Ganymede.', found: [] },
  { id: 'messenger', name: 'MESSENGER', agency: 'NASA', launch: '2004-08-03', to: 'Mercury', colour: '#c9b8a6', state: 'ended', asOf: DEC, src: 'missions',
    aim: 'The first to go round Mercury.', now: 'Ended on 30 April 2015, when it hit the planet.',
    found: ['Water ice in craters at the poles', 'A map of the whole planet'] },
  { id: 'bepicolombo', name: 'BepiColombo', agency: 'ESA and JAXA', launch: '2018-10-20', to: 'Mercury', colour: '#c9b8a6', state: 'active', asOf: DEC, src: 'esa',
    aim: 'Study Mercury with two orbiters.', now: 'Going round Mercury since 21 November 2026. Its science work starts in 2027.', found: ['Close pictures of Mercury during six flybys'] },
  { id: 'magellan', name: 'Magellan', agency: 'NASA', launch: '1989-05-04', to: 'Venus', colour: '#f2c879', state: 'ended', asOf: DEC, src: 'missions',
    aim: 'Map Venus by radar.', now: 'Ended on 13 October 1994 in Venus’s air.',
    found: ['A radar map of 98% of the surface', 'Thousands of volcanoes'] },
  { id: 'mangalyaan', name: 'Mars Orbiter Mission', agency: 'ISRO', launch: '2013-11-05', to: 'Mars', colour: '#ff8a5c', state: 'ended', asOf: DEC, src: 'isro',
    aim: 'Show that India can reach Mars.', now: 'Contact was lost in 2022, after eight years in orbit.',
    found: ['India reached Mars orbit at the first attempt, in September 2014', 'Pictures of the whole planet at once'] },
  { id: 'dawn', name: 'Dawn', agency: 'NASA', launch: '2007-09-27', to: 'Vesta and Ceres', colour: '#cbbfae', state: 'ended', asOf: DEC, src: 'missions',
    aim: 'Visit the two largest bodies of the asteroid belt.', now: 'Ended in 2018. It still goes round Ceres.',
    found: ['First to go round two different worlds', 'The bright spots on Ceres are salt'] },
  { id: 'apollo11', name: 'Apollo 11', agency: 'NASA', launch: '1969-07-16', to: 'Moon', colour: '#dadfe8', state: 'ended', asOf: DEC, src: 'missions',
    aim: 'Land people on the Moon and bring them home.', now: 'Back on Earth on 24 July 1969.',
    found: ['Neil Armstrong and Buzz Aldrin walked on the Moon on 20 July 1969 while Michael Collins stayed in orbit', 'The first rocks brought from another world'] },
]; // prettier-ignore

export const SPACE_MILESTONES: readonly { year: number; day?: string; text: string; src: SpaceSourceId }[] = [
  { year: 1957, day: '1957-10-04', text: 'Sputnik 1, the first satellite, is launched by the Soviet Union.', src: 'missions' },
  { year: 1961, day: '1961-04-12', text: 'Yuri Gagarin is the first person in space.', src: 'missions' },
  { year: 1963, day: '1963-06-16', text: 'Valentina Tereshkova is the first woman in space.', src: 'missions' },
  { year: 1969, day: '1969-07-20', text: 'People walk on the Moon for the first time.', src: 'missions' },
  { year: 1970, day: '1970-12-15', text: 'Venera 7 sends the first data from the surface of another planet, Venus.', src: 'missions' },
  { year: 1976, day: '1976-07-20', text: 'Viking 1 lands on Mars and takes pictures.', src: 'missions' },
  { year: 1977, day: '1977-09-05', text: 'Voyager 1 leaves, sixteen days after Voyager 2.', src: 'voyager' },
  { year: 1990, day: '1990-04-24', text: 'The Hubble Space Telescope is launched.', src: 'missions' },
  { year: 1998, day: '1998-11-20', text: 'The first part of the International Space Station goes up.', src: 'missions' },
  { year: 2005, day: '2005-01-14', text: 'Huygens lands on Titan.', src: 'missions' },
  { year: 2008, day: '2008-10-22', text: 'Chandrayaan-1 is India’s first mission to the Moon.', src: 'isro' },
  { year: 2012, day: '2012-08-25', text: 'Voyager 1 enters the space between the stars.', src: 'voyager' },
  { year: 2015, day: '2015-07-14', text: 'New Horizons flies past Pluto.', src: 'missions' },
  { year: 2019, day: '2019-04-10', text: 'The first picture of a black hole’s shadow, in the galaxy M87, is published.', src: 'holes' },
  { year: 2021, day: '2021-12-25', text: 'The James Webb Space Telescope is launched.', src: 'missions' },
  { year: 2023, day: '2023-08-23', text: 'Chandrayaan-3 lands near the Moon’s south pole.', src: 'isro' },
  { year: 2026, day: '2026-04-06', text: 'The four people of Artemis II fly round the Moon, farther from Earth than anybody before.', src: 'missions' },
  { year: 2026, day: '2026-11-18', text: 'Voyager 1 is one light-day from Earth.', src: 'voyager' },
]; // prettier-ignore

// ─── facts, myths and discoveries ───────────────────────────────────────────

export interface SpaceFact {
  id: string;
  /** As a question, for cards that turn. */
  ask: string;
  text: string;
  src: SpaceSourceId;
  /** Opens this body or place. */
  open?: string;
}
export const SPACE_FACTS: readonly SpaceFact[] = [
  { id: 'shortest-year', ask: 'Which planet has the shortest year?', text: 'Mercury. It goes round the Sun in 88 Earth days.', src: 'planets', open: 'mercury' },
  { id: 'on-its-side', ask: 'Which planet turns on its side?', text: 'Uranus. Its axis leans by almost 98 degrees.', src: 'planets', open: 'uranus' },
  { id: 'best-rings', ask: 'Which planet has the brightest rings?', text: 'Saturn. Jupiter, Uranus and Neptune have rings too, but they are faint.', src: 'planets', open: 'saturn' },
  { id: 'hidden-ocean', ask: 'Which moon sprays its ocean into space?', text: 'Enceladus. Cassini flew through the jets that come from the ocean under its ice.', src: 'planets', open: 'enceladus' },
  { id: 'sunlight', ask: 'How long does sunlight take to reach Earth?', text: 'About 8 minutes and 20 seconds. We always see the Sun as it was then.', src: 'solar', open: 'sun' },
  { id: 'largest', ask: 'What is the largest planet in the solar system?', text: 'Jupiter. It is more than twice as heavy as all other planets together.', src: 'planets', open: 'jupiter' },
  { id: 'voyager-far', ask: 'How far has Voyager 1 travelled?', text: 'It was one light-day away on 18 November 2026: about 25.9 billion km from Earth.', src: 'voyager' },
  { id: 'hottest', ask: 'Which planet is the hottest?', text: 'Venus, with about 464 °C. Mercury is closer to the Sun but has almost no air to keep the heat.', src: 'planets', open: 'venus' },
  { id: 'long-day', ask: 'Where does a day last longer than a year?', text: 'On Venus one turn takes 243 Earth days, and its year only 225.', src: 'planets', open: 'venus' },
  { id: 'biggest-moon', ask: 'Which moon is larger than a planet?', text: 'Two are: Ganymede and Titan are both wider than Mercury, though much lighter.', src: 'planets', open: 'ganymede' },
  { id: 'volcano', ask: 'Where is the largest volcano we know?', text: 'On Mars. Olympus Mons is about 25 km high and 600 km wide.', src: 'planets', open: 'mars' },
  { id: 'fastest-spin', ask: 'Which planet has the shortest day?', text: 'Jupiter. It turns once in just under 10 hours.', src: 'planets', open: 'jupiter' },
  { id: 'windy', ask: 'Where do the fastest winds blow?', text: 'On Neptune, at more than 2,000 km/h.', src: 'planets', open: 'neptune' },
  { id: 'float', ask: 'Which planet is less dense than water?', text: 'Saturn. It is made mostly of hydrogen and helium.', src: 'planets', open: 'saturn' },
  { id: 'moon-away', ask: 'Is the Moon moving away from us?', text: 'Yes, by about 3.8 cm a year. Mirrors left by the Apollo crews let us measure it with lasers.', src: 'planets', open: 'moon' },
  { id: 'backwards', ask: 'Which large moon goes the wrong way round?', text: 'Triton. It was probably caught by Neptune.', src: 'planets', open: 'triton' },
  { id: 'sun-share', ask: 'How much of the solar system is the Sun?', text: 'About 99.8% of all its mass.', src: 'solar', open: 'sun' },
  { id: 'galaxy-year', ask: 'How long is a “year” of the Milky Way?', text: 'The Sun needs about 230 million years for one trip round the centre.', src: 'galaxies', open: 'mw-sun' },
  { id: 'pulsar', ask: 'How fast can a star spin?', text: 'The fastest neutron star known turns 716 times a second.', src: 'stars', open: 'neutron-stars' },
  { id: 'old-light', ask: 'What is the oldest light we can see?', text: 'The cosmic background radiation, from about 380,000 years after the Big Bang.', src: 'planck', open: 'cmb' },
  { id: 'titan-lakes', ask: 'Where else are there lakes?', text: 'On Titan. They are filled with liquid methane and ethane, not water.', src: 'planets', open: 'titan' },
  { id: 'stardust', ask: 'Where does the iron in your blood come from?', text: 'From stars. Iron is made inside heavy stars and in their explosions.', src: 'stars', open: 'supernovae' },
]; // prettier-ignore
export const SPACE_MYTHS: readonly { id: string; myth: string; truth: string; src: SpaceSourceId; open?: string }[] = [
  { id: 'dark-side', myth: 'The Moon has a side that is always dark.', truth: 'It has a far side that we never see from Earth. It gets as much sunlight as the near side.', src: 'planets', open: 'moon' },
  { id: 'seasons', myth: 'It is summer when Earth is closer to the Sun.', truth: 'Earth is closest in early January. Seasons come from the lean of its axis.', src: 'planets', open: 'earth' },
  { id: 'belt', myth: 'A spaceship has to dodge rocks in the asteroid belt.', truth: 'The rocks are so far apart that probes fly straight through.', src: 'asteroids', open: 'asteroid-belt' },
  { id: 'vacuum', myth: 'Black holes suck in everything around them.', truth: 'From far away they pull like any body of the same mass. If the Sun became one, Earth would stay on its path.', src: 'holes', open: 'black-holes' },
  { id: 'no-gravity', myth: 'There is no gravity on the space station.', truth: 'Gravity there is about 90% as strong as on the ground. Crews float because the station and everything in it falls round Earth together.', src: 'missions' },
  { id: 'yellow-sun', myth: 'The Sun is yellow.', truth: 'Seen from space it is white. Our air scatters blue light, which leaves the Sun yellowish. Our picture uses the warm colours people know.', src: 'solar', open: 'sun' },
  { id: 'meteor-hits', myth: 'Shooting stars are stars that fall.', truth: 'They are grains of dust or small rocks that burn up in the air. Most never reach the ground.', src: 'meteors', open: 'meteor' },
  { id: 'wall', myth: 'You can easily see the Great Wall of China from the Moon.', truth: 'From the Moon no building can be seen with the naked eye.', src: 'missions' },
]; // prettier-ignore

/** Mass stays, weight changes: shown wherever a weight is worked out. */
export const MASS_AND_WEIGHT =
  'Mass is how much matter there is, in kilograms. It is the same everywhere. Weight is the pull of gravity on that mass, so it changes from world to world.';
