import { z } from 'zod';

/**
 * 3D avatars (docs/avatar-studio.md → 3D avatars).
 *
 * Like the 2D avatar, a 3D one is a small recipe: numbers, colours and ids of wardrobe pieces.
 * The device builds the person from it. The recipe lives inside `AvatarSpec.body3d`, so looks,
 * versions, stickers and sync carry it without a second copy anywhere.
 */

/** Raise when the 3D art changes, so pictures kept on devices are drawn again. */
export const AVATAR_3D_VERSION = 1;

const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Use a colour like #1F8A70');
const unit = z.number().min(0).max(1);
const slide = z.number().min(-1).max(1);

export type WearStyle =
  | 'everyday'
  | 'indian'
  | 'formal'
  | 'party'
  | 'sport'
  | 'winter'
  | 'work'
  | 'world'
  | 'street'
  | 'gaming'
  | 'anime'
  | 'fantasy'
  | 'future';
export const WEAR_STYLES: readonly { id: WearStyle; name: string }[] = [
  { id: 'everyday', name: 'Everyday' },
  { id: 'indian', name: 'Indian' },
  { id: 'formal', name: 'Formal' },
  { id: 'work', name: 'Work' },
  { id: 'party', name: 'Party' },
  { id: 'sport', name: 'Sport' },
  { id: 'winter', name: 'Winter' },
  { id: 'world', name: 'World' },
  { id: 'street', name: 'Streetwear' },
  { id: 'gaming', name: 'Gaming' },
  { id: 'anime', name: 'Anime' },
  { id: 'fantasy', name: 'Fantasy' },
  { id: 'future', name: 'Futuristic' },
];

export interface WearItem {
  id: string;
  name: string;
  styles: readonly WearStyle[];
  /** Colour it starts with; null = the fabric as made (jeans, printed shirts). */
  color: string | null;
  /** Second colour, for pieces that have one. */
  color2: string | null;
}
type Row = readonly [
  id: string,
  name: string,
  styles: string,
  color?: string | null,
  color2?: string | null,
];
const STYLE: Record<string, WearStyle> = {
  e: 'everyday',
  i: 'indian',
  f: 'formal',
  p: 'party',
  s: 'sport',
  w: 'winter',
  o: 'work',
  g: 'world',
};
const wear = (slot: string, rows: readonly Row[]): readonly WearItem[] =>
  rows.map(([id, name, styles, color = '#2E6BE6', color2 = null]) => ({
    id: `${slot}-${id}`,
    name,
    styles: [...styles].map((c) => STYLE[c]!),
    color,
    color2,
  }));

/** The wardrobe. Every id has a file built by scripts/avatar3d (a test checks this). */
export const WARDROBE = {
  top: wear('top', [
    ['classic-tee', 'Classic T-shirt', 'e', '#F4F1EA'],
    ['fitted-tee', 'Fitted T-shirt', 'e', '#E5484D'],
    ['v-neck', 'V-neck T-shirt', 'e', '#1E2A44'],
    ['relaxed-tee', 'Relaxed T-shirt', 'e', '#8A8F98'],
    ['scoop', 'Scoop neck', 'e', '#D6457A'],
    ['long-tee', 'Long sleeve T-shirt', 'e', '#1F8A70'],
    ['long-sleeve', 'Slim long sleeve', 'e', '#3D3D46'],
    ['boat-neck', 'Boat neck', 'e', '#F2B829'],
    ['tank', 'Tank top', 'es', '#0EA5B7'],
    ['muscle-tank', 'Muscle tank', 's', '#3D3D46'],
    ['crop-tee', 'Crop T-shirt', 'ep', '#F07A2B'],
    ['crop-tank', 'Crop tank', 'es', '#9B4DCA'],
    ['sport-crop', 'Sport crop', 's', '#2E6BE6'],
    ['jersey', 'Sports jersey', 's', '#2E6BE6', '#F2B829'],
    ['polo', 'Polo shirt', 'eo', '#1F8A70', '#F4F1EA'],
    ['casual-shirt', 'Casual shirt', 'e', '#7FB2E5', '#FFFFFF'],
    ['formal-shirt', 'Formal shirt', 'of', '#F7F8FA', '#C9CDD6'],
    ['striped-shirt', 'Striped shirt', 'eo', null],
    ['denim-shirt', 'Denim shirt', 'e', '#4A6A94', '#D9C9A3'],
    ['crop-shirt', 'Tie crop shirt', 'ep', '#F4F1EA', '#8A8F98'],
    ['blouse', 'Office blouse', 'of', null],
    ['halter', 'Halter top', 'p', null],
    ['hoodie', 'Hoodie', 'ew', '#6D7480', '#F4F1EA'],
    ['sweater', 'Knit sweater', 'ew', '#B4532A'],
    ['varsity-sweater', 'Varsity sweater', 'ew', '#1E2A44', '#F4F1EA'],
    ['turtleneck', 'Turtleneck', 'wo', '#0B0B0F'],
    ['short-kurta', 'Short kurta', 'i', '#F4F1EA', '#C9A227'],
    ['long-kurta', 'Long kurta', 'i', '#F7E7C6', '#C9A227'],
    ['kurti', 'Kurti', 'i', '#0EA5B7', '#F2B829'],
    ['choli', 'Choli blouse', 'i', '#A0244A', '#D9A441'],
    ['suit-jacket', 'Suit and tie', 'of', null],
    ['double-breasted', 'Double-breasted suit', 'f', null],
    ['tuxedo', 'Tuxedo jacket', 'fp', null],
    ['dinner-jacket', 'White dinner jacket', 'fp', null],
    ['fitted-blazer', 'Fitted blazer', 'of', null],
    ['double-breasted-blazer', 'Wide lapel blazer', 'of', null],
    ['field-jacket', 'Field jacket', 'ew', null],
  ]),
  bottom: wear('bottom', [
    ['jeans', 'Jeans', 'e', null],
    ['skinny-jeans', 'Skinny jeans', 'e', null],
    ['chinos', 'Chinos', 'eo', '#C2A878'],
    ['wide-leg', 'Wide leg trousers', 'eo', '#3D3D46'],
    ['joggers', 'Joggers', 'es', '#4A4F5A'],
    ['track-pants', 'Track pants', 's', '#1E2A44', '#F4F1EA'],
    ['leggings', 'Leggings', 's', '#15171C'],
    ['formal-trousers', 'Formal trousers', 'of', '#23262E'],
    ['suit-trousers', 'Suit trousers', 'of', '#2B3350'],
    ['slim-trousers', 'Slim trousers', 'of', '#45404D'],
    ['pyjama', 'Pyjama', 'ei', '#F4F1EA'],
    ['shorts', 'Shorts', 'es', '#6B7A4B'],
    ['bermuda', 'Bermuda shorts', 'e', '#C2A878'],
    ['running-shorts', 'Running shorts', 's', '#E5484D'],
    ['denim-shorts', 'Denim shorts', 'e', null],
    ['mini-skirt', 'Mini skirt', 'ep', '#3D3D46'],
    ['pleated-skirt', 'Pleated skirt', 'ep', '#7B5BD6'],
    ['pencil-skirt', 'Pencil skirt', 'of', '#3D3D46'],
    ['midi-skirt', 'Satin midi skirt', 'ep', '#1F6E5C'],
    ['maxi-skirt', 'Maxi skirt', 'e', '#B4532A'],
    ['tiered-skirt', 'Tiered skirt', 'e', null],
    ['churidar', 'Churidar', 'i', '#F4F1EA'],
    ['salwar', 'Salwar', 'i', '#F4F1EA'],
    ['dhoti', 'Dhoti', 'i', '#FBF6E9', '#C9A227'],
    ['lungi', 'Mundu', 'i', '#FBF6E9', '#C9A227'],
    ['lehenga', 'Lehenga', 'ip', '#A0244A', '#D9A441'],
    ['saree-skirt', 'Pleated saree skirt', 'i', '#1F6E5C', '#D9A441'],
  ]),
  dress: wear('dress', [
    ['saree', 'Saree', 'ip', '#A0244A', '#D9A441'],
    ['anarkali', 'Anarkali', 'ip', '#1F6E5C', '#D9A441'],
    ['summer', 'Summer dress', 'e', '#F2B829', '#FFFFFF'],
    ['skater', 'Skater dress', 'ep', '#D6457A', '#0B0B0F'],
    ['tee', 'T-shirt dress', 'e', '#8A8F98'],
    ['tunic', 'Sailor tunic', 'e', null],
    ['maxi', 'Maxi dress', 'e', '#0EA5B7', '#F4F1EA'],
    ['wrap-midi', 'Leaf print midi', 'eo', null],
    ['halter-midi', 'Halter midi', 'ep', null],
    ['bodycon', 'Party dress', 'p', null],
    ['corset', 'Floral corset dress', 'p', null],
    ['strapless', 'Ruffle dress', 'p', null],
    ['evening-gown', 'Evening gown', 'fp', '#5B1A3A', '#D9A441'],
    ['ball-gown', 'Ball gown', 'fp', '#7FA8E5', '#F4F1EA'],
    ['abaya', 'Abaya', 'g', '#15171C', '#C9A227'],
    ['thobe', 'Thobe', 'g', '#FFFFFF'],
    ['kimono', 'Kimono', 'g', null],
    ['overalls', 'Overalls', 'eo', null],
    ['shirt-and-chinos', 'Tucked shirt and trousers', 'eo', null],
  ]),
  outer: wear('outer', [
    ['denim-jacket', 'Denim jacket', 'e', '#4A6A94'],
    ['leather-jacket', 'Leather jacket', 'ep', '#1B1B20'],
    ['bomber', 'Bomber jacket', 'es', '#4D5B3A', '#22252C'],
    ['cardigan', 'Cardigan', 'ew', '#A98C6B'],
    ['hoodie', 'Zip hoodie', 'es', '#2B3350', '#F4F1EA'],
    ['long-coat', 'Long coat', 'wf', '#8C6B48', '#3B2A20'],
    ['puffer-jacket', 'Puffer jacket', 'w', '#E5484D'],
    ['puffer-vest', 'Puffer vest', 'w', '#F07A2B'],
    ['nehru-vest', 'Nehru vest', 'i', '#2B3350'],
    ['sherwani', 'Sherwani', 'ip', '#F3E3C3', '#C9A227'],
  ]),
  shoes: wear('shoes', [
    ['sneakers', 'Sneakers', 'es', '#F4F1EA'],
    ['trainers', 'Trainers', 's', '#E5484D'],
    ['high-tops', 'High-tops', 'es', '#1E2A44', '#F4F1EA'],
    ['flats', 'Flats', 'eo', '#1B1B20'],
    ['loafers', 'Loafers', 'eo', '#6B4430'],
    ['oxfords', 'Oxfords', 'of', '#4A2C1B'],
    ['formal', 'Formal shoes', 'of', '#15171C'],
    ['ankle-boots', 'Ankle boots', 'ew', '#3B2A20', '#15171C'],
    ['knee-boots', 'Knee boots', 'wp', '#1B1B20', '#0B0B0F'],
    ['chunky-boots', 'Chunky boots', 'ew', '#15171C', '#22252C'],
    ['rain-boots', 'Rain boots', 'e', '#F2B829', '#3D3D46'],
    ['sandals', 'Sandals', 'e', '#8A5A36', '#3B2A20'],
    ['slides', 'Slides', 'es', '#2E6BE6', '#22252C'],
    ['kolhapuri', 'Kolhapuri', 'i', '#8A4B2A', '#6B4430'],
    ['mojari', 'Mojari', 'i', '#C9A227', '#6B4430'],
  ]),
  head: wear('head', [
    ['cap', 'Cap', 'es', '#2E6BE6', '#F4F1EA'],
    ['cap-back', 'Backwards cap', 'es', '#E5484D', '#F4F1EA'],
    ['beanie', 'Beanie', 'w', '#3D3D46'],
    ['bobble-hat', 'Bobble hat', 'w', '#1F8A70', '#F4F1EA'],
    ['bucket-hat', 'Bucket hat', 'e', '#C2A878', '#8C6B48'],
    ['sun-hat', 'Sun hat', 'e', '#E2C48D', '#A0244A'],
    ['fedora', 'Fedora', 'ef', '#4A3B30'],
    ['tilted-fedora', 'Tilted fedora', 'ep', '#23262E'],
    ['cowboy-hat', 'Cowboy hat', 'e', '#8C5A33', '#3B2A20'],
    ['bowler', 'Bowler hat', 'fp', '#1B1B20', '#3D3D46'],
    ['top-hat', 'Top hat', 'fp', '#0B0B0F', '#A0244A'],
    ['turban', 'Turban', 'i', '#F07A2B'],
    ['royal-turban', 'Safa with kalgi', 'ip', '#A0244A'],
    ['hijab', 'Hijab', 'g', '#1F8A70'],
    ['headband', 'Headband', 'es', '#D6457A'],
    ['headphones', 'Headphones', 'es', '#15171C', '#3D3D46'],
    ['flower-crown', 'Flower crown', 'p', '#FFB3CD', '#F2B829'],
    ['crown', 'Crown', 'p', '#D9A441', '#A0244A'],
    ['party-hat', 'Party hat', 'p', '#D6457A', '#F2B829'],
    ['santa-hat', 'Festive hat', 'pw', '#C4161C', '#FFFFFF'],
    ['graduation-cap', 'Graduation cap', 'f', '#15171C', '#D9A441'],
  ]),
  eyes: wear('eyes', [
    ['round', 'Round glasses', 'eo', '#C9A227', '#DDE6F0'],
    ['square', 'Square glasses', 'eo', '#15171C', '#DDE6F0'],
    ['rectangle', 'Rectangle glasses', 'eo', '#22252C', '#DDE6F0'],
    ['cat-eye', 'Cat eye glasses', 'ep', '#A0244A', '#E9DCE6'],
    ['aviator', 'Aviator sunglasses', 'e', '#C9A227', '#1F2A24'],
    ['sport', 'Sport shades', 's', '#15171C', '#C4442A'],
    ['oversized', 'Oversized sunglasses', 'ep', '#15171C', '#2A2024'],
  ]),
  ears: wear('ears', [
    ['studs', 'Studs', 'eof', '#E4E7EE'],
    ['hoops', 'Hoops', 'ep', '#D9A441'],
    ['drops', 'Drops', 'pf', '#E4E7EE'],
    ['jhumka', 'Jhumka', 'i', '#D9A441'],
  ]),
  neck: wear('neck', [
    ['chain', 'Chain', 'e', '#D9A441'],
    ['pendant', 'Pendant', 'ep', '#D9A441', '#1F8A70'],
    ['heart', 'Heart locket', 'ep', '#E4E7EE', '#D6457A'],
    ['pearls', 'Pearls', 'fp', '#F6EFE4'],
    ['choker', 'Choker', 'p', '#15171C'],
    ['mala', 'Bead mala', 'i', '#7A3E22'],
    ['garland', 'Marigold garland', 'i', '#F59A1B', '#C4161C'],
    ['dupatta', 'Dupatta', 'i', '#D6457A', '#D9A441'],
    ['tie', 'Tie', 'of', '#A0244A'],
    ['bow-tie', 'Bow tie', 'fp', '#15171C'],
    ['scarf', 'Scarf', 'w', '#B4532A'],
    ['lanyard', 'ID lanyard', 'o', '#2E6BE6'],
  ]),
  wrist: wear('wrist', [
    ['watch', 'Watch', 'eof', '#4A2C1B', '#D5D8DE'],
    ['smart-watch', 'Smart watch', 'es', '#15171C', '#8D939C'],
    ['bangles', 'Bangles', 'i', '#D9A441', '#C4161C'],
    ['bracelet', 'Bracelet', 'ep', '#D9A441'],
    ['sweatband', 'Sweatband', 's', '#F4F1EA'],
    ['rakhi', 'Rakhi', 'i', '#C4161C', '#D6457A'],
  ]),
  back: wear('back', [
    ['backpack', 'Backpack', 'e', '#1E2A44', '#F07A2B'],
    ['cape', 'Hero cape', 'p', '#C4161C'],
  ]),
} as const;
export type WearSlot = keyof typeof WARDROBE;
export const WEAR_SLOTS = Object.keys(WARDROBE) as WearSlot[];
const BY_ID = new Map<string, WearItem>(
  Object.values(WARDROBE)
    .flat()
    .map((x) => [x.id, x]),
);
export const wearItem = (id: string) => BY_ID.get(id) ?? null;

