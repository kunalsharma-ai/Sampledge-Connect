/**
 * The colours of the Trinity Theme Studio (docs/trinity-themes.md): named tones, 30 themes in
 * five collections, and ready-made three-zone combinations. A theme or combination is one tone
 * per zone plus how each background is drawn; `resolveZone` turns that into a full palette.
 *
 * Collection ids match `ZONE_COLLECTIONS` in @sampledge/contracts.
 */
export interface ZoneTone {
  name: string;
  /** The panel's own colour. */
  bg: string;
  accent: string;
  accent2: string;
}
const T = (name: string, bg: string, accent: string, accent2: string): ZoneTone => ({
  name,
  bg,
  accent,
  accent2,
});

export const ZONE_TONES = {
  // Blues
  'royal-blue': T('Royal Blue', '#1E3A9E', '#8FB4FF', '#F5C76B'),
  sapphire: T('Sapphire', '#0F3FA6', '#7CC4FF', '#A5B4FC'),
  'deep-navy': T('Deep Navy', '#0A1633', '#5B9DFF', '#22D3EE'),
  navy: T('Navy', '#12234A', '#7FA9FF', '#CBD5E1'),
  'midnight-blue': T('Midnight Blue', '#0D1B3D', '#6EA8FF', '#A78BFA'),
  'electric-blue': T('Electric Blue', '#0B4FE0', '#9BE1FF', '#C4B5FD'),
  'neon-blue': T('Neon Blue', '#071B45', '#38BDF8', '#22D3EE'),
  'deep-ocean': T('Deep Ocean', '#05344F', '#4FD1E8', '#7DD3FC'),
  'ocean-blue': T('Ocean Blue', '#075E8C', '#8BE4F7', '#A7F3D0'),
  'steel-blue': T('Steel Blue', '#31506E', '#A9D2F5', '#D5E3F0'),
  'sky-blue': T('Sky Blue', '#D3ECFD', '#0369A1', '#0D9488'),
  'ice-blue': T('Ice Blue', '#DDEEFB', '#1D5FBF', '#0E7490'),
  'arctic-blue': T('Arctic Blue', '#E3F1FA', '#0B6BA8', '#4F6D8A'),
  aqua: T('Aqua', '#A9E8EC', '#0B5C73', '#0369A1'),
  // Greens and teals
  emerald: T('Emerald', '#065F46', '#6EE7B7', '#FDE68A'),
  'forest-green': T('Forest Green', '#163D2B', '#86D9A0', '#E3C15F'),
  teal: T('Teal', '#0B5757', '#5EEAD4', '#C4B5FD'),
  turquoise: T('Turquoise', '#8FE3D9', '#0B5A5E', '#5B3FB8'),
  mint: T('Mint', '#CFF3E1', '#047852', '#0E7490'),
  sage: T('Sage', '#D3DFCD', '#3B6447', '#8A6414'),
  'neon-green': T('Neon Green', '#06170F', '#39F58A', '#A3E635'),
  'soft-green': T('Soft Green', '#DDF5DC', '#1D7A3E', '#0369A1'),
  // Purples
  'deep-purple': T('Deep Purple', '#32127A', '#C9A9FF', '#F0ABFC'),
  'electric-purple': T('Electric Purple', '#5B21D6', '#E2CCFF', '#7DE7FF'),
  violet: T('Violet', '#5B2BB5', '#DCC8FF', '#F9A8D4'),
  'midnight-purple': T('Midnight Purple', '#1C1038', '#B48CFF', '#F472D0'),
  amethyst: T('Amethyst', '#7038A8', '#EBD3FF', '#C7D2FE'),
  indigo: T('Indigo', '#312E97', '#B4BEFF', '#F0ABFC'),
  lavender: T('Lavender', '#DFD9FB', '#5B3CC4', '#A21CAF'),
  'soft-lavender': T('Soft Lavender', '#EFEBFE', '#6338CC', '#BE2C86'),
  // Pinks and reds
  magenta: T('Magenta', '#9D1072', '#FFC2EC', '#A5F3FC'),
  'rose-pink': T('Rose Pink', '#FBC6D6', '#9C1B4B', '#7C2D92'),
  'candy-pink': T('Candy Pink', '#FFD0E8', '#B3176F', '#6D28D9'),
  'blush-white': T('Blush White', '#FFF2F5', '#B42456', '#9A5B13'),
  burgundy: T('Burgundy', '#5E1430', '#FFB0C4', '#F6CF8B'),
  crimson: T('Crimson', '#96132F', '#FFC6CE', '#FFD9A0'),
  // Warm
  orange: T('Orange', '#FFC48A', '#8A3506', '#9D174D'),
  coral: T('Coral', '#FFB3A1', '#8C2413', '#7C2D92'),
  peach: T('Peach', '#FFE1D0', '#B03E13', '#A21C5C'),
  'warm-cream': T('Warm Cream', '#FFF7E8', '#B0480C', '#B42456'),
  cream: T('Cream', '#FBF7EA', '#7A5A17', '#3B6447'),
  ivory: T('Ivory', '#FFFCF3', '#8A6414', '#7A4A2A'),
  champagne: T('Champagne', '#F1E1C2', '#7A5212', '#8C3B1F'),
  beige: T('Beige', '#EADDC8', '#76501F', '#5C6B3A'),
  sand: T('Warm Sand', '#E7D3B5', '#7A4A1C', '#8C3B1F'),
  gold: T('Gold', '#F3D57E', '#6B4705', '#7C2D12'),
  brown: T('Brown', '#55382A', '#F0C9A0', '#E9D8A6'),
  espresso: T('Espresso', '#2E1F19', '#E7BE8A', '#F3D9A4'),
  // Neutrals
  obsidian: T('Obsidian', '#0C0D11', '#E6B94F', '#F3D98B'),
  black: T('Black', '#050506', '#4F8DFF', '#A78BFA'),
  'pure-black': T('Ink Black', '#0A0A0B', '#E5E7EB', '#9CA3AF'),
  charcoal: T('Charcoal', '#24272E', '#8AB4FF', '#C4B5FD'),
  'crimson-charcoal': T('Charcoal Red', '#26191D', '#FF7D92', '#FFB27D'),
  graphite: T('Graphite', '#2B3038', '#93C5FD', '#CBD5E1'),
  'graphite-green': T('Graphite Green', '#1C2623', '#34E39A', '#A3E635'),
  slate: T('Slate', '#3A4657', '#A5C8F5', '#D7DEE8'),
  titanium: T('Titanium', '#4A5260', '#BBD7FA', '#E2E8F0'),
  silver: T('Silver', '#DCE1E8', '#28559A', '#475569'),
  'silver-gold': T('Champagne Silver', '#F4F1EA', '#805A0B', '#3F3F46'),
  'platinum-grey': T('Platinum Grey', '#E6E8EC', '#2A4FB0', '#8A6414'),
  platinum: T('Platinum', '#EFF1F4', '#334155', '#8A6414'),
  'mist-grey': T('Mist Grey', '#E9EDF2', '#2F6690', '#4F6D8A'),
  'cool-grey': T('Cool Grey', '#D5DCE5', '#1F5C8F', '#475569'),
  grey: T('Grey', '#D4D4D8', '#27272A', '#52525B'),
  // Whites
  'arctic-white': T('Arctic White', '#F7FAFD', '#1D4ED8', '#0E7490'),
  'pearl-white': T('Pearl White', '#FBFAF8', '#5B3CC4', '#1D4ED8'),
  'ice-white': T('Ice White', '#F4FAFE', '#0F5FC2', '#0E7490'),
  'snow-white': T('Snow White', '#FCFDFE', '#0F6E8C', '#2563EB'),
  'soft-white': T('Soft White', '#F9FBFA', '#0B7A5C', '#0E7490'),
  'pure-white': T('Pure White', '#FFFFFF', '#1650C4', '#6D28D9'),
  'paper-white': T('Paper White', '#FAFAFA', '#18181B', '#52525B'),
  cyan: T('Cyan', '#C6F5FC', '#0A6377', '#9D1072'),
  'cyber-cyan': T('Cyber Cyan', '#04222C', '#22E3F5', '#5B9DFF'),
} as const satisfies Record<string, ZoneTone>;
export type ZoneToneId = keyof typeof ZONE_TONES;

