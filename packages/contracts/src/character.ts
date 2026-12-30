import { z } from 'zod';
import { LOOK_PALETTE_IDS, type LookPaletteId } from './profile-look.js';

/**
 * Your 2D full-body characters (docs/avatar-cover-studio.md → Characters). A character is saved as
 * the list of its parts, never as a picture: it can be opened and changed again, and the browser
 * draws it (`apps/web/lib/look/body.ts`). Ids stay as they are once people have saved them.
 */
type Option = { id: string; name: string };
const list = <const T extends readonly Option[]>(x: T) => x;
const one = <T extends string>(options: readonly { id: T }[]) =>
  z.enum(options.map((o) => o.id) as [T, ...T[]]);

export const CHARACTER_HAIR = list([
  { id: 'bald', name: 'Bald' },
  { id: 'buzz', name: 'Buzz cut' },
  { id: 'crew', name: 'Crew cut' },
  { id: 'sidepart', name: 'Side part' },
  { id: 'slick', name: 'Slicked back' },
  { id: 'swept', name: 'Swept' },
  { id: 'undercut', name: 'Undercut' },
  { id: 'pompadour', name: 'Pompadour' },
  { id: 'flattop', name: 'Flat top' },
  { id: 'mohawk', name: 'Mohawk' },
  { id: 'messy', name: 'Messy' },
  { id: 'spiky', name: 'Spiky' },
  { id: 'curly', name: 'Curly' },
  { id: 'afro', name: 'Afro' },
  { id: 'dreads', name: 'Dreadlocks' },
  { id: 'topknot', name: 'Top knot' },
  { id: 'pixie', name: 'Pixie' },
  { id: 'bob', name: 'Bob' },
  { id: 'lob', name: 'Layered' },
  { id: 'centre', name: 'Centre part' },
  { id: 'long', name: 'Long straight' },
  { id: 'hime', name: 'Long with fringe' },
  { id: 'wavy', name: 'Long wavy' },
  { id: 'curls', name: 'Long curls' },
  { id: 'pony', name: 'Side ponytail' },
  { id: 'highpony', name: 'High ponytail' },
  { id: 'twin', name: 'Twin tails' },
  { id: 'braid', name: 'Side braid' },
  { id: 'braids', name: 'Two braids' },
  { id: 'bun', name: 'Bun' },
  { id: 'buns', name: 'Two buns' },
  { id: 'halfup', name: 'Half up' },
  { id: 'wild', name: 'Wild mane' },
  { id: 'flame', name: 'Flame' },
  { id: 'turban', name: 'Turban' },
  { id: 'hijab', name: 'Hijab' },
]);
export const CHARACTER_FACES = list([
  { id: 'sharp', name: 'Pointed' },
  { id: 'oval', name: 'Oval' },
  { id: 'round', name: 'Round' },
  { id: 'square', name: 'Square' },
  { id: 'heart', name: 'Heart' },
]);
export const CHARACTER_EYES = list([
  { id: 'anime', name: 'Anime' },
  { id: 'lashes', name: 'Long lashes' },
  { id: 'almond', name: 'Almond' },
  { id: 'round', name: 'Round' },
  { id: 'dot', name: 'Cartoon' },
  { id: 'cat', name: 'Cat' },
  { id: 'star', name: 'Star' },
  { id: 'glow', name: 'Glowing' },
]);
export const CHARACTER_BROWS = list([
  { id: 'soft', name: 'Soft' },
  { id: 'thin', name: 'Thin' },
  { id: 'thick', name: 'Thick' },
  { id: 'none', name: 'None' },
]);
export const CHARACTER_EXPRESSIONS = list([
  { id: 'calm', name: 'Friendly' },
  { id: 'happy', name: 'Happy' },
  { id: 'laugh', name: 'Laughing' },
  { id: 'excited', name: 'Excited' },
  { id: 'bold', name: 'Confident' },
  { id: 'cool', name: 'Cool' },
  { id: 'wink', name: 'Wink' },
  { id: 'playful', name: 'Playful' },
  { id: 'serious', name: 'Serious' },
  { id: 'mystery', name: 'Mysterious' },
  { id: 'surprised', name: 'Surprised' },
  { id: 'shy', name: 'Shy' },
  { id: 'sad', name: 'Sad' },
  { id: 'angry', name: 'Angry' },
]);
export const CHARACTER_BEARDS = list([
  { id: 'none', name: 'Clean' },
  { id: 'stubble', name: 'Stubble' },
  { id: 'moustache', name: 'Moustache' },
  { id: 'handlebar', name: 'Handlebar' },
  { id: 'goatee', name: 'Goatee' },
  { id: 'short', name: 'Short beard' },
  { id: 'beard', name: 'Full beard' },
  { id: 'long', name: 'Long beard' },
]);
export const CHARACTER_TOPS = list([
  { id: 'tee', name: 'T-shirt' },
  { id: 'polo', name: 'Polo' },
  { id: 'shirt', name: 'Shirt' },
  { id: 'sweater', name: 'Sweater' },
  { id: 'hoodie', name: 'Hoodie' },
  { id: 'jersey', name: 'Jersey' },
  { id: 'tank', name: 'Tank top' },
  { id: 'crop', name: 'Crop top' },
  { id: 'kurta', name: 'Kurta' },
  { id: 'sherwani', name: 'Sherwani' },
  { id: 'gown', name: 'Dress' },
  { id: 'robe', name: 'Robe' },
  { id: 'armor', name: 'Armour' },
  { id: 'space', name: 'Space suit' },
]);
export const CHARACTER_OVER = list([
  { id: 'none', name: 'None' },
  { id: 'jacket', name: 'Jacket' },
  { id: 'varsity', name: 'Varsity' },
  { id: 'blazer', name: 'Blazer' },
  { id: 'coat', name: 'Long coat' },
  { id: 'vest', name: 'Vest' },
  { id: 'dupatta', name: 'Dupatta' },
]);
export const CHARACTER_BOTTOMS = list([
  { id: 'jeans', name: 'Jeans' },
  { id: 'formal', name: 'Trousers' },
  { id: 'cargo', name: 'Cargo' },
  { id: 'joggers', name: 'Joggers' },
  { id: 'track', name: 'Track pants' },
  { id: 'leggings', name: 'Leggings' },
  { id: 'shorts', name: 'Shorts' },
  { id: 'skirt', name: 'Skirt' },
  { id: 'pleated', name: 'Pleated skirt' },
  { id: 'lehenga', name: 'Lehenga' },
  { id: 'armor', name: 'Armour' },
]);
export const CHARACTER_SHOES = list([
  { id: 'sneakers', name: 'Sneakers' },
  { id: 'hightops', name: 'High tops' },
  { id: 'sports', name: 'Sports' },
  { id: 'formal', name: 'Formal' },
  { id: 'boots', name: 'Boots' },
  { id: 'sandals', name: 'Sandals' },
  { id: 'jutti', name: 'Jutti' },
  { id: 'barefoot', name: 'Barefoot' },
]);
export const CHARACTER_PATTERNS = list([
  { id: 'plain', name: 'Plain' },
  { id: 'stripes', name: 'Stripes' },
  { id: 'checks', name: 'Checks' },
  { id: 'dots', name: 'Dots' },
  { id: 'zigzag', name: 'Zigzag' },
  { id: 'stars', name: 'Stars' },
  { id: 'hearts', name: 'Hearts' },
  { id: 'camo', name: 'Camo' },
  { id: 'fade', name: 'Fade' },
]);
export const CHARACTER_HATS = list([
  { id: 'none', name: 'None' },
  { id: 'cap', name: 'Cap' },
  { id: 'beanie', name: 'Beanie' },
  { id: 'fedora', name: 'Hat' },
  { id: 'headband', name: 'Headband' },
  { id: 'phones', name: 'Headphones' },
  { id: 'helmet', name: 'Space helmet' },
  { id: 'crown', name: 'Crown' },
  { id: 'flower', name: 'Flower' },
  { id: 'bow', name: 'Bow' },
  { id: 'ears', name: 'Cat ears' },
  { id: 'horns', name: 'Horns' },
  { id: 'halo', name: 'Halo' },
]);
export const CHARACTER_FACE_WEAR = list([
  { id: 'none', name: 'None' },
  { id: 'glasses', name: 'Glasses' },
  { id: 'round', name: 'Round glasses' },
  { id: 'shades', name: 'Sunglasses' },
  { id: 'visor', name: 'Visor' },
  { id: 'mask', name: 'Mask' },
  { id: 'patch', name: 'Eye patch' },
  { id: 'paint', name: 'Face paint' },
  { id: 'freckles', name: 'Freckles' },
  { id: 'scar', name: 'Scar' },
  { id: 'bindi', name: 'Bindi' },
]);
export const CHARACTER_NECK = list([
  { id: 'none', name: 'None' },
  { id: 'chain', name: 'Chain' },
  { id: 'pearls', name: 'Pearls' },
  { id: 'pendant', name: 'Pendant' },
  { id: 'tie', name: 'Tie' },
  { id: 'bowtie', name: 'Bow tie' },
  { id: 'scarf', name: 'Scarf' },
  { id: 'medal', name: 'Medal' },
]);
export const CHARACTER_WRIST = list([
  { id: 'none', name: 'None' },
  { id: 'watch', name: 'Watch' },
  { id: 'bands', name: 'Bracelets' },
  { id: 'gloves', name: 'Gloves' },
]);
export const CHARACTER_BACK = list([
  { id: 'none', name: 'None' },
  { id: 'bag', name: 'Backpack' },
  { id: 'cape', name: 'Cape' },
  { id: 'wings', name: 'Wings' },
  { id: 'sword', name: 'Sword' },
  { id: 'guitar', name: 'Guitar' },
  { id: 'jetpack', name: 'Jetpack' },
]);
export const CHARACTER_HOLD = list([
  { id: 'none', name: 'Nothing' },
  { id: 'phone', name: 'Phone' },
  { id: 'coffee', name: 'Coffee' },
  { id: 'book', name: 'Book' },
  { id: 'gamepad', name: 'Gamepad' },
  { id: 'mic', name: 'Microphone' },
  { id: 'camera', name: 'Camera' },
  { id: 'flowers', name: 'Flowers' },
  { id: 'balloon', name: 'Balloon' },
  { id: 'bat', name: 'Cricket bat' },
  { id: 'trophy', name: 'Trophy' },
  { id: 'wand', name: 'Wand' },
]);
export const CHARACTER_POSES = list([
  { id: 'stand', name: 'Standing', group: 'Everyday' },
  { id: 'relax', name: 'Relaxed', group: 'Everyday' },
  { id: 'walk', name: 'Walking', group: 'Everyday' },
  { id: 'wave', name: 'Waving', group: 'Everyday' },
  { id: 'namaste', name: 'Namaste', group: 'Everyday' },
  { id: 'peace', name: 'Peace', group: 'Everyday' },
  { id: 'think', name: 'Thinking', group: 'Everyday' },
  { id: 'shrug', name: 'Shrug', group: 'Everyday' },
  { id: 'shy', name: 'Shy', group: 'Everyday' },
  { id: 'selfie', name: 'Selfie', group: 'Everyday' },
  { id: 'sit', name: 'Sitting', group: 'Everyday' },
  { id: 'hips', name: 'Confident', group: 'Professional' },
  { id: 'crossed', name: 'Arms crossed', group: 'Professional' },
  { id: 'present', name: 'Presenting', group: 'Professional' },
  { id: 'point', name: 'Pointing', group: 'Professional' },
  { id: 'salute', name: 'Salute', group: 'Professional' },
  { id: 'cheer', name: 'Cheering', group: 'Celebrate' },
  { id: 'victory', name: 'Victory', group: 'Celebrate' },
  { id: 'jump', name: 'Jumping', group: 'Celebrate' },
  { id: 'dance', name: 'Dancing', group: 'Celebrate' },
  { id: 'disco', name: 'Disco', group: 'Celebrate' },
  { id: 'dab', name: 'Dab', group: 'Celebrate' },
  { id: 'flex', name: 'Flex', group: 'Action' },
  { id: 'battle', name: 'Battle', group: 'Action' },
  { id: 'run', name: 'Running', group: 'Action' },
  { id: 'kick', name: 'Kick', group: 'Action' },
  { id: 'ninja', name: 'Ninja', group: 'Action' },
  { id: 'zen', name: 'Floating', group: 'Action' },
] as const);