export interface Named {
  id: string;
  name: string;
}
const named = (rows: readonly (readonly [string, string])[]): readonly Named[] =>
  rows.map(([id, name]) => ({ id, name }));

export const HAIR_3D = named([
  ['none', 'Shaved'],
  ['buzz', 'Buzz cut'],
  ['crew-cut', 'Crew cut'],
  ['short-neat', 'Short and neat'],
  ['short-textured', 'Short textured'],
  ['textured-crop', 'Textured crop'],
  ['spiky-crop', 'Spiky crop'],
  ['swept-back', 'Swept back'],
  ['side-part', 'Side part'],
  ['coils', 'Short coils'],
  ['high-top', 'High top'],
  ['afro', 'Curls'],
  ['locs', 'Locs'],
  ['side-bob', 'Side bob'],
  ['long-fringe-bob', 'Long fringe bob'],
  ['blunt-bob', 'Blunt bob'],
  ['blunt-bob-fringe', 'Blunt bob with fringe'],
  ['curled-bob', 'Curled bob'],
  ['curled-bob-fringe', 'Curled bob with fringe'],
  ['inverted-bob', 'Inverted bob'],
  ['inverted-bob-fringe', 'Inverted bob with fringe'],
  ['long-straight', 'Long and straight'],
  ['ponytail', 'Ponytail'],
  ['high-bun', 'Bun'],
  ['low-braid', 'Low braid'],
  ['french-braid', 'French braid'],
  ['double-braid', 'Double braid'],
  ['braided-bun', 'Braided bun'],
]);
export const BEARDS_3D = named([
  ['none', 'None'],
  ['short', 'Short beard'],
  ['full', 'Full beard'],
  ['long', 'Long beard'],
  ['jawline', 'Jawline beard'],
  ['goatee', 'Goatee'],
  ['circle', 'Circle beard'],
  ['anchor', 'Anchor beard'],
  ['moustache', 'Moustache'],
  ['thick-moustache', 'Thick moustache'],
]);
export const BROWS_3D = Array.from({ length: 12 }, (_, i) => String(i + 1));
export const LASHES_3D = ['1', '2', '3', '4'];
export const PRINTS_3D = named([
  ['stripes', 'Stripes'],
  ['breton', 'Fine stripes'],
  ['bars', 'Upright stripes'],
  ['pinstripe', 'Pinstripe'],
  ['gingham', 'Gingham'],
  ['plaid', 'Plaid'],
  ['chevron', 'Zigzag'],
  ['polka', 'Polka dots'],
  ['pin-dot', 'Pin dots'],
  ['floral', 'Floral'],
  ['leaves', 'Leaves'],
  ['stars', 'Stars'],
  ['hearts', 'Hearts'],
  ['bandhani', 'Bandhani'],
  ['block-print', 'Block print'],
  ['paisley', 'Paisley'],
  ['ikat', 'Ikat'],
  ['camo', 'Camouflage'],
  ['leopard', 'Leopard'],
  ['tie-dye', 'Tie-dye'],
]);
/** Slots whose pieces are cloth, so a print can go on them. */
export const PRINT_SLOTS: readonly WearSlot[] = ['top', 'bottom', 'dress', 'outer', 'head', 'neck'];