/** Tones in the studio's picker, by family. */
export const ZONE_TONE_GROUPS: { name: string; tones: ZoneToneId[] }[] = [
  {
    name: 'Blues',
    tones: [
      'royal-blue',
      'sapphire',
      'electric-blue',
      'deep-navy',
      'navy',
      'midnight-blue',
      'neon-blue',
      'deep-ocean',
      'ocean-blue',
      'steel-blue',
      'aqua',
      'sky-blue',
      'ice-blue',
      'arctic-blue',
    ],
  },
  {
    name: 'Greens & teals',
    tones: [
      'emerald',
      'forest-green',
      'teal',
      'neon-green',
      'cyber-cyan',
      'turquoise',
      'cyan',
      'mint',
      'sage',
      'soft-green',
    ],
  },
  {
    name: 'Purples',
    tones: [
      'deep-purple',
      'electric-purple',
      'violet',
      'midnight-purple',
      'amethyst',
      'indigo',
      'lavender',
      'soft-lavender',
    ],
  },
  {
    name: 'Pinks & reds',
    tones: [
      'magenta',
      'burgundy',
      'crimson',
      'crimson-charcoal',
      'rose-pink',
      'candy-pink',
      'blush-white',
    ],
  },
  {
    name: 'Warm',
    tones: [
      'orange',
      'coral',
      'gold',
      'peach',
      'champagne',
      'sand',
      'beige',
      'warm-cream',
      'cream',
      'ivory',
      'brown',
      'espresso',
    ],
  },
  {
    name: 'Darks & greys',
    tones: [
      'obsidian',
      'black',
      'pure-black',
      'charcoal',
      'graphite',
      'graphite-green',
      'slate',
      'titanium',
      'grey',
      'cool-grey',
      'silver',
      'silver-gold',
      'platinum-grey',
      'platinum',
      'mist-grey',
    ],
  },
  {
    name: 'Whites',
    tones: [
      'arctic-white',
      'pearl-white',
      'ice-white',
      'snow-white',
      'soft-white',
      'pure-white',
      'paper-white',
    ],
  },
];

