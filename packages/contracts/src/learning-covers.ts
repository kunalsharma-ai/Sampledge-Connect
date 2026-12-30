import { isLearnBaseGenre, type LearnBaseGenre } from './learning-books.js';
import type { LearnNewsCat } from './learning-news.js';
import { learnNorm } from './learning-search.js';

/**
 * Covers of the Free E-Book Library and pictures of news without one (docs/learning-hub.md →
 * Covers). Our own 3D objects in front of our own 3D scenes: no publisher's cover is copied and no
 * machine writes anything. What stands on a cover is chosen from its title, then its subjects, then
 * its genre; the colours, scene, layout and letters follow from the genre and the book's id, so a
 * book always has the same cover.
 */
export const LEARN_ART = [
  'ship', 'chest', 'island', 'lighthouse', 'anchor', 'shipwheel', 'compass', 'globe', 'scroll', 'whale',
  'submarine', 'balloon', 'castle', 'crown', 'shield', 'helmet', 'cannon', 'lamp', 'wizardhat', 'potion',
  'nightmoon', 'candle', 'lantern', 'skull', 'magnifier', 'pipe', 'key', 'watch', 'chart', 'coins',
  'growcoin', 'vault', 'briefcase', 'towers', 'target', 'megaphone', 'chess', 'stairs', 'bulb', 'headgears',
  'brain', 'mountain', 'rocket', 'robot', 'chip', 'network', 'laptop', 'cloud', 'servers', 'lock',
  'aichip', 'drone', 'gears', 'crane', 'bridge', 'factory', 'train', 'plane', 'oilpump', 'atom',
  'flask', 'dna', 'microscope', 'telescope', 'planet', 'prism', 'magnet', 'solids', 'pisign', 'abacus',
  'stethoscope', 'heartbeat', 'pills', 'tree', 'leaf', 'turbine', 'wave', 'bear', 'rose', 'books',
  'openbook', 'gradcap', 'blocks', 'teddy', 'carousel', 'temple', 'column', 'scales', 'gavel', 'ballot',
  'dove', 'mask', 'palette', 'violin', 'note', 'quill', 'camera', 'filmreel', 'bubbles', 'letters',
  'envelope', 'teacup', 'cards', 'rabbit', 'horse', 'tiger', 'moonstar', 'chefpot', 'wheat', 'anvil',
  'pyramid', 'pagoda', 'tajdome', 'lotus', 'drum', 'flagglobe', 'pin', 'bird', 'fox', 'windmill',
  'cabin', 'gables', 'gingerhouse', 'gate', 'frame', 'storm', 'coil', 'cake', 'butterfly', 'elephant',
  'snowflake', 'tent', 'piano', 'eiffel', 'bigben', 'tricolour', 'dragon', 'umbrella', 'people', 'puzzle',
  'virus', 'drop', 'solar', 'battery', 'recycle', 'newspaper', 'phone', 'suitcase', 'hourglass', 'amphora',
  'ammonite', 'sword', 'rowboat', 'sunrise', 'zen', 'tools', 'dumbbell', 'emerald',
  'rath', 'shankh', 'dhanush', 'morpankh', 'pothi',
] as const; // prettier-ignore
export type LearnArt = (typeof LEARN_ART)[number];
export const isLearnArt = (v: string): v is LearnArt => (LEARN_ART as readonly string[]).includes(v); // prettier-ignore

export const LEARN_SCENES = [
  'podium', 'arch', 'hall', 'curtain', 'dunes', 'hills', 'peaks', 'forest', 'ocean', 'clouds',
  'night', 'space', 'skyline', 'circuit', 'cubes', 'spheres', 'ribbons', 'paper', 'crystals', 'shelves',
  'window', 'rays', 'leaves', 'cogs', 'steps', 'village', 'confetti', 'tiles', 'ruins',
] as const; // prettier-ignore
export type LearnScene = (typeof LEARN_SCENES)[number];

/** Shadow, light and accent. In a pale one the letters are dark. */
export const LEARN_TONES = {
  sapphire: ['#07152f', '#5fa8ff', '#ffd166'], royal: ['#160b3d', '#9a7bff', '#ffd27a'],
  ember: ['#2a0a06', '#ff8a4c', '#ffe08a'], wine: ['#2b0614', '#f0688f', '#ffd9a0'],
  pine: ['#04211a', '#4fd1a1', '#ffe28a'], lagoon: ['#03262e', '#46cfe0', '#ffe9a8'],
  gold: ['#2a1a04', '#f2b84b', '#fff1c4'], steel: ['#0e1722', '#9fb8d1', '#ffcf70'],
  orchid: ['#270a34', '#e08bff', '#ffe08f'], moss: ['#16210a', '#a9cf5a', '#fff0a6'],
  rust: ['#2b1007', '#dd8a5b', '#f7e3b0'], midnight: ['#05070f', '#5669c9', '#e8d9a0'],
  crimson: ['#2a0508', '#ff6b61', '#ffe3a3'], plum: ['#1f0b2e', '#b777d9', '#ffd6e7'],
  jade: ['#052420', '#74dcc0', '#fbe7a2'], cocoa: ['#1f120b', '#c99c74', '#f6e0b5'],
  arctic: ['#0a2036', '#a6dcff', '#fff2b8'], sunset: ['#2d0b2b', '#ff9a6a', '#ffe58f'],
  teal: ['#032628', '#3dc1b3', '#ffdf91'], graphite: ['#101114', '#a7adb8', '#ff9f6b'],
  cream: ['#c79a6b', '#fff5e2', '#9c2f1f'], blush: ['#dd8f97', '#fff0ee', '#8c1c4a'],
  sky: ['#6aaede', '#f2faff', '#0f4c91'], mint: ['#6fbf9c', '#f1fff6', '#0b5b43'],
  butter: ['#dfae48', '#fffbe6', '#8a3b0c'], lilac: ['#a58fd8', '#f8f3ff', '#4b2391'],
  sand: ['#c8a878', '#fdf6e8', '#23506b'], peach: ['#eda07c', '#fff3ea', '#7a2347'],
} as const satisfies Record<string, readonly [string, string, string]>; // prettier-ignore
export type LearnTone = keyof typeof LEARN_TONES;
const PALE: readonly LearnTone[] = ['cream', 'blush', 'sky', 'mint', 'butter', 'lilac', 'sand', 'peach']; // prettier-ignore
export const learnTonePale = (t: LearnTone) => PALE.includes(t);