/** Fine-tuning sliders, grouped the way the studio shows them. Each runs from -1 to 1. */
export const BODY_SLIDERS = [
  { id: 'shape', name: 'Body', sliders: [['shoulders', 'Shoulders'], ['vShape', 'Upper body taper'], ['waist', 'Waist height'], ['belly', 'Belly'], ['hips', 'Hips'], ['arms', 'Arms'], ['legs', 'Legs'], ['legLength', 'Leg length'], ['neckWidth', 'Neck width'], ['neckLength', 'Neck length']] },
  { id: 'face', name: 'Face shape', sliders: [['headWidth', 'Face width'], ['headLength', 'Face length'], ['faceFat', 'Fullness'], ['forehead', 'Forehead'], ['cheekBones', 'Cheekbones'], ['cheekVolume', 'Cheeks'], ['jawWidth', 'Jaw width'], ['jawBones', 'Jaw line'], ['chinHeight', 'Chin height'], ['chinForward', 'Chin forward'], ['chinCleft', 'Chin cleft']] },
  { id: 'eyes', name: 'Eyes', sliders: [['eyeSize', 'Size'], ['eyeOpen', 'Openness'], ['eyeSpacing', 'Distance'], ['eyeTilt', 'Tilt'], ['eyeFold', 'Eyelid fold'], ['eyeBags', 'Under-eye'], ['browHeight', 'Brow height'], ['browAngle', 'Brow angle']] },
  { id: 'nose', name: 'Nose', sliders: [['noseWidth', 'Width'], ['noseLength', 'Length'], ['noseDepth', 'Depth'], ['noseBridge', 'Bridge'], ['noseTip', 'Tip'], ['noseTipWidth', 'Tip width'], ['nostrils', 'Nostrils']] },
  { id: 'mouth', name: 'Mouth', sliders: [['mouthWidth', 'Width'], ['mouthHeight', 'Height'], ['upperLip', 'Upper lip'], ['lowerLip', 'Lower lip'], ['cupidsBow', 'Cupid’s bow'], ['smileLines', 'Smile lines'], ['dimples', 'Dimples']] },
  { id: 'ears', name: 'Ears', sliders: [['earSize', 'Size'], ['earWing', 'Angle']] },
] as const; // prettier-ignore
const SLIDER_IDS = new Set<string>(BODY_SLIDERS.flatMap((g) => g.sliders.map((s) => s[0])));

export const STAGES_3D = named([
  ['studio', 'Studio'],
  ['sunset', 'Sunset'],
  ['sky', 'Blue sky'],
  ['beach', 'Seaside'],
  ['mountains', 'Mountains'],
  ['garden', 'Meadow'],
  ['park', 'Park'],
  ['forest', 'Forest'],
  ['town', 'Old town'],
  ['street', 'Downtown'],
  ['home', 'Home'],
  ['office', 'Office'],
  ['arcade', 'Arcade'],
  ['hall', 'Ballroom'],
  ['loft', 'Loft'],
  ['night', 'Starry night'],
  ['city', 'City lights'],
  ['spotlight', 'Stage lights'],
  ['confetti', 'Party'],
  ['festival', 'Festival lamps'],
  ['neon', 'Neon'],
  ['space', 'Space'],
]);
export const LIGHTS_3D = named([
  ['soft', 'Soft'],
  ['studio', 'Studio'],
  ['warm', 'Golden hour'],
  ['cool', 'Cool'],
  ['dramatic', 'Dramatic'],
]);

/** Things beyond clothes. The device shapes them itself (web lib/avatar3d/gear.ts), so there are no files. */
export interface GearItem extends Named {
  color: string;
}
const gear = (rows: readonly (readonly [string, string, string])[]): readonly GearItem[] =>
  rows.map(([id, name, color]) => ({ id, name, color }));
export const GEAR_3D = {
  wings: gear([
    ['angel', 'Angel wings', '#FFFFFF'],
    ['butterfly', 'Butterfly wings', '#7B5BD6'],
    ['dragon', 'Dragon wings', '#7A1530'],
    ['mech', 'Robot wings', '#35D6FF'],
    ['jetpack', 'Jetpack', '#E5484D'],
  ]),
  head: gear([
    ['halo', 'Halo', '#FFD76A'],
    ['horns', 'Horns', '#3B2A20'],
    ['cat-ears', 'Cat ears', '#15171C'],
    ['bunny-ears', 'Bunny ears', '#F4F1EA'],
    ['visor', 'Cyber visor', '#35D6FF'],
    ['star-crown', 'Star circle', '#F2B829'],
    ['space-helmet', 'Space helmet', '#F4F1EA'],
  ]),
  hand: gear([
    ['sword', 'Sword', '#D9A441'],
    ['light-blade', 'Light blade', '#35E0FF'],
    ['staff', 'Magic staff', '#9B4DCA'],
    ['wand', 'Star wand', '#F2B829'],
    ['shield', 'Shield', '#2E6BE6'],
    ['microphone', 'Microphone', '#15171C'],
    ['cricket-bat', 'Cricket bat', '#D9B98A'],
    ['dumbbell', 'Dumbbell', '#3D3D46'],
    ['balloon', 'Balloons', '#E5484D'],
    ['bouquet', 'Bouquet', '#D6457A'],
    ['umbrella', 'Umbrella', '#0EA5B7'],
    ['torch', 'Torch', '#F07A2B'],
  ]),
  aura: gear([
    ['sparkles', 'Sparkles', '#FFE38A'],
    ['energy', 'Power aura', '#4FB4FF'],
    ['petals', 'Falling petals', '#FF9EC4'],
    ['orbs', 'Magic orbs', '#B46BE0'],
    ['hearts', 'Hearts', '#F0304A'],
    ['notes', 'Music notes', '#1F8A70'],
  ]),
} as const;
export type GearSlot = keyof typeof GEAR_3D;
export const GEAR_SLOTS = Object.keys(GEAR_3D) as GearSlot[];
export const gearItem = (slot: GearSlot, id: string): GearItem | null =>
  GEAR_3D[slot].find((g) => g.id === id) ?? null;

export type MoveGroup = 'Everyday' | 'Active' | 'Fun' | 'Action';
export interface Move3d extends Named {
  group: MoveGroup;
  emoji: string;
  /** The face that goes with it, and the pose small portraits use instead. */
  face: string;
  pose: string;
}
const moves = (
  rows: readonly (readonly [string, string, MoveGroup, string, string, string])[],
): readonly Move3d[] =>
  rows.map(([id, name, group, emoji, face, pose]) => ({ id, name, group, emoji, face, pose }));
/** Whole-body moves of the 3D person. They play in the studio and stand still in pictures. */
export const MOVES_3D = moves([
  ['walk', 'Walk', 'Everyday', '🚶', 'happy', 'portrait'],
  ['sit', 'Sit', 'Everyday', '🪑', 'relaxed', 'portrait'],
  ['relax', 'Sit on the floor', 'Everyday', '😌', 'relaxed', 'portrait'],
  ['talk', 'Talk', 'Everyday', '🗣️', 'happy', 'shrug'],
  ['introduce', 'Introduce yourself', 'Everyday', '🤝', 'confident', 'wave'],
  ['laugh', 'Laugh', 'Everyday', '😂', 'laughing', 'portrait'],
  ['run', 'Run', 'Active', '🏃', 'confident', 'portrait'],
  ['jacks', 'Jumping jacks', 'Active', '🤸', 'excited', 'celebrate'],
  ['squat', 'Squats', 'Active', '🏋️', 'confident', 'portrait'],
  ['yoga', 'Tree pose', 'Active', '🧘', 'relaxed', 'namaste'],
  ['bhangra', 'Bhangra', 'Fun', '🥁', 'laughing', 'celebrate'],
  ['groove', 'Groove', 'Fun', '🕺', 'happy', 'dance'],
  ['robot', 'Robot dance', 'Fun', '🤖', 'neutral', 'portrait'],
  ['champion', 'Champion', 'Fun', '🏆', 'excited', 'celebrate'],
  ['hero', 'Hero stand', 'Action', '🦸', 'confident', 'portrait'],
  ['guard', 'Fighting stance', 'Action', '🥊', 'confident', 'portrait'],
  ['kick', 'High kick', 'Action', '🥋', 'confident', 'portrait'],
  ['landing', 'Hero landing', 'Action', '💥', 'confident', 'portrait'],
  ['power-up', 'Power up', 'Action', '⚡', 'angry', 'celebrate'],
  ['fly', 'Fly', 'Action', '🚀', 'excited', 'portrait'],
  ['blade', 'Blade stance', 'Action', '⚔️', 'confident', 'portrait'],
]);
export const move3d = (id: string | null | undefined): Move3d | null =>
  MOVES_3D.find((m) => m.id === id) ?? null;

const id = (list: readonly Named[]) => z.enum(list.map((x) => x.id) as [string, ...string[]]);
const piece = (slot: WearSlot) =>
  z.object({
    id: z.enum(WARDROBE[slot].map((x) => x.id) as [string, ...string[]]),
    color: hex.nullable().default(null),
    color2: hex.nullable().default(null),
    print: id(PRINTS_3D).nullable().default(null),
  });
const maybe = (slot: WearSlot) => piece(slot).nullable().default(null);

const gearPiece = (slot: GearSlot) =>
  z.object({ id: id(GEAR_3D[slot]), color: hex.nullable().default(null) }).nullish();
export const Gear3dSchema = z.object({
  wings: gearPiece('wings'),
  head: gearPiece('head'),
  hand: gearPiece('hand'),
  aura: gearPiece('aura'),
});
export type Gear3d = z.infer<typeof Gear3dSchema>;
export type GearWorn = NonNullable<Gear3d['wings']>;

export const Avatar3dBodySchema = z.object({
  /** 0 = masculine build, 1 = feminine build, anything between is fine. */
  frame: unit,
  /** Mix of the three face families the body data was made from. */
  heritage: z.tuple([unit, unit, unit]).default([0.34, 0.33, 0.33]),
  /** Adults only. */
  age: z.number().min(18).max(80).default(26),
  height: unit.default(0.5),
  weight: unit.default(0.45),
  muscle: unit.default(0.5),
  chest: unit.default(0.45),
  details: z
    .record(z.string(), slide)
    .default({})
    .transform((d) =>
      Object.fromEntries(Object.entries(d).filter(([k, v]) => SLIDER_IDS.has(k) && v !== 0)),
    ),
});

export const Avatar3dSpecSchema = z
  .object({
    body: Avatar3dBodySchema,
    skin: z.object({
      tone: hex,
      lips: hex.nullable().default(null),
      blush: unit.default(0),
      shadow: hex.nullable().default(null),
      liner: unit.default(0),
      freckles: unit.default(0),
      stubble: unit.default(0),
      bindi: hex.nullable().default(null),
    }),
    face: z.object({
      brows: z.enum(BROWS_3D as [string, ...string[]]).default('1'),
      browColor: hex.nullable().default(null),
      lashes: z.enum(LASHES_3D as [string, ...string[]]).default('1'),
      eyes: hex.default('#4A2F1D'),
      beard: id(BEARDS_3D).default('none'),
      beardColor: hex.nullable().default(null),
    }),
    hair: z.object({
      id: id(HAIR_3D),
      color: hex.default('#241813'),
      tips: hex.nullable().default(null),
    }),
    outfit: z.object({
      top: maybe('top'),
      bottom: maybe('bottom'),
      dress: maybe('dress'),
      outer: maybe('outer'),
      shoes: maybe('shoes'),
      head: maybe('head'),
      eyes: maybe('eyes'),
      ears: maybe('ears'),
      neck: maybe('neck'),
      wrist: maybe('wrist'),
      back: maybe('back'),
    }),
    stage: id(STAGES_3D).default('studio'),
    light: id(LIGHTS_3D).default('soft'),
    // Both came later (2026-12-30): left out of everything saved before, and of plain avatars.
    gear: Gear3dSchema.optional(),
    move: id(MOVES_3D).nullish(),
  })
  // An avatar is always dressed: a full outfit, or a top and a bottom.
  .transform((s) => ({ ...s, outfit: dressed(s.outfit) }));