export type ZoneBackgroundKind =
  | 'solid'
  | 'gradient2'
  | 'gradient3'
  | 'mesh'
  | 'glass'
  | 'frosted'
  | 'transparent'
  | 'texture'
  | 'premium'
  | 'animated';
export type ZoneCollection = 'corporate' | 'neon' | 'fresh' | 'elegant' | 'creative' | 'combos';

export interface ZoneThemeDef {
  id: string;
  name: string;
  description: string;
  collection: ZoneCollection;
  /** Left, middle, right. */
  tones: readonly [ZoneToneId, ZoneToneId, ZoneToneId];
  backgrounds: readonly [ZoneBackgroundKind, ZoneBackgroundKind, ZoneBackgroundKind];
  featured?: boolean;
}

type Three<X> = readonly [X, X, X];
const D = (
  collection: ZoneCollection,
  id: string,
  name: string,
  description: string,
  tones: Three<ZoneToneId>,
  backgrounds: Three<ZoneBackgroundKind> = ['gradient2', 'solid', 'solid'],
  featured = false,
): ZoneThemeDef => ({ id, name, description, collection, tones, backgrounds, featured });

export const ZONE_THEMES: readonly ZoneThemeDef[] = [
  // A. Premium Corporate
  D(
    'corporate',
    'royal-executive',
    'Royal Executive',
    'Royal blue, platinum and white',
    ['royal-blue', 'platinum-grey', 'arctic-white'],
    ['gradient2', 'solid', 'solid'],
    true,
  ),
  D('corporate', 'midnight-business', 'Midnight Business', 'Navy, charcoal and silver', [
    'navy',
    'charcoal',
    'silver',
  ]),
  D('corporate', 'sapphire-elite', 'Sapphire Elite', 'Sapphire blue and ice white', [
    'sapphire',
    'ice-blue',
    'ice-white',
  ]),
  D('corporate', 'titanium-pro', 'Titanium Pro', 'Titanium grey, silver and blue', [
    'titanium',
    'silver',
    'arctic-blue',
  ]),
  D(
    'corporate',
    'black-diamond',
    'Black Diamond',
    'Obsidian, black and gold',
    ['obsidian', 'obsidian', 'obsidian'],
    ['premium', 'solid', 'premium'],
    true,
  ),
  D('corporate', 'arctic-professional', 'Arctic Professional', 'Arctic blue, snow white, steel', [
    'steel-blue',
    'arctic-blue',
    'snow-white',
  ]),
  // B. Futuristic & Neon
  D(
    'neon',
    'cyber-universe',
    'Cyber Universe',
    'Dark navy, electric blue and neon cyan',
    ['deep-navy', 'neon-blue', 'cyber-cyan'],
    ['premium', 'gradient2', 'mesh'],
    true,
  ),
  D(
    'neon',
    'quantum-purple',
    'Quantum Purple',
    'Deep purple, violet and lavender',
    ['deep-purple', 'violet', 'soft-lavender'],
    ['gradient3', 'gradient2', 'mesh'],
  ),
  D(
    'neon',
    'neon-matrix',
    'Neon Matrix',
    'Graphite, emerald and neon green',
    ['graphite-green', 'emerald', 'neon-green'],
    ['texture', 'gradient2', 'texture'],
  ),
  D(
    'neon',
    'galaxy-vision',
    'Galaxy Vision',
    'Midnight purple, magenta and indigo',
    ['midnight-purple', 'magenta', 'indigo'],
    ['animated', 'gradient2', 'mesh'],
  ),
  D(
    'neon',
    'electric-storm',
    'Electric Storm',
    'Charcoal, electric blue and purple',
    ['charcoal', 'electric-blue', 'midnight-purple'],
    ['premium', 'gradient2', 'mesh'],
  ),
  D(
    'neon',
    'aurora-lights',
    'Aurora Lights',
    'Teal, turquoise, violet and deep navy',
    ['teal', 'turquoise', 'deep-navy'],
    ['animated', 'gradient2', 'animated'],
    true,
  ),
  // C. Fresh & Vibrant
  D(
    'fresh',
    'ocean-breeze',
    'Ocean Breeze',
    'Ocean blue, aqua and white',
    ['ocean-blue', 'aqua', 'ice-white'],
    ['gradient2', 'gradient2', 'solid'],
    true,
  ),
  D('fresh', 'emerald-garden', 'Emerald Garden', 'Emerald, mint and soft white', [
    'emerald',
    'mint',
    'soft-white',
  ]),
  D(
    'fresh',
    'sunset-paradise',
    'Sunset Paradise',
    'Orange, coral and warm cream',
    ['orange', 'coral', 'warm-cream'],
    ['gradient3', 'gradient2', 'solid'],
  ),
  D(
    'fresh',
    'tropical-fusion',
    'Tropical Fusion',
    'Turquoise, green and sky blue',
    ['turquoise', 'soft-green', 'sky-blue'],
    ['gradient3', 'solid', 'gradient2'],
  ),
  D(
    'fresh',
    'lavender-dream',
    'Lavender Dream',
    'Lavender, purple and snow white',
    ['amethyst', 'lavender', 'snow-white'],
    ['gradient2', 'solid', 'solid'],
  ),
  D('fresh', 'rose-elegance', 'Rose Elegance', 'Rose pink, burgundy and blush', [
    'burgundy',
    'rose-pink',
    'blush-white',
  ]),
  // D. Elegant & Minimal
  D(
    'elegant',
    'nordic-frost',
    'Nordic Frost',
    'Cool grey, white and ice blue',
    ['cool-grey', 'snow-white', 'ice-blue'],
    ['solid', 'solid', 'gradient2'],
  ),
  D(
    'elegant',
    'champagne-luxury',
    'Champagne Luxury',
    'Champagne, beige and gold',
    ['gold', 'champagne', 'ivory'],
    ['gradient2', 'solid', 'solid'],
    true,
  ),
  D('elegant', 'graphite-modern', 'Graphite Modern', 'Graphite, silver and white', [
    'graphite',
    'silver',
    'pure-white',
  ]),
  D(
    'elegant',
    'cloud-minimal',
    'Cloud Minimal',
    'Soft white, mist grey and sky blue',
    ['soft-white', 'mist-grey', 'sky-blue'],
    ['solid', 'solid', 'gradient2'],
  ),
  D(
    'elegant',
    'sandstone',
    'Sandstone',
    'Warm beige, brown and cream',
    ['brown', 'beige', 'cream'],
    ['texture', 'solid', 'solid'],
  ),
  D(
    'elegant',
    'monochrome-elite',
    'Monochrome Elite',
    'Black, white and grey',
    ['pure-black', 'grey', 'paper-white'],
    ['premium', 'solid', 'solid'],
  ),
  // E. Creative & Artistic
  D(
    'creative',
    'candy-spectrum',
    'Candy Spectrum',
    'Pink, purple and cyan',
    ['candy-pink', 'lavender', 'cyan'],
    ['gradient3', 'gradient2', 'gradient2'],
  ),
  D(
    'creative',
    'oceanic-sunset',
    'Oceanic Sunset',
    'Deep blue, orange and coral',
    ['deep-ocean', 'orange', 'peach'],
    ['gradient3', 'gradient2', 'mesh'],
  ),
  D(
    'creative',
    'mystic-forest',
    'Mystic Forest',
    'Forest green, teal and gold',
    ['forest-green', 'teal', 'cream'],
    ['texture', 'gradient2', 'solid'],
  ),
  D(
    'creative',
    'royal-amethyst',
    'Royal Amethyst',
    'Amethyst, indigo and silver',
    ['amethyst', 'indigo', 'platinum'],
    ['gradient2', 'gradient2', 'solid'],
    true,
  ),
  D(
    'creative',
    'crimson-edge',
    'Crimson Edge',
    'Burgundy, crimson and charcoal',
    ['burgundy', 'crimson', 'crimson-charcoal'],
    ['gradient2', 'gradient2', 'premium'],
  ),
  D(
    'creative',
    'cosmic-rainbow',
    'Cosmic Rainbow',
    'Deep navy, cyan, purple and magenta',
    ['deep-navy', 'electric-purple', 'cyan'],
    ['animated', 'gradient3', 'mesh'],
  ),
];