/** `top`: letters above the object; `foot`: below it; `panel`: on a solid band; `plate`: in a frame. */
export const LEARN_LAYOUTS = ['top', 'foot', 'panel', 'plate'] as const;
export type LearnLayout = (typeof LEARN_LAYOUTS)[number];
export const LEARN_FACES = ['classic', 'elegant', 'roman', 'bold', 'modern', 'playful'] as const;
export type LearnFace = (typeof LEARN_FACES)[number];

/** The gilding: lines, a border, corners, a sun or none. */
export const LEARN_TRIMS = ['none', 'rule', 'border', 'corners', 'halo'] as const;
export type LearnTrim = (typeof LEARN_TRIMS)[number];

export interface LearnCover {
  hero: LearnArt;
  /** Smaller things around it. */
  side: LearnArt[];
  scene: LearnScene;
  tone: LearnTone;
  layout: LearnLayout;
  face: LearnFace;
  trim: LearnTrim;
  /** Mirrored scene and sides. */
  flip: boolean;
}

/** Words that name a thing. Stronger ones first: the first line that fits leads. */
const W = (s: string) => new RegExp(`\\b(?:${s})\\b`);
const WORDS: readonly (readonly [RegExp, readonly LearnArt[]])[] = [
  // Scriptures and epics of India: quiet things, whatever language their title is in.
  [W('ramayan(a|am)?|ramayan of valmiki|ramcharitmanas'), ['dhanush', 'lotus', 'candle']],
  [W('mahabharat(a|am)?|maha bharata'), ['shankh', 'rath', 'lotus']],
  [W('bhagavad gita|gita'), ['rath', 'morpankh', 'lotus']],
  [W('upanishads?|vedas?|puranas?'), ['pothi', 'lotus', 'candle']],
  [W('treasure|pirates?|buccaneers?'), ['chest', 'ship', 'island']],
  [W('whal(e|es|ing)|moby'), ['whale', 'ship']],
  [W('submarines?|underwater|leagues under'), ['submarine', 'whale']],
  [W('lighthouses?|coast'), ['lighthouse', 'wave']],
  [W('islands?|robinson crusoe|castaways?|shipwrecks?'), ['island', 'rowboat', 'ship']],
  [W('balloons?|eighty days'), ['balloon', 'globe']],
  [W('voyages?|sea|seas|sailors?|sailing|ships?|navy|naval|maritime|shipping|ocean travel'), ['ship', 'anchor', 'shipwheel']],
  [W('oceans?|marine|fisher(y|ies)|coral'), ['wave', 'whale', 'anchor']],
  [W('rivers?|boats?|canoe|lakes?'), ['rowboat', 'wave']],
  [W('vampires?|werewol(f|ves)|gothic'), ['nightmoon', 'candle', 'castle']],
  [W('ghosts?|haunted|horror|supernatural|occult'), ['lantern', 'nightmoon', 'candle']],
  [W('monsters?|frankenstein|electricity|electric(al)?'), ['coil', 'storm', 'bulb']],
  [W('detectives?|mystery|mysteries|sherlock|clue|crimes?|criminal|criminology|police'), ['magnifier', 'pipe', 'key']],
  [W('murders?|death|dying|mortality'), ['skull', 'hourglass', 'candle']],
  [W('secrets?|hidden|spies|espionage'), ['key', 'lock', 'lantern']],
  [W('alice|wonderland|looking glass'), ['rabbit', 'cards', 'teacup']],
  [W('rabbits?|hares?'), ['rabbit']],
  [W('dragons?|serpents?'), ['dragon', 'castle']],
  [W('fairy|fairies|witch(es)?|enchanted|gnomes?|elves'), ['gingerhouse', 'wizardhat', 'potion']],
  [W('magic|magicians?|wizards?|sorcer(y|ers?)|alchemy'), ['wizardhat', 'potion', 'emerald']],
  [W('genie|arabian nights|aladdin'), ['lamp', 'tajdome']],
  [W('knights?|chivalry|arthur|arthurian|crusades?'), ['shield', 'helmet', 'sword']],
  [W('castles?|medieval|middle ages|feudal'), ['castle', 'shield']],
  [W('kings?|queens?|princes?|princess(es)?|emperors?|empress|royal|monarchy|throne|courts? and courtiers'), ['crown', 'castle', 'chess']],
  [W('swords?|musketeers|duel|samurai|warriors?'), ['sword', 'helmet']],
  [W('wars?|military|army|armies|soldiers?|battles?|campaigns?|artillery|regiment'), ['cannon', 'helmet', 'shield']],
  [W('peace|reconciliation|nonviolence|pacifism'), ['dove', 'flagglobe']],
  [W('conflicts?|security|defen[cs]e|terrorism'), ['shield', 'flagglobe', 'lock']],
  [W('france|french|paris'), ['eiffel', 'tricolour']],
  [W('england|english|london|britain|british|scotland|ireland|irish'), ['bigben', 'teacup', 'umbrella']],
  [W('egypt|egyptian|pharaohs?|sahara'), ['pyramid', 'scroll']],
  [W('greece|greek|athens|rome|roman|romans|homer|iliad|odyssey'), ['temple', 'amphora', 'column']],
  [W('india|indian|hindu|hinduism|mughal|delhi|bengal|gandhi|sanskrit'), ['tajdome', 'lotus', 'scroll']],
  [W('china|chinese|japan|japanese|korea|korean|asia|asian|tokyo'), ['pagoda', 'lotus', 'umbrella']],
  [W('africa|african|nigeria|kenya|ghana'), ['sunrise', 'flagglobe', 'globe']],
  [W('buddh(a|ism|ist)|zen|meditation|mindfulness|yoga'), ['zen', 'lotus']],
  [W('spain|spanish|quixote|netherlands|dutch|holland'), ['windmill', 'ship']],
  [W('arctic|antarctic|polar|north pole|snow|winter|christmas|ice'), ['snowflake', 'cabin', 'bear']],
  [W('jungle|tigers?|lions?|safari'), ['tiger', 'tree', 'elephant']],
  [W('elephants?'), ['elephant']],
  [W('wolf|wolves|fox(es)?|dogs?'), ['fox', 'cabin']],
  [W('horses?|horsemanship|cavalry|cowboys?|ranch'), ['horse', 'tent']],
  [W('birds?|ornithology|poultry|wings'), ['bird']],
  [W('butterfl(y|ies)|insects?|bees?|entomology'), ['butterfly', 'leaf']],
  [W('camping|scouts?|wilderness|frontier|pioneers?|outdoor'), ['tent', 'cabin', 'mountain']],
  [W('mountains?|alps|everest|mountaineering|himalayas?'), ['mountain', 'tent']],
  [W('walden|woods?|forests?|forestry|trees?'), ['tree', 'cabin', 'leaf']],
  [W('gardens?|gardening|flowers?|botany|roses?'), ['rose', 'gate', 'butterfly']],
  [W('love|marriage|courtship|romance|brides?|wedding'), ['rose', 'envelope', 'violin']],
  [W('letters|correspondence|epistolary'), ['envelope', 'quill']],
  [W('diar(y|ies)|journals?|memoirs?|autobiograph(y|ies|ical)|reminiscences|recollections'), ['quill', 'openbook', 'watch']],
  [W('portraits?|picture of|aesthetics|galler(y|ies)'), ['frame', 'palette']],
  [W('houses?|homes?|gables|orphans?|housekeeping|mansion'), ['gables', 'key', 'lamp']],
  [W('village|farm life|country life|farmers?'), ['windmill', 'wheat']],
  [W('time|clocks?|chronology|punctual'), ['watch', 'hourglass']],
  [W('artificial intelligence|machine learning|neural|deep learning|generative ai|ai|algorithms?|algorithmic'), ['aichip', 'robot', 'network']],
  [W('robot(s|ics)?|automation|autonomous'), ['robot', 'gears']],
  [W('blockchain|crypto(graphy|currency)?|cyber(security)?|privacy|data protection'), ['lock', 'servers', 'network']],
  [W('programming|python|java(script)?|software|coding|computers?|computing|computational|web|html'), ['laptop', 'chip', 'cloud']],
  [W('data|databases?|statistics|statistical|analytics|big data'), ['chart', 'servers', 'network']],
  [W('internet|online|digital|networks?|telecommunications?|wireless|5g|connectivity'), ['network', 'phone', 'cloud']],
  [W('drones?|aerial'), ['drone']],
  [W('aviation|aircraft|flight|flying|air|aeronautics'), ['plane', 'cloud']],
  [W('rockets?|spaceflight|moon|mars|astronauts?|nasa'), ['rocket', 'planet']],
  [W('astronom(y|ical|ers?)|stars?|planets?|universe|cosmos|cosmology|galax(y|ies)|space'), ['telescope', 'planet', 'moonstar']],
  [W('quantum|atoms?|nuclear|particles?|physics'), ['atom', 'prism']],
  [W('optics|optical|light|lasers?|photonics?'), ['prism', 'bulb']],
  [W('magnet(s|ic|ism)?|electromagnetic'), ['magnet', 'coil']],
  [W('batter(y|ies)|energy storage|electric vehicles?|hydrogen'), ['battery', 'solar']],
  [W('solar|photovoltaic|sun'), ['solar', 'sunrise']],
  [W('renewables?|wind|energy transition|sustainab(le|ility)|green'), ['turbine', 'solar', 'leaf']],
  [W('oil|petroleum|gas|mining|coal'), ['oilpump', 'factory']],
  [W('chemistry|chemical|catalysis|polymers?|nanoparticles?'), ['flask', 'bubbles']],
  [W('genetics?|genomics?|genes?|dna|evolution|species|heredity|biotechnology'), ['dna', 'ammonite', 'microscope']],
  [W('virus(es)?|covid|pandemics?|infectious|microbiology|bacteria|epidemics?|immunology'), ['virus', 'microscope', 'pills']],
  [W('fossils?|dinosaurs?|geology|geological|paleontology|earth sciences?'), ['ammonite', 'mountain', 'globe']],
  [W('biology|biological|cells?|laboratory'), ['microscope', 'dna']],
  [W('nurs(e|es|ing)|clinical|patients?|surgery|hospitals?|medicine|medical'), ['stethoscope', 'heartbeat', 'pills']],
  [W('health|disease|cancer|diabetes|cardiovascular'), ['heartbeat', 'stethoscope', 'dumbbell']],
  [W('drugs?|pharmac(y|ology|eutical)'), ['pills', 'flask']],
  [W('exercise|fitness|sports?|athletics|physical education'), ['dumbbell', 'target']],
  [W('psycholog(y|ical)|mind|cognitive|cognition|consciousness|brain|neuro(science|logy)'), ['brain', 'headgears', 'puzzle']],
  [W('mental|emotions?|therapy|counsell?ing'), ['headgears', 'puzzle', 'heartbeat']],
  [W('mathematics|mathematical|algebra|calculus|equations?'), ['pisign', 'solids', 'abacus']],
  [W('geometry|geometric|topology'), ['solids', 'prism']],
  [W('arithmetic|numbers?|accounting|bookkeeping'), ['abacus', 'coins']],
  [W('money|banks?|banking|finance|financial|investment|investing|wealth|capital'), ['coins', 'vault', 'growcoin']],
  [W('econom(y|ies|ic|ics)|trade|commerce|markets?|globali[sz]ation'), ['chart', 'growcoin', 'globe']],
  [W('marketing|advertising|selling|sales|salesmanship|branding'), ['megaphone', 'target', 'phone']],
  [W('entrepreneur(s|ship|ial)?|startups?|innovation|inventions?|inventors?'), ['bulb', 'rocket', 'stairs']],
  [W('management|leadership|strategy|strategic|organi[sz]ations?'), ['chess', 'briefcase', 'target']],
  [W('business|corporate|compan(y|ies)|industry|industrial'), ['briefcase', 'towers', 'factory']],
  [W('success|self help|character|conduct of life|efficiency|ambition'), ['stairs', 'mountain', 'target']],
  [W('justice|equality|equity|ethics?|ethical|human rights|discrimination'), ['scales', 'people']],
  [W('laws?|legal|legislation|constitution(al)?|courts?|judicial|regulation'), ['gavel', 'scales', 'column']],
  [W('elections?|democracy|democratic|voting|suffrage'), ['ballot', 'megaphone']],
  [W('politic(s|al)|government|governance|state|states|policy|policies|parliament|diplomacy|international relations'), ['column', 'flagglobe', 'ballot']],
  [W('revolution|communism|socialism|labou?r|workers|slavery'), ['anvil', 'megaphone', 'people']],
  [W('cit(y|ies)|urban|housing|metropolitan|new york'), ['towers', 'crane', 'pin']],
  [W('architecture|buildings?|construction|concrete|structural'), ['crane', 'column', 'bridge']],
  [W('bridges?|infrastructure|civil engineering'), ['bridge', 'crane']],
  [W('railways?|railroads?|trains?|transport(ation)?|mobility|logistics|traffic'), ['train', 'pin', 'plane']],
  [W('machines?|machinery|mechanical|mechanics|manufacturing|steam|engines?'), ['gears', 'factory', 'tools']],
  [W('metals?|steel|iron|alloys?|materials|blacksmith(ing)?'), ['anvil', 'gears', 'solids']],
  [W('engineering|engineers?|technolog(y|ies|ical)'), ['gears', 'drone', 'tools']],
  [W('climate|global warming|weather|meteorology|carbon|atmospher(e|ic)'), ['cloud', 'turbine', 'globe']],
  [W('storms?|heights|disasters?|earthquakes?|floods?|risk'), ['storm', 'umbrella']],
  [W('water|hydrology|irrigation|wastewater|hydraulic'), ['drop', 'wave']],
  [W('waste|recycling|circular|pollution'), ['recycle', 'leaf']],
  [W('environment(al)?|ecolog(y|ical)|ecosystems?|biodiversity|conservation|nature|natural history'), ['leaf', 'tree', 'bird']],
  [W('plants?|agricultur(e|al)|farming|crops?|soils?|grain|food security'), ['wheat', 'leaf', 'windmill']],
  [W('cook(ing|ery|book)?|recipes?|food|nutrition|baking|kitchen|dinner'), ['chefpot', 'cake', 'wheat']],
  [W('tea|coffee|etiquette|manners'), ['teacup']],
  [W('music|musical|songs?|opera|composers?|violin|beethoven|mozart|bach'), ['violin', 'note', 'piano', 'drum']],
  [W('theat(re|er)|drama|plays?|tragedy|comed(y|ies)|shakespeare|actors?'), ['mask', 'crown']],
  [W('films?|cinema|movies?|television|video'), ['filmreel', 'camera']],
  [W('photograph(y|s|ic)?|visual'), ['camera', 'frame']],
  [W('painting|painters?|arts?|artists?|drawing|design|sculpture|museums?'), ['palette', 'frame']],
  [W('news|newspapers?|journalism|journalists?|media|press'), ['newspaper', 'megaphone', 'phone']],
  [W('communications?|dialogue|conversation|social media|speech|rhetoric'), ['bubbles', 'megaphone']],
  [W('languages?|linguistics?|grammar|translation|vocabulary|writing|phonetics|multilingual'), ['letters', 'bubbles', 'quill']],
  [W('poems?|poetry|poets?|sonnets?|verse|ballads?'), ['quill', 'rose', 'moonstar']],
  [W('dictionar(y|ies)|encyclop(a?edia|edic)|handbook|manual|reference|libraries|library|bibliography|publishing|books?'), ['books', 'openbook']],
  [W('teach(ing|ers?)?|learning|education(al)?|schools?|students?|universit(y|ies)|higher education|curriculum|pedagogy|classroom'), ['gradcap', 'openbook', 'books']],
  [W('children|childhood|kids|youth|early years'), ['blocks', 'teddy', 'carousel']],
  [W('toys?|nursery|rhymes'), ['teddy', 'carousel', 'blocks']],
  [W('famil(y|ies)|women|gender|communit(y|ies)|society|social|migrat(ion|ion)|migrants?|refugees?|identity'), ['people', 'puzzle', 'suitcase']],
  [W('travels?|travell?ers?|tourism|journeys?|description and travel|expeditions?|explor(ation|ers?|ing)|discovery'), ['compass', 'suitcase', 'globe']],
  [W('geograph(y|ical|ies)|maps?|atlas|cartography|world|global|international'), ['globe', 'pin', 'compass']],
  [W('philosoph(y|ical|ers?)|plato|aristotle|socrates|stoics?|stoicism|metaphysics|logic|republic'), ['column', 'temple', 'scroll']],
  [W('archaeolog(y|ical)|antiquit(y|ies)|ancient|heritage|civili[sz]ations?'), ['amphora', 'pyramid', 'temple']],
  [W('myth(s|ology)?|legends?|folklore|fables?|epics?|sagas?'), ['amphora', 'lamp', 'dragon']],
  [W('games?|gaming|chess|cards'), ['chess', 'cards', 'puzzle']],
  [W('art of war|power|tactics'), ['chess', 'shield']],
  [W('crafts?|carpentry|woodwork|repair|building|making|handicraft|sewing|knitting'), ['tools', 'gears']],
  [W('future|foresight|tomorrow|transformations?|transition'), ['sunrise', 'rocket', 'hourglass']],
  [W('histor(y|ical|ies)|centur(y|ies)|past'), ['scroll', 'hourglass', 'column']],
  [W('sciences?|scientific|research|experiments?'), ['microscope', 'flask', 'atom']],
  [W('faith|theology|religions?|religious|spiritual(ity)?|god|church|christian(ity)?|islam(ic)?|bible|prayers?'), ['sunrise', 'candle', 'dove']],
]; // prettier-ignore