export type Avatar3dSpec = z.infer<typeof Avatar3dSpecSchema>;
export type Avatar3dBody = Avatar3dSpec['body'];
export type Avatar3dOutfit = Avatar3dSpec['outfit'];
export type Worn = NonNullable<Avatar3dOutfit['top']>;

const LONG_WEAR =
  /^dress-(?!overalls|summer|skater)|^bottom-(pencil|midi|maxi|tiered|saree)-skirt|^bottom-lehenga/;
const WIDE_LEGS = new Set(['kick', 'landing', 'yoga']);
/** The moves that suit what is worn: nobody kicks high in a saree, the cloth would not follow. */
export const movesFor = (s: Avatar3dSpec): readonly Move3d[] =>
  LONG_WEAR.test((s.outfit.dress ?? s.outfit.bottom)?.id ?? '')
    ? MOVES_3D.filter((m) => !WIDE_LEGS.has(m.id))
    : MOVES_3D;

/** A piece in the colours it comes in. */
export function worn(id: string, patch: Partial<Worn> = {}): Worn {
  const w = wearItem(id);
  return { id, color: w?.color ?? null, color2: w?.color2 ?? null, print: null, ...patch };
}
function dressed<T extends { top: Worn | null; bottom: Worn | null; dress: Worn | null }>(o: T): T {
  if (o.dress) return { ...o, top: null, bottom: null };
  return { ...o, top: o.top ?? worn('top-classic-tee'), bottom: o.bottom ?? worn('bottom-jeans') };
}
/** Puts a piece on (or takes it off with null), keeping the avatar dressed. */
export function putOn(s: Avatar3dSpec, slot: WearSlot, w: Worn | null): Avatar3dSpec {
  const o = { ...s.outfit, [slot]: w };
  if (w && (slot === 'top' || slot === 'bottom')) o.dress = null;
  const next = { ...s, outfit: dressed(o) };
  if (w && slot === 'back' && s.gear?.wings) return putGear(next, 'wings', null);
  if (w && slot === 'head' && s.gear?.head && !OVER_HATS.has(s.gear.head.id))
    return putGear(next, 'head', null);
  return next;
}
/** A whole outfit at once; glasses, jewellery and the like stay unless the outfit has its own. */
export function putOnOutfit(s: Avatar3dSpec, o: Partial<Avatar3dOutfit>): Avatar3dSpec {
  const { eyes, ears, neck, wrist, back } = s.outfit;
  const none = { top: null, bottom: null, dress: null, outer: null, shoes: null, head: null };
  return { ...s, outfit: dressed({ ...none, eyes, ears, neck, wrist, back, ...o }) };
}

/** Wings, halo, sword and the like: puts one on, or takes it off with null. */
export function putGear(s: Avatar3dSpec, slot: GearSlot, g: GearWorn | null): Avatar3dSpec {
  const gear = Object.fromEntries(
    Object.entries({ ...s.gear, [slot]: g }).filter(([, v]) => v),
  ) as Gear3d;
  const { gear: _, ...rest } = s;
  // Two things cannot sit on the same back or on top of the same hat.
  const outfit = { ...s.outfit };
  if (g && slot === 'wings') outfit.back = null;
  if (g && slot === 'head' && !OVER_HATS.has(g.id)) outfit.head = null;
  return { ...rest, outfit, ...(Object.keys(gear).length ? { gear } : null) };
}
const OVER_HATS = new Set(['halo', 'visor']);

// ------------------------------------------------------------------------------- palettes

export const SKIN_TONES_3D = [
  '#F9DCC8', '#F2C9AE', '#EBB998', '#E0A982', '#D39A72', '#C68A62', '#B87A53', '#A66A45',
  '#935A39', '#7F4B2F', '#6B3D27', '#573120', '#45271B', '#352017',
] as const; // prettier-ignore
/** Skin from another world, for fantasy characters. */
export const FANTASY_SKIN_3D = [
  '#8FC98A', '#7FB9E6', '#A896E0', '#E79AB8', '#E08A6A', '#9FD8D0', '#B9BDC7', '#6C7A89',
] as const; // prettier-ignore
export const HAIR_COLORS_3D = [
  '#14100F', '#241813', '#3A241A', '#553322', '#6F4329', '#8C5A33', '#A8713D', '#C49254',
  '#DDB97A', '#EFDCAF', '#8A3A1E', '#B2502A', '#D9743A', '#6E6A68', '#A9A6A3', '#E8E6E2',
  '#1F3C88', '#3E6FD8', '#2FA6A0', '#2F8F4E', '#7B3FD1', '#B46BE0', '#D6457A', '#F19BC0',
  '#C4161C', '#F2B829',
] as const; // prettier-ignore
export const EYE_COLORS_3D = [
  '#2B1A10', '#4A2F1D', '#6B4423', '#8C6A3B', '#6F7A35', '#3F7A4A', '#2F7F86', '#3E7AA8',
  '#6FA3C8', '#7C8791', '#5A4A8C', '#B08A2E',
] as const; // prettier-ignore
export const LIP_COLORS_3D = [
  '#B5655B', '#C97B74', '#9E4B47', '#C4383F', '#A0244A', '#D6457A', '#E88AA6', '#7A2E3A',
  '#5E2430', '#B4532A', '#8E5A4A', '#6B2C4F',
] as const; // prettier-ignore
export const SHADOW_COLORS_3D = [
  '#8C5A3C', '#B07A52', '#6B4A5C', '#8A4A6E', '#4A5F8C', '#2F6F6A', '#5A4A8C', '#C9A227',
  '#D98AA0', '#3D3D46',
] as const; // prettier-ignore
export const CLOTH_COLORS_3D = [
  '#FFFFFF', '#F4F1EA', '#E6D7BD', '#C2A878', '#8C6B48', '#5A3A26', '#15171C', '#3D3D46',
  '#8A8F98', '#1E2A44', '#2B3350', '#2E6BE6', '#7FB2E5', '#0EA5B7', '#1F6E5C', '#1F8A70',
  '#4D5B3A', '#7BAF5B', '#F2B829', '#D9A441', '#F07A2B', '#B4532A', '#E5484D', '#C4161C',
  '#7A1530', '#A0244A', '#D6457A', '#FFB3CD', '#9B4DCA', '#5B4FD9',
] as const; // prettier-ignore

// -------------------------------------------------------------------------------- people

type Draft = {
  body: Partial<Avatar3dBody> & { frame: number };
  skin: Partial<Avatar3dSpec['skin']> & { tone: string };
  face?: Partial<Avatar3dSpec['face']>;
  hair: Partial<Avatar3dSpec['hair']> & { id: string };
  outfit: Partial<Avatar3dOutfit>;
  stage?: string;
  light?: string;
};
const person = (d: Draft): Avatar3dSpec => Avatar3dSpecSchema.parse({ face: {}, ...d });
/** Small touches most people like on an avatar: open, friendly eyes and defined features. */
const HER = { eyeSize: 0.35, eyeOpen: 0.2, eyeTilt: 0.2, cheekBones: 0.35, noseWidth: -0.35, noseTip: 0.25, upperLip: 0.45, lowerLip: 0.35, jawWidth: -0.3, chinHeight: -0.15, faceFat: -0.1 }; // prettier-ignore
const HIM = { eyeSize: 0.22, eyeOpen: 0.1, cheekBones: 0.35, jawBones: 0.45, jawWidth: 0.15, chinForward: 0.25, noseWidth: -0.2, browHeight: -0.15, shoulders: -0.45 }; // prettier-ignore
const w = worn;

