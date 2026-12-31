/**
 * Galaxy Explorer (docs/galaxy-explorer.md): galaxies, nebulae, stars and black holes. Every fact
 * carries its source; where sources disagree the words say so.
 */
export const GALAXY_CHECKED = '2026-12-31';
export interface GalaxySource {
  name: string;
  url: string;
}
const messier = (n: number) => ({ name: `NASA, Messier ${n}`, url: `https://science.nasa.gov/mission/hubble/science/explore-the-night-sky/hubble-messier-catalog/messier-${n}/` }); // prettier-ignore
export const GALAXY_SOURCES = {
  m1: messier(1),
  m42: messier(42),
  m51: messier(51),
  m57: messier(57),
  m82: messier(82),
  m101: messier(101),
  andromeda: { name: 'NASA, Hubble’s picture of Andromeda', url: 'https://science.nasa.gov/asset/hubble/hubble-m31-phatphast-mosaic/' },
  andromedastars: { name: 'UC Berkeley, Portrait of our galaxy’s neighbour', url: 'https://astro.berkeley.edu/node/360' },
  ngc1300: { name: 'NASA, Barred spiral galaxy NGC 1300', url: 'https://science.nasa.gov/asset/hubble/barred-spiral-galaxy-ngc-1300/' },
  sombrero: { name: 'NASA, The majestic Sombrero Galaxy', url: 'https://science.nasa.gov/asset/hubble/the-majestic-sombrero-galaxy-m104/' },
  antennae: { name: 'ESA/Hubble, The Antennae Galaxies', url: 'https://esahubble.org/news/heic0812/' },
  meeting: { name: 'ESA/Hubble, Milky Way and Andromeda, 2025', url: 'https://esahubble.org/news/heic2508/' },
  meetingodds: { name: 'Physics World, Andromeda may not collide after all', url: 'https://physicsworld.com/a/andromeda-galaxy-may-not-collide-with-the-milky-way-after-all/' },
  pillars: { name: 'NASA, Pillars of Creation in 3D', url: 'https://science.nasa.gov/learning-resources/science-activation/astroviz-iconic-pillars-of-creation-star-in-nasas-new-3d-visualization/' },
  cliffs: { name: 'NASA, Webb’s Cosmic Cliffs', url: 'https://science.nasa.gov/missions/webb/nasas-webb-reveals-cosmic-cliffs-glittering-landscape-of-star-birth/' },
  horsehead: { name: 'NASA, Horsehead Nebula in infrared', url: 'https://science.nasa.gov/asset/hubble/horsehead-nebula-infrared/' },
  helix: { name: 'NASA, Caldwell 63', url: 'https://science.nasa.gov/mission/hubble/science/explore-the-night-sky/hubble-caldwell-catalog/caldwell-63/' },
  helixknots: { name: 'NASA, Knots in the Helix Nebula', url: 'https://science.nasa.gov/missions/hubble/hubble-finds-thousands-of-gaseous-fragments-surrounding-a-dying-star/' },
  butterfly: { name: 'NASA, The Butterfly Nebula', url: 'https://science.nasa.gov/asset/hubble/planetary-nebula-ngc-6302/' },
  catseye: { name: 'NASA, Cat’s Eye Nebula', url: 'https://science.nasa.gov/asset/hubble/cats-eye-nebula/' },
  catseyefar: { name: 'ESA/Hubble, Looking at the Cat’s Eye Nebula', url: 'https://esahubble.org/images/potm2602b/' },
  life: { name: 'NASA Night Sky Network, Life cycles of stars', url: 'https://nightsky.jpl.nasa.gov/docs/13lifecycleshandout.pdf' },
  lifetime: { name: 'StarDate, Lifetime of a star', url: 'https://stardate.org/astro-guide/featured-images/lifetime-star' },
  radius: { name: 'Wikipedia, Solar radius', url: 'https://en.wikipedia.org/wiki/Solar_radius' },
  largest: { name: 'Wikipedia, List of largest stars', url: 'https://en.wikipedia.org/wiki/List_of_largest_known_stars' },
  orion: { name: 'Wikipedia, Orion', url: 'https://en.wikipedia.org/wiki/Orion_(constellation)' },
  oriondeep: { name: 'NASA, Orion in depth', url: 'https://science.nasa.gov/image-article/apod-2020-september-19-orion-in-depth/' },
  dipper: { name: 'Astronomy, The Ursa Major Moving Group', url: 'https://www.astronomy.com/science/ursa-major-moving-group/' },
  dipperstars: { name: 'Wikipedia, Big Dipper', url: 'https://en.wikipedia.org/wiki/Big_Dipper' },
  cassiopeia: { name: 'Constellation Guide, Cassiopeia', url: 'https://www.constellation-guide.com/constellation-list/cassiopeia-constellation/' },
  crux: { name: 'Wikipedia, Crux', url: 'https://en.wikipedia.org/wiki/Crux' },
  bh27: { name: 'A white dwarf orbiting the nearest known black hole, preprint 2612.05617', url: 'https://arxiv.org/abs/2612.05617' },
  bhlist: { name: 'Wikipedia, List of nearest known black holes', url: 'https://en.wikipedia.org/wiki/List_of_nearest_known_black_holes' },
  cygnus: { name: 'Miller-Jones and others, Science 2021', url: 'https://arxiv.org/abs/2102.09091' },
  cygnuslater: { name: 'Mass and distance of Cygnus X-1, preprint 2501.12788', url: 'https://arxiv.org/abs/2501.12788' },
  eht: { name: 'ESO, Sizes of M87* and Sagittarius A*', url: 'https://www.eso.org/public/images/eso2208-eht-mwe/' },
  m49: { name: 'NASA, Messier 49', url: 'https://www.nasa.gov/image-detail/invisible-x-rays/' },
  m87jet: { name: 'ESA/Hubble, M87', url: 'https://esahubble.org/images/heic2411b/' },
  anatomy: { name: 'NASA, Anatomy of a black hole', url: 'https://science.nasa.gov/universe/black-holes/anatomy/' },
} satisfies Record<string, GalaxySource>; // prettier-ignore
export type GalaxySourceId = keyof typeof GALAXY_SOURCES;
export interface GalaxyFact {
  text: string;
  src: GalaxySourceId;
}
const f = (src: GalaxySourceId, text: string): GalaxyFact => ({ src, text });