type Look = readonly [
  arts: readonly LearnArt[],
  scenes: readonly LearnScene[],
  tones: readonly LearnTone[],
  faces: readonly LearnFace[],
];
const LOOKS: Record<LearnBaseGenre, Look> = {
  classics: [['rose', 'quill', 'envelope', 'candle', 'watch', 'gables', 'teacup', 'frame', 'violin', 'key', 'umbrella', 'lantern'], ['hall', 'curtain', 'arch', 'window', 'village', 'paper'], ['wine', 'gold', 'cream', 'midnight', 'cocoa', 'jade', 'blush'], ['classic', 'roman', 'elegant']],
  fiction: [['envelope', 'key', 'umbrella', 'openbook', 'rose', 'train', 'suitcase', 'teacup', 'gables', 'moonstar', 'lamp', 'watch'], ['window', 'village', 'hills', 'clouds', 'skyline', 'curtain'], ['plum', 'sunset', 'royal', 'teal', 'peach', 'sapphire', 'lilac'], ['elegant', 'classic', 'modern']],
  mystery: [['magnifier', 'pipe', 'key', 'lantern', 'candle', 'nightmoon', 'watch', 'umbrella', 'lock'], ['night', 'window', 'hall', 'forest', 'skyline', 'ruins'], ['midnight', 'steel', 'graphite', 'crimson', 'royal', 'jade'], ['bold', 'classic', 'roman']],
  adventure: [['compass', 'ship', 'island', 'mountain', 'balloon', 'chest', 'tent', 'shipwheel', 'horse', 'anchor'], ['ocean', 'peaks', 'dunes', 'hills', 'clouds', 'forest'], ['ember', 'lagoon', 'gold', 'sapphire', 'moss', 'sand', 'rust'], ['bold', 'classic', 'roman']],
  fantasy: [['dragon', 'castle', 'wizardhat', 'potion', 'emerald', 'sword', 'lamp', 'moonstar', 'gate'], ['crystals', 'forest', 'night', 'clouds', 'ruins', 'peaks'], ['royal', 'orchid', 'pine', 'plum', 'lagoon', 'midnight', 'lilac'], ['roman', 'classic', 'elegant']],
  poetry: [['quill', 'rose', 'moonstar', 'bird', 'butterfly', 'lotus', 'violin', 'dove', 'leaf', 'sunrise'], ['ribbons', 'clouds', 'leaves', 'paper', 'hills', 'curtain'], ['blush', 'orchid', 'wine', 'lilac', 'jade', 'sunset', 'peach'], ['elegant', 'classic']],
  children: [['teddy', 'carousel', 'balloon', 'rabbit', 'blocks', 'gingerhouse', 'fox', 'elephant', 'cake', 'butterfly', 'bear', 'bird'], ['confetti', 'clouds', 'village', 'hills', 'spheres', 'forest'], ['sky', 'butter', 'mint', 'peach', 'lilac', 'blush', 'lagoon', 'orchid'], ['playful', 'modern']],
  folktales: [['elephant', 'tiger', 'fox', 'bird', 'tree', 'lantern', 'lamp', 'moonstar', 'rabbit', 'butterfly'], ['forest', 'village', 'hills', 'night', 'leaves', 'clouds'], ['ember', 'moss', 'butter', 'jade', 'sunset', 'orchid', 'teal'], ['playful', 'classic', 'elegant']],
  mythology: [['lotus', 'lamp', 'temple', 'sunrise', 'scroll', 'gate', 'moonstar', 'column', 'leaf'], ['rays', 'arch', 'peaks', 'clouds', 'leaves', 'hall'], ['gold', 'ember', 'wine', 'royal', 'midnight', 'sunset', 'jade'], ['roman', 'elegant', 'classic']],
  comics: [['bubbles', 'rocket', 'mask', 'robot', 'dragon', 'target', 'camera', 'palette', 'megaphone'], ['rays', 'confetti', 'skyline', 'space', 'cubes', 'spheres'], ['crimson', 'butter', 'sky', 'orchid', 'sunset', 'sapphire', 'lagoon'], ['playful', 'bold']],
  biography: [['quill', 'watch', 'frame', 'crown', 'openbook', 'horse', 'column', 'envelope', 'stairs'], ['hall', 'window', 'arch', 'podium', 'rays', 'steps'], ['cocoa', 'steel', 'gold', 'sand', 'sapphire', 'pine'], ['classic', 'modern', 'roman']],
  history: [['scroll', 'hourglass', 'column', 'castle', 'cannon', 'shield', 'amphora', 'crown', 'helmet', 'pyramid'], ['ruins', 'arch', 'dunes', 'hall', 'paper', 'village'], ['rust', 'gold', 'cocoa', 'sand', 'crimson', 'moss', 'cream'], ['roman', 'classic', 'bold']],
  geography: [['globe', 'compass', 'pin', 'mountain', 'suitcase', 'ship', 'balloon', 'train', 'flagglobe'], ['hills', 'peaks', 'ocean', 'dunes', 'clouds', 'village'], ['lagoon', 'pine', 'sky', 'ember', 'sand', 'teal'], ['modern', 'bold', 'classic']],
  culture: [['mask', 'people', 'puzzle', 'letters', 'globe', 'amphora', 'openbook', 'flagglobe', 'violin'], ['tiles', 'arch', 'village', 'ribbons', 'confetti', 'ruins'], ['ember', 'orchid', 'teal', 'rust', 'peach', 'gold'], ['modern', 'elegant', 'classic']],
  philosophy: [['column', 'temple', 'scroll', 'bulb', 'hourglass', 'zen', 'scales', 'openbook', 'sunrise', 'lotus'], ['arch', 'steps', 'podium', 'clouds', 'ruins', 'rays'], ['steel', 'sand', 'plum', 'cream', 'midnight', 'jade'], ['roman', 'elegant', 'classic']],
  psychology: [['brain', 'headgears', 'puzzle', 'heartbeat', 'people', 'bubbles', 'prism'], ['spheres', 'ribbons', 'clouds', 'podium', 'steps', 'window'], ['plum', 'lilac', 'teal', 'sunset', 'sapphire', 'peach'], ['modern', 'elegant']],
  growth: [['stairs', 'mountain', 'target', 'sunrise', 'bulb', 'dumbbell', 'key', 'rocket', 'watch'], ['steps', 'peaks', 'rays', 'hills', 'podium', 'clouds'], ['sunset', 'butter', 'ember', 'teal', 'sky', 'gold'], ['bold', 'modern']],
  business: [['briefcase', 'chess', 'towers', 'chart', 'target', 'bulb', 'stairs', 'growcoin', 'puzzle'], ['skyline', 'podium', 'cubes', 'steps', 'rays', 'ribbons'], ['sapphire', 'steel', 'gold', 'midnight', 'teal', 'graphite'], ['bold', 'modern']],
  marketing: [['megaphone', 'target', 'phone', 'chart', 'bulb', 'bubbles', 'camera'], ['rays', 'spheres', 'confetti', 'podium', 'cubes', 'ribbons'], ['crimson', 'sunset', 'orchid', 'butter', 'teal', 'peach'], ['bold', 'modern', 'playful']],
  finance: [['coins', 'vault', 'growcoin', 'chart', 'scales', 'towers', 'abacus'], ['podium', 'skyline', 'cubes', 'steps', 'arch', 'rays'], ['pine', 'gold', 'jade', 'midnight', 'steel', 'mint'], ['bold', 'modern', 'roman']],
  technology: [['laptop', 'chip', 'cloud', 'network', 'servers', 'phone', 'lock', 'robot', 'drone'], ['circuit', 'cubes', 'spheres', 'skyline', 'ribbons', 'podium'], ['sapphire', 'royal', 'lagoon', 'graphite', 'teal', 'orchid'], ['modern', 'bold']],
  ai: [['aichip', 'robot', 'network', 'brain', 'servers', 'headgears', 'chip'], ['circuit', 'spheres', 'cubes', 'ribbons', 'space', 'crystals'], ['royal', 'orchid', 'sapphire', 'lagoon', 'midnight', 'plum'], ['modern', 'bold']],
  engineering: [['gears', 'crane', 'bridge', 'drone', 'tools', 'train', 'factory', 'robot', 'turbine'], ['cogs', 'cubes', 'skyline', 'steps', 'podium', 'circuit'], ['ember', 'steel', 'graphite', 'rust', 'sapphire', 'butter'], ['bold', 'modern']],
  science: [['atom', 'flask', 'microscope', 'dna', 'telescope', 'magnet', 'prism', 'ammonite', 'planet'], ['spheres', 'crystals', 'space', 'podium', 'ribbons', 'rays'], ['lagoon', 'sapphire', 'royal', 'jade', 'arctic', 'orchid', 'mint'], ['modern', 'bold']],
  maths: [['pisign', 'solids', 'abacus', 'prism', 'puzzle', 'chart'], ['cubes', 'spheres', 'crystals', 'steps', 'podium', 'tiles'], ['teal', 'sapphire', 'plum', 'arctic', 'sky', 'graphite'], ['modern', 'bold']],
  health: [['stethoscope', 'heartbeat', 'pills', 'dna', 'dumbbell', 'virus', 'microscope', 'people'], ['spheres', 'ribbons', 'podium', 'clouds', 'window', 'arch'], ['crimson', 'mint', 'sky', 'teal', 'blush', 'sapphire'], ['modern', 'elegant']],
  environment: [['leaf', 'tree', 'turbine', 'solar', 'recycle', 'drop', 'globe', 'bird', 'bear', 'wave'], ['forest', 'hills', 'leaves', 'ocean', 'peaks', 'clouds'], ['pine', 'moss', 'mint', 'jade', 'lagoon', 'sky'], ['modern', 'bold', 'elegant']],
  politics: [['column', 'ballot', 'gavel', 'scales', 'flagglobe', 'megaphone', 'dove', 'chess'], ['arch', 'steps', 'podium', 'skyline', 'hall', 'rays'], ['crimson', 'sapphire', 'steel', 'midnight', 'sand', 'graphite'], ['bold', 'roman', 'modern']],
  education: [['gradcap', 'openbook', 'books', 'blocks', 'bulb', 'puzzle', 'letters', 'abacus'], ['shelves', 'steps', 'window', 'podium', 'spheres', 'paper'], ['teal', 'butter', 'sapphire', 'peach', 'sky', 'plum'], ['modern', 'bold', 'classic']],
  language: [['letters', 'bubbles', 'quill', 'openbook', 'envelope', 'books'], ['paper', 'ribbons', 'spheres', 'shelves', 'clouds', 'tiles'], ['sky', 'orchid', 'teal', 'butter', 'lilac', 'ember'], ['modern', 'elegant']],
  reference: [['books', 'openbook', 'magnifier', 'globe', 'key', 'bulb'], ['shelves', 'podium', 'paper', 'hall', 'arch', 'cubes'], ['cocoa', 'steel', 'sapphire', 'cream', 'pine', 'graphite'], ['classic', 'modern', 'roman']],
  arts: [['palette', 'violin', 'piano', 'note', 'mask', 'frame', 'camera', 'filmreel'], ['curtain', 'ribbons', 'podium', 'hall', 'confetti', 'arch'], ['orchid', 'wine', 'ember', 'plum', 'gold', 'blush', 'royal'], ['elegant', 'modern', 'classic']],
  hobbies: [['chefpot', 'cake', 'tools', 'wheat', 'teacup', 'tent', 'puzzle', 'cards', 'bird'], ['tiles', 'window', 'hills', 'village', 'leaves', 'podium'], ['butter', 'ember', 'mint', 'peach', 'rust', 'moss', 'cream'], ['playful', 'modern', 'classic']],
}; // prettier-ignore