export interface Person3d {
  id: string;
  name: string;
  spec: Avatar3dSpec;
}
/** Ready-made people to start from. Everything about them can be changed afterwards. */
export const PEOPLE_3D: readonly Person3d[] = [
  { id: 'aarav', name: 'Aarav', spec: person({ body: { frame: 0, heritage: [0.45, 0.35, 0.2], age: 27, height: 0.56, weight: 0.42, muscle: 0.6, details: HIM }, skin: { tone: '#B87A53', stubble: 0.55 }, face: { brows: '10', eyes: '#3A2414' }, hair: { id: 'swept-back', color: '#1B1310' }, outfit: { top: w('top-classic-tee'), outer: w('outer-denim-jacket'), bottom: w('bottom-chinos', { color: '#3D3D46' }), shoes: w('shoes-sneakers'), wrist: w('wrist-watch') } }) },
  { id: 'ananya', name: 'Ananya', spec: person({ body: { frame: 1, heritage: [0.5, 0.35, 0.15], age: 25, height: 0.48, weight: 0.42, muscle: 0.45, details: HER }, skin: { tone: '#C68A62', lips: '#A83C4B', blush: 0.3, liner: 0.6, bindi: '#A0244A' }, face: { brows: '2', lashes: '2', eyes: '#3A2414' }, hair: { id: 'long-straight', color: '#17100E' }, outfit: { dress: w('dress-saree'), shoes: w('shoes-sandals'), ears: w('ears-jhumka'), wrist: w('wrist-bangles') }, stage: 'festival', light: 'warm' }) },
  { id: 'vikram', name: 'Vikram', spec: person({ body: { frame: 0, heritage: [0.6, 0.25, 0.15], age: 34, height: 0.6, weight: 0.52, muscle: 0.62, details: HIM }, skin: { tone: '#A66A45' }, face: { brows: '10', beard: 'full', eyes: '#2B1A10' }, hair: { id: 'short-neat', color: '#120D0C' }, outfit: { top: w('top-long-kurta'), outer: w('outer-nehru-vest'), bottom: w('bottom-churidar'), shoes: w('shoes-mojari'), head: w('head-turban') }, stage: 'sunset', light: 'warm' }) },
  { id: 'meera', name: 'Meera', spec: person({ body: { frame: 1, heritage: [0.45, 0.4, 0.15], age: 31, height: 0.52, weight: 0.46, muscle: 0.5, details: { ...HER, faceFat: 0.1 } }, skin: { tone: '#935A39', lips: '#9E4B47', liner: 0.4 }, face: { brows: '4', lashes: '1', eyes: '#2B1A10' }, hair: { id: 'inverted-bob', color: '#14100F' }, outfit: { top: w('top-fitted-blazer'), bottom: w('bottom-slim-trousers', { color: '#23262E' }), shoes: w('shoes-flats'), eyes: w('eyes-round'), ears: w('ears-studs') }, stage: 'office', light: 'studio' }) },
  { id: 'liam', name: 'Liam', spec: person({ body: { frame: 0, heritage: [1, 0, 0], age: 29, height: 0.6, weight: 0.46, muscle: 0.58, details: HIM }, skin: { tone: '#EBB998', stubble: 0.35, freckles: 0.25 }, face: { brows: '6', eyes: '#3E7AA8' }, hair: { id: 'textured-crop', color: '#8C5A33' }, outfit: { top: w('top-hoodie'), bottom: w('bottom-jeans'), shoes: w('shoes-high-tops') }, stage: 'mountains' }) },
  { id: 'sofia', name: 'Sofia', spec: person({ body: { frame: 1, heritage: [0.9, 0, 0.1], age: 26, height: 0.52, weight: 0.42, muscle: 0.5, details: HER }, skin: { tone: '#E0A982', lips: '#C4383F', blush: 0.35, liner: 0.5 }, face: { brows: '5', lashes: '2', eyes: '#6B4423' }, hair: { id: 'curled-bob', color: '#553322' }, outfit: { dress: w('dress-summer', { print: 'floral', color: '#1E4E8C', color2: '#F4F1EA' }), shoes: w('shoes-sandals'), head: w('head-sun-hat') }, stage: 'beach', light: 'warm' }) },
  { id: 'kai', name: 'Kai', spec: person({ body: { frame: 0, heritage: [0.1, 0.9, 0], age: 24, height: 0.52, weight: 0.38, muscle: 0.5, details: { ...HIM, jawBones: 0.2 } }, skin: { tone: '#E0A982' }, face: { brows: '7', eyes: '#2B1A10' }, hair: { id: 'textured-crop', color: '#14100F' }, outfit: { top: w('top-relaxed-tee', { color: '#F4F1EA' }), outer: w('outer-bomber'), bottom: w('bottom-joggers'), shoes: w('shoes-trainers'), head: w('head-headphones') }, stage: 'neon', light: 'cool' }) },
  { id: 'yuna', name: 'Yuna', spec: person({ body: { frame: 1, heritage: [0.1, 0.9, 0], age: 23, height: 0.44, weight: 0.38, muscle: 0.42, details: HER }, skin: { tone: '#F2C9AE', lips: '#D6637A', blush: 0.4, liner: 0.4 }, face: { brows: '3', lashes: '3', eyes: '#4A2F1D' }, hair: { id: 'blunt-bob-fringe', color: '#241813' }, outfit: { top: w('top-sweater', { color: '#E9B7C6' }), bottom: w('bottom-pleated-skirt', { color: '#3D3D46' }), shoes: w('shoes-ankle-boots') }, stage: 'garden' }) },
  { id: 'amara', name: 'Amara', spec: person({ body: { frame: 1, heritage: [0, 0.05, 0.95], age: 28, height: 0.55, weight: 0.47, muscle: 0.55, details: HER }, skin: { tone: '#6B3D27', lips: '#7A2E3A', shadow: '#C9A227', liner: 0.5 }, face: { brows: '2', lashes: '2', eyes: '#2B1A10' }, hair: { id: 'coils', color: '#14100F' }, outfit: { dress: w('dress-evening-gown', { color: '#D9862B' }), shoes: w('shoes-sandals'), ears: w('ears-hoops') }, stage: 'spotlight', light: 'warm' }) },
  { id: 'kofi', name: 'Kofi', spec: person({ body: { frame: 0, heritage: [0, 0, 1], age: 30, height: 0.62, weight: 0.5, muscle: 0.72, details: HIM }, skin: { tone: '#573120' }, face: { brows: '10', beard: 'circle', eyes: '#2B1A10' }, hair: { id: 'high-top', color: '#14100F' }, outfit: { top: w('top-jersey'), bottom: w('bottom-shorts', { color: '#1E2A44' }), shoes: w('shoes-trainers'), wrist: w('wrist-sweatband') }, stage: 'sky' }) },
  { id: 'layla', name: 'Layla', spec: person({ body: { frame: 1, heritage: [0.8, 0.1, 0.1], age: 27, height: 0.48, weight: 0.44, muscle: 0.45, details: HER }, skin: { tone: '#D39A72', lips: '#A83C4B', liner: 0.7 }, face: { brows: '4', lashes: '2', eyes: '#6F7A35' }, hair: { id: 'none' }, outfit: { dress: w('dress-abaya', { color: '#2B3350' }), shoes: w('shoes-flats'), head: w('head-hijab', { color: '#C8B6A6' }) }, stage: 'city' }) },
  { id: 'omar', name: 'Omar', spec: person({ body: { frame: 0, heritage: [0.85, 0, 0.15], age: 41, height: 0.55, weight: 0.58, muscle: 0.55, details: HIM }, skin: { tone: '#C68A62' }, face: { brows: '10', beard: 'short', eyes: '#4A2F1D' }, hair: { id: 'crew-cut', color: '#241813' }, outfit: { top: w('top-suit-jacket'), bottom: w('bottom-formal-trousers'), shoes: w('shoes-oxfords'), eyes: w('eyes-rectangle') }, stage: 'office', light: 'studio' }) },
  { id: 'grace', name: 'Grace', spec: person({ body: { frame: 1, heritage: [0.9, 0.1, 0], age: 64, height: 0.44, weight: 0.52, muscle: 0.4, details: { ...HER, eyeBags: -0.3 } }, skin: { tone: '#EBB998', lips: '#C97B74', blush: 0.25 }, face: { brows: '1', eyes: '#6FA3C8' }, hair: { id: 'inverted-bob', color: '#D9D6D2' }, outfit: { top: w('top-turtleneck', { color: '#7A1530' }), outer: w('outer-cardigan'), bottom: w('bottom-wide-leg'), shoes: w('shoes-loafers'), eyes: w('eyes-cat-eye'), neck: w('neck-pearls') } }) },
  { id: 'raj', name: 'Raj', spec: person({ body: { frame: 0, heritage: [0.5, 0.35, 0.15], age: 62, height: 0.48, weight: 0.6, muscle: 0.45, details: HIM }, skin: { tone: '#935A39' }, face: { brows: '10', beard: 'thick-moustache', beardColor: '#D9D6D2', eyes: '#2B1A10' }, hair: { id: 'short-neat', color: '#CFCBC6' }, outfit: { outer: w('outer-sherwani'), bottom: w('bottom-churidar'), shoes: w('shoes-mojari'), top: w('top-long-tee', { color: '#F4F1EA' }) }, stage: 'festival', light: 'warm' }) },
  { id: 'zoe', name: 'Zoe', spec: person({ body: { frame: 1, heritage: [0.5, 0, 0.5], age: 22, height: 0.55, weight: 0.42, muscle: 0.62, details: HER }, skin: { tone: '#A66A45', lips: '#B5655B', freckles: 0.5 }, face: { brows: '5', lashes: '1', eyes: '#6B4423' }, hair: { id: 'afro', color: '#3A241A' }, outfit: { top: w('top-crop-tank'), bottom: w('bottom-leggings'), shoes: w('shoes-trainers', { color: '#F2B829' }), wrist: w('wrist-smart-watch') }, stage: 'sky' }) },
  { id: 'nisha', name: 'Nisha', spec: person({ body: { frame: 1, heritage: [0.45, 0.35, 0.2], age: 29, height: 0.5, weight: 0.6, muscle: 0.45, details: { ...HER, faceFat: 0.25 } }, skin: { tone: '#7F4B2F', lips: '#A0244A', liner: 0.5, bindi: '#C4161C' }, face: { brows: '4', lashes: '2', eyes: '#2B1A10' }, hair: { id: 'low-braid', color: '#14100F' }, outfit: { top: w('top-choli'), bottom: w('bottom-lehenga'), neck: w('neck-dupatta', { color: '#F2B829', color2: '#A0244A' }), shoes: w('shoes-kolhapuri'), ears: w('ears-jhumka'), wrist: w('wrist-bangles') }, stage: 'festival', light: 'warm' }) },
]; // prettier-ignore
export const DEFAULT_AVATAR_3D: Avatar3dSpec = PEOPLE_3D[0]!.spec;