export const GALAXY_MODES = ['galaxies', 'nebulae', 'stars', 'holes'] as const;
export type GalaxyMode = (typeof GALAXY_MODES)[number];
/** A star of a constellation: sky position in degrees, light-years, brightness and colour index. */
export type GalaxyStar = readonly [name: string, ra: number, dec: number, ly: number, mag: number, tint: string]; // prettier-ignore
export interface GalaxyThing {
  id: string;
  mode: GalaxyMode;
  name: string;
  kind: string;
  /** What the card shows beside the kind. */
  figures: readonly (readonly [label: string, value: string])[];
  colour: string;
  text: string;
  facts: readonly GalaxyFact[];
  /** A real picture made into a shape in space: who made it, its page and its licence. */
  photo?: {
    credit: string;
    page: string;
    licence: 'Public domain' | 'CC BY 4.0' | 'Free to use, NASA';
  };
  /** What the slider goes through, in order. */
  steps?: readonly string[];
  /** Ends of the slider. */
  ends?: readonly [string, string];
  stars?: readonly GalaxyStar[];
  /** Which stars the lines join, by their place in `stars`. */
  lines?: readonly (readonly number[])[];
  /** Black holes: mass in suns. */
  suns?: number;
}
const file = (name: string) => `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(name.replaceAll(' ', '_'))}`; // prettier-ignore
const free = (credit: string, name: string) => ({ credit, page: file(name), licence: 'Public domain' as const }); // prettier-ignore
const by = (credit: string, name: string) => ({ credit, page: file(name), licence: 'CC BY 4.0' as const }); // prettier-ignore

const onNasa = (credit: string, page: string, licence: 'CC BY 4.0' | 'Free to use, NASA' = 'Free to use, NASA') => ({ credit, page: `https://www.nasa.gov/image-detail/${page}/`, licence }); // prettier-ignore