/** Chosen one by one: the books people look for first. */
const own = (
  hero: LearnArt,
  side: LearnArt[],
  scene: LearnScene,
  tone: LearnTone,
  layout: LearnLayout,
  face: LearnFace,
): LearnCover => ({
  hero,
  side,
  scene,
  tone,
  layout,
  face,
  trim: LEARN_TRIMS[1 + (hero.length % 4)]!,
  flip: false,
});
const PICKED: Readonly<Record<string, LearnCover>> = {
  'pg-84': own('coil', ['storm'], 'ruins', 'jade', 'top', 'bold'),
  'pg-103': own('balloon', ['globe'], 'clouds', 'sunset', 'top', 'classic'),
  'pg-120': own('chest', ['ship'], 'ocean', 'gold', 'foot', 'roman'),
  'pg-174': own('frame', ['rose'], 'curtain', 'wine', 'foot', 'elegant'),
  'pg-236': own('tiger', ['tree'], 'forest', 'moss', 'top', 'bold'),
  'pg-271': own('horse', [], 'hills', 'cocoa', 'top', 'classic'),
  'pg-289': own('rowboat', ['tree'], 'leaves', 'pine', 'top', 'classic'),
  'pg-345': own('nightmoon', ['candle'], 'night', 'crimson', 'foot', 'roman'),
  'pg-768': own('storm', ['tree'], 'hills', 'steel', 'foot', 'elegant'),
  'pg-996': own('windmill', ['horse'], 'dunes', 'ember', 'top', 'classic'),
  'pg-1184': own('ship', ['chest'], 'ocean', 'midnight', 'plate', 'roman'),
  'pg-1232': own('crown', ['chess'], 'hall', 'gold', 'plate', 'roman'),
  'pg-1342': own('rose', ['envelope'], 'window', 'blush', 'top', 'elegant'),
  'pg-1400': own('cake', ['watch'], 'window', 'cocoa', 'foot', 'classic'),
  'pg-2600': own('cannon', ['dove'], 'clouds', 'steel', 'panel', 'roman'),
  'pg-2680': own('column', ['hourglass'], 'arch', 'sand', 'top', 'roman'),
  'pg-2701': own('whale', ['ship'], 'ocean', 'sapphire', 'top', 'bold'),
  'pg-15': own('whale', ['anchor'], 'ocean', 'lagoon', 'foot', 'roman'),
  'pg-2388': own('rath', ['morpankh'], 'rays', 'gold', 'plate', 'elegant'),
  'pg-11': own('rabbit', ['cards', 'teacup'], 'forest', 'lilac', 'top', 'playful'),
  'pg-12': own('chess', ['rabbit', 'cards'], 'tiles', 'plum', 'foot', 'playful'),
  'pg-45': own('gables', ['tree'], 'hills', 'mint', 'top', 'elegant'),
  'pg-55': own('emerald', ['balloon'], 'crystals', 'pine', 'foot', 'playful'),
  'pg-74': own('rowboat', ['cabin'], 'village', 'butter', 'top', 'playful'),
  'pg-98': own('bigben', ['eiffel'], 'skyline', 'rust', 'foot', 'classic'),
  'pg-108': own('pipe', ['key'], 'window', 'graphite', 'panel', 'bold'),
  'pg-113': own('gate', ['key', 'rose'], 'leaves', 'mint', 'foot', 'elegant'),
  'pg-132': own('sword', ['pagoda'], 'peaks', 'crimson', 'plate', 'bold'),
  'pg-135': own('tricolour', ['candle'], 'village', 'sapphire', 'foot', 'roman'),
  'pg-164': own('submarine', ['whale'], 'ocean', 'teal', 'foot', 'bold'),
  'pg-205': own('cabin', ['tree'], 'forest', 'moss', 'panel', 'classic'),
  'pg-514': own('piano', ['umbrella'], 'window', 'peach', 'top', 'elegant'),
  'pg-1080': own('quill', ['teacup'], 'paper', 'cream', 'plate', 'classic'),
  'pg-1228': own('ammonite', ['bird'], 'leaves', 'pine', 'plate', 'classic'),
  'pg-1260': own('candle', ['gables'], 'hall', 'plum', 'top', 'elegant'),
  'pg-1497': own('temple', ['scroll'], 'steps', 'sapphire', 'top', 'roman'),
  'pg-1661': own('magnifier', ['pipe'], 'night', 'steel', 'top', 'bold'),
  'pg-2591': own('gingerhouse', ['lantern'], 'forest', 'orchid', 'top', 'playful'),
  'pg-7164': own('rowboat', ['lotus'], 'rays', 'peach', 'foot', 'elegant'),
  // The great books of India: a chariot, a conch, a bow, a peacock feather, a palm-leaf book. No
  // face of a god or a hero is drawn.
  'mg-hi-gita': own('rath', ['morpankh', 'shankh'], 'dunes', 'sunset', 'top', 'classic'),
  'mg-hi-ramcharitmanas': own('dhanush', ['lotus', 'pothi'], 'forest', 'pine', 'top', 'classic'),
  'pg-24869': own('dhanush', ['lotus'], 'leaves', 'jade', 'plate', 'elegant'),
  'mg-hi-mahabharat': own('shankh', ['rath', 'dhanush'], 'clouds', 'crimson', 'top', 'classic'),
  'pg-19630': own('shankh', ['dhanush'], 'peaks', 'wine', 'foot', 'elegant'),
  'pg-15474': own('shankh', ['rath'], 'hall', 'royal', 'plate', 'roman'),
  'pg-15475': own('rath', ['dhanush'], 'peaks', 'ember', 'plate', 'roman'),
  'pg-15476': own('dhanush', ['shankh'], 'clouds', 'steel', 'plate', 'roman'),
  'pg-15477': own('pothi', ['shankh'], 'steps', 'sapphire', 'plate', 'roman'),
  'mg-hi-ashtavakra': own('lotus', ['lamp', 'pothi'], 'night', 'midnight', 'top', 'classic'),
  'mg-en-ashtavakra': own('lotus', ['candle'], 'arch', 'orchid', 'plate', 'elegant'),
  'mg-hi-chanakya': own('pothi', ['quill', 'coins'], 'hall', 'rust', 'top', 'classic'),
  'mg-en-chanakya': own('pothi', ['scales'], 'arch', 'teal', 'plate', 'roman'),
}; // prettier-ignore