export interface Outfit3d {
  id: string;
  name: string;
  style: WearStyle;
  outfit: Partial<Avatar3dOutfit>;
}
/** One-tap outfits. */
export const OUTFITS_3D: readonly Outfit3d[] = [
  { id: 'weekend', name: 'Weekend', style: 'everyday', outfit: { top: w('top-classic-tee'), bottom: w('bottom-jeans'), shoes: w('shoes-sneakers') } },
  { id: 'layers', name: 'Easy layers', style: 'everyday', outfit: { top: w('top-relaxed-tee', { color: '#F4F1EA' }), outer: w('outer-cardigan'), bottom: w('bottom-chinos'), shoes: w('shoes-loafers') } },
  { id: 'biker', name: 'Leather and denim', style: 'everyday', outfit: { top: w('top-v-neck', { color: '#F4F1EA' }), outer: w('outer-leather-jacket'), bottom: w('bottom-skinny-jeans'), shoes: w('shoes-chunky-boots') } },
  { id: 'summer', name: 'Summer day', style: 'everyday', outfit: { top: w('top-casual-shirt', { print: 'leaves', color: '#1F6E5C', color2: '#F4F1EA' }), bottom: w('bottom-bermuda', { color: '#F4F1EA' }), shoes: w('shoes-slides'), head: w('head-bucket-hat') } },
  { id: 'floral', name: 'Floral dress', style: 'everyday', outfit: { dress: w('dress-summer', { print: 'floral', color: '#A0244A', color2: '#FFE6EF' }), shoes: w('shoes-sandals') } },
  { id: 'office', name: 'Office', style: 'work', outfit: { top: w('top-formal-shirt'), neck: w('neck-tie'), bottom: w('bottom-formal-trousers'), shoes: w('shoes-oxfords') } },
  { id: 'boardroom', name: 'Boardroom', style: 'work', outfit: { top: w('top-fitted-blazer'), bottom: w('bottom-pencil-skirt'), shoes: w('shoes-flats') } },
  { id: 'smart', name: 'Smart casual', style: 'work', outfit: { top: w('top-turtleneck'), outer: w('outer-long-coat'), bottom: w('bottom-slim-trousers'), shoes: w('shoes-ankle-boots') } },
  { id: 'suit', name: 'Suit', style: 'formal', outfit: { top: w('top-suit-jacket'), bottom: w('bottom-formal-trousers'), shoes: w('shoes-formal') } },
  { id: 'black-tie', name: 'Black tie', style: 'formal', outfit: { top: w('top-tuxedo'), bottom: w('bottom-formal-trousers'), shoes: w('shoes-formal') } },
  { id: 'gown', name: 'Evening gown', style: 'formal', outfit: { dress: w('dress-evening-gown'), shoes: w('shoes-sandals') } },
  { id: 'saree', name: 'Silk saree', style: 'indian', outfit: { dress: w('dress-saree'), shoes: w('shoes-sandals') } },
  { id: 'lehenga', name: 'Lehenga choli', style: 'indian', outfit: { top: w('top-choli'), bottom: w('bottom-lehenga'), neck: w('neck-dupatta'), shoes: w('shoes-kolhapuri') } },
  { id: 'salwar', name: 'Salwar kameez', style: 'indian', outfit: { top: w('top-kurti', { print: 'block-print' }), bottom: w('bottom-salwar'), neck: w('neck-dupatta', { color: '#F4F1EA', color2: '#0EA5B7' }), shoes: w('shoes-kolhapuri') } },
  { id: 'kurta', name: 'Kurta pyjama', style: 'indian', outfit: { top: w('top-long-kurta'), bottom: w('bottom-pyjama'), shoes: w('shoes-kolhapuri') } },
  { id: 'nehru', name: 'Kurta and Nehru vest', style: 'indian', outfit: { top: w('top-long-kurta', { color: '#F4F1EA' }), outer: w('outer-nehru-vest'), bottom: w('bottom-churidar'), shoes: w('shoes-mojari') } },
  { id: 'sherwani', name: 'Sherwani and safa', style: 'indian', outfit: { top: w('top-long-tee', { color: '#F4F1EA' }), outer: w('outer-sherwani'), bottom: w('bottom-churidar', { color: '#A0244A' }), shoes: w('shoes-mojari'), head: w('head-royal-turban') } },
  { id: 'dhoti', name: 'Kurta and dhoti', style: 'indian', outfit: { top: w('top-short-kurta', { color: '#F59A1B' }), bottom: w('bottom-dhoti'), shoes: w('shoes-kolhapuri') } },
  { id: 'anarkali', name: 'Anarkali', style: 'indian', outfit: { dress: w('dress-anarkali'), shoes: w('shoes-kolhapuri') } },
  { id: 'gym', name: 'Gym', style: 'sport', outfit: { top: w('top-muscle-tank'), bottom: w('bottom-running-shorts'), shoes: w('shoes-trainers') } },
  { id: 'yoga', name: 'Yoga', style: 'sport', outfit: { top: w('top-sport-crop', { color: '#7B5BD6' }), bottom: w('bottom-leggings'), shoes: w('shoes-trainers', { color: '#F4F1EA' }) } },
  { id: 'match', name: 'Match day', style: 'sport', outfit: { top: w('top-jersey'), bottom: w('bottom-track-pants'), shoes: w('shoes-trainers') } },
  { id: 'party', name: 'Night out', style: 'party', outfit: { dress: w('dress-skater', { color: '#5B1A3A' }), shoes: w('shoes-knee-boots') } },
  { id: 'birthday', name: 'Birthday', style: 'party', outfit: { top: w('top-casual-shirt', { print: 'stars', color: '#2B3350', color2: '#F2B829' }), bottom: w('bottom-chinos'), shoes: w('shoes-sneakers'), head: w('head-party-hat') } },
  { id: 'snow', name: 'Snow day', style: 'winter', outfit: { top: w('top-turtleneck', { color: '#F4F1EA' }), outer: w('outer-puffer-jacket'), bottom: w('bottom-chinos', { color: '#22252C' }), shoes: w('shoes-ankle-boots'), head: w('head-bobble-hat') } },
  { id: 'festive', name: 'Festive jumper', style: 'winter', outfit: { top: w('top-sweater', { print: 'ikat', color: '#C4161C', color2: '#F4F1EA' }), bottom: w('bottom-jeans'), shoes: w('shoes-ankle-boots'), head: w('head-santa-hat') } },
  { id: 'abaya', name: 'Abaya and hijab', style: 'world', outfit: { dress: w('dress-abaya'), shoes: w('shoes-flats'), head: w('head-hijab') } },
  { id: 'thobe', name: 'Thobe', style: 'world', outfit: { dress: w('dress-thobe'), shoes: w('shoes-sandals') } },
  { id: 'kimono', name: 'Kimono', style: 'world', outfit: { dress: w('dress-kimono'), shoes: w('shoes-sandals') } },
  { id: 'street', name: 'Street style', style: 'street', outfit: { top: w('top-relaxed-tee', { color: '#F4F1EA' }), outer: w('outer-bomber', { color: '#15171C', color2: '#E5484D' }), bottom: w('bottom-joggers', { color: '#15171C' }), shoes: w('shoes-high-tops', { color: '#E5484D' }), head: w('head-cap-back', { color: '#15171C' }) } },
  { id: 'skater', name: 'Tie-dye and denim', style: 'street', outfit: { top: w('top-relaxed-tee', { print: 'tie-dye', color: '#9B4DCA', color2: '#F2B829' }), bottom: w('bottom-denim-shorts'), shoes: w('shoes-high-tops'), head: w('head-beanie', { color: '#F07A2B' }) } },
  { id: 'gamer', name: 'Pro gamer', style: 'gaming', outfit: { top: w('top-jersey', { color: '#5B2BC4', color2: '#35E0FF' }), bottom: w('bottom-joggers', { color: '#15171C' }), shoes: w('shoes-high-tops', { color: '#5B2BC4', color2: '#35E0FF' }), head: w('head-headphones', { color: '#35E0FF', color2: '#15171C' }) } },
  { id: 'streamer', name: 'Streamer', style: 'gaming', outfit: { top: w('top-hoodie', { color: '#15171C', color2: '#FF4FD8' }), bottom: w('bottom-skinny-jeans'), shoes: w('shoes-sneakers', { color: '#FF4FD8' }), head: w('head-headphones', { color: '#FF4FD8', color2: '#15171C' }), eyes: w('eyes-round', { color: '#15171C' }) } },
  { id: 'anime-school', name: 'Anime school', style: 'anime', outfit: { top: w('top-formal-shirt'), outer: w('outer-cardigan', { color: '#1E2A44' }), neck: w('neck-tie', { color: '#C4161C' }), bottom: w('bottom-pleated-skirt', { color: '#2B3350' }), shoes: w('shoes-loafers') } },
  { id: 'anime-hero', name: 'Anime hero', style: 'anime', outfit: { top: w('top-v-neck', { color: '#0FA39A' }), bottom: w('bottom-joggers', { color: '#F4F1EA' }), shoes: w('shoes-ankle-boots', { color: '#7A1530', color2: '#F4F1EA' }), wrist: w('wrist-sweatband', { color: '#7A1530' }) } },
  { id: 'ninja', name: 'Shadow ninja', style: 'anime', outfit: { top: w('top-turtleneck', { color: '#15171C' }), bottom: w('bottom-joggers', { color: '#1E2230' }), shoes: w('shoes-ankle-boots', { color: '#15171C' }), head: w('head-headband', { color: '#C4161C' }), neck: w('neck-scarf', { color: '#C4161C' }) } },
  { id: 'superhero', name: 'Superhero', style: 'fantasy', outfit: { top: w('top-long-sleeve', { color: '#4B2FB5' }), bottom: w('bottom-leggings', { color: '#23194F' }), shoes: w('shoes-knee-boots', { color: '#F2B829', color2: '#B5832A' }), back: w('back-cape', { color: '#F2B829' }) } },
  { id: 'royal', name: 'Royal guard', style: 'fantasy', outfit: { outer: w('outer-sherwani', { color: '#3D4657', color2: '#D9DDE4' }), top: w('top-turtleneck'), bottom: w('bottom-leggings', { color: '#23262E' }), shoes: w('shoes-knee-boots', { color: '#3D4657', color2: '#23262E' }), back: w('back-cape', { color: '#7A1530' }) } },
  { id: 'mage', name: 'Night mage', style: 'fantasy', outfit: { dress: w('dress-abaya', { print: 'stars', color: '#2B2358', color2: '#F2B829' }), shoes: w('shoes-ankle-boots'), neck: w('neck-pendant') } },
  { id: 'cyber', name: 'Cyber city', style: 'future', outfit: { top: w('top-crop-tee', { color: '#15171C' }), outer: w('outer-leather-jacket', { color: '#101725' }), bottom: w('bottom-leggings', { color: '#1B2440' }), shoes: w('shoes-chunky-boots', { color: '#15171C', color2: '#FF4FD8' }) } },
  { id: 'astronaut', name: 'Space crew', style: 'future', outfit: { top: w('top-turtleneck', { color: '#F4F1EA' }), outer: w('outer-puffer-jacket', { color: '#F4F1EA' }), bottom: w('bottom-joggers', { color: '#F4F1EA' }), shoes: w('shoes-chunky-boots', { color: '#F4F1EA', color2: '#F07A2B' }) } },
]; // prettier-ignore

