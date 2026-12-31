/**
 * Ocean Explorer (docs/ocean-explorer.md): the zones of the sea, places on its floor and animals
 * from the surface to the deepest point. Every fact carries its source; where sources disagree the
 * words say so.
 */
export const OCEAN_CHECKED = '2026-12-31';
export interface OceanSource {
  name: string;
  url: string;
}
export const OCEAN_SOURCES = {
  layers: { name: 'NOAA JetStream, Layers of the ocean', url: 'https://www.noaa.gov/jetstream/ocean/layers-of-ocean' },
  depth: { name: 'NOAA, How deep is the ocean?', url: 'https://oceanservice.noaa.gov/facts/oceandepth.html' },
  everest: { name: 'NOAA NCEI, Challenger Deep', url: 'https://www.ncei.noaa.gov/node/239' },
  explored: { name: 'NOAA Ocean Exploration, How much has been explored?', url: 'https://oceanexplorer.noaa.gov/ocean-fact/explored/' },
  ridge: { name: 'NOAA Ocean Exploration, The mid-ocean ridge', url: 'https://oceanexplorer.noaa.gov/ocean-fact/mid-ocean-ridge/' },
  oxygen: { name: 'NOAA Ocean Exploration, Why we explore', url: 'https://oceanexplorer.noaa.gov/explainers/intro/' },
  glow: { name: 'MBARI, Animals that make light', url: 'https://www.mbari.org/news/new-study-shows-that-three-quarters-of-deep-sea-animals-make-their-own-light/' },
  corals: { name: 'NOAA Fisheries, Corals', url: 'https://www.fisheries.noaa.gov/corals' },
  bluewhale: { name: 'NOAA Fisheries, Blue whale', url: 'https://www.fisheries.noaa.gov/species/blue-whale' },
  bluedive: { name: 'NOAA Repository, Blue whale foraging study', url: 'https://repository.library.noaa.gov/view/noaa/24721' },
  leatherback: { name: 'NOAA Fisheries, Where leatherbacks roam', url: 'https://www.fisheries.noaa.gov/feature-story/where-leatherbacks-roam' },
  squid: { name: 'NOAA Research, Giant squid on camera', url: 'https://research.noaa.gov/?p=22838' },
  squidsize: { name: 'Smithsonian Ocean, Giant squid', url: 'https://ocean.si.edu/node/109790' },
  vampire: { name: 'MBARI, Vampire squid', url: 'https://www.mbari.org/animal/vampire-squid/' },
  vampirefood: { name: 'MBARI, What vampire squids eat', url: 'https://www.mbari.org/news/mbari-researchers-discover-what-vampire-squids-eat-its-not-what-you-think/' },
  whales: { name: 'Natural History Museum, Deep-diving whales', url: 'https://www.nhm.ac.uk/discover/secrets-of-deep-diving-whales.html' },
  beaked: { name: 'Guinness World Records, Deepest dive by a mammal', url: 'https://www.guinnessworldrecords.com/world-records/70515-deepest-dive-by-a-mammal' },
  angler: { name: 'Woods Hole Oceanographic Institution, Anglerfish', url: 'https://www.whoi.edu/anglerfish/' },
  anglerlight: { name: 'Smithsonian Ocean, Anglerfish light', url: 'https://ocean.si.edu/node/111009' },
  vents: { name: 'Woods Hole Oceanographic Institution, Hydrothermal vents', url: 'https://www.whoi.edu/feature/history-hydrothermal-vents/discovery/1977.html' },
  ventlife: { name: 'NOAA Ocean Exploration, Galápagos Rift', url: 'https://oceanexplorer.noaa.gov/explorations/02galapagos/background/history/history.html' },
  dumbo: { name: 'Guinness World Records, Deepest octopus', url: 'https://www.guinnessworldrecords.com/world-records/83167-deepest-octopus' },
  snailfish: { name: 'University of Western Australia, Deepest fish', url: 'https://uwa.edu.au/news/Article/2023/April/Scientists-break-new-record-after-finding-worlds-deepest-fish' },
  amphipod: { name: 'PeerJ, An aluminum shield (Hirondellea gigas)', url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC6449124' },
  fivedeeps: { name: 'British Geological Survey, Deepest points of the oceans', url: 'https://www.bgs.ac.uk/?p=72154' },
  maunakea: { name: 'Guinness World Records, Tallest mountain', url: 'https://www.guinnessworldrecords.com/world-records/tallest-mountain' },
  titanic: { name: 'NOAA, RMS Titanic', url: 'https://www.noaa.gov/media/72288' },
  reef: { name: 'Guinness World Records, Longest reef', url: 'https://www.guinnessworldrecords.com/world-records/66687-longest-reef' },
  canyon: { name: 'MBARI, Monterey Canyon', url: 'https://www.mbari.org/canyon-up-close-new-animation-drains-monterey-bay-to-uncover-the-beauty-of-its-geology/' },
  maldives: { name: 'Wikipedia, Geography of the Maldives', url: 'https://en.wikipedia.org/wiki/Geography_of_the_Maldives' },
  tiles: { name: 'Terrain Tiles, Registry of Open Data on AWS', url: 'https://registry.opendata.aws/terrain-tiles/' },
  etopo: { name: 'NOAA ETOPO1 Global Relief Model', url: 'https://www.ncei.noaa.gov/products/etopo-global-relief-model' },
} as const satisfies Record<string, OceanSource>; // prettier-ignore
export type OceanSourceId = keyof typeof OCEAN_SOURCES;
export interface OceanFact {
  text: string;
  src: OceanSourceId;
}

/** The bands of the open sea, by NOAA's limits. */
export interface OceanZone {
  id: string;
  name: string;
  science: string;
  from: number;
  to: number;
  colour: string;
  text: string;
}
export const OCEAN_DEEPEST = 10_935;
export const OCEAN_ZONES: readonly OceanZone[] = [
  { id: 'sunlight', name: 'Sunlight zone', science: 'Epipelagic', from: 0, to: 200, colour: '#38c6e8', text: 'Light enough for plants and algae to grow.' },
  { id: 'twilight', name: 'Twilight zone', science: 'Mesopelagic', from: 200, to: 1000, colour: '#2b7fd0', text: 'Only a faint light is left.' },
  { id: 'midnight', name: 'Midnight zone', science: 'Bathypelagic', from: 1000, to: 4000, colour: '#5a63e0', text: 'No sunlight at all. The only light is made by animals.' },
  { id: 'abyss', name: 'The abyss', science: 'Abyssopelagic', from: 4000, to: 6000, colour: '#8b5cf0', text: 'Pitch black, down to the wide plains of the sea floor.' },
  { id: 'trenches', name: 'The trenches', science: 'Hadal', from: 6000, to: OCEAN_DEEPEST, colour: '#e0559c', text: 'Found only in the deepest cuts of the sea floor.' },
]; // prettier-ignore
export const oceanZone = (depth: number): OceanZone =>
  OCEAN_ZONES.find((z) => depth < z.to) ?? OCEAN_ZONES[OCEAN_ZONES.length - 1]!;
/**
 * The pressure at a depth, in times the air at the surface: one more for about every ten metres.
 * Worked out from the weight of sea water (1,025 to 1,050 kg a cubic metre), not measured.
 */
export const oceanPressure = (depth: number) =>
  1 + (depth * (1025 + (25 * depth) / OCEAN_DEEPEST) * 9.81) / 101_325;

/** A place on the sea floor that opens close up. Its relief is `/learn/ocean/<id>.bin`. */
export interface OceanPlace {
  id: string;
  name: string;
  ocean: string;
  kind: string;
  colour: string;
  /** Middle of the piece and its height in degrees, as in scripts/learning/ocean-places.json. */
  at: [lat: number, lon: number];
  tall: number;
  /** A point worth finding in it. */
  mark?: { name: string; at: [lat: number, lon: number] };
  /** The figure people look for: measured by the source, not read from the relief. */
  figure: [label: string, value: string];
  text: string;
  facts: OceanFact[];
}
export const OCEAN_PLACES: readonly OceanPlace[] = [
  {
    id: 'mariana', name: 'Mariana Trench', ocean: 'Pacific Ocean', kind: 'Trench', colour: '#ff6fae', at: [12.6, 143.4], tall: 5.5,
    mark: { name: 'Challenger Deep', at: [11.35, 142.2] }, figure: ['Deepest point', '10,935 m'],
    text: 'The deepest cut in the Earth. One plate of the sea floor dives under another here.',
    facts: [
      { text: 'Challenger Deep, at its southern end, is the deepest known point of the ocean: about 10,935 metres.', src: 'depth' },
      { text: 'Mount Everest would fit in it, with more than a mile (1.6 kilometres) of water over its top.', src: 'everest' },
    ],
  },
  {
    id: 'hawaii', name: 'Hawaiian Islands', ocean: 'Pacific Ocean', kind: 'Volcanoes', colour: '#ffb347', at: [20.4, -156.9], tall: 6,
    mark: { name: 'Mauna Kea', at: [19.82, -155.47] }, figure: ['Mauna Kea, base to top', 'about 10,205 m'],
    text: 'The islands are the tops of volcanoes that stand on the deep sea floor.',
    facts: [
      { text: 'From its base under water to its top, Mauna Kea rises about 10,205 metres. Only 4,205 of them are above the sea. Where exactly the base lies is a matter of definition.', src: 'maunakea' },
    ],
  },
  {
    id: 'ridge', name: 'Mid-Atlantic Ridge', ocean: 'Atlantic Ocean', kind: 'Mountain range', colour: '#7bcfff', at: [26, -44.8], tall: 6,
    figure: ['Whole ridge, all oceans', 'about 65,000 km'],
    text: 'Here the sea floor pulls apart, and new rock fills the gap.',
    facts: [
      { text: 'The mid-ocean ridge winds round the globe for about 65,000 kilometres: the longest mountain range on Earth.', src: 'ridge' },
      { text: 'More than 90% of it lies in the deep ocean, where nobody sees it.', src: 'ridge' },
    ],
  },
  {
    id: 'puerto-rico', name: 'Puerto Rico Trench', ocean: 'Atlantic Ocean', kind: 'Trench', colour: '#ff9f6b', at: [19.2, -66.4], tall: 4,
    mark: { name: 'Brownson Deep', at: [19.71, -67.31] }, figure: ['Deepest point', '8,378 m'],
    text: 'The deepest place of the Atlantic, just north of a holiday island.',
    facts: [{ text: 'Brownson Deep in this trench is the deepest point of the Atlantic: 8,378 metres in the survey of the Five Deeps Expedition. An earlier study gave 8,408.', src: 'fivedeeps' }],
  },
  {
    id: 'java', name: 'Java Trench', ocean: 'Indian Ocean', kind: 'Trench', colour: '#ffd166', at: [-10, 113.2], tall: 6.5,
    mark: { name: 'Deepest point', at: [-11.13, 114.94] }, figure: ['Deepest point', '7,187 m'],
    text: 'The deepest place of the Indian Ocean, along the south of Indonesia.',
    facts: [
      { text: 'The deepest point of the Indian Ocean is here: 7,187 metres. It lay 387 kilometres away from where older maps had put it.', src: 'fivedeeps' },
      { text: 'A dumbo octopus was filmed in this trench 6,957 metres down, deeper than any octopus before.', src: 'dumbo' },
    ],
  },
  {
    id: 'sandwich', name: 'South Sandwich Trench', ocean: 'Southern Ocean', kind: 'Trench', colour: '#b9a4ff', at: [-58.2, -26], tall: 6,
    mark: { name: 'Factorian Deep', at: [-60.48, -25.54] }, figure: ['Factorian Deep', '7,432 m'],
    text: 'A trench in icy water, beside a chain of volcanic islands.',
    facts: [{ text: 'Its southern end, Factorian Deep, is the deepest point of the Southern Ocean: 7,432 metres. The northern part of the trench is deeper still, but counts as Atlantic.', src: 'fivedeeps' }],
  },
  {
    id: 'molloy', name: 'Molloy Hole', ocean: 'Arctic Ocean', kind: 'Basin', colour: '#9fe8ff', at: [79.2, 3.5], tall: 2.6,
    mark: { name: 'Molloy Hole', at: [79.18, 2.8] }, figure: ['Deepest point', '5,551 m'],
    text: 'The deepest place of the Arctic, between Greenland and Svalbard.',
    facts: [{ text: 'The Five Deeps Expedition measured 5,551 metres here, the deepest point of the Arctic Ocean.', src: 'fivedeeps' }],
  },
  {
    id: 'titanic', name: 'The Titanic’s resting place', ocean: 'Atlantic Ocean', kind: 'Continental slope', colour: '#c8d4e6', at: [42.6, -50.2], tall: 6,
    mark: { name: 'Wreck of the Titanic', at: [41.73, -49.95] }, figure: ['Depth', '3,800 m'],
    text: 'South of the shallow Grand Banks the floor drops into the deep. A grave since 1912.',
    facts: [{ text: 'The wreck lies about 3,800 metres down. An American and French team found it on 1 September 1985.', src: 'titanic' }],
  },
  {
    id: 'reef', name: 'Great Barrier Reef', ocean: 'Pacific Ocean', kind: 'Coral reef', colour: '#5fe0b8', at: [-16.6, 146.6], tall: 4.2,
    figure: ['Length', 'about 2,300 km'],
    text: 'Thousands of reefs on a shallow shelf, and right behind them the drop into the Coral Sea.',
    facts: [
      { text: 'It is about 2,300 kilometres long and made of some 3,000 separate reefs.', src: 'reef' },
      { text: 'Coral reefs cover less than 1% of the ocean floor, yet about a quarter of all marine life depends on them.', src: 'corals' },
    ],
  },
  {
    id: 'galapagos', name: 'Galápagos Rift', ocean: 'Pacific Ocean', kind: 'Hot springs', colour: '#ff8a5c', at: [0.3, -88.6], tall: 6.5,
    mark: { name: 'First hot springs found', at: [0.8, -86.2] }, figure: ['Found in', '1977'],
    text: 'In 1977 divers found life here that needs no sunlight.',
    facts: [
      { text: 'In February 1977 the submersible Alvin found hot springs on the floor of the rift, with animals round them that live on chemicals from the Earth instead of sunlight.', src: 'vents' },
    ],
  },
  {
    id: 'monterey', name: 'Monterey Canyon', ocean: 'Pacific Ocean', kind: 'Canyon', colour: '#86e36b', at: [36.6, -122.4], tall: 1.7,
    mark: { name: 'Head of the canyon', at: [36.8, -121.81] }, figure: ['Main channel', 'over 470 km'],
    text: 'A canyon as mighty as the Grand Canyon, and it begins at the beach.',
    facts: [
      { text: 'Drawn at the same scale, it is about as big as the Grand Canyon. Its walls are up to 1,700 metres high.', src: 'canyon' },
      { text: 'No river cut it. Avalanches of mud and sand under water did most of the work.', src: 'canyon' },
    ],
  },
  {
    id: 'maldives', name: 'Maldives and Lakshadweep', ocean: 'Indian Ocean', kind: 'Atolls', colour: '#48e0d0', at: [4, 73.2], tall: 9,
    mark: { name: 'Malé', at: [4.175, 73.51] }, figure: ['Stands on', 'Chagos-Laccadive Ridge'],
    text: 'Low rings of coral on top of a mountain range that rises from the deep.',
    facts: [
      { text: 'The Maldives, Lakshadweep and the Chagos Islands stand on one long ridge under water. Old volcanoes sank, and coral kept growing on top.', src: 'maldives' },
      { text: 'No country has a lower highest point than the Maldives.', src: 'maldives' },
    ],
  },
]; // prettier-ignore
export const oceanPlace = (id: string) => OCEAN_PLACES.find((p) => p.id === id);

/** A stop of the dive. The 3D animals are drawn by hand for the app and are not one scale. */
export interface OceanLife {
  id: string;
  name: string;
  science?: string;
  /** Where the dive meets it, in metres. */
  depth: number;
  range: string;
  size?: string;
  colour: string;
  text: string;
  facts: OceanFact[];
}
export const OCEAN_LIFE: readonly OceanLife[] = [
  {
    id: 'reef-life', name: 'Coral reef', depth: 10, range: 'Sunlit water', colour: '#ff8f7a',
    text: 'Corals are animals. They need light, so reefs grow near the surface.',
    facts: [
      { text: 'Coral reefs cover less than 1% of the ocean floor. About a quarter of all marine life depends on them.', src: 'corals' },
      { text: 'More than half of the oxygen we breathe is made in the ocean, mostly by tiny drifting plants and bacteria.', src: 'oxygen' },
    ],
  },
  {
    id: 'turtle', name: 'Leatherback turtle', science: 'Dermochelys coriacea', depth: 80, range: 'Mostly shallow, at most 1,230 m', colour: '#7fd6b4',
    text: 'The turtle without a hard shell, and the deepest diver among turtles.',
    facts: [{ text: 'Most dives are short and shallow. The deepest one recorded in a study by satellite reached 1,230 metres.', src: 'leatherback' }],
  },
  {
    id: 'blue-whale', name: 'Blue whale', science: 'Balaenoptera musculus', depth: 280, range: 'Feeds down to about 310 m', size: 'Up to 33 m', colour: '#7fb8ff',
    text: 'The largest animal known to have lived feeds on krill, which are only a few centimetres long.',
    facts: [
      { text: 'A blue whale can reach about 33 metres. A calf gains some 90 kilograms every day.', src: 'bluewhale' },
      { text: 'Tagged whales went down to about 310 metres to feed, and lunged most often around 280.', src: 'bluedive' },
    ],
  },
  {
    id: 'giant-squid', name: 'Giant squid', science: 'Architeuthis dux', depth: 759, range: 'Filmed at 759 m', size: 'About 7 m filmed', colour: '#ff7d6b',
    text: 'For centuries only dead ones were known. The first film from the deep is from 2012.',
    facts: [
      { text: 'A camera in the Gulf of Mexico filmed one at 759 metres. It was only the second time in its own deep home.', src: 'squid' },
      { text: 'Its eye can be 30 centimetres across. A female filmed at the surface in 2006 was about 7 metres long; much larger sizes are estimates.', src: 'squidsize' },
    ],
  },
  {
    id: 'vampire-squid', name: 'Vampire squid', science: 'Vampyroteuthis infernalis', depth: 900, range: '600 to 900 m, seen deeper too', size: 'Up to 30 cm', colour: '#e0506a',
    text: 'Neither a squid nor a vampire. It drifts where there is hardly any oxygen.',
    facts: [
      { text: 'It eats “marine snow”: flakes of dead plants, animals and waste that sink from above. It catches them on a long, thin thread.', src: 'vampirefood' },
      { text: 'About 76% of the animals seen in open deep water can make their own light. That comes from 17 years of video.', src: 'glow' },
    ],
  },
  {
    id: 'sperm-whale', name: 'Sperm whale', science: 'Physeter macrocephalus', depth: 1500, range: 'Regularly 1,000 to 2,000 m', colour: '#9fb0c6',
    text: 'It breathes air like us, and hunts where there is no light at all.',
    facts: [{ text: 'Sperm whales regularly dive 1,000 to 2,000 metres deep.', src: 'whales' }],
  },
  {
    id: 'anglerfish', name: 'Anglerfish', science: 'Ceratioidei', depth: 2000, range: 'About 1,000 to 4,000 m', colour: '#ffc46b',
    text: 'It carries its own lamp, and waits.',
    facts: [
      { text: 'The light is made by glowing bacteria that live in the lure. They get food and shelter from the fish.', src: 'anglerlight' },
      { text: 'Only females have the lure. In some species the tiny male bites on and grows together with her for life.', src: 'angler' },
    ],
  },
  {
    id: 'vents', name: 'Hot springs and tube worms', depth: 2450, range: 'About 2,400 m on the Galápagos Rift', colour: '#ff6a4d',
    text: 'Hot water full of minerals shoots out of the rock, and a whole garden lives on it.',
    facts: [
      { text: 'Found in February 1977 with the submersible Alvin. Life here runs on chemicals from the Earth, not on sunlight.', src: 'vents' },
      { text: 'One site was named Rose Garden, after its thickets of tube worms with red tops.', src: 'ventlife' },
    ],
  },
  {
    id: 'beaked-whale', name: 'Cuvier’s beaked whale', science: 'Ziphius cavirostris', depth: 2992, range: 'Often about 1,400 m, at most 2,992 m', colour: '#d6b79a',
    text: 'The deepest dive of any mammal that was ever measured.',
    facts: [{ text: 'A tagged whale off California went down to 2,992 metres. Another stayed under water for 137.5 minutes.', src: 'beaked' }],
  },
  {
    id: 'dumbo', name: 'Dumbo octopus', science: 'Grimpoteuthis', depth: 5760, range: 'Seen down to 6,957 m', colour: '#ffa6c4',
    text: 'It flies through the water with two fins that look like ears.',
    facts: [
      { text: 'Two were filmed in the Java Trench, at 5,760 and 6,957 metres. No octopus was ever seen deeper.', src: 'dumbo' },
      { text: 'People have looked at less than 0.001% of the deep sea floor with their own eyes or cameras.', src: 'explored' },
    ],
  },
  {
    id: 'snailfish', name: 'Snailfish', science: 'Pseudoliparis', depth: 8336, range: 'The deepest fish on film', colour: '#ffd9e6',
    text: 'A small, soft, pale fish holds the record of all fish.',
    facts: [
      { text: 'A young snailfish was filmed 8,336 metres down in the Izu-Ogasawara Trench south of Japan.', src: 'snailfish' },
      { text: 'Scientists think that is close to the greatest depth any fish can stand.', src: 'snailfish' },
    ],
  },
  {
    id: 'amphipod', name: 'Amphipods of Challenger Deep', science: 'Hirondellea gigas', depth: OCEAN_DEEPEST, range: 'The bottom of the Mariana Trench', colour: '#ffcf8a',
    text: 'You are at the bottom. Small crustaceans clean up everything that falls down here.',
    facts: [
      { text: 'They live more than 8,000 metres down and wear a coat with aluminium, which helps them against the pressure.', src: 'amphipod' },
      { text: 'Challenger Deep lies about 10,935 metres under the waves. The average ocean is 3,682 metres deep.', src: 'depth' },
    ],
  },
]; // prettier-ignore
export const oceanLife = (id: string) => OCEAN_LIFE.find((l) => l.id === id);