export const GALAXY_THINGS: readonly GalaxyThing[] = [
  // ─── galaxies ─────────────────────────────────────────────────────────────
  { id: 'andromeda', mode: 'galaxies', name: 'Andromeda Galaxy', kind: 'Spiral galaxy', colour: '#bcd0ff',
    figures: [['Distance', '2.5 million light-years'], ['In', 'Andromeda']],
    text: 'The nearest large galaxy to our own.',
    facts: [
      f('andromeda', 'Hubble photographed it for more than ten years. About 600 views were joined into one picture of 2.5 billion pixels.'),
      f('andromeda', 'That picture shows about 200 million single stars, only a small part of all its stars.'),
      f('andromedastars', 'It has about a trillion stars, our Milky Way about 300 billion.'),
    ],
    photo: onNasa('NASA/JPL-Caltech, GALEX (ultraviolet light)', 'pia15416orig') },
  { id: 'whirlpool', mode: 'galaxies', name: 'Whirlpool Galaxy', kind: 'Spiral galaxy', colour: '#ff9cc4',
    figures: [['Distance', '31 million light-years'], ['In', 'Canes Venatici']],
    text: 'Two bright winding arms, and a small galaxy passing behind one of them.',
    facts: [
      f('m51', 'The small galaxy, NGC 5195, has been gliding past for hundreds of millions of years.'),
      f('m51', 'Some astronomers think its pull made the two arms so clear.'),
    ],
    photo: free('NASA, ESA, S. Beckwith (STScI) and the Hubble Heritage Team', 'Messier51 sRGB.jpg') },
  { id: 'pinwheel', mode: 'galaxies', name: 'Pinwheel Galaxy', kind: 'Spiral galaxy', colour: '#a9c6ff',
    figures: [['Distance', '25 million light-years'], ['Across', '170,000 light-years']],
    text: 'A giant disc that turns its face to us.',
    facts: [
      f('m101', 'It is nearly twice as wide as our Milky Way.'),
      f('m101', 'It is thought to have at least one trillion stars.'),
    ],
    photo: onNasa('NASA, ESA, CXC, JPL, Caltech and STScI', 'spitzer-hubble-chandra-composite-of-m101') },
  { id: 'ngc1300', mode: 'galaxies', name: 'NGC 1300', kind: 'Barred spiral', colour: '#ffd9a0',
    figures: [['Distance', '60 to 70 million light-years'], ['Across', 'about 110,000 light-years']],
    text: 'Its arms do not start in the middle but at the ends of a straight bar of stars.',
    facts: [
      f('ngc1300', 'In its centre is a second small spiral, about 3,300 light-years long.'),
      f('ngc1300', 'NASA calls it a prototype of the barred spirals. Our Milky Way has a bar too.'),
    ],
    photo: free('NASA, ESA and the Hubble Heritage Team (STScI/AURA)', 'Hubble2005-01-barred-spiral-galaxy-NGC1300.jpg') },
  { id: 'sombrero', mode: 'galaxies', name: 'Sombrero Galaxy', kind: 'Seen from the edge', colour: '#ffe2b0',
    figures: [['Distance', 'about 28 million light-years'], ['Across', '50,000 light-years']],
    text: 'A bright ball of stars with a dark ring of dust, like a wide hat.',
    facts: [
      f('sombrero', 'We look at it from only six degrees above its disc.'),
      f('sombrero', 'Nearly 2,000 ball-shaped star clusters surround it, about ten times as many as our Milky Way has.'),
    ],
    photo: free('NASA, ESA and the Hubble Heritage Team (STScI/AURA)', 'M104 ngc4594 sombrero galaxy hi-res.jpg') },
  { id: 'cigar', mode: 'galaxies', name: 'Cigar Galaxy', kind: 'Starburst galaxy', colour: '#ff8a5c',
    figures: [['Distance', '12 million light-years'], ['In', 'Ursa Major']],
    text: 'So many stars are born in it that hot gas streams out above and below.',
    facts: [
      f('m82', 'Around its centre stars are born ten times faster than in our whole Milky Way.'),
      f('m82', 'It probably came close to its neighbour M81, which sent gas into its middle.'),
    ],
    photo: free('NASA, ESA and the Hubble Heritage Team (STScI/AURA)', 'M82 HST ACS 2006-14-a-large web.jpg') },
  { id: 'm49', mode: 'galaxies', name: 'Messier 49', kind: 'Elliptical galaxy', colour: '#ffd3a0',
    figures: [['Distance', '56 million light-years'], ['Across', '157,000 light-years']],
    text: 'A huge ball of 200 billion stars without arms. Most are older and redder than the Sun.',
    facts: [
      f('m49', 'Its last great wave of new stars came about six billion years ago, before our Sun was born.'),
      f('m49', 'About 6,000 ball-shaped star clusters go round it. Our Milky Way has about 150.'),
    ],
    photo: onNasa('ESA/Hubble and NASA', 'invisible-x-rays', 'CC BY 4.0') },
  { id: 'antennae', mode: 'galaxies', name: 'Antennae Galaxies', kind: 'Two that collide', colour: '#ffb0cc',
    figures: [['Distance', 'about 45 million light-years'], ['Are', 'NGC 4038 and 4039']],
    text: 'Two galaxies in the middle of a collision that began a few hundred million years ago.',
    facts: [
      f('antennae', 'They are among the nearest galaxies that are merging right now.'),
      f('antennae', 'Older measurements put them at 65 million light-years. Hubble found them to be nearer.'),
    ],
    photo: onNasa('ESA/Hubble and NASA', 'nasa-hubble-sees-sparring-antennae-galaxies', 'CC BY 4.0') },
  { id: 'meeting', mode: 'galaxies', name: 'When galaxies meet', kind: 'Worked-out model', colour: '#8fd3ff',
    figures: [['Shows', 'Milky Way and Andromeda'], ['Chance', 'about 1 in 2']],
    text: 'What it could look like if our galaxy and Andromeda met.',
    facts: [
      f('meeting', 'It was long thought to be certain. In 2025 astronomers found about a 50 percent chance within the next 10 billion years.'),
      f('meetingodds', 'Two smaller galaxies decide a lot: M33 makes a merger more likely, the Large Magellanic Cloud less likely.'),
    ],
    steps: ['Two spirals come closer.', 'They pass through each other and pull out long tails of stars.', 'They fall back and settle into one large galaxy.'],
    ends: ['Apart', 'One galaxy'] },
  // ─── nebulae ──────────────────────────────────────────────────────────────
  { id: 'orion', mode: 'nebulae', name: 'Orion Nebula', kind: 'Stars are born here', colour: '#ff9cc4',
    figures: [['Distance', 'about 1,500 light-years'], ['In', 'Orion']],
    text: 'A glowing hollow in a huge cloud of gas, full of newborn stars.',
    facts: [
      f('m42', 'On a dark night you can see it without a telescope, as a small misty spot below Orion’s belt.'),
      f('m42', 'Hubble’s picture shows thousands of stars, some of them still wrapped in the discs from which planets may form.'),
    ],
    photo: onNasa('NASA, Nancy Grace Roman Space Telescope, 2026', 'orion-nebula-2') },
  { id: 'pillars', mode: 'nebulae', name: 'Pillars of Creation', kind: 'Stars are born here', colour: '#d9b27a',
    figures: [['Distance', '5,700 to 6,500 light-years'], ['Tallest', '3 to 5 light-years']],
    text: 'Columns of cold gas and dust in the Eagle Nebula, with young stars inside.',
    facts: [
      f('pillars', 'Light and wind from hot young stars above them slowly wear the pillars away.'),
      f('pillars', 'NASA has measured that they are not side by side: some stand nearer to us than others.'),
    ],
    photo: onNasa('NASA, ESA, CSA and STScI, Webb', 'stsci-01gfnn3pwjmy4rqxkz585bc4qh') },
  { id: 'cliffs', mode: 'nebulae', name: 'Cosmic Cliffs', kind: 'Stars are born here', colour: '#ffb26b',
    figures: [['Distance', 'about 7,600 light-years'], ['In', 'Carina']],
    text: 'The edge of a giant hollow in the cloud NGC 3324. It looks like mountains under a starry sky.',
    facts: [
      f('cliffs', 'The tallest “peaks” are about 7 light-years high.'),
      f('cliffs', 'Very hot young stars above the picture carved the hollow with their light and wind.'),
    ],
    photo: free('NASA, ESA, CSA and STScI', 'NASA’s Webb Reveals Cosmic Cliffs, Glittering Landscape of Star Birth.jpg') },
  { id: 'horsehead', mode: 'nebulae', name: 'Horsehead Nebula', kind: 'Dark cloud', colour: '#e8b7a0',
    figures: [['Distance', 'about 1,500 light-years'], ['In', 'Orion']],
    text: 'A thick cloud of dust in the shape of a horse’s head, seen here in infrared light.',
    facts: [
      f('horsehead', 'In visible light it is black. Infrared light passes through the dust and shows what is inside.'),
      f('horsehead', 'It will be gone in about 5 to 10 million years.'),
    ],
    photo: by('NASA, ESA and the Hubble Heritage Team', 'Hubble Sees a Horsehead of a Different Color.jpg') },
  { id: 'ring', mode: 'nebulae', name: 'Ring Nebula', kind: 'A star has died', colour: '#7fe3d0',
    figures: [['Distance', 'about 2,000 light-years'], ['Across', 'about 1 light-year']],
    text: 'Gas that a dying star like the Sun blew away. We look into it from one end.',
    facts: [
      f('m57', 'It is not a flat ring. A thick doughnut of gas lies around a longer, rugby ball-shaped cloud.'),
      f('m57', 'The tiny dot in the middle is what is left of the star, a white dwarf.'),
    ],
    photo: onNasa('ESA/Webb, NASA, CSA, M. Barlow, N. Cox, R. Wesson', 'webb-captures-detailed-beauty-of-ring-nebula-nircam-image', 'CC BY 4.0') },
  { id: 'helix', mode: 'nebulae', name: 'Helix Nebula', kind: 'A star has died', colour: '#ff9a6b',
    figures: [['Distance', 'about 650 light-years'], ['Across', 'nearly 3 light-years']],
    text: 'One of the nearest dying stars. It looks like a huge eye.',
    facts: [
      f('helix', 'What looks like a ring is more like a tube of gas that points almost straight at us.'),
      f('helixknots', 'Thousands of knots like comets stand along its inner edge. Each head is at least twice as wide as our solar system.'),
    ],
    photo: free('NASA, ESA, C. R. O’Dell (Vanderbilt University), M. Meixner and P. McCullough', 'NGC7293 (2004).jpg') },
  { id: 'butterfly', mode: 'nebulae', name: 'Butterfly Nebula', kind: 'A star has died', colour: '#ffc6a5',
    figures: [['Distance', 'about 3,800 light-years'], ['Wings', '2 to 3 light-years']],
    text: 'Two wings of hot gas that fly away from a dying star.',
    facts: [
      f('butterfly', 'The gas is hotter than 20,000 °C and races away at more than 950,000 kilometres an hour.'),
      f('butterfly', 'A dark ring of dust around the star squeezes the gas into two wings.'),
    ],
    photo: free('NASA, ESA and the Hubble SM4 ERO Team', 'NGC 6302 Hubble 2009.full.jpg') },
  { id: 'cats-eye', mode: 'nebulae', name: 'Cat’s Eye Nebula', kind: 'A star has died', colour: '#9be8a8',
    figures: [['Distance', '3,000 to 4,400 light-years'], ['In', 'Draco']],
    text: 'Eleven or more shells of gas around one dying star.',
    facts: [
      f('catseye', 'The star threw off a shell about every 1,500 years.'),
      f('catseyefar', 'Older pages say 3,000 light-years. A newer measurement with the Gaia telescope gives about 4,400.'),
    ],
    photo: free('NASA, ESA, HEIC and the Hubble Heritage Team (STScI/AURA)', 'Catseye-big.jpg') },
  { id: 'crab', mode: 'nebulae', name: 'Crab Nebula', kind: 'A star has exploded', colour: '#ffa36b',
    figures: [['Distance', 'about 6,500 light-years'], ['Seen in', 'the year 1054']],
    text: 'The remains of an exploded star that people saw in the sky almost a thousand years ago.',
    facts: [
      f('m1', 'Astronomers in China wrote it down on 4 July 1054. It could be seen in daylight for weeks.'),
      f('m1', 'In its middle a neutron star turns 30 times every second.'),
    ],
    photo: free('NASA, ESA, J. Hester and A. Loll (Arizona State University)', 'Crab Nebula.jpg') },
  // ─── stars ────────────────────────────────────────────────────────────────
  { id: 'sun-life', mode: 'stars', name: 'Life of a star like the Sun', kind: 'Drawn model', colour: '#ffc857',
    figures: [['Lives', 'about 10 billion years'], ['Ends as', 'a white dwarf']],
    text: 'From a cloud of gas to a small, slowly cooling star.',
    facts: [
      f('life', 'The Sun makes its light by turning hydrogen into helium. It lives about 10 billion years.'),
      f('lifetime', 'In about five billion years it will swell into a red giant, and later throw off its outer layers.'),
    ],
    steps: ['A cold cloud of gas falls together.', 'The star shines steadily for billions of years.', 'It runs short of hydrogen and swells into a red giant.', 'It blows its outer layers away, a glowing nebula.', 'A white dwarf is left. It cools for ever.'],
    ends: ['Birth', 'End'] },
  { id: 'giant-life', mode: 'stars', name: 'Life of a giant star', kind: 'Drawn model', colour: '#8fb4ff',
    figures: [['Starts with', 'over 8 to 10 suns'], ['Ends as', 'neutron star or black hole']],
    text: 'Big stars live fast and end in an explosion.',
    facts: [
      f('life', 'A star with more than about 8 to 10 times the mass of the Sun ends as a supernova.'),
      f('life', 'Its core becomes a neutron star or, in the heaviest stars, a black hole.'),
    ],
    steps: ['A large cloud falls together.', 'A hot blue star shines very brightly.', 'It swells into a red supergiant.', 'Its core falls in and the star explodes: a supernova.', 'A tiny, fast turning neutron star is left.'],
    ends: ['Birth', 'End'] },
  { id: 'sizes', mode: 'stars', name: 'How big stars are', kind: 'All at one scale', colour: '#ff9a5c',
    figures: [['Smallest here', '0.15 of the Sun'], ['Largest here', 'about 760 suns wide']],
    text: 'Eight stars beside each other, from a red dwarf to Betelgeuse.',
    facts: [
      f('largest', 'Betelgeuse is about 764 times as wide as the Sun. It has no sharp edge, so measurements differ a lot.'),
      f('radius', 'Proxima Centauri, the star nearest to the Sun, has only 0.15 of the Sun’s width.'),
    ],
    steps: ['Proxima Centauri: 0.15 suns wide', 'The Sun', 'Sirius: 1.7 suns wide', 'Arcturus: 25 suns wide', 'Aldebaran: 45 suns wide', 'Rigel: about 79 suns wide', 'Antares: about 680 suns wide', 'Betelgeuse: about 764 suns wide'],
    ends: ['Small', 'Giant'] },
  { id: 'orion-stars', mode: 'stars', name: 'Orion from the side', kind: 'Real distances', colour: '#8fd3ff',
    figures: [['Nearest', 'Bellatrix, 243 light-years'], ['Farthest', 'Alnilam, about 1,340']],
    text: 'From Earth it looks like a hunter. Fly round it and the figure falls apart.',
    facts: [
      f('oriondeep', 'The stars of a constellation only look close together. Some are far behind the others.'),
      f('orion', 'Bellatrix is 243 light-years away, Rigel about 860. For the far stars sources differ by hundreds of light-years.'),
    ],
    steps: ['As we see it from Earth', 'On the way round', 'From the side: every star at its real distance'],
    ends: ['From Earth', 'From the side'],
    stars: [['Betelgeuse', 88.79, 7.41, 548, 0.45, '#ff9a5c'], ['Rigel', 78.63, -8.2, 863, 0.18, '#a9c6ff'], ['Bellatrix', 81.28, 6.35, 243, 1.64, '#a9c6ff'], ['Mintaka', 83, -0.3, 1200, 2.25, '#a9c6ff'], ['Alnilam', 84.05, -1.2, 1344, 1.69, '#a9c6ff'], ['Alnitak', 85.19, -1.94, 1260, 1.74, '#a9c6ff'], ['Saiph', 86.94, -9.67, 650, 2.07, '#a9c6ff']],
    lines: [[0, 2, 3, 4, 5, 0], [3, 1, 6, 5]] },
  { id: 'dipper', mode: 'stars', name: 'The Big Dipper', kind: 'Real distances', colour: '#cfe0ff',
    figures: [['Nearest', 'Mizar, 78 light-years'], ['Farthest', 'Dubhe, 123 light-years']],
    text: 'Seven stars, also called Saptarishi or the Plough. Five of them really belong together.',
    facts: [
      f('dipper', 'Five of the seven were born together and still travel the same way, about 80 light-years from us.'),
      f('dipperstars', 'The two at the ends, Dubhe and Alkaid, only happen to stand in the same direction and are farther away.'),
    ],
    steps: ['As we see it from Earth', 'On the way round', 'From the side: every star at its real distance'],
    ends: ['From Earth', 'From the side'],
    stars: [['Dubhe', 165.93, 61.75, 123, 1.81, '#ffd9a0'], ['Merak', 165.46, 56.38, 80, 2.34, '#e6eeff'], ['Phecda', 178.46, 53.69, 83, 2.41, '#e6eeff'], ['Megrez', 183.86, 57.03, 80.5, 3.32, '#e6eeff'], ['Alioth', 193.51, 55.96, 83, 1.76, '#e6eeff'], ['Mizar', 200.98, 54.93, 78, 2.23, '#e6eeff'], ['Alkaid', 206.89, 49.31, 104, 1.85, '#b9cdff']],
    lines: [[0, 1, 2, 3, 0], [3, 4, 5, 6]] },
  { id: 'cassiopeia', mode: 'stars', name: 'Cassiopeia', kind: 'Real distances', colour: '#d7c4ff',
    figures: [['Nearest', 'Caph, 55 light-years'], ['Farthest', 'Gamma, about 550']],
    text: 'Five stars like a big W in the northern sky.',
    facts: [
      f('cassiopeia', 'The nearest star of the W, Caph, is ten times closer than the farthest, Gamma Cassiopeiae.'),
      f('cassiopeia', 'Schedar is an orange giant, 228 light-years away.'),
    ],
    steps: ['As we see it from Earth', 'On the way round', 'From the side: every star at its real distance'],
    ends: ['From Earth', 'From the side'],
    stars: [['Segin', 28.6, 63.67, 410, 3.35, '#b9cdff'], ['Ruchbah', 21.45, 60.24, 99, 2.66, '#f0f4ff'], ['Gamma', 14.18, 60.72, 550, 2.15, '#b9cdff'], ['Schedar', 10.13, 56.54, 228, 2.24, '#ffc48a'], ['Caph', 2.29, 59.15, 55, 2.28, '#fff6e0']],
    lines: [[0, 1, 2, 3, 4]] },
  { id: 'cross', mode: 'stars', name: 'The Southern Cross', kind: 'Real distances', colour: '#ffd0a8',
    figures: [['Nearest', 'Gacrux, 89 light-years'], ['Farthest', 'Imai, about 345']],
    text: 'The smallest constellation, and a guide to the south for sailors.',
    facts: [
      f('crux', 'Gacrux at the top is a red giant, 89 light-years away. The other three of the cross are about three to four times as far.'),
      f('crux', 'For Mimosa sources give 280 to 350 light-years.'),
    ],
    steps: ['As we see it from Earth', 'On the way round', 'From the side: every star at its real distance'],
    ends: ['From Earth', 'From the side'],
    stars: [['Acrux', 186.65, -63.1, 321, 0.77, '#a9c6ff'], ['Mimosa', 191.93, -59.69, 280, 1.25, '#a9c6ff'], ['Gacrux', 187.79, -57.11, 88.6, 1.59, '#ff9a5c'], ['Imai', 183.79, -58.75, 345, 2.79, '#a9c6ff'], ['Ginan', 185.34, -60.4, 230, 3.59, '#ffc48a']],
    lines: [[0, 2], [1, 3]] },
  // ─── black holes ──────────────────────────────────────────────────────────
  { id: 'bh27', mode: 'holes', name: 'Gaia BH27', kind: 'Nearest known', colour: '#9bb8ff', suns: 8.9,
    figures: [['Distance', 'about 420 light-years'], ['Mass', 'about 8.9 suns']],
    text: 'The nearest black hole we know of. Nothing falls into it, so it is completely dark and only bends the light of the stars behind it.',
    facts: [
      f('bh27', 'It was announced in December 2026. A white dwarf goes round it once in 16.3 years.'),
      f('bhlist', 'Before that Gaia BH1, at about 1,600 light-years, was the nearest one known.'),
    ],
    ends: ['Far', 'Near'] },
  { id: 'cygnus', mode: 'holes', name: 'Cygnus X-1', kind: 'Eats a star', colour: '#8fb4ff', suns: 21,
    figures: [['Distance', 'about 7,200 light-years'], ['Mass', '14 to 21 suns']],
    text: 'It pulls gas from a giant blue star beside it. The gas gets so hot that it shines in X-rays.',
    facts: [
      f('cygnus', 'In 2021 it was measured to be farther and heavier than thought: about 21 suns.'),
      f('cygnuslater', 'Later work with the same data finds a lower mass, so scientists still disagree.'),
    ],
    ends: ['Far', 'Near'] },
  { id: 'sgra', mode: 'holes', name: 'Sagittarius A*', kind: 'In our galaxy’s middle', colour: '#ffb26b', suns: 4.15e6,
    figures: [['Distance', 'about 27,000 light-years'], ['Mass', 'about 4 million suns']],
    text: 'The black hole in the centre of our own Milky Way.',
    facts: [
      f('eht', 'Radio telescopes all over the Earth worked as one to take its picture, shown in 2022.'),
      f('anatomy', 'The bright side of the disc comes towards us. Its speed makes its light stronger.'),
    ],
    ends: ['Far', 'Near'] },
  { id: 'm87star', mode: 'holes', name: 'M87*', kind: 'A giant', colour: '#ff9a4a', suns: 6.5e9,
    figures: [['Distance', '55 million light-years'], ['Mass', 'about 6.5 billion suns']],
    text: 'The first black hole of which there is a picture, shown in 2019.',
    facts: [
      f('eht', 'It is more than a thousand times heavier than the one in our galaxy, but so far away that both look the same size.'),
      f('m87jet', 'It drives a jet of hot gas about 3,000 light-years long.'),
    ],
    ends: ['Far', 'Near'] },
]; // prettier-ignore
export const galaxyThing = (id: string) => GALAXY_THINGS.find((t) => t.id === id);

/** Widths of the stars in `sizes`, in suns (sources: `radius`, `largest`). */
export const GALAXY_SIZES: readonly (readonly [name: string, wide: number, tint: string])[] = [
  ['Proxima Centauri', 0.154, '#ff6a3c'], ['Sun', 1, '#ffd98a'], ['Sirius', 1.7, '#cfe0ff'], ['Arcturus', 25.4, '#ffb066'],
  ['Aldebaran', 45.1, '#ff9a55'], ['Rigel', 79, '#a9c6ff'], ['Antares', 680, '#ff6b45'], ['Betelgeuse', 764, '#ff7a4a'],
]; // prettier-ignore

/** Kilometres from the centre to the edge of no return of a black hole that does not turn. */
export const holeRadius = (suns: number) => 2.953 * suns;