const from = (id: string) => PEOPLE_3D.find((p) => p.id === id)!.spec;
const looks = (id: string) => OUTFITS_3D.find((o) => o.id === id)!.outfit;
const hero = (
  base: string,
  set: string,
  d: Partial<Omit<Avatar3dSpec, 'outfit' | 'hair' | 'skin' | 'face'>> & {
    hair: Avatar3dSpec['hair'];
    skin?: Partial<Avatar3dSpec['skin']>;
    face?: Partial<Avatar3dSpec['face']>;
    wear?: Partial<Avatar3dOutfit>;
  },
): Avatar3dSpec => {
  const b = from(base);
  const { skin, face, wear, ...rest } = d;
  const outfit = { head: null, eyes: null, ears: null, neck: null, wrist: null, back: null, ...looks(set), ...wear }; // prettier-ignore
  return Avatar3dSpecSchema.parse({ ...b, light: 'soft', ...rest, skin: { ...b.skin, bindi: null, ...skin }, face: { ...b.face, ...face }, outfit }); // prettier-ignore
};
/** Original characters to start from: every one can be changed like any other avatar. */
export const HEROES_3D: readonly Person3d[] = [
  { id: 'blaze', name: 'Blaze', spec: hero('kai', 'anime-hero', { hair: { id: 'spiky-crop', color: '#C4161C', tips: '#F07A2B' }, face: { eyes: '#8A4B1E', browColor: '#8A3A1E' }, body: { ...from('kai').body, muscle: 0.9, weight: 0.48 }, gear: { aura: { id: 'energy', color: '#FF6A3D' } }, move: 'power-up', stage: 'sunset', light: 'warm' }) },
  { id: 'shadow', name: 'Shadow', spec: hero('kai', 'ninja', { hair: { id: 'textured-crop', color: '#14100F', tips: '#C4161C' }, gear: { hand: { id: 'sword', color: '#C4161C' } }, move: 'blade', stage: 'night', light: 'cool' }) },
  { id: 'nova', name: 'Nova', spec: hero('amara', 'astronaut', { hair: { id: 'coils', color: '#14100F', tips: null }, skin: { shadow: null }, gear: { head: { id: 'space-helmet', color: null }, wings: { id: 'jetpack', color: null } }, move: 'fly', stage: 'space', light: 'cool' }) },
  { id: 'pixel', name: 'Pixel', spec: hero('yuna', 'gamer', { hair: { id: 'blunt-bob-fringe', color: '#7B3FD1', tips: '#35E0FF' }, face: { eyes: '#2F7F86' }, move: 'groove', stage: 'arcade', light: 'cool' }) },
  { id: 'cipher', name: 'Cipher', spec: hero('zoe', 'cyber', { hair: { id: 'side-bob', color: '#D6457A', tips: '#7B3FD1' }, gear: { head: { id: 'visor', color: null }, hand: { id: 'light-blade', color: '#FF4FD8' } }, move: 'guard', stage: 'neon', light: 'cool' }) },
  { id: 'seraph', name: 'Seraph', spec: hero('sofia', 'gown', { hair: { id: 'long-straight', color: '#EFDCAF', tips: null }, face: { eyes: '#6FA3C8' }, wear: { dress: w('dress-evening-gown', { color: '#F4F1EA', color2: '#D9A441' }) }, gear: { wings: { id: 'angel', color: null }, head: { id: 'halo', color: null }, aura: { id: 'sparkles', color: null } }, stage: 'sky' }) },
  { id: 'draco', name: 'Draco', spec: hero('liam', 'royal', { hair: { id: 'swept-back', color: '#E8E6E2', tips: null }, face: { eyes: '#B08A2E' }, wear: { back: null }, gear: { wings: { id: 'dragon', color: null }, head: { id: 'horns', color: null }, hand: { id: 'sword', color: null } }, stage: 'mountains', light: 'dramatic' }) },
  { id: 'mystic', name: 'Mystic', spec: hero('ananya', 'mage', { hair: { id: 'long-straight', color: '#1F3C88', tips: '#B46BE0' }, face: { eyes: '#5A4A8C' }, gear: { hand: { id: 'staff', color: null }, aura: { id: 'orbs', color: null } }, stage: 'forest', light: 'cool' }) },
  { id: 'captain', name: 'Captain Star', spec: hero('kofi', 'superhero', { hair: { id: 'high-top', color: '#14100F', tips: null }, move: 'hero', stage: 'city', light: 'dramatic' }) },
  { id: 'fae', name: 'Fae', spec: hero('sofia', 'floral', { hair: { id: 'curled-bob', color: '#2F8F4E', tips: '#F19BC0' }, skin: { tone: '#9FD8D0', lips: '#1F8A70' }, face: { eyes: '#3F7A4A' }, wear: { dress: w('dress-summer', { print: 'leaves', color: '#1F8A70', color2: '#D9F2C4' }), head: w('head-flower-crown') }, gear: { wings: { id: 'butterfly', color: '#F19BC0' }, hand: { id: 'wand', color: null }, aura: { id: 'petals', color: null } }, stage: 'garden' }) },
  { id: 'neko', name: 'Neko', spec: hero('yuna', 'anime-school', { hair: { id: 'long-fringe-bob', color: '#F19BC0', tips: '#FFFFFF' }, face: { eyes: '#D6457A' }, gear: { head: { id: 'cat-ears', color: '#F19BC0' }, aura: { id: 'hearts', color: null } }, stage: 'confetti' }) },
  { id: 'dhol', name: 'Dhol King', spec: hero('vikram', 'dhoti', { hair: { id: 'short-neat', color: '#14100F', tips: null }, wear: { head: w('head-turban', { color: '#C4161C' }), outer: w('outer-nehru-vest', { color: '#1F8A70' }), neck: w('neck-garland') }, gear: { aura: { id: 'notes', color: '#F2B829' } }, move: 'bhangra', stage: 'festival', light: 'warm' }) },
]; // prettier-ignore

// ------------------------------------------------------------------- from a 2D avatar

/** What of the 2D recipe the 3D one needs (avatar.ts imports this file, not the other way). */
interface Flat {
  skin: string;
  freckles: boolean;
  blush: boolean;
  mark: string;
  eyeColor: string;
  lashes: boolean;
  brows: string;
  lipColor: string;
  hair: string;
  hairColor: string;
  highlight: string | null;
  facialHair: string;
  top: string;
  topColor: string;
  topAccent: string;
  glasses: string;
  glassesColor: string;
  headwear: string;
  headwearColor: string;
  earrings: string;
  neckwear: string;
  neckColor: string;
  headphones: string;
  watch: boolean;
  bag: boolean;
  background: string;
  lighting: string;
}
const HAIR_2D: Record<string, string> = {
  bald: 'none', buzz: 'buzz', short: 'short-neat', 'side-part': 'side-part', quiff: 'swept-back',
  spiky: 'spiky-crop', 'curly-short': 'coils', afro: 'afro', mohawk: 'high-top', pixie: 'textured-crop',
  bob: 'curled-bob', shoulder: 'inverted-bob', 'long-straight': 'long-straight', 'long-wavy': 'long-straight',
  ponytail: 'ponytail', bun: 'high-bun', braids: 'double-braid', pigtails: 'braided-bun', locs: 'locs',
}; // prettier-ignore
const LONG_HAIR = new Set(['bob', 'shoulder', 'long-straight', 'long-wavy', 'ponytail', 'bun', 'braids', 'pigtails']); // prettier-ignore
const BEARD_2D: Record<string, string> = {
  moustache: 'moustache', handlebar: 'thick-moustache', goatee: 'goatee', 'short-beard': 'short',
  'full-beard': 'full',
}; // prettier-ignore
const HEAD_2D: Record<string, string> = { beret: 'beanie', graduation: 'graduation-cap' };
const NECK_2D: Record<string, string> = { bowtie: 'bow-tie' };
const STAGE_2D: Record<string, string> = {
  city: 'city', office: 'office', nature: 'mountains', space: 'space', stage: 'spotlight',
  festive: 'festival', confetti: 'confetti', sunburst: 'sunset',
}; // prettier-ignore

/**
 * The 3D version of someone's existing 2D avatar, so nobody starts again: same skin, hair,
 * clothes, glasses and jewellery as closely as the 3D wardrobe allows. Only a first guess;
 * nothing is saved until they press Save.
 */
export function avatar3dFrom2d(s: Flat): Avatar3dSpec {
  const her =
    s.lashes || LONG_HAIR.has(s.hair) || s.top === 'saree' || s.top === 'dress' || s.headwear === 'hijab' || s.earrings === 'jhumka'; // prettier-ignore
  const bearded = s.facialHair !== 'none';
  const f = her && !bearded;
  const c = s.topColor;
  const a = s.topAccent;
  const top = (id: string, patch: Partial<Worn> = {}) => ({ top: w(id, { color: c, ...patch }) });
  const outfits: Record<string, Partial<Avatar3dOutfit>> = {
    tshirt: top(f ? 'top-fitted-tee' : 'top-classic-tee'),
    vneck: top('top-v-neck'),
    tank: top('top-tank'),
    shirt: top('top-casual-shirt', { color2: a }),
    polo: top('top-polo', { color2: a }),
    hoodie: top('top-hoodie', { color2: a }),
    sweater: top('top-sweater'),
    turtleneck: top('top-turtleneck'),
    jacket: { top: w('top-classic-tee', { color: a }), outer: w('outer-bomber', { color: c }) },
    blazer: top(f ? 'top-fitted-blazer' : 'top-suit-jacket'),
    suit: top(f ? 'top-fitted-blazer' : 'top-suit-jacket'),
    labcoat: { top: w('top-formal-shirt', { color: a }), outer: w('outer-long-coat', { color: '#FFFFFF', color2: '#FFFFFF' }) }, // prettier-ignore
    dress: { dress: w('dress-skater', { color: c, color2: a }) },
    kurta: { ...top('top-long-kurta', { color2: a }), bottom: w('bottom-churidar') },
    saree: { dress: w('dress-saree', { color: c, color2: a }) },
    sherwani: { top: w('top-long-tee', { color: '#F4F1EA' }), outer: w('outer-sherwani', { color: c, color2: a }), bottom: w('bottom-churidar') }, // prettier-ignore
    jersey: { ...top('top-jersey', { color2: a }), bottom: w('bottom-track-pants') },
    'winter-coat': { top: w('top-turtleneck', { color: a }), outer: w('outer-puffer-jacket', { color: c }) }, // prettier-ignore
    festive: top('top-sweater', { print: 'ikat', color2: a }),
  };
  const indian = ['kurta', 'saree', 'sherwani'].includes(s.top);
  const formal = ['suit', 'blazer', 'labcoat'].includes(s.top);
  const head =
    s.headphones === 'over-ear' && s.headwear === 'none'
      ? w('head-headphones')
      : s.headwear === 'none'
        ? null
        : w(`head-${HEAD_2D[s.headwear] ?? s.headwear}`, { color: s.headwearColor });
  const glasses = s.glasses === 'sunglasses' ? 'oversized' : s.glasses;
  return person({
    body: {
      frame: f ? 1 : 0,
      heritage: [0.4, 0.35, 0.25],
      details: f ? HER : HIM,
      height: f ? 0.48 : 0.55,
      muscle: f ? 0.45 : 0.58,
      weight: 0.44,
    },
    skin: {
      tone: s.skin,
      lips: f ? s.lipColor : null,
      blush: s.blush ? 0.4 : 0,
      liner: s.lashes ? 0.4 : 0,
      freckles: s.freckles ? 0.6 : 0,
      stubble: s.facialHair === 'stubble' ? 0.7 : 0,
      bindi: s.mark === 'bindi' ? '#A0244A' : null,
    },
    face: {
      eyes: s.eyeColor,
      brows: ({ thick: '10', bushy: '10', arched: '2', thin: '3', straight: '7' } as Record<string, string>)[s.brows] ?? (f ? '5' : '6'), // prettier-ignore
      lashes: s.lashes ? '2' : '1',
      beard: BEARD_2D[s.facialHair] ?? 'none',
    },
    hair: { id: HAIR_2D[s.hair] ?? 'short-neat', color: s.hairColor, tips: s.highlight },
    outfit: {
      bottom: formal ? w(f ? 'bottom-slim-trousers' : 'bottom-formal-trousers') : w(f ? 'bottom-skinny-jeans' : 'bottom-jeans'), // prettier-ignore
      shoes: w(indian ? 'shoes-kolhapuri' : formal ? (f ? 'shoes-flats' : 'shoes-oxfords') : 'shoes-sneakers'), // prettier-ignore
      ...outfits[s.top],
      head,
      eyes: s.glasses === 'none' ? null : w(`eyes-${glasses}`, { color: s.glassesColor }),
      ears: s.earrings === 'none' ? null : w(`ears-${s.earrings}`),
      neck: s.neckwear === 'none' ? null : w(`neck-${NECK_2D[s.neckwear] ?? s.neckwear}`, { color: s.neckColor }), // prettier-ignore
      wrist: s.watch ? w('wrist-watch') : null,
      back: s.bag ? w('back-backpack') : null,
    },
    stage: STAGE_2D[s.background] ?? 'studio',
    light: s.lighting,
  });
}

