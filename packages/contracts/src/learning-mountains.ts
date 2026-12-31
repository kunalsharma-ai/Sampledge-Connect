/**
 * Mountain Explorer (docs/mountain-explorer.md): real mountains, a climb to the highest point and how
 * mountains are made. Every fact carries its source; where sources disagree the words say so.
 */
export const MOUNTAIN_CHECKED = '2026-12-31';
export interface MountainSource {
  name: string;
  url: string;
}
export const MOUNTAIN_SOURCES = {
  everest: { name: 'Al Jazeera, Nepal and China announce the height of Everest', url: 'https://www.aljazeera.com/news/2020/12/8/mt-everest-nepal-china-announce-revised-height-at-8848-metres' },
  everestfirst: { name: 'Guinness World Records, First ascent of Everest', url: 'https://www.guinnessworldrecords.com/world-records/first-ascent-of-mount-everest' },
  everestrock: { name: 'NASA Earth Observatory, Mount Everest', url: 'https://science.nasa.gov/earth/earth-observatory/mt-everest' },
  k2: { name: 'Guinness World Records, First winter ascent of K2', url: 'https://www.guinnessworldrecords.com/world-records/665319-first-winter-ascent-of-k2' },
  k2first: { name: 'UIAA, K2', url: 'https://theuiaa.org/?p=78086' },
  kangchenjunga: { name: 'British Mountaineering Council, Kangchenjunga', url: 'https://thebmc.co.uk/kanchenjunga-8586m-the-story-of-the-first-ascent' },
  nandadevi: { name: 'Wikipedia, Nanda Devi', url: 'https://en.wikipedia.org/wiki/Nanda_Devi' },
  aconcagua: { name: 'Wikipedia, Aconcagua', url: 'https://en.wikipedia.org/wiki/Aconcagua' },
  aconcaguarock: { name: 'Live Science, Aconcagua', url: 'https://www.livescience.com/41702-aconcagua.html' },
  denali: { name: 'USGS, New elevation for the nation’s highest peak', url: 'https://www.usgs.gov/news/national-news-release/new-elevation-nations-highest-peak' },
  kilimanjaro: { name: 'UNESCO, Kilimanjaro National Park', url: 'https://whc.unesco.org/en/list/403' },
  matterhorn: { name: 'Wikipedia, Matterhorn', url: 'https://en.wikipedia.org/wiki/Matterhorn' },
  matterhornfirst: { name: 'National Geographic, The Matterhorn', url: 'https://www.nationalgeographic.com/travel/article/150714-matterhorn-switzerland-mountaineering-climbing-adventure-world' },
  fuji: { name: 'Wikipedia, Mount Fuji', url: 'https://en.wikipedia.org/wiki/Mount_Fuji' },
  fujilast: { name: 'VolcanoDiscovery, Mount Fuji', url: 'https://www.volcanodiscovery.com/mt-fuji.html' },
  etna: { name: 'IUCN World Heritage Outlook, Mount Etna', url: 'https://worldheritageoutlook.iucn.org/node/1174' },
  etnatop: { name: 'MeteoWeb with INGV, The new top of Etna', url: 'https://www.meteoweb.eu/2024/07/voragine-nuova-vetta-etna/1001523775/' },
  sthelens: { name: 'USGS, Mount St. Helens: from the 1980 eruption to 2000', url: 'https://pubs.usgs.gov/fs/2000/fs036-00' },
  canyon: { name: 'US National Park Service, Grand Canyon', url: 'https://www.nps.gov/grca/learn/management/statistics.htm' },
  canyonfaq: { name: 'US National Park Service, Grand Canyon questions', url: 'https://www.nps.gov/grca/faqs.htm' },
  tower: { name: 'Guinness World Records, Tallest building', url: 'https://www.guinnessworldrecords.com/world-records/tallest-building' },
  lapaz: { name: 'WorldAtlas, The highest capital cities', url: 'https://www.worldatlas.com/cities/the-highest-capital-cities-in-the-world.html' },
  trees: { name: 'Mountain Research and Development, Highest treeline', url: 'https://bioone.org/journals/mountain-research-and-development/volume-27/issue-2/mrd.0792/Highest-Treeline-in-the-Northern-Hemisphere-Found-in-Southern-Tibet/10.1659/mrd.0792.short' },
  train: { name: 'Guinness World Records, Highest railway line', url: 'https://www.guinnessworldrecords.com/world-records/highest-railway-line' },
  town: { name: 'Guinness World Records, Highest settlement', url: 'https://www.guinnessworldrecords.com/world-records/546893-highest-altitude-permanent-human-settlement' },
  townhealth: { name: 'NASA Earth Observatory, The highest settlement', url: 'https://earthobservatory.nasa.gov/images/145864/the-highest-settlement-in-the-world' },
  camp: { name: 'Wikipedia, Everest base camps', url: 'https://en.wikipedia.org/wiki/Everest_base_camps' },
  mouse: { name: 'PNAS, The world’s highest-dwelling mammal', url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC7414144' },
  goose: { name: 'Proceedings of the Royal Society B, Bar-headed geese', url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC3574432' },
  deathzone: { name: 'Wikipedia, Death zone', url: 'https://en.wikipedia.org/wiki/Death_zone' },
  himalaya: { name: 'USGS, The Himalayas: two continents collide', url: 'https://pubs.usgs.gov/gip/dynamic/himalaya.html' },
  wear: { name: 'The Geological Society, The Himalayas', url: 'https://www.geolsoc.org.uk/Plate-Tectonics/Chap3-Plate-Margins/Convergent/Continental-Collision' },
  strato: { name: 'USGS, Stratovolcano', url: 'https://volcanoes.usgs.gov/vsc/glossary/stratovolcano.html' },
  teton: { name: 'US National Park Service, Teton Fault', url: 'https://www.nps.gov/grte/learn/nature/faults.htm' },
  tiles: { name: 'Terrain Tiles, Registry of Open Data on AWS', url: 'https://registry.opendata.aws/terrain-tiles/' },
  hls: { name: 'NASA, Harmonized Landsat Sentinel-2', url: 'https://hls.gsfc.nasa.gov' },
} as const satisfies Record<string, MountainSource>; // prettier-ignore
export type MountainSourceId = keyof typeof MOUNTAIN_SOURCES;
export interface MountainFact {
  text: string;
  src: MountainSourceId;
}

/** A place that opens close up. Its relief is `/learn/mountains/<id>.bin`, its picture `<id>.webp`. */
export interface MountainPlace {
  id: string;
  name: string;
  where: string;
  kind: string;
  colour: string;
  /** Middle of the piece, its height in degrees and the day of its picture, as in scripts/learning/mountain-places.json. */
  at: [lat: number, lon: number];
  tall: number;
  day: string;
  /** Points worth finding in it; the first is the top. */
  marks: { name: string; at: [lat: number, lon: number]; m?: number }[];
  /** The figure people look for: measured by the source, not read from the relief. */
  figure: [label: string, value: string];
  /** Metres above the sea of the measured top, or of the rim. */
  height: number;
  text: string;
  facts: MountainFact[];
}
/** In the order of the line of all peaks: `line.bin` and `line.webp` follow it. */
export const MOUNTAIN_PLACES: readonly MountainPlace[] = [
  {
    id: 'everest', name: 'Mount Everest', where: 'Nepal and China', kind: 'Himalayas', colour: '#7bcfff', at: [27.985, 86.915], tall: 0.25, day: '2022-10-27', height: 8849,
    marks: [{ name: 'Everest', at: [27.988, 86.925], m: 8849 }, { name: 'Lhotse', at: [27.9617, 86.933] }, { name: 'Base camp', at: [28.004, 86.857], m: 5364 }],
    figure: ['Height', '8,848.86 m'],
    text: 'The highest point on Earth, also called Sagarmatha and Chomolungma.',
    facts: [
      { text: 'China and Nepal announced the height together in 2020: 8,848.86 metres.', src: 'everest' },
      { text: 'Tenzing Norgay and Edmund Hillary were the first at the top, on 29 May 1953.', src: 'everestfirst' },
      { text: 'There is limestone with fossils of sea animals at the top of these mountains. It was once the floor of a shallow sea.', src: 'everestrock' },
    ],
  },
  {
    id: 'k2', name: 'K2', where: 'Pakistan and China', kind: 'Karakoram', colour: '#9fb4ff', at: [35.87, 76.51], tall: 0.25, day: '2024-08-13', height: 8611,
    marks: [{ name: 'K2', at: [35.8813, 76.5133], m: 8611 }, { name: 'Broad Peak', at: [35.8112, 76.565] }],
    figure: ['Height', '8,611 m'],
    text: 'The second highest mountain, a steep pyramid of rock and ice.',
    facts: [
      { text: 'An Italian expedition reached the top first, in 1954.', src: 'k2first' },
      { text: 'Nobody stood on it in winter until 16 January 2021. Then ten Nepali climbers did it together.', src: 'k2' },
    ],
  },
  {
    id: 'kangchenjunga', name: 'Kangchenjunga', where: 'India and Nepal', kind: 'Himalayas', colour: '#ffb3d1', at: [27.7, 88.14], tall: 0.25, day: '2025-10-20', height: 8586,
    marks: [{ name: 'Kangchenjunga', at: [27.7025, 88.1467], m: 8586 }],
    figure: ['Height', '8,586 m'],
    text: 'The third highest mountain, on the border of Sikkim and Nepal, and sacred there.',
    facts: [
      { text: 'Joe Brown and George Band were the first to climb it, on 25 May 1955. They stopped just below the top, as they had promised in Sikkim.', src: 'kangchenjunga' },
    ],
  },
  {
    id: 'nanda-devi', name: 'Nanda Devi', where: 'India', kind: 'Himalayas', colour: '#ffd166', at: [30.39, 79.95], tall: 0.25, day: '2022-10-30', height: 7816,
    marks: [{ name: 'Nanda Devi', at: [30.376, 79.971], m: 7816 }, { name: 'Nanda Devi East', at: [30.365, 79.9965] }],
    figure: ['Height', '7,816 m'],
    text: 'A peak inside a ring of other peaks, in Uttarakhand.',
    facts: [
      { text: 'It is the highest mountain that stands entirely in India. Kangchenjunga is higher, but lies on the border.', src: 'nandadevi' },
      { text: 'The national park round it has been a World Heritage Site since 1988.', src: 'nandadevi' },
    ],
  },
  {
    id: 'aconcagua', name: 'Aconcagua', where: 'Argentina', kind: 'Andes', colour: '#ff9f6b', at: [-32.655, -70.02], tall: 0.25, day: '2024-03-09', height: 6961,
    marks: [{ name: 'Aconcagua', at: [-32.6535, -70.011], m: 6961 }],
    figure: ['Height', '6,961 m'],
    text: 'The highest mountain of the Americas, and of the southern half of the Earth.',
    facts: [
      { text: 'No mountain outside Asia is higher.', src: 'aconcagua' },
      { text: 'It was a volcano once. Then the plate below changed its angle, the melting stopped, and the rock was pushed up instead.', src: 'aconcaguarock' },
    ],
  },
  {
    id: 'denali', name: 'Denali', where: 'Alaska, United States', kind: 'Alaska Range', colour: '#a8e6ff', at: [63.07, -151], tall: 0.3, day: '2022-07-28', height: 6190,
    marks: [{ name: 'Denali', at: [63.069, -151.007], m: 6190 }],
    figure: ['Height', '6,190 m'],
    text: 'The highest mountain of North America, wrapped in glaciers.',
    facts: [{ text: 'A survey by satellite in 2015 gave 20,310 feet (6,190 metres): ten feet less than the old maps said.', src: 'denali' }],
  },
  {
    id: 'kilimanjaro', name: 'Kilimanjaro', where: 'Tanzania', kind: 'Volcano', colour: '#86e36b', at: [-3.08, 37.35], tall: 0.36, day: '2025-02-25', height: 5895,
    marks: [{ name: 'Uhuru Peak', at: [-3.0758, 37.3533], m: 5895 }, { name: 'Mawenzi', at: [-3.0927, 37.456] }],
    figure: ['Height', '5,895 m'],
    text: 'The highest point of Africa, alone above the savanna, with ice near the equator.',
    facts: [{ text: 'It is the largest free-standing volcanic mass in the world, and rises about 4,877 metres above the plains round it.', src: 'kilimanjaro' }],
  },
  {
    id: 'matterhorn', name: 'Matterhorn', where: 'Switzerland and Italy', kind: 'Alps', colour: '#c8d4e6', at: [45.975, 7.68], tall: 0.17, day: '2022-08-25', height: 4478,
    marks: [{ name: 'Matterhorn', at: [45.9764, 7.6586], m: 4478 }, { name: 'Zermatt', at: [46.0207, 7.7491], m: 1608 }],
    figure: ['Height', '4,478 m'],
    text: 'Four steep faces that glaciers left behind, above the village of Zermatt.',
    facts: [
      { text: 'The rock at its top came from Africa: it is a piece of the African plate, pushed over the rock of Europe.', src: 'matterhorn' },
      { text: 'Edward Whymper’s party of seven climbed it first, on 14 July 1865. Four of them died on the way down.', src: 'matterhornfirst' },
    ],
  },
  {
    id: 'fuji', name: 'Mount Fuji', where: 'Japan', kind: 'Volcano', colour: '#ff8fa8', at: [35.36, 138.73], tall: 0.24, day: '2023-12-25', height: 3776,
    marks: [{ name: 'Mount Fuji', at: [35.3606, 138.7274], m: 3776 }],
    figure: ['Height', '3,776 m'],
    text: 'An almost perfect cone, and the highest mountain of Japan.',
    facts: [
      { text: 'It is an active volcano. Its last confirmed eruption began in December 1707.', src: 'fujilast' },
      { text: 'People have come here as pilgrims for centuries. It has been a World Heritage Site since 2013.', src: 'fuji' },
    ],
  },
  {
    id: 'etna', name: 'Mount Etna', where: 'Sicily, Italy', kind: 'Volcano', colour: '#ff7a4d', at: [37.745, 15], tall: 0.3, day: '2023-07-18', height: 3369,
    marks: [{ name: 'Etna', at: [37.7525, 14.9955] }],
    figure: ['Height, 2024', 'about 3,369 m'],
    text: 'A volcano that is nearly always at work, and whose height keeps changing.',
    facts: [
      { text: 'Its eruptions can be traced back 500,000 years. At least 2,700 years of them were written down.', src: 'etna' },
      { text: 'In the summer of 2024 eruptions made one crater rim more than 100 metres higher within weeks. It became the new top.', src: 'etnatop' },
    ],
  },
  {
    id: 'st-helens', name: 'Mount St. Helens', where: 'Washington, United States', kind: 'Volcano', colour: '#b9a4ff', at: [46.21, -122.18], tall: 0.18, day: '2023-09-09', height: 2549,
    marks: [{ name: 'Crater rim', at: [46.1914, -122.1956], m: 2549 }, { name: 'Spirit Lake', at: [46.27, -122.14] }],
    figure: ['Height', '2,549 m'],
    text: 'The volcano that lost its top and its north side in one morning.',
    facts: [
      { text: 'On 18 May 1980 it went from 9,677 to 8,363 feet: about 400 metres lower.', src: 'sthelens' },
      { text: 'Its side slid away in the largest landslide in recorded history.', src: 'sthelens' },
    ],
  },
  {
    id: 'grand-canyon', name: 'Grand Canyon', where: 'Arizona, United States', kind: 'Canyon', colour: '#ffb347', at: [36.1, -112.1], tall: 0.26, day: '2022-08-30', height: 2100,
    marks: [{ name: 'South Rim village', at: [36.0544, -112.1401] }, { name: 'Phantom Ranch', at: [36.1053, -112.0953] }],
    figure: ['Depth', 'about 1.6 km'],
    text: 'A mountain turned inside out: the Colorado River cut it into the high land.',
    facts: [
      { text: 'It is about 446 kilometres long, on average 1.6 kilometres deep and up to 29 kilometres wide.', src: 'canyonfaq' },
      { text: 'The rocks at the bottom are about 1.8 billion years old. The canyon itself is far younger.', src: 'canyon' },
    ],
  },
]; // prettier-ignore
export const mountainPlace = (id: string) => MOUNTAIN_PLACES.find((p) => p.id === id);

/** A stop of the climb. The mountain and what stands on it are drawn for the app; the heights are real. */
export interface MountainStop {
  id: string;
  name: string;
  science?: string;
  /** Metres above the sea. */
  height: number;
  where: string;
  colour: string;
  text: string;
  facts: MountainFact[];
}
export const MOUNTAIN_TOP = 8849;
export const MOUNTAIN_STOPS: readonly MountainStop[] = [
  {
    id: 'tower', name: 'As high as the tallest building', height: 828, where: 'Dubai', colour: '#ffd166',
    text: 'The Burj Khalifa stands beside the mountain at its true size.',
    facts: [{ text: 'The Burj Khalifa is 828 metres tall, the tallest building in the world since 2010.', src: 'tower' }],
  },
  {
    id: 'capital', name: 'La Paz', height: 3640, where: 'Bolivia', colour: '#ff9f6b',
    text: 'A capital city higher than most mountains of Europe.',
    facts: [{ text: 'La Paz lies about 3,640 metres up. By far no other capital is as high.', src: 'lapaz' }],
  },
  {
    id: 'trees', name: 'The last trees', science: 'Juniperus tibetica', height: 4900, where: 'Southeast Tibet', colour: '#86e36b',
    text: 'Above this line it is too cold for any tree of the northern half of the Earth.',
    facts: [{ text: 'Junipers in southeast Tibet grow up to 4,900 metres, the highest treeline found in the Northern Hemisphere.', src: 'trees' }],
  },
  {
    id: 'train', name: 'The highest railway', height: 5072, where: 'Tanggula Pass, Tibet', colour: '#7bcfff',
    text: 'Trains to Lhasa cross a pass that is higher than any mountain of the Alps.',
    facts: [{ text: 'The highest point of the Qinghai-Tibet Railway is at 5,072 metres. No other railway is higher.', src: 'train' }],
  },
  {
    id: 'town', name: 'The highest town', height: 5100, where: 'La Rinconada, Peru', colour: '#ffb347',
    text: 'A gold-mining town where people live all year.',
    facts: [
      { text: 'La Rinconada lies 5,100 metres up. About 50,000 people live there.', src: 'town' },
      { text: 'Researchers think that about one in four of them suffers from chronic mountain sickness.', src: 'townhealth' },
    ],
  },
  {
    id: 'camp', name: 'Everest base camp', height: 5364, where: 'Nepal', colour: '#ff7d6b',
    text: 'Tents on a moving glacier. Climbers wait here until their bodies get used to the thin air.',
    facts: [{ text: 'The southern base camp stands on the Khumbu Glacier at 5,364 metres. About 40,000 people walk there every year.', src: 'camp' }],
  },
  {
    id: 'mouse', name: 'The highest mammal', science: 'Phyllotis xanthopygus rupestris', height: 6739, where: 'Llullaillaco, Andes', colour: '#e8c39e',
    text: 'The yellow-rumped leaf-eared mouse lives on the top of a volcano.',
    facts: [
      { text: 'In 2020 scientists caught one at the very top of Llullaillaco, 6,739 metres up. No mammal is known to live higher.', src: 'mouse' },
      { text: 'The same kind of mouse also lives at sea level.', src: 'mouse' },
    ],
  },
  {
    id: 'goose', name: 'Bar-headed goose', science: 'Anser indicus', height: 7290, where: 'Himalayas', colour: '#dfe8f5',
    text: 'It crosses the Himalayas twice a year, on its own wings.',
    facts: [{ text: 'The highest flight measured in a study of 91 geese was at 7,290 metres. Mostly they stay below 5,500 and follow the valleys.', src: 'goose' }],
  },
  {
    id: 'deathzone', name: 'The death zone', height: 8000, where: 'Only the highest peaks', colour: '#ff6fae',
    text: 'Above about 8,000 metres there is too little oxygen to stay alive for long.',
    facts: [{ text: 'A Swiss doctor, Edouard Wyss-Dunant, gave this height its name in 1953. He called it the lethal zone.', src: 'deathzone' }],
  },
  {
    id: 'top', name: 'As high as Everest', height: MOUNTAIN_TOP, where: 'Nepal and China', colour: '#7be0ff',
    text: 'The highest you can stand on Earth.',
    facts: [
      { text: 'Everest is 8,848.86 metres high.', src: 'everest' },
      { text: 'The Himalayas still rise by more than a centimetre a year.', src: 'himalaya' },
      { text: 'Rain, ice and wind wear them down at about the same rate.', src: 'wear' },
    ],
  },
]; // prettier-ignore
export const mountainStop = (id: string) => MOUNTAIN_STOPS.find((s) => s.id === id);

/** Air pressure at a height, as a part of that at sea level: the ISO standard atmosphere, worked out. */
export const mountainAir = (m: number) => (1 - 2.25577e-5 * m) ** 5.25588;
/** How much colder it is than at sea level in that same standard, in °C. */
export const mountainColder = (m: number) => m * 0.0065;

/** How mountains and valleys come about: drawings that move, not to scale. */
export interface MountainMaking {
  id: 'fold' | 'volcano' | 'block' | 'canyon';
  name: string;
  /** A real one, and the place of this explorer where there is one. */
  like: string;
  place?: string;
  colour: string;
  text: string;
  /** What happens in the first, second and last part of the slider. */
  steps: [string, string, string];
  facts: MountainFact[];
}
export const MOUNTAIN_MAKINGS: readonly MountainMaking[] = [
  {
    id: 'fold', name: 'Two plates collide', like: 'Himalayas', place: 'everest', colour: '#7bcfff',
    text: 'Two pieces of the Earth’s crust push against each other, and the layers fold.',
    steps: ['Flat layers of old sea floor lie between two plates.', 'The plates push. The layers bend and pile up.', 'High folded mountains stand there, and ice and rain begin to cut them.'],
    facts: [
      { text: 'India ran into Asia about 40 to 50 million years ago. The rapid rise of the Himalayas began then.', src: 'himalaya' },
      { text: 'They still rise by more than a centimetre a year.', src: 'himalaya' },
    ],
  },
  {
    id: 'volcano', name: 'A volcano builds itself', like: 'Mount Fuji', place: 'fuji', colour: '#ff7a4d',
    text: 'Melted rock rises, breaks out, cools and piles up, layer on layer.',
    steps: ['Melted rock gathers deep below and finds a way up.', 'Every eruption leaves a layer of lava or ash.', 'After very many layers a steep cone stands there.'],
    facts: [{ text: 'Steep volcanoes like this are built over tens to hundreds of thousands of years.', src: 'strato' }],
  },
  {
    id: 'block', name: 'The ground breaks', like: 'Teton Range, United States', colour: '#86e36b',
    text: 'The crust is pulled apart and breaks. One side rises and tilts, the other sinks.',
    steps: ['The crust is pulled apart, and a crack runs through it.', 'With every big earthquake the two sides move a little.', 'One side is now a mountain wall, the other a flat valley.'],
    facts: [
      { text: 'The Teton Fault began to move about 10 million years ago. It lifted the mountains and dropped the valley beside them.', src: 'teton' },
    ],
  },
  {
    id: 'canyon', name: 'A river cuts down', like: 'Grand Canyon', place: 'grand-canyon', colour: '#ffb347',
    text: 'Running water with sand and stones saws into the land, and rain widens the cut.',
    steps: ['A river runs over high, flat land.', 'It cuts deeper and shows older and older layers.', 'Side valleys and steps of hard and soft rock make it wide.'],
    facts: [{ text: 'The Grand Canyon shows rocks up to about 1.8 billion years old at its bottom.', src: 'canyon' }],
  },
]; // prettier-ignore
export const mountainMaking = (id: string) => MOUNTAIN_MAKINGS.find((m) => m.id === id);