export const ZONE_COMBOS: readonly ZoneThemeDef[] = [
  D('combos', 'c-corporate-fusion', 'Corporate Fusion', 'Royal blue · Platinum · Arctic white', [
    'royal-blue',
    'platinum-grey',
    'arctic-white',
  ]),
  D(
    'combos',
    'c-midnight-universe',
    'Midnight Universe',
    'Deep navy · Graphite · Midnight purple',
    ['deep-navy', 'graphite', 'midnight-purple'],
    ['premium', 'solid', 'mesh'],
    true,
  ),
  D(
    'combos',
    'c-aurora-experience',
    'Aurora Experience',
    'Emerald · Turquoise · Soft white',
    ['emerald', 'turquoise', 'soft-white'],
    ['gradient3', 'gradient2', 'solid'],
  ),
  D(
    'combos',
    'c-royal-trinity',
    'Royal Trinity',
    'Royal blue · Lavender · Pearl white',
    ['royal-blue', 'lavender', 'pearl-white'],
    ['gradient2', 'solid', 'solid'],
    true,
  ),
  D(
    'combos',
    'c-cyber-experience',
    'Cyber Experience',
    'Charcoal · Electric purple · Neon blue',
    ['charcoal', 'electric-purple', 'neon-blue'],
    ['texture', 'gradient2', 'mesh'],
  ),
  D('combos', 'c-oceanic-harmony', 'Oceanic Harmony', 'Deep ocean · Aqua · Ice white', [
    'deep-ocean',
    'aqua',
    'ice-white',
  ]),
  D(
    'combos',
    'c-sunset-glow',
    'Sunset Glow',
    'Burgundy · Coral · Warm cream',
    ['burgundy', 'coral', 'warm-cream'],
    ['gradient3', 'gradient2', 'solid'],
    true,
  ),
  D('combos', 'c-emerald-elite', 'Emerald Elite', 'Forest green · Mint · Snow white', [
    'forest-green',
    'mint',
    'snow-white',
  ]),
  D(
    'combos',
    'c-galaxy-spectrum',
    'Galaxy Spectrum',
    'Midnight purple · Indigo · Soft lavender',
    ['midnight-purple', 'indigo', 'soft-lavender'],
    ['premium', 'gradient2', 'solid'],
  ),
  D('combos', 'c-champagne-luxury', 'Champagne Reserve', 'Espresso · Champagne · Ivory', [
    'espresso',
    'champagne',
    'ivory',
  ]),
  D('combos', 'c-nordic-experience', 'Nordic Experience', 'Steel blue · Mist grey · Snow white', [
    'steel-blue',
    'mist-grey',
    'snow-white',
  ]),
  D(
    'combos',
    'c-electric-fusion',
    'Electric Fusion',
    'Black · Electric blue · Violet',
    ['black', 'electric-blue', 'violet'],
    ['premium', 'gradient2', 'gradient3'],
  ),
  D('combos', 'c-rose-paradise', 'Rose Paradise', 'Burgundy · Rose pink · Blush white', [
    'burgundy',
    'rose-pink',
    'blush-white',
  ]),
  D('combos', 'c-titanium-edition', 'Titanium Edition', 'Graphite · Silver · Arctic blue', [
    'graphite',
    'silver',
    'arctic-blue',
  ]),
  D(
    'combos',
    'c-cosmic-vision',
    'Cosmic Vision',
    'Deep navy · Magenta · Cyan',
    ['deep-navy', 'magenta', 'cyan'],
    ['animated', 'gradient2', 'gradient2'],
  ),
  D(
    'combos',
    'c-tropical-escape',
    'Tropical Escape',
    'Emerald · Turquoise · Sky blue',
    ['emerald', 'turquoise', 'sky-blue'],
    ['gradient2', 'gradient2', 'gradient2'],
  ),
  D(
    'combos',
    'c-sapphire-experience',
    'Sapphire Experience',
    'Sapphire · Ice blue · Pure white',
    ['sapphire', 'ice-blue', 'pure-white'],
    ['gradient2', 'glass', 'solid'],
  ),
  D(
    'combos',
    'c-obsidian-pro',
    'Obsidian Pro',
    'Obsidian · Charcoal · Platinum',
    ['obsidian', 'charcoal', 'platinum'],
    ['premium', 'solid', 'solid'],
  ),
  D(
    'combos',
    'c-mystic-forest',
    'Forest Retreat',
    'Forest green · Sage · Cream',
    ['forest-green', 'sage', 'cream'],
    ['texture', 'solid', 'solid'],
  ),
  D(
    'combos',
    'c-creative-universe',
    'Creative Universe',
    'Indigo · Coral · Lavender',
    ['indigo', 'coral', 'soft-lavender'],
    ['gradient3', 'gradient2', 'mesh'],
    true,
  ),
  D(
    'combos',
    'c-golden-hour',
    'Golden Hour',
    'Espresso · Gold · Warm cream',
    ['espresso', 'gold', 'warm-cream'],
    ['premium', 'gradient2', 'solid'],
  ),
  D('combos', 'c-boardroom', 'Boardroom', 'Navy · Champagne silver · Pure white', [
    'navy',
    'silver-gold',
    'pure-white',
  ]),
  D(
    'combos',
    'c-neon-nights',
    'Neon Nights',
    'Black · Midnight purple · Cyber cyan',
    ['black', 'midnight-purple', 'cyber-cyan'],
    ['premium', 'mesh', 'mesh'],
  ),
  D(
    'combos',
    'c-berry-bliss',
    'Berry Bliss',
    'Deep purple · Candy pink · Blush white',
    ['deep-purple', 'candy-pink', 'blush-white'],
    ['gradient3', 'solid', 'solid'],
  ),
  D(
    'combos',
    'c-mint-chocolate',
    'Mint Chocolate',
    'Espresso · Mint · Soft white',
    ['espresso', 'mint', 'soft-white'],
    ['texture', 'solid', 'solid'],
  ),
  D(
    'combos',
    'c-crimson-night',
    'Crimson Night',
    'Obsidian · Crimson · Charcoal red',
    ['obsidian', 'crimson', 'crimson-charcoal'],
    ['premium', 'gradient2', 'solid'],
  ),
  D('combos', 'c-desert-dusk', 'Desert Dusk', 'Brown · Warm sand · Peach', [
    'brown',
    'sand',
    'peach',
  ]),
  D(
    'combos',
    'c-northern-sky',
    'Northern Sky',
    'Midnight blue · Teal · Arctic white',
    ['midnight-blue', 'teal', 'arctic-white'],
    ['animated', 'gradient2', 'solid'],
  ),
  D(
    'combos',
    'c-violet-studio',
    'Violet Studio',
    'Violet · Soft lavender · Pure white',
    ['violet', 'soft-lavender', 'pure-white'],
    ['gradient2', 'frosted', 'solid'],
  ),
  D(
    'combos',
    'c-citrus-pop',
    'Citrus Pop',
    'Orange · Warm cream · Soft green',
    ['orange', 'warm-cream', 'soft-green'],
    ['gradient2', 'solid', 'solid'],
  ),
  D('combos', 'c-slate-studio', 'Slate Studio', 'Slate · Cool grey · Paper white', [
    'slate',
    'cool-grey',
    'paper-white',
  ]),
  D(
    'combos',
    'c-emerald-noir',
    'Emerald Noir',
    'Ink black · Forest green · Graphite green',
    ['pure-black', 'forest-green', 'graphite-green'],
    ['premium', 'gradient2', 'texture'],
  ),
  D(
    'combos',
    'c-glacier-glass',
    'Glacier Glass',
    'Ice blue · Arctic white · Snow white, all glass',
    ['ice-blue', 'arctic-white', 'snow-white'],
    ['glass', 'frosted', 'glass'],
  ),
  D(
    'combos',
    'c-lagoon',
    'Blue Lagoon',
    'Ocean blue · Cyan · Soft white',
    ['ocean-blue', 'cyan', 'soft-white'],
    ['animated', 'gradient2', 'solid'],
  ),
  D(
    'combos',
    'c-plum-gold',
    'Plum & Gold',
    'Midnight purple · Champagne · Ivory',
    ['midnight-purple', 'champagne', 'ivory'],
    ['premium', 'solid', 'solid'],
  ),
  D(
    'combos',
    'c-focus-dark',
    'Deep Focus',
    'Black · Charcoal · Graphite',
    ['black', 'charcoal', 'graphite'],
    ['solid', 'solid', 'solid'],
  ),
];

export const ZONE_LIBRARY: readonly ZoneThemeDef[] = [...ZONE_THEMES, ...ZONE_COMBOS];
const BY_ID = new Map(ZONE_LIBRARY.map((t) => [t.id, t]));
export const zoneThemeDef = (id: string): ZoneThemeDef | null => BY_ID.get(id) ?? null;
export const zoneCollectionOf = (id: string): ZoneCollection | null =>
  BY_ID.get(id)?.collection ?? null;