const HAIR_FLAT: Record<string, string> = {
  none: 'bald', buzz: 'buzz', 'crew-cut': 'buzz', 'short-neat': 'short', 'short-textured': 'short',
  'textured-crop': 'spiky', 'spiky-crop': 'spiky', 'swept-back': 'quiff', 'side-part': 'side-part',
  coils: 'curly-short', 'high-top': 'curly-short', afro: 'afro', locs: 'locs', 'long-straight': 'long-straight',
  ponytail: 'ponytail', 'high-bun': 'bun', 'low-braid': 'braids', 'french-braid': 'braids',
  'double-braid': 'braids', 'braided-bun': 'bun', 'inverted-bob': 'shoulder', 'inverted-bob-fringe': 'shoulder',
}; // prettier-ignore
const BEARD_FLAT: Record<string, string> = {
  none: 'none', short: 'short-beard', full: 'full-beard', long: 'full-beard', jawline: 'short-beard',
  moustache: 'moustache', 'thick-moustache': 'handlebar',
}; // prettier-ignore
const TOP_FLAT: [RegExp, string][] = [
  [/saree|lehenga|choli/, 'saree'],
  [/sherwani/, 'sherwani'],
  [/kurta|kurti|anarkali|thobe/, 'kurta'],
  [/^dress/, 'dress'],
  [/puffer|long-coat/, 'winter-coat'],
  [/^outer/, 'jacket'],
  [/suit|tuxedo|dinner|double-breasted$/, 'suit'],
  [/blazer/, 'blazer'],
  [/jersey/, 'jersey'],
  [/hoodie/, 'hoodie'],
  [/sweater/, 'sweater'],
  [/turtleneck/, 'turtleneck'],
  [/polo/, 'polo'],
  [/shirt|blouse/, 'shirt'],
  [/tank|crop|halter/, 'tank'],
  [/v-neck|scoop/, 'vneck'],
  [/field-jacket/, 'jacket'],
];
const HEAD_FLAT: [RegExp, string][] = [
  [/cap-back|^head-cap$/, 'cap'],
  [/beanie|bobble/, 'beanie'],
  [/fedora|bowler|top-hat|cowboy/, 'fedora'],
  [/sun-hat|bucket/, 'sun-hat'],
  [/turban/, 'turban'],
  [/graduation/, 'graduation'],
];
/**
 * The drawn avatar closest to a 3D one, kept beside it for devices that cannot draw 3D and for
 * older versions of the app.
 */
export function flatFrom3d(b: Avatar3dSpec): Partial<Flat> {
  const o = b.outfit;
  const bare = (w: Worn | null) => w?.id.slice(w.id.indexOf('-') + 1) ?? 'none';
  const main = o.outer ?? o.dress ?? o.top!;
  const find = (list: [RegExp, string][], id: string) => list.find(([r]) => r.test(id))?.[1];
  const head = bare(o.head);
  const same = ['headband', 'flower-crown', 'hijab', 'crown', 'party-hat', 'santa-hat'];
  const glasses = bare(o.eyes);
  const neck = bare(o.neck);
  return {
    skin: b.skin.tone,
    freckles: b.skin.freckles > 0.3,
    blush: b.skin.blush > 0.2,
    mark: b.skin.bindi ? 'bindi' : 'none',
    eyeColor: b.face.eyes,
    lashes: b.body.frame > 0.5,
    lipColor: b.skin.lips ?? '#B5655B',
    hair: HAIR_FLAT[b.hair.id] ?? 'bob',
    hairColor: b.hair.color,
    highlight: b.hair.tips,
    facialHair:
      b.face.beard === 'none' && b.skin.stubble > 0.3
        ? 'stubble'
        : (BEARD_FLAT[b.face.beard] ?? 'goatee'),
    top: find(TOP_FLAT, main.id) ?? 'tshirt',
    topColor: main.color ?? '#3D4657',
    topAccent: main.color2 ?? (o.outer ? o.top?.color : null) ?? '#F4F1EA',
    glasses: glasses === 'oversized' ? 'sunglasses' : glasses,
    headwear: same.includes(head) ? head : (find(HEAD_FLAT, o.head?.id ?? '') ?? 'none'),
    ...(o.head?.color ? { headwearColor: o.head.color } : {}),
    headphones: head === 'headphones' ? 'over-ear' : 'none',
    earrings: bare(o.ears),
    neckwear: neck === 'bow-tie' ? 'bowtie' : ['chain', 'pearls', 'pendant', 'mala', 'tie', 'scarf', 'lanyard'].includes(neck) ? neck : 'none', // prettier-ignore
    watch: /watch/.test(bare(o.wrist)),
    bag: !!o.back,
    lighting: b.light,
  };
}

// ------------------------------------------------------------------------- surprise, words

const pick = <T>(list: readonly T[], r: () => number): T => list[Math.floor(r() * list.length)]!;

/** A random person who still looks put together: a ready-made outfit, matching colours. */
export function randomAvatar3d(r: () => number = Math.random): Avatar3dSpec {
  const f = r() < 0.5;
  const people = PEOPLE_3D.filter((p) => p.spec.body.frame === (f ? 1 : 0));
  const start = pick(people, r).spec;
  const suits = (o: Outfit3d) => {
    const id = o.outfit.dress?.id ?? o.outfit.top!.id;
    const hers = /saree|summer|skater|gown|choli|kurti|fitted-blazer|sport-crop|anarkali|abaya/;
    const his = /muscle-tank|long-kurta|short-kurta|suit-jacket|tuxedo|thobe|long-tee/;
    return f ? !his.test(id) : !hers.test(id);
  };
  const outfit = pick(OUTFITS_3D.filter(suits), r).outfit;
  const jitter = (v: number, by: number) => Math.min(1, Math.max(0, v + (r() - 0.5) * by));
  const heads = HAIR_3D.filter((h) => PEOPLE_3D.some((p) => p.spec.body.frame === (f ? 1 : 0) && p.spec.hair.id === h.id) || (f ? /bob|braid|bun|pony|long/ : /crop|cut|neat|part|locs/).test(h.id)); // prettier-ignore
  const s: Avatar3dSpec = {
    ...start,
    body: {
      ...start.body,
      age: Math.round(20 + r() * 25),
      height: jitter(0.5, 0.5),
      weight: jitter(0.45, 0.45),
      muscle: jitter(0.52, 0.4),
      details: {
        ...start.body.details,
        noseLength: (r() - 0.5) * 0.7,
        eyeSpacing: (r() - 0.5) * 0.5,
        mouthWidth: (r() - 0.5) * 0.6,
        headLength: (r() - 0.5) * 0.5,
      },
    },
    skin: { ...start.skin, tone: pick(SKIN_TONES_3D, r), bindi: null },
    face: {
      ...start.face,
      eyes: pick(EYE_COLORS_3D.slice(0, 8), r),
      beard: !f && r() < 0.4 ? pick(BEARDS_3D, r).id : 'none',
      beardColor: null,
    },
    hair: { id: pick(heads, r).id, color: pick(HAIR_COLORS_3D.slice(0, 12), r), tips: null },
    stage: pick(STAGES_3D, r).id,
    light: 'soft',
  };
  return putOnOutfit(
    { ...s, outfit: { ...s.outfit, eyes: r() < 0.25 ? w(pick(WARDROBE.eyes, r).id) : null, ears: null, neck: null, wrist: null, back: null } },
    outfit,
  ); // prettier-ignore
}

/** What is in the picture, for screen readers. */
export function describeAvatar3d(s: Avatar3dSpec): string {
  const hair = HAIR_3D.find((h) => h.id === s.hair.id)?.name.toLowerCase() ?? 'short';
  const o = s.outfit;
  const parts = [o.dress, o.top, o.outer, o.bottom, o.shoes, o.head, o.eyes]
    .map((x) => x && wearItem(x.id)?.name.toLowerCase())
    .filter(Boolean);
  for (const slot of GEAR_SLOTS) {
    const g = s.gear?.[slot];
    if (g) parts.push(gearItem(slot, g.id)!.name.toLowerCase());
  }
  return `3D avatar, ${s.hair.id === 'none' ? 'shaved head' : `${hair} hair`}, wearing ${parts.join(', ')}`;
}