/** A steady row of numbers from an id (mulberry32 over FNV-1a). */
function dice(seed: string) {
  let h = 2166136261;
  for (const c of seed) h = Math.imul(h ^ c.codePointAt(0)!, 16777619);
  return () => {
    h = (h + 0x6d2b79f5) | 0;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const words = (s: string) => learnNorm(s).replace(/[^a-z0-9]+/g, ' ');
/** Up to three groups of things the words name, the strongest first. */
const named = (s: string) => WORDS.filter(([re]) => re.test(s)).slice(0, 3).map(([, a]) => a); // prettier-ignore

/**
 * A people, a faith or a grave matter. A toy, a weapon, an animal or money beside such words would be
 * a cliché or an insult, so only quiet things stand there.
 */
const GRAVE =
  /\b(african americans?|black (people|women|men|history|lives|life)|blacks|negro(es)?|colou?red|slaves?|slavery|enslaved|racial|racis[mt]s?|races?|ethnic(ity)?|ethnolog(y|ical)|indigenous|aborigin(es|als?)|native americans?|indians of|tribes?|tribal|jew(s|ish|ry)?|judaism|antisemitism|islam(ic)?|muslims?|mosques?|hajj|quran|qur an|roma|gyps(y|ies)|immigrants?|migrants?|refugees?|asylum|minorit(y|ies)|coloni(al|alism|zation)|genocides?|holocaust|massacres?|rape|sexual|violence|violent|abuse|suicides?|murders?|killed|killings?|deaths?|dead|terror(ism|ist)?|victims?|torture|famine|earthquakes?|gays?|lesbians?|transgender|queer|disabilit(y|ies)|disabled)\b/;
const QUIET: readonly LearnArt[] = ['openbook', 'books', 'scroll', 'quill', 'candle', 'dove', 'column', 'lamp', 'sunrise', 'lantern', 'scales', 'gate', 'envelope', 'tree']; // prettier-ignore

/** A sad or delicate subject, told by its English words. */
export const learnGrave = (text: string) => GRAVE.test(words(text));

function compose(
  id: string,
  about: readonly string[],
  look: Look,
  never?: ReadonlySet<LearnArt>,
): LearnCover {
  const roll = dice(id);
  const one = <T>(list: readonly T[]): T => list[Math.floor(roll() * list.length)]!;
  const [arts_, scenes, tones, faces] = look;
  const grave = GRAVE.test(words(about.join(' ')));
  const arts = grave ? QUIET : arts_;
  const groups = about
    .flatMap((a) => named(words(a)))
    .map((g) => g.filter((a) => !never?.has(a) && (!grave || QUIET.includes(a))))
    .filter((g) => g.length);
  const hero = one(groups[0] ?? arts);
  // Around it: something else the words name, then what suits the genre.
  const near = [...new Set([...groups.flat(), ...arts])].filter((a) => a !== hero);
  const n = roll() < 0.25 ? 0 : roll() < 0.72 ? 1 : 2;
  const side: LearnArt[] = [];
  while (side.length < n) {
    const a = one(near.slice(0, Math.max(6, groups.flat().length)));
    if (!side.includes(a)) side.push(a);
  }
  return {
    hero,
    side,
    scene: one(scenes),
    tone: one(tones),
    layout: one(LEARN_LAYOUTS),
    face: one(faces),
    trim: one(LEARN_TRIMS),
    flip: roll() < 0.5,
  };
}
/** `text`: the subjects, as the library keeps them. */
export function learnCover(b: {
  id: string;
  title: string;
  text: string;
  genres: readonly string[];
  look?: LearnBaseGenre;
}): LearnCover {
  const look = b.look ?? b.genres.find(isLearnBaseGenre) ?? 'reference';
  return PICKED[b.id] ?? compose(`${b.id} 2`, [b.title, b.text], LOOKS[look]);
}
/**
 * Pictures for one chapter: those of the cover first, then others that suit the book, so every
 * chapter opens a little differently and always the same way.
 */
export function learnChapterArt(b: Parameters<typeof learnCover>[0], n: number): LearnArt[] {
  const c = learnCover(b);
  const look = b.look ?? b.genres.find(isLearnBaseGenre) ?? 'reference';
  const more = GRAVE.test(words(`${b.title} ${b.text}`)) ? QUIET : LOOKS[look][0];
  const roll = dice(`${b.id} chapters`);
  const rest = more.map((a) => [roll(), a] as const).sort((x, y) => x[0] - y[0]);
  const all = [...new Set([c.hero, ...c.side, ...rest.map(([, a]) => a)])];
  return all.map((_, i) => all[(n + i) % all.length]!);
}
export const learnCoverKey = (c: LearnCover) =>
  [c.hero, ...c.side, c.scene, c.tone, c.layout, c.face, c.trim, c.flip].join(' ');

/** Toys and fairy tales would mock a serious story. */
const NOT_IN_NEWS: ReadonlySet<LearnArt> = new Set<LearnArt>(['castle', 'dragon', 'wizardhat', 'potion', 'nightmoon', 'skull', 'teddy', 'carousel', 'rabbit', 'cards', 'cannon', 'helmet', 'chest', 'island', 'moonstar', 'rose', 'balloon']); // prettier-ignore

/** News wears the clothes of the genre nearest to its category. */
const NEWS_LOOKS: Record<LearnNewsCat, LearnBaseGenre> = {
  world: 'geography', national: 'politics', business: 'business', finance: 'finance',
  startups: 'growth', marketing: 'marketing', technology: 'technology', science: 'science',
  space: 'ai', health: 'health', education: 'education', careers: 'business',
  environment: 'environment', agriculture: 'environment', politics: 'politics', culture: 'culture',
  sports: 'growth', entertainment: 'arts', travel: 'geography',
}; // prettier-ignore
export const LEARN_CAT_ART: Record<LearnNewsCat, LearnArt> = {
  world: 'globe', national: 'column', business: 'briefcase', finance: 'coins', startups: 'rocket',
  marketing: 'megaphone', technology: 'chip', science: 'atom', space: 'telescope', health: 'heartbeat',
  education: 'gradcap', careers: 'stairs', environment: 'leaf', agriculture: 'wheat', politics: 'ballot',
  culture: 'column', sports: 'target', entertainment: 'mask', travel: 'suitcase',
}; // prettier-ignore
export const LEARN_GENRE_ART: Record<LearnBaseGenre, LearnArt> = {
  classics: 'rose', fiction: 'openbook', mystery: 'magnifier', adventure: 'compass', fantasy: 'dragon',
  poetry: 'quill', children: 'teddy', folktales: 'elephant', mythology: 'lotus', comics: 'bubbles', biography: 'frame', history: 'hourglass', geography: 'globe',
  culture: 'mask', philosophy: 'column', psychology: 'brain', growth: 'stairs', business: 'briefcase',
  marketing: 'megaphone', finance: 'coins', technology: 'laptop', ai: 'aichip', engineering: 'gears',
  science: 'atom', maths: 'pisign', health: 'stethoscope', environment: 'tree', politics: 'scales',
  education: 'gradcap', language: 'letters', reference: 'books', arts: 'palette', hobbies: 'chefpot',
}; // prettier-ignore
export const learnLookTone = (g: LearnBaseGenre): LearnTone => LOOKS[g][2][0]!;
export const learnLookScene = (g: LearnBaseGenre): LearnScene => LOOKS[g][1][0]!;
export const learnCatLook = (c: LearnNewsCat): LearnBaseGenre => NEWS_LOOKS[c];
/** A picture for an article that has none of its own. Only English words are read. */
export function learnNewsArt(i: {
  id: string;
  title: string;
  topics?: readonly string[];
  cats: readonly LearnNewsCat[];
}): LearnCover {
  const cat = i.cats[0] ?? 'world';
  const [, scenes, tones, faces] = LOOKS[NEWS_LOOKS[cat]];
  const c = compose(i.id, [i.title, (i.topics ?? []).join(' ')], [[LEARN_CAT_ART[cat], ...LOOKS[NEWS_LOOKS[cat]][0].slice(0, 4)], scenes, tones.filter((t) => !learnTonePale(t)), faces], NOT_IN_NEWS); // prettier-ignore
  return { ...c, layout: 'top' };
}
