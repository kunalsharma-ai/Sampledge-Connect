/**
 * Climate Explorer (docs/climate-explorer.md): a warming Earth, its year, rising seas and how it
 * works. Every fact carries its source.
 */
export const CLIMATE_CHECKED = '2026-12-31';
export interface ClimateSource {
  name: string;
  url: string;
}
export const CLIMATE_SOURCES = {
  y2024: { name: 'NASA, 2024 the warmest year on record', url: 'https://www.nasa.gov/news-release/temperatures-rising-nasa-confirms-2024-warmest-year-on-record' },
  y2025: { name: 'SpaceDaily, 2025 the third-hottest year', url: 'https://www.spacedaily.com/reports/2025_was_third_hottest_year_on_record_climate_monitors_999.html' },
  arctic: { name: 'Rantanen and others, The Arctic since 1979', url: 'https://ui.adsabs.harvard.edu/abs/2022ComEE...3..168R' },
  india: { name: 'EurekAlert, Weaker warming over India', url: 'https://eurekalert.org/news-releases/1144898' },
  albedo: { name: 'NPR, The Arctic is heating up', url: 'https://www.npr.org/2022/08/11/1116608415' },
  ice: { name: 'NOAA, Arctic sea ice minimum in 2024', url: 'https://www.climate.gov/news-features/featured-images/arctic-sea-ice-minimum-2024-seventh-lowest-record' },
  nsidc: { name: 'NSIDC, Sea Ice Today', url: 'https://nsidc.org/arcticseaicenews/' },
  rainplants: { name: 'NASA, Rainfall and vegetation', url: 'https://science.nasa.gov/earth/earth-observatory/global-maps/total-rainfall-vegetation' },
  monsoon: { name: 'NASA, Summer monsoon season ends in India', url: 'https://gpm.nasa.gov/applications/summer-monsoon-season-ends-india' },
  sahel: { name: 'NASA, Vegetation and rainfall in the Sahel', url: 'https://science.nasa.gov/earth/earth-observatory/vegetation-and-rainfall-in-the-sahel-7277/' },
  sahelrain: { name: 'NASA, Seasonal rain floods the Sahel', url: 'https://science.nasa.gov/earth/earth-observatory/seasonal-rain-floods-the-sahel-19132/' },
  ipcc: { name: 'IPCC, Sixth Assessment Report', url: 'https://www.ipcc.ch/report/ar6/syr/figures/figure-3-4' },
  allice: { name: 'USGS, If all glaciers melted', url: 'https://www.usgs.gov/faqs/how-would-sea-level-change-if-all-glaciers-melted' },
  greenland: { name: 'NASA, Greenland’s ice and the sea', url: 'https://sealevel.nasa.gov/news/167/study-predicts-more-long-term-sea-level-rise-from-greenland-ice' },
  unesco: { name: 'UNESCO, The Sundarbans', url: 'https://whc.unesco.org/en/list/798/' },
  sundarbans: { name: 'Key Biodiversity Areas, Sundarbans', url: 'https://www.keybiodiversityareas.org/site/factsheet/18464' },
  mumbai: { name: 'Citizen Matters, Rising seas and Mumbai', url: 'https://citizenmatters.in/mumbai-coastal-cities-rising-sea-levels-floods/' },
  mumbailand: { name: 'Question of Cities, Sinking Mumbai', url: 'https://questionofcities.org/sinking-mumbai-have-we-woken-up-to-the-climate-crisis-and-rising-sea-level/' },
  bangkok: { name: 'Bangkok Post, Bangkok sinking', url: 'https://www.bangkokpost.com/thailand/general/597616/bangkok-sinking-10mm-every-year' },
  bangkokpast: { name: 'The Nation, Coastal cities and sinking land', url: 'https://www.nationthailand.com/sustaination/40069392' },
  shanghai: { name: 'Land subsidence in Shanghai, PIAHS 2020', url: 'https://piahs.copernicus.org/articles/382/831/2020/' },
  nile: { name: 'NASA, The Nile Delta’s disappearing farmland', url: 'https://science.nasa.gov/earth/earth-observatory/the-nile-deltas-disappearing-farmland-149183/' },
  niledelta: { name: 'GSA Today, The Nile Delta', url: 'https://www.geosociety.org/gsatoday/archive/27/5/article/GSATG312A.1.htm' },
  mose: { name: 'Wikipedia, MOSE', url: 'https://en.wikipedia.org/wiki/MOSE' },
  dutch: { name: 'DutchNews, 26% below sea level', url: 'https://www.dutchnews.nl/2024/10/dutch-plan-to-build-new-village-4-5-metres-below-sea-level' },
  zuidplas: { name: 'Wikipedia, Zuidplaspolder', url: 'https://en.wikipedia.org/wiki/Zuidplaspolder' },
  sandy: { name: 'UCAR, Dissecting Sandy’s surge', url: 'https://news.ucar.edu/8585/dissecting-sandys-surge' },
  battery: { name: 'Study of floods in New York, PubMed Central', url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC5087008' },
  miami: { name: 'University of Miami, Sea level rise in Miami', url: 'https://news.miami.edu/rsmas/stories/2014/10/water-water-everywhere-sea-level-rise-in-miami.html' },
  greenhouse: { name: 'Smithsonian, Forces of Change', url: 'https://forces.si.edu/Atmosphere/02_04_06.html' },
  co2: { name: 'NASA, Carbon dioxide', url: 'https://science.nasa.gov/earth/climate-change/greenhouse-gases/the-atmosphere-getting-a-handle-on-carbon-dioxide' },
  co2now: { name: 'NASA, Vital signs: carbon dioxide', url: 'https://climate.nasa.gov/vital-signs/carbon-dioxide/' },
  water: { name: 'USGS, Oceans and the water cycle', url: 'https://www.usgs.gov/special-topics/water-science-school/science/oceans-and-seas-and-water-cycle' },
  ninedays: { name: 'NOAA JetStream, Water cycle', url: 'https://www.noaa.gov/jetstream/max-what-cycle' },
  storm: { name: 'NOAA SciJinks, How a hurricane forms', url: 'https://scijinks.gov/hurricane' },
  stormspin: { name: 'PBS NOVA, How do hurricanes form?', url: 'https://www.pbs.org/wgbh/nova/article/how-do-hurricanes-form/' },
  equator: { name: 'UCAR, How hurricanes form', url: 'https://scied.ucar.edu/shortcontent/how-hurricanes-form' },
} satisfies Record<string, ClimateSource>; // prettier-ignore
export type ClimateSourceId = keyof typeof CLIMATE_SOURCES;
export interface ClimateFact {
  text: string;
  src: ClimateSourceId;
}
const f = (src: ClimateSourceId, text: string): ClimateFact => ({ src, text });

export const CLIMATE_MODES = ['years', 'seasons', 'sea', 'works'] as const;
export type ClimateMode = (typeof CLIMATE_MODES)[number];

/**
 * How much warmer than the average of 1980 to 1989 the air near the ground was, whole Earth, each
 * year. Worked out by scripts/learning/build-climate.mjs from NASA's MERRA-2 maps.
 */
export const CLIMATE_FROM = 1980;
export const CLIMATE_WARMER = [
  0.14, 0.13, -0.14, 0.06, -0.11, -0.18, -0.08, 0.04, 0.13, 0, 0.2, 0.15, -0.08, -0.05, 0, 0.17,
  0.02, 0.17, 0.36, 0.11, 0.1, 0.3, 0.39, 0.43, 0.34, 0.51, 0.35, 0.33, 0.21, 0.29, 0.32, 0.2, 0.25,
  0.24, 0.29, 0.44, 0.63, 0.55, 0.44, 0.61, 0.57, 0.46, 0.49, 0.83, 0.92, 0.81,
] as const;
/** Million square kilometres of sea with at least 15 % ice, five days of each September averaged. */
export const CLIMATE_ICE_FROM = 2002;
export const CLIMATE_ICE = [
  5.95, 6.22, 6.12, 5.67, 6.07, 4.41, 4.86, 5.46, 5.04, 4.65, 3.65, 5.36, 5.37, 4.88, 4.85, 4.92,
  4.93, 4.43, 4.09, 5.17, 5.06, 4.54, 4.41,
] as const;
export const CLIMATE_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'] as const; // prettier-ignore

/** The highest the sea goes on the slider: all ice on land melted (USGS: about 70 metres). */
export const CLIMATE_SEA_TOP = 70;
/** Metres at a place on the slider; the first metres get most of it. */
export const climateMetres = (t: number) => CLIMATE_SEA_TOP * t ** 3;

/** What is said from each height of the sea on. */
export const CLIMATE_SEA_STEPS: readonly (readonly [from: number, text: string, src?: ClimateSourceId])[] = [
  [0, 'The coast as it is today.'],
  [0.2, 'By 2100 the sea is likely to stand 0.28 to 1.01 metres higher than around 2005. How much depends on what people do.', 'ipcc'],
  [1.05, 'More than the likely rise until 2100. With great melting in Greenland and Antarctica about one metre more is possible.', 'ipcc'],
  [2.2, 'This would take centuries. It shows how low the land lies.'],
  [5, 'If all the ice of Greenland melted, the sea would rise by up to 7 metres.', 'greenland'],
  [8, 'Greenland and a part of Antarctica would have to melt for this. That takes a very long time.'],
  [60, 'If all ice on land melted, the sea would rise by about 70 metres. Nobody expects that in the coming centuries.', 'allice'],
]; // prettier-ignore
export const climateSeaStep = (m: number) => CLIMATE_SEA_STEPS.findLast((s) => m >= s[0])!;

export interface ClimateThing {
  id: string;
  mode: ClimateMode;
  name: string;
  kind: string;
  /** What the card shows beside the kind. */
  figures: readonly (readonly [label: string, value: string])[];
  colour: string;
  text: string;
  facts: readonly ClimateFact[];
  /** What the slider goes through, in order. */
  steps?: readonly string[];
  /** Ends of the slider. */
  ends: readonly [string, string];
  /** Latitude and longitude: what of the globe is looked at, or the middle of a coast. */
  at?: readonly [lat: number, lon: number];
  /** Coasts: how many degrees of latitude are shown, and what is named there. */
  tall?: number;
  names?: readonly (readonly [name: string, lat: number, lon: number])[];
}
const coast = (id: string, name: string, kind: string, colour: string, at: readonly [number, number], tall: number, text: string, names: NonNullable<ClimateThing['names']>, facts: readonly ClimateFact[]): ClimateThing => ({
  id, mode: 'sea', name, kind, colour, at, tall, text, names, facts,
  figures: [['Shown', `${Math.round(tall * 111.2)} km across`]], ends: ['Today', `+${CLIMATE_SEA_TOP} m`],
}); // prettier-ignore

export const CLIMATE_THINGS: readonly ClimateThing[] = [
  // ─── years ────────────────────────────────────────────────────────────────
  { id: 'warming', mode: 'years', name: 'A warming Earth', kind: 'Measured, 1980 to 2025', colour: '#ff8a5c', at: [28, 60],
    figures: [['Compared with', 'the 1980s'], ['Warms most', 'the Arctic']],
    text: 'Move through the years. Red land and sea rise where it is warmer than in the 1980s; blue ones sink where it is colder.',
    ends: ['1980', '2025'],
    facts: [
      f('y2024', '2024 was the warmest year since measuring began in 1880, about 1.47 °C warmer than the average of 1850 to 1900.'),
      f('y2025', '2025 was the third-warmest year in most records. NASA puts it level with 2023, behind 2024.'),
      f('arctic', 'From 1979 to 2021 the Arctic warmed nearly four times as fast as the whole Earth.'),
      f('india', 'India warmed by about 0.14 °C every ten years from 2001 to 2024. Without haze and clouds it would have been nearly twice as much. NASA’s map here shows even less, in places cooling.'),
    ] },
  { id: 'ice', mode: 'years', name: 'Arctic sea ice', kind: 'Measured, 2002 to 2024', colour: '#bfe8ff', at: [80, 20],
    figures: [['Shown', 'every September'], ['Smallest', '2012']],
    text: 'In September the ice on the Arctic Ocean is smallest. The gold line shows where it ended in 2002.',
    ends: ['2002', '2024'],
    facts: [
      f('nsidc', 'The smallest ice of all was measured on 17 September 2012: 3.39 million square kilometres.'),
      f('ice', 'The smallest ice of 2024 was the seventh-lowest in the satellite record.'),
      f('albedo', 'Ice throws sunlight back. Dark water takes it in, gets warmer and melts more ice.'),
    ] },
  // ─── seasons ──────────────────────────────────────────────────────────────
  { id: 'year', mode: 'seasons', name: 'Earth breathes', kind: 'Satellite data of 2024', colour: '#8fe388', at: [38, 20],
    figures: [['Shown', 'snow, ice and plants'], ['Step', 'one month']],
    text: 'Twelve months from space: snow comes and goes, and plants turn whole continents green.',
    ends: ['January', 'December'],
    facts: [
      f('rainplants', 'Near the equator the green follows the rain, which moves north and south with the year.'),
      f('nsidc', 'Arctic sea ice is smallest every September, after the summer.'),
    ] },
  { id: 'monsoon', mode: 'seasons', name: 'India and the monsoon', kind: 'Satellite data of 2024', colour: '#7fd66b', at: [21, 79],
    figures: [['Rainy season', 'June to September'], ['Share of the rain', '70 to 80 %']],
    text: 'Brown and dry in May, deep green in September: the monsoon paints India.',
    ends: ['January', 'December'],
    facts: [
      f('monsoon', 'The summer monsoon brings about 80 % of India’s rain of a year. Other sources say 70 %.'),
      f('rainplants', 'The rain and the green begin in Southeast Asia in April or May and reach India by June or July.'),
    ] },
  { id: 'sahel', mode: 'seasons', name: 'The green edge of the Sahara', kind: 'Satellite data of 2024', colour: '#e6c86e', at: [12, 15],
    figures: [['Rainy season', 'June to September'], ['Where', 'Sahel, Africa']],
    text: 'South of the desert lies the Sahel. Every summer rain turns it from tan to green, then it dries again.',
    ends: ['January', 'December'],
    facts: [
      f('sahelrain', 'The Sahel gets most of its rain between June and September, when the belt of thunderstorms near the equator moves north.'),
      f('sahel', 'Pictures of March and September show the same land change from tan to dark green.'),
    ] },
  { id: 'polar', mode: 'seasons', name: 'Snow and ice of the north', kind: 'Satellite data of 2024', colour: '#d6efff', at: [62, 100],
    figures: [['Most ice', 'about March'], ['Least ice', 'September']],
    text: 'White reaches far south in winter and draws back to the pole in summer.',
    ends: ['January', 'December'],
    facts: [
      f('nsidc', 'In September 2024 the Arctic had 4.38 million square kilometres of sea ice on average.'),
      f('albedo', 'White snow and ice throw sunlight back into space, dark ground and water take it in.'),
    ] },
  // ─── rising sea ───────────────────────────────────────────────────────────
  coast('kolkata', 'Kolkata and the Sundarbans', 'River delta', '#7fd6a8', [22.2, 88.6], 1.5, 'Flat land that the Ganges and the Brahmaputra have built, with the largest mangrove forest of the world at its edge.',
    [['Kolkata', 22.57, 88.36], ['Haldia', 22.06, 88.07], ['Sundarbans', 21.9, 88.9], ['Canning', 22.31, 88.66]],
    [f('unesco', 'The Sundarbans are the largest mangrove forest in the world that hangs together.'), f('sundarbans', 'Their land lies only 0 to 5 metres above the sea.')]),
  coast('mumbai', 'Mumbai', 'City on filled land', '#ffb36b', [19.05, 72.95], 0.62, 'Seven islands were joined into one city by filling the sea between them. The filled land is the lowest.',
    [['Colaba', 18.91, 72.81], ['Bandra', 19.06, 72.83], ['Borivali', 19.23, 72.86], ['Navi Mumbai', 19.03, 73.02], ['Thane', 19.2, 72.97]],
    [f('mumbai', 'Most of Mumbai lies only a few metres above the sea, so it floods again and again in the monsoon.'), f('mumbailand', 'The tide gauge at Apollo Bunder has measured the sea for more than 100 years.')]),
  coast('bangkok', 'Bangkok', 'City on soft clay', '#ff9fb2', [13.6, 100.55], 0.95, 'A huge city at the head of a shallow gulf, on land that sinks.',
    [['Bangkok', 13.75, 100.5], ['Samut Prakan', 13.6, 100.6], ['Samut Sakhon', 13.55, 100.27], ['Chonburi', 13.36, 100.98]],
    [f('bangkok', 'The land there sinks by about 10 mm a year on average.'), f('bangkokpast', 'It once sank by more than 10 cm a year in places.')]),
  coast('shanghai', 'Shanghai', 'Mouth of the Yangtze', '#ffd36b', [31.15, 121.5], 1.3, 'One of the largest cities of the world, on mud that the Yangtze brought.',
    [['Shanghai', 31.23, 121.47], ['Chongming', 31.62, 121.4], ['Suzhou', 31.3, 120.85], ['Pudong airport', 31.14, 121.8]],
    [f('shanghai', 'The city had sunk by about 1.69 metres when work against it began in 1963.'), f('shanghai', 'Pumping up water from under the ground was the main reason.')]),
  coast('nile', 'Nile Delta', 'River delta', '#a8e06b', [30.95, 31.1], 2.2, 'A green fan in the desert that feeds Egypt.',
    [['Alexandria', 31.2, 29.92], ['Rosetta', 31.4, 30.42], ['Damietta', 31.42, 31.81], ['Port Said', 31.26, 32.28], ['Cairo', 30.04, 31.24]],
    [f('niledelta', 'The north of the delta lies only about 1 metre above the sea.'), f('nile', 'Salt water moves into the fields. About half of the rise there comes from the land sinking.')]),
  coast('venice', 'Venice', 'City in a lagoon', '#8fd3ff', [45.4, 12.35], 0.9, 'A city on water, and round it wide fields that lie lower than the sea.',
    [['Venice', 45.437, 12.335], ['Chioggia', 45.22, 12.28], ['Jesolo', 45.51, 12.64], ['Padua', 45.41, 11.88], ['Treviso', 45.67, 12.24]],
    [f('mose', 'Since 2020 a row of gates can be raised out of the water when a tide of 110 cm or more is coming.'), f('mose', 'On 4 November 1966 the water stood 194 cm high and the city was flooded.')]),
  coast('netherlands', 'Netherlands', 'Land behind dikes', '#ff9d4d', [52.2, 4.9], 1.9, 'Much of this land is lower than the sea already. Dikes, dunes and pumps keep it dry; this picture leaves them out.',
    [['Amsterdam', 52.37, 4.9], ['Rotterdam', 51.92, 4.48], ['The Hague', 52.08, 4.3], ['Utrecht', 52.09, 5.12], ['Lelystad', 52.51, 5.47]],
    [f('dutch', 'About 26 % of the country lies below sea level.'), f('zuidplas', 'One of its lowest places, the Zuidplaspolder, lies 6.76 metres below it.')]),
  coast('newyork', 'New York', 'City of islands', '#b9a8ff', [40.68, -73.95], 0.55, 'Hills and rock in the middle, low shores and airports round it.',
    [['Manhattan', 40.78, -73.97], ['Brooklyn', 40.65, -73.95], ['JFK airport', 40.64, -73.78], ['Newark', 40.73, -74.17], ['Staten Island', 40.58, -74.15]],
    [f('sandy', 'Since 1900 the sea at the southern tip of Manhattan has risen by about a foot, 30 cm.'), f('battery', 'In 2012 Hurricane Sandy pushed the water there to a record 3.44 metres.')]),
  coast('miami', 'Miami and the Everglades', 'Flat coast', '#6be0d6', [25.75, -80.45], 1.1, 'A narrow line of cities between the ocean and a wide swamp, all of it low.',
    [['Miami', 25.77, -80.2], ['Everglades', 25.6, -80.85], ['Homestead', 25.47, -80.47], ['Fort Lauderdale', 26.12, -80.15]],
    [f('miami', 'The university has measured the sea at Virginia Key since 1994. It is rising, and very high tides now flood streets on sunny days.')]),
  // ─── how it works ─────────────────────────────────────────────────────────
  { id: 'greenhouse', mode: 'works', name: 'Greenhouse effect', kind: 'Drawn model', colour: '#ff9d6b',
    figures: [['Without it', 'about −18 °C'], ['With it', 'about 15 °C']],
    text: 'Yellow light from the Sun comes in, red heat goes out. Gases in the air stop part of the heat and send it back.',
    steps: [
      'No greenhouse gases: all heat escapes. The Earth would be frozen, about −18 °C on average.',
      'The natural amount, about 280 parts of carbon dioxide in a million: part of the heat comes back and Earth can live.',
      'Today, more than 420 parts in a million: more heat comes back than before, and the Earth warms.',
    ],
    ends: ['No gases', 'Today'],
    facts: [
      f('greenhouse', 'Without greenhouse gases the Earth would be about −18 °C on average instead of 15 °C.'),
      f('co2now', 'People have raised the carbon dioxide in the air by about 50 % since the 18th century.'),
      f('co2', 'Before factories there were about 280 parts of it in a million parts of air.'),
    ] },
  { id: 'water', mode: 'works', name: 'Water cycle', kind: 'Drawn model', colour: '#6bc8ff',
    figures: [['In the oceans', '96.5 % of all water'], ['In the air', 'about 9 days']],
    text: 'The same water goes round and round: sea, air, cloud, rain, river and back.',
    steps: [
      'The Sun warms the sea, and water rises as vapour that nobody can see.',
      'High up it is cold. The vapour turns into tiny drops: a cloud.',
      'Wind carries the clouds over the land, and mountains push them up.',
      'The drops grow heavy and fall, as rain below and as snow on the peaks.',
      'Rivers and water under the ground carry it back to the sea.',
    ],
    ends: ['Sea', 'Back to the sea'],
    facts: [
      f('water', 'The oceans hold about 96.5 % of all water on Earth.'),
      f('water', 'About 90 % of the water that rises into the air comes from the oceans.'),
      f('ninedays', 'A bit of water can stay in the ocean for thousands of years, but in the air only about nine days.'),
    ] },
  { id: 'cyclone', mode: 'works', name: 'Birth of a cyclone', kind: 'Drawn model', colour: '#c9d6ff',
    figures: [['Needs', 'sea of 26.5 °C or more'], ['Eye', '8 to 48 km wide']],
    text: 'Cyclone, hurricane and typhoon are names for the same storm. It is cut open here, so you can look inside.',
    steps: [
      'Over a warm sea, damp air rises and thunderclouds grow.',
      'More air streams in below. The turning Earth makes it curve, and the clouds begin to spin.',
      'A full cyclone: warm air climbs in the wall round the eye, and in the calm eye air sinks.',
      'Over land or cold water it loses its fuel and falls apart.',
    ],
    ends: ['Clouds', 'The end'],
    facts: [
      f('storm', 'It needs sea water of at least 27 °C, 80 °F, down to about 50 metres.'),
      f('stormspin', 'North of the equator these storms turn against the clock, south of it with the clock.'),
      f('equator', 'They cannot form within about 500 km of the equator, where the Earth’s turning does not curve the wind.'),
    ] },
]; // prettier-ignore
export const climateThing = (id: string) => CLIMATE_THINGS.find((t) => t.id === id) ?? null;