/** Only a plain colour: it is written into the drawing. */
const colour = z.string().regex(/^#[0-9a-f]{6}$/);
const size = z.number().int().min(0).max(100);

export const CharacterSchema = z.object({
  skin: colour,
  face: one(CHARACTER_FACES),
  faceWidth: size,
  faceHeight: size,
  eyes: one(CHARACTER_EYES),
  eye: colour,
  eyeSize: size,
  brows: one(CHARACTER_BROWS),
  exp: one(CHARACTER_EXPRESSIONS),
  hair: one(CHARACTER_HAIR),
  hc: colour,
  /** A second hair colour towards the tips; none when null. */
  hc2: colour.nullable(),
  beard: one(CHARACTER_BEARDS),
  /** The beard's colour; the hair's when null. */
  bc: colour.nullable(),
  top: one(CHARACTER_TOPS),
  tc: colour,
  tc2: colour,
  pat: one(CHARACTER_PATTERNS),
  over: one(CHARACTER_OVER),
  oc: colour,
  low: one(CHARACTER_BOTTOMS),
  lc: colour,
  shoe: one(CHARACTER_SHOES),
  sc: colour,
  hat: one(CHARACTER_HATS),
  hatc: colour,
  wear: one(CHARACTER_FACE_WEAR),
  wearc: colour,
  neck: one(CHARACTER_NECK),
  neckc: colour,
  wrist: one(CHARACTER_WRIST),
  wristc: colour,
  back: one(CHARACTER_BACK),
  backc: colour,
  hold: one(CHARACTER_HOLD),
  holdc: colour,
  pose: one(CHARACTER_POSES),
  /** Looks the other way. */
  flip: z.boolean(),
  head: size,
  build: size,
  shoulder: size,
  legs: size,
  /** A drawn cover's id behind the character, or `plain` (only the colour), or `none` (see-through). */
  scene: z
    .string()
    .max(40)
    .regex(/^[a-z0-9][a-z0-9-]*$/),
  palette: z.enum(LOOK_PALETTE_IDS as [LookPaletteId, ...LookPaletteId[]]),
});
export type Character = z.infer<typeof CharacterSchema>;

// prettier-ignore
export const DEFAULT_CHARACTER: Character = {
  skin: '#e0a57c', face: 'sharp', faceWidth: 50, faceHeight: 50, eyes: 'anime', eye: '#7a4a24', eyeSize: 50,
  brows: 'soft', exp: 'calm', hair: 'messy', hc: '#2b2033', hc2: null, beard: 'none', bc: null,
  top: 'tee', tc: '#2f7bff', tc2: '#ffffff', pat: 'plain', over: 'none', oc: '#2b3a8c',
  low: 'jeans', lc: '#2f4a86', shoe: 'sneakers', sc: '#ffffff',
  hat: 'none', hatc: '#e8443a', wear: 'none', wearc: '#20264a', neck: 'none', neckc: '#ffc53a',
  wrist: 'none', wristc: '#20264a', back: 'none', backc: '#e8443a', hold: 'none', holdc: '#e8443a',
  pose: 'stand', flip: false, head: 62, build: 50, shoulder: 50, legs: 60, scene: 'plain', palette: 'blue',
};

export const CHARACTERS_MAX = 30;
export const CHARACTER_NAME_MAX = 40;
export const SaveCharacterSchema = z.object({
  name: z.string().trim().min(1).max(CHARACTER_NAME_MAX),
  look: CharacterSchema,
});
export type SaveCharacter = z.infer<typeof SaveCharacterSchema>;
export const UpdateCharacterSchema = SaveCharacterSchema.partial();

/** GET /v1/me/characters: only ever your own, last changed first. */
export interface SavedCharacter {
  id: string;
  name: string;
  look: Character;
  updatedAt: string;
}
export interface SavedCharacters {
  items: SavedCharacter[];
}
