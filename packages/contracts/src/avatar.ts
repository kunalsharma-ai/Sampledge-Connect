import { z } from 'zod';
import { AVATAR_STICKER_IDS, avatarSticker, type AvatarStickerInfo } from './avatar-library.js';
import { Avatar3dSpecSchema, describeAvatar3d, flatFrom3d, type Avatar3dSpec } from './avatar3d.js';
import { ServerIdSchema } from './ids.js';
import type { AvatarStatusChoice, AvatarStatusId } from './avatar-status.js';

/**
 * Avatar Studio (docs/avatar-studio.md).
 *
 * An avatar is a small recipe (`AvatarSpec`, a few hundred bytes of JSON) of original vector
 * layers: face, eyes, hair, clothes, accessories, background, frame, expression and pose.
 * `renderAvatarSvg()` (avatar-art.ts) turns it into SVG on the device, the same on web and
 * phone, so the server only stores JSON. Every field is an enum or a #rrggbb colour, so a
 * rendered avatar can never carry markup or scripts. All artwork is drawn for SampConnect.
 */

const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Use a colour like #1F8A70');

interface Opt<T extends string> {
  id: T;
  name: string;
}
const opts = <const T extends readonly (readonly [string, string])[]>(rows: T) =>
  rows.map(([id, name]) => ({ id, name })) as { [K in keyof T]: Opt<T[K][0]> };
const ids = <T extends string>(list: readonly Opt<T>[]) =>
  list.map((o) => o.id) as unknown as [T, ...T[]];

export const AVATAR_FACE_SHAPES = opts([
  ['oval', 'Oval'],
  ['round', 'Round'],
  ['square', 'Square'],
  ['heart', 'Heart'],
  ['long', 'Long'],
  ['diamond', 'Diamond'],
] as const);
export const AVATAR_EYES = opts([
  ['round', 'Round'],
  ['almond', 'Almond'],
  ['smiley', 'Smiley'],
  ['wide', 'Wide'],
  ['hooded', 'Hooded'],
  ['monolid', 'Monolid'],
  ['sleepy', 'Relaxed'],
] as const);
export const AVATAR_BROWS = opts([
  ['natural', 'Natural'],
  ['straight', 'Straight'],
  ['arched', 'Arched'],
  ['thick', 'Thick'],
  ['thin', 'Thin'],
  ['bushy', 'Bushy'],
] as const);
export const AVATAR_NOSES = opts([
  ['button', 'Button'],
  ['straight', 'Straight'],
  ['wide', 'Wide'],
  ['pointed', 'Pointed'],
  ['round', 'Round'],
  ['small', 'Small'],
] as const);
export const AVATAR_MOUTHS = opts([
  ['natural', 'Natural'],
  ['full', 'Full'],
  ['thin', 'Thin'],
  ['wide', 'Wide'],
  ['small', 'Small'],
] as const);
export const AVATAR_FACE_MARKS = opts([
  ['none', 'None'],
  ['mole', 'Beauty spot'],
  ['bindi', 'Bindi'],
  ['dimples', 'Dimples'],
] as const);
export const AVATAR_HAIR = opts([
  ['bald', 'Bald'],
  ['buzz', 'Buzz cut'],
  ['short', 'Short'],
  ['side-part', 'Side part'],
  ['quiff', 'Quiff'],
  ['spiky', 'Spiky'],
  ['curly-short', 'Short curls'],
  ['afro', 'Afro'],
  ['mohawk', 'Mohawk'],
  ['pixie', 'Pixie'],
  ['bob', 'Bob'],
  ['shoulder', 'Shoulder length'],
  ['long-straight', 'Long straight'],
  ['long-wavy', 'Long wavy'],
  ['ponytail', 'Ponytail'],
  ['bun', 'Top bun'],
  ['braids', 'Braids'],
  ['pigtails', 'Space buns'],
  ['locs', 'Locs'],
] as const);
export const AVATAR_FACIAL_HAIR = opts([
  ['none', 'None'],
  ['stubble', 'Stubble'],
  ['moustache', 'Moustache'],
  ['handlebar', 'Handlebar'],
  ['goatee', 'Goatee'],
  ['short-beard', 'Short beard'],
  ['full-beard', 'Full beard'],
] as const);
export const AVATAR_TOPS = opts([
  ['tshirt', 'T-shirt'],
  ['vneck', 'V-neck'],
  ['tank', 'Tank top'],
  ['shirt', 'Shirt'],
  ['polo', 'Polo'],
  ['hoodie', 'Hoodie'],
  ['sweater', 'Sweater'],
  ['turtleneck', 'Turtleneck'],
  ['jacket', 'Jacket'],
  ['blazer', 'Blazer'],
  ['suit', 'Suit and tie'],
  ['labcoat', 'Lab coat'],
  ['dress', 'Dress'],
  ['kurta', 'Kurta'],
  ['saree', 'Saree'],
  ['sherwani', 'Sherwani'],
  ['jersey', 'Sports jersey'],
  ['winter-coat', 'Winter coat'],
  ['festive', 'Festive jumper'],
] as const);
export const AVATAR_GLASSES = opts([
  ['none', 'None'],
  ['round', 'Round'],
  ['square', 'Square'],
  ['rectangle', 'Rectangle'],
  ['cat-eye', 'Cat eye'],
  ['aviator', 'Aviator'],
  ['sunglasses', 'Sunglasses'],
  ['sport', 'Sport shades'],
] as const);
export const AVATAR_HEADWEAR = opts([
  ['none', 'None'],
  ['cap', 'Cap'],
  ['beanie', 'Beanie'],
  ['fedora', 'Fedora'],
  ['sun-hat', 'Sun hat'],
  ['beret', 'Beret'],
  ['headband', 'Headband'],
  ['flower-crown', 'Flower crown'],
  ['turban', 'Turban'],
  ['hijab', 'Hijab'],
  ['crown', 'Crown'],
  ['party-hat', 'Party hat'],
  ['santa-hat', 'Festive hat'],
  ['graduation', 'Graduation cap'],
] as const);
export const AVATAR_EARRINGS = opts([
  ['none', 'None'],
  ['studs', 'Studs'],
  ['hoops', 'Hoops'],
  ['drops', 'Drops'],
  ['jhumka', 'Jhumka'],
] as const);
export const AVATAR_NECKWEAR = opts([
  ['none', 'None'],
  ['chain', 'Chain'],
  ['pearls', 'Pearls'],
  ['pendant', 'Pendant'],
  ['mala', 'Bead mala'],
  ['tie', 'Tie'],
  ['bowtie', 'Bow tie'],
  ['scarf', 'Scarf'],
  ['lanyard', 'ID lanyard'],
] as const);
export const AVATAR_HEADPHONES = opts([
  ['none', 'None'],
  ['over-ear', 'Headphones'],
  ['earbuds', 'Earbuds'],
] as const);
export const AVATAR_BACKGROUNDS = opts([
  ['solid', 'Solid'],
  ['gradient', 'Gradient'],
  ['glow', 'Glow'],
  ['dots', 'Dots'],
  ['stripes', 'Stripes'],
  ['sunburst', 'Sunburst'],
  ['confetti', 'Confetti'],
  ['city', 'City skyline'],
  ['office', 'Office'],
  ['nature', 'Hills'],
  ['space', 'Space'],
  ['stage', 'Stage lights'],
  ['festive', 'Festival lights'],
  ['none', 'Transparent'],
] as const);
export const AVATAR_FRAMES = opts([
  ['none', 'None'],
  ['ring', 'Ring'],
  ['gold', 'Gold'],
  ['neon', 'Neon'],
  ['gradient', 'Rainbow'],
  ['floral', 'Floral'],
  ['marigold', 'Marigold'],
  ['pixel', 'Pixel'],
  ['flame', 'Flame'],
] as const);
export const AVATAR_LIGHTING = opts([
  ['soft', 'Soft'],
  ['studio', 'Studio'],
  ['warm', 'Golden hour'],
  ['cool', 'Cool'],
  ['dramatic', 'Dramatic'],
] as const);
export const AVATAR_EXPRESSIONS = opts([
  ['neutral', 'Calm'],
  ['happy', 'Happy'],
  ['laughing', 'Laughing'],
  ['excited', 'Excited'],
  ['confident', 'Confident'],
  ['relaxed', 'Relaxed'],
  ['wink', 'Wink'],
  ['surprised', 'Surprised'],
  ['curious', 'Curious'],
  ['thinking', 'Thinking'],
  ['sad', 'Sad'],
  ['angry', 'Grumpy'],
  ['crying', 'Crying'],
  ['shocked', 'Shocked'],
  ['confused', 'Confused'],
  ['embarrassed', 'Embarrassed'],
  ['nervous', 'Nervous'],
  ['sleepy', 'Sleepy'],
  ['bored', 'Bored'],
  ['frustrated', 'Frustrated'],
  ['heart-eyes', 'Heart eyes'],
  ['kiss', 'Kiss'],
  ['eye-roll', 'Eye roll'],
  ['silly', 'Silly'],
] as const);
export const AVATAR_POSES = opts([
  ['portrait', 'Portrait'],
  ['wave', 'Wave'],
  ['thumbs', 'Thumbs up'],
  ['peace', 'Victory'],
  ['heart', 'Heart hands'],
  ['think', 'Thinking'],
  ['celebrate', 'Celebrate'],
  ['shrug', 'Shrug'],
  ['clap', 'Clapping'],
  ['namaste', 'Namaste'],
  ['facepalm', 'Facepalm'],
  ['high-five', 'High five'],
  ['handshake', 'Handshake'],
  ['point', 'Pointing'],
  ['stop', 'Stop'],
  ['thumbs-down', 'Thumbs down'],
  ['finger-heart', 'Finger heart'],
  ['blow-kiss', 'Blow a kiss'],
  ['hug', 'Hug'],
  ['laptop', 'On the laptop'],
  ['phone', 'On a call'],
  ['documents', 'Reading papers'],
  ['coffee', 'Coffee'],
  ['popcorn', 'Popcorn'],
  ['dance', 'Dance'],
  ['sleep', 'Sleeping'],
  ['gamepad', 'Gaming'],
  ['trophy', 'Trophy'],
  ['cake', 'Birthday cake'],
] as const);
/** Festival decorations drawn around the avatar (festival mode). */
export const AVATAR_FESTIVALS = opts([
  ['none', 'None'],
  ['diwali', 'Diwali diyas'],
  ['holi', 'Holi colours'],
  ['eid', 'Eid moon'],
  ['christmas', 'Christmas'],
  ['new-year', 'New Year'],
  ['navratri', 'Navratri dandiya'],
  ['onam', 'Onam flowers'],
  ['kites', 'Kite festival'],
  ['tricolour', 'Indian tricolour'],
  ['lunar-new-year', 'Lunar New Year'],
  ['halloween', 'Halloween'],
  ['pride', 'Pride'],
] as const);
/** Motion for animated avatars and stickers. Off with reduced motion or the person's setting. */
export const AVATAR_ANIMATIONS = opts([
  ['none', 'Still'],
  ['idle', 'Breathe and blink'],
  ['wave', 'Wave'],
  ['bounce', 'Bounce'],
  ['nod', 'Nod'],
  ['shake', 'Shake head'],
  ['jump', 'Jump for joy'],
  ['sway', 'Dance'],
  ['pulse', 'Pulse'],
] as const);

/** Poses grouped for the Poses tab, each with a one-line hint (web and phone show the same). */
export const AVATAR_POSE_GROUPS: readonly {
  id: string;
  name: string;
  poses: readonly { id: (typeof AVATAR_POSES)[number]['id']; hint: string }[];
}[] = [
  {
    id: 'everyday',
    name: 'Everyday',
    poses: [
      { id: 'portrait', hint: 'Classic, hands down' },
      { id: 'think', hint: 'Hand on chin' },
      { id: 'shrug', hint: 'Who knows?' },
    ],
  },
  {
    id: 'greet',
    name: 'Say hello',
    poses: [
      { id: 'wave', hint: 'A friendly hi' },
      { id: 'heart', hint: 'Sending love' },
    ],
  },
  {
    id: 'cheer',
    name: 'Cheer',
    poses: [
      { id: 'thumbs', hint: 'Great job' },
      { id: 'peace', hint: 'Peace and wins' },
      { id: 'celebrate', hint: 'Arms up, we did it' },
      { id: 'clap', hint: 'A round of applause' },
      { id: 'high-five', hint: 'Up top!' },
      { id: 'trophy', hint: 'Champion' },
    ],
  },
  {
    id: 'hands',
    name: 'Hands',
    poses: [
      { id: 'namaste', hint: 'Palms together' },
      { id: 'handshake', hint: 'It’s a deal' },
      { id: 'point', hint: 'Over there' },
      { id: 'stop', hint: 'Hold on' },
      { id: 'thumbs-down', hint: 'Not for me' },
      { id: 'finger-heart', hint: 'Tiny heart' },
      { id: 'facepalm', hint: 'Oh no' },
    ],
  },
  {
    id: 'love',
    name: 'Love',
    poses: [
      { id: 'blow-kiss', hint: 'Mwah' },
      { id: 'hug', hint: 'Big hug' },
    ],
  },
  {
    id: 'busy',
    name: 'Busy',
    poses: [
      { id: 'laptop', hint: 'Typing away' },
      { id: 'phone', hint: 'Phone to ear' },
      { id: 'documents', hint: 'Reading papers' },
      { id: 'coffee', hint: 'Mug in hand' },
    ],
  },
  {
    id: 'fun',
    name: 'Fun',
    poses: [
      { id: 'dance', hint: 'Moves' },
      { id: 'popcorn', hint: 'Watching the drama' },
      { id: 'gamepad', hint: 'Game on' },
      { id: 'cake', hint: 'Party time' },
      { id: 'sleep', hint: 'Nap time' },
    ],
  },
];

export type AvatarFaceShape = (typeof AVATAR_FACE_SHAPES)[number]['id'];
export type AvatarHair = (typeof AVATAR_HAIR)[number]['id'];
export type AvatarTop = (typeof AVATAR_TOPS)[number]['id'];
export type AvatarHeadwear = (typeof AVATAR_HEADWEAR)[number]['id'];
export type AvatarFestival = (typeof AVATAR_FESTIVALS)[number]['id'];
export type AvatarAnimation = (typeof AVATAR_ANIMATIONS)[number]['id'];
export type AvatarExpression = (typeof AVATAR_EXPRESSIONS)[number]['id'];
export type AvatarPose = (typeof AVATAR_POSES)[number]['id'];
export type AvatarBackground = (typeof AVATAR_BACKGROUNDS)[number]['id'];
export type AvatarFrame = (typeof AVATAR_FRAMES)[number]['id'];

export const AvatarExpressionSchema = z.enum(ids(AVATAR_EXPRESSIONS));
export const AvatarPoseSchema = z.enum(ids(AVATAR_POSES));

/** Longest nameplate, counted after cleaning. */
export const AVATAR_NAMEPLATE_MAX = 24;

/** Nameplate text as stored: no control characters, single spaces between words, trimmed. */
export function cleanNameplate(text: string): string {
  // eslint-disable-next-line no-control-regex
  return text
    .replace(/[\u0000-\u001F\u007F-\u009F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export const AvatarSpecSchema = z.object({
  v: z.literal(1).default(1),
  skin: hex,
  face: z.enum(ids(AVATAR_FACE_SHAPES)),
  freckles: z.boolean().default(false),
  blush: z.boolean().default(false),
  mark: z.enum(ids(AVATAR_FACE_MARKS)).default('none'),
  eyes: z.enum(ids(AVATAR_EYES)),
  eyeColor: hex,
  lashes: z.boolean().default(false),
  brows: z.enum(ids(AVATAR_BROWS)),
  nose: z.enum(ids(AVATAR_NOSES)),
  mouth: z.enum(ids(AVATAR_MOUTHS)),
  lipColor: hex,
  hair: z.enum(ids(AVATAR_HAIR)),
  hairColor: hex,
  /** Streaks of a second colour in the hair; null = none. */
  highlight: hex.nullable().default(null),
  facialHair: z.enum(ids(AVATAR_FACIAL_HAIR)).default('none'),
  top: z.enum(ids(AVATAR_TOPS)),
  topColor: hex,
  topAccent: hex,
  glasses: z.enum(ids(AVATAR_GLASSES)).default('none'),
  glassesColor: hex.default('#1F2430'),
  headwear: z.enum(ids(AVATAR_HEADWEAR)).default('none'),
  headwearColor: hex.default('#2E6BE6'),
  earrings: z.enum(ids(AVATAR_EARRINGS)).default('none'),
  neckwear: z.enum(ids(AVATAR_NECKWEAR)).default('none'),
  neckColor: hex.default('#C9A227'),
  headphones: z.enum(ids(AVATAR_HEADPHONES)).default('none'),
  watch: z.boolean().default(false),
  bag: z.boolean().default(false),
  background: z.enum(ids(AVATAR_BACKGROUNDS)),
  bg1: hex,
  bg2: hex,
  frame: z.enum(ids(AVATAR_FRAMES)).default('none'),
  frameColor: hex.default('#1F8A70'),
  lighting: z.enum(ids(AVATAR_LIGHTING)).default('soft'),
  /** Festival decorations (festival mode). */
  festival: z.enum(ids(AVATAR_FESTIVALS)).default('none'),
  expression: AvatarExpressionSchema.default('happy'),
  pose: AvatarPoseSchema.default('portrait'),
  /**
   * Short label under the avatar on avatar cards (not on the round profile picture). Words may
   * be separated by spaces; control characters are dropped, runs of whitespace become one space
   * and the ends are trimmed before the 24-character limit applies.
   */
  nameplate: z
    .string()
    .transform(cleanNameplate)
    .pipe(z.string().max(AVATAR_NAMEPLATE_MAX))
    .nullable()
    .default(null),
  /** The realistic 3D person (avatar3d.ts). The fields above stay as the flat version of it. */
  body3d: Avatar3dSpecSchema.nullable().default(null),
});
export type AvatarSpec = z.infer<typeof AvatarSpecSchema>;

// --------------------------------------------------------------------------------- palettes

export const AVATAR_SKIN_TONES = [
  '#FFE3D1',
  '#F8D2B6',
  '#F0C09E',
  '#E5AE86',
  '#D6976C',
  '#C48258',
  '#AD6E46',
  '#975C38',
  '#7F4A2C',
  '#683B23',
  '#52301D',
  '#3D2416',
] as const;
export const AVATAR_HAIR_COLORS = [
  '#1C1A1A',
  '#3B2A20',
  '#5E3B26',
  '#8A4B2A',
  '#A2391F',
  '#C46A31',
  '#DDB462',
  '#EFE2C4',
  '#9C9C9C',
  '#EDEDED',
  '#3E6FD8',
  '#E26BA8',
  '#7B5BD6',
  '#2FA67A',
] as const;
export const AVATAR_EYE_COLORS = [
  '#3B2416',
  '#6B4226',
  '#8C6A3B',
  '#4F7A3A',
  '#3E7AA8',
  '#6E8FA6',
  '#7A7A7A',
  '#9A5BC7',
] as const;
export const AVATAR_LIP_COLORS = [
  '#B5655B',
  '#C97B74',
  '#9E4B47',
  '#7A3A36',
  '#D24B5E',
  '#A0244A',
  '#E0849A',
  '#8E5A4A',
] as const;
export const AVATAR_COLORS = [
  '#1F8A70',
  '#2E6BE6',
  '#5B4FD9',
  '#9B4DCA',
  '#D6457A',
  '#E5484D',
  '#F07A2B',
  '#F2B829',
  '#3FA34D',
  '#0EA5B7',
  '#1E2A44',
  '#3D3D46',
  '#8A8F98',
  '#F4F1EA',
  '#FFFFFF',
  '#6B4430',
  '#C9A227',
  '#0B0B0F',
] as const;
export const AVATAR_BG_COLORS = [
  ['#DDF4EC', '#9FE0C8'],
  ['#E3ECFF', '#A9C2FF'],
  ['#EFE6FF', '#C7B0FF'],
  ['#FFE6EF', '#FFB3CD'],
  ['#FFF1DC', '#FFC98A'],
  ['#FFF8D6', '#FFE07A'],
  ['#1F8A70', '#0B4F40'],
  ['#1E2A44', '#3B4C7A'],
  ['#2B1B4D', '#7B3FD1'],
  ['#0B0B0F', '#2A2A35'],
  ['#F4F1EA', '#E3DCCB'],
  ['#E5484D', '#F2B829'],
] as const;

// ----------------------------------------------------------------------------- starters

const base: Omit<AvatarSpec, 'skin' | 'hair' | 'hairColor' | 'top' | 'topColor'> = {
  v: 1,
  face: 'oval',
  freckles: false,
  blush: false,
  mark: 'none',
  eyes: 'almond',
  eyeColor: '#3B2416',
  lashes: false,
  brows: 'natural',
  nose: 'button',
  mouth: 'natural',
  lipColor: '#B5655B',
  highlight: null,
  facialHair: 'none',
  topAccent: '#FFFFFF',
  glasses: 'none',
  glassesColor: '#1F2430',
  headwear: 'none',
  headwearColor: '#2E6BE6',
  earrings: 'none',
  neckwear: 'none',
  neckColor: '#C9A227',
  headphones: 'none',
  watch: false,
  bag: false,
  background: 'gradient',
  bg1: '#DDF4EC',
  bg2: '#9FE0C8',
  frame: 'none',
  frameColor: '#1F8A70',
  lighting: 'soft',
  festival: 'none',
  expression: 'happy',
  pose: 'portrait',
  nameplate: null,
  body3d: null,
};

/** Ready-made starting points for "Create my avatar"; everything stays editable. */
export const AVATAR_STARTERS: { id: string; name: string; spec: AvatarSpec }[] = [
  {
    id: 's1',
    name: 'Starter 1',
    spec: {
      ...base,
      skin: '#D6976C',
      hair: 'short',
      hairColor: '#1C1A1A',
      top: 'hoodie',
      topColor: '#1F8A70',
      facialHair: 'stubble',
    },
  },
  {
    id: 's2',
    name: 'Starter 2',
    spec: {
      ...base,
      skin: '#F0C09E',
      hair: 'long-wavy',
      hairColor: '#3B2A20',
      top: 'blazer',
      topColor: '#1E2A44',
      topAccent: '#F4F1EA',
      earrings: 'studs',
      lashes: true,
      lipColor: '#C97B74',
      bg1: '#E3ECFF',
      bg2: '#A9C2FF',
    },
  },
  {
    id: 's3',
    name: 'Starter 3',
    spec: {
      ...base,
      skin: '#7F4A2C',
      hair: 'afro',
      hairColor: '#1C1A1A',
      top: 'tshirt',
      topColor: '#F2B829',
      topAccent: '#1E2A44',
      glasses: 'round',
      bg1: '#FFF1DC',
      bg2: '#FFC98A',
      eyes: 'round',
    },
  },
  {
    id: 's4',
    name: 'Starter 4',
    spec: {
      ...base,
      skin: '#FFE3D1',
      hair: 'bob',
      hairColor: '#DDB462',
      top: 'sweater',
      topColor: '#D6457A',
      freckles: true,
      blush: true,
      eyeColor: '#3E7AA8',
      lashes: true,
      bg1: '#FFE6EF',
      bg2: '#FFB3CD',
    },
  },
  {
    id: 's5',
    name: 'Starter 5',
    spec: {
      ...base,
      skin: '#AD6E46',
      hair: 'short',
      hairColor: '#1C1A1A',
      top: 'kurta',
      topColor: '#F4F1EA',
      topAccent: '#C9A227',
      facialHair: 'full-beard',
      headwear: 'turban',
      headwearColor: '#F07A2B',
      bg1: '#FFF8D6',
      bg2: '#FFE07A',
    },
  },
  {
    id: 's6',
    name: 'Starter 6',
    spec: {
      ...base,
      skin: '#C48258',
      hair: 'long-straight',
      hairColor: '#1C1A1A',
      top: 'saree',
      topColor: '#9B4DCA',
      topAccent: '#F2B829',
      mark: 'bindi',
      earrings: 'jhumka',
      lashes: true,
      lipColor: '#A0244A',
      bg1: '#EFE6FF',
      bg2: '#C7B0FF',
    },
  },
  {
    id: 's7',
    name: 'Starter 7',
    spec: {
      ...base,
      skin: '#E5AE86',
      hair: 'side-part',
      hairColor: '#5E3B26',
      top: 'suit',
      topColor: '#3D3D46',
      topAccent: '#2E6BE6',
      glasses: 'rectangle',
      eyes: 'monolid',
      bg1: '#F4F1EA',
      bg2: '#E3DCCB',
    },
  },
  {
    id: 's8',
    name: 'Starter 8',
    spec: {
      ...base,
      skin: '#975C38',
      hair: 'short',
      hairColor: '#1C1A1A',
      top: 'jacket',
      topColor: '#5B4FD9',
      topAccent: '#F4F1EA',
      headwear: 'hijab',
      headwearColor: '#1F8A70',
      lashes: true,
      bg1: '#DDF4EC',
      bg2: '#9FE0C8',
    },
  },
];

export const DEFAULT_AVATAR: AvatarSpec = AVATAR_STARTERS[0]!.spec;
/** Puts the 3D person on an avatar and keeps its drawn version close to it. */
export const withBody3d = (spec: AvatarSpec, body3d: Avatar3dSpec): AvatarSpec => ({
  ...spec,
  ...(flatFrom3d(body3d) as Partial<AvatarSpec>),
  body3d,
});

/** Every option list the editor offers for a field, for "Surprise me" and validation. */
const pick = <T>(list: readonly T[], r: () => number): T => list[Math.floor(r() * list.length)]!;

/** A random but sensible avatar. Pass a seeded `random` for stable results. */
export function randomAvatar(random: () => number = Math.random): AvatarSpec {
  const bg = pick(AVATAR_BG_COLORS, random);
  const headwear = random() < 0.75 ? 'none' : pick(AVATAR_HEADWEAR, random).id;
  return AvatarSpecSchema.parse({
    skin: pick(AVATAR_SKIN_TONES, random),
    face: pick(AVATAR_FACE_SHAPES, random).id,
    freckles: random() < 0.2,
    blush: random() < 0.3,
    eyes: pick(AVATAR_EYES, random).id,
    eyeColor: pick(AVATAR_EYE_COLORS, random),
    lashes: random() < 0.5,
    brows: pick(AVATAR_BROWS, random).id,
    nose: pick(AVATAR_NOSES, random).id,
    mouth: pick(AVATAR_MOUTHS, random).id,
    lipColor: pick(AVATAR_LIP_COLORS, random),
    hair: pick(AVATAR_HAIR, random).id,
    hairColor: pick(AVATAR_HAIR_COLORS.slice(0, 10), random),
    highlight: random() < 0.15 ? pick(AVATAR_HAIR_COLORS, random) : null,
    facialHair: random() < 0.65 ? 'none' : pick(AVATAR_FACIAL_HAIR, random).id,
    top: pick(AVATAR_TOPS, random).id,
    topColor: pick(AVATAR_COLORS, random),
    topAccent: pick(AVATAR_COLORS, random),
    glasses: random() < 0.7 ? 'none' : pick(AVATAR_GLASSES, random).id,
    headwear,
    headwearColor: pick(AVATAR_COLORS, random),
    earrings: random() < 0.7 ? 'none' : pick(AVATAR_EARRINGS, random).id,
    neckwear: random() < 0.75 ? 'none' : pick(AVATAR_NECKWEAR, random).id,
    background: pick(AVATAR_BACKGROUNDS.slice(0, 13), random).id,
    bg1: bg[0],
    bg2: bg[1],
    expression: 'happy',
  });
}

/** Short description for screen readers and image alt text. */
export function describeAvatar(spec: AvatarSpec): string {
  if (spec.body3d) return describeAvatar3d(spec.body3d);
  const name = <T extends string>(list: readonly Opt<T>[], id: T) =>
    list.find((o) => o.id === id)?.name.toLowerCase() ?? id;
  const parts = [
    `${name(AVATAR_EXPRESSIONS, spec.expression)} avatar`,
    spec.hair === 'bald' ? 'no hair' : `${name(AVATAR_HAIR, spec.hair)} hair`,
    `wearing a ${name(AVATAR_TOPS, spec.top)}`,
  ];
  if (spec.glasses !== 'none') parts.push(`${name(AVATAR_GLASSES, spec.glasses)} glasses`);
  if (spec.headwear !== 'none') parts.push(`a ${name(AVATAR_HEADWEAR, spec.headwear)}`);
  if (spec.pose !== 'portrait') parts.push(`pose: ${name(AVATAR_POSES, spec.pose)}`);
  return parts.join(', ');
}

/** Same avatar (ignoring field order and defaults)? */
export function sameAvatar(a: AvatarSpec | null | undefined, b: AvatarSpec | null | undefined) {
  if (!a || !b) return a === b;
  return stableJson(AvatarSpecSchema.parse(a)) === stableJson(AvatarSpecSchema.parse(b));
}
function stableJson(v: Record<string, unknown>) {
  return JSON.stringify(
    Object.keys(v)
      .sort()
      .map((k) => [k, v[k]]),
  );
}

// ------------------------------------------------------------------------------ moods

/**
 * Mood avatar: your chosen profile mood picks the avatar's expression. Nothing is ever
 * guessed; it follows only the mood you set yourself, and only when you turn it on.
 */
const MOOD_WORDS: [RegExp, AvatarExpression][] = [
  [/happy|grateful|romantic|social|😊|🙏|❤/i, 'happy'],
  [/excit|celebrat|🤩|🎉|🥳/i, 'excited'],
  [/confident|determined|motivat|productive|😎|💪|🚀|⚡/i, 'confident'],
  [/creative|curious|learning|🎨|📚/i, 'curious'],
  [/focus|thinking|in the zone|busy|🎯|🧠|🎧|💼/i, 'thinking'],
  [/relax|holiday|coffee|sleepy|night|🌿|🏖|☕|😴|🌙/i, 'relaxed'],
  [/sad|unwell|😢|🤒/i, 'sad'],
  [/travel|✈/i, 'wink'],
];
export function expressionForMood(mood: { emoji: string; text: string | null } | null) {
  if (!mood) return null;
  const s = `${mood.text ?? ''} ${mood.emoji}`;
  for (const [re, ex] of MOOD_WORDS) if (re.test(s)) return ex;
  return 'happy' as AvatarExpression;
}

// ---------------------------------------------------------------------------- stickers

export * from './avatar-library.js';
export * from './avatar3d.js';
export * from './avatar-status.js';

/** Longer greetings would no longer be readable under the avatar. */
export const MAX_STICKER_WORDS = 28;

/**
 * Sent with a chat message as `metadata.avatarSticker`. The message text is the caption with
 * its emoji, so notifications, search and older apps still read it. The look is a snapshot:
 * later changes to the sender's avatar don't change stickers already sent.
 */
export const AvatarStickerMessageSchema = z.object({
  sticker: z.enum(AVATAR_STICKER_IDS),
  look: AvatarSpecSchema,
  /** The sender's own words in place of the sticker's caption (greetings). */
  words: z.string().trim().min(1).max(MAX_STICKER_WORDS).optional(),
});

export type AvatarStickerMessage = z.infer<typeof AvatarStickerMessageSchema>;
export function avatarStickerOf(m: { metadata?: Record<string, unknown> }) {
  const r = AvatarStickerMessageSchema.safeParse(m.metadata?.avatarSticker);
  return r.success ? r.data : null;
}
export function avatarStickerText(id: string, words?: string) {
  const s = avatarSticker(id);
  return s ? `${s.emoji} ${words ?? s.caption}` : '';
}
/** The sticker as sent: with the sender's own words when there are any. */
export function sentSticker(m: Pick<AvatarStickerMessage, 'sticker' | 'words'>) {
  const s = avatarSticker(m.sticker);
  return s && m.words ? { ...s, caption: m.words } : s;
}

/** One picture of a 3D avatar, drawn by the web app's 3D engine (lib/avatar3d/snapshot.ts). */
export interface AvatarShot {
  spec: Avatar3dSpec;
  pose: AvatarPose;
  expression: AvatarExpression;
  /** 'none' = a still picture. */
  motion: AvatarAnimation;
  /** Head and shoulders, from the waist up with room for effects (stickers), or head to toe. */
  view: 'portrait' | 'sticker' | 'full';
  hat?: 'party-hat' | 'santa-hat' | null;
}
/** Moves are for the whole body: small pictures keep the pose, and stay the same picture. */
const still3d = ({ move: _, ...b }: Avatar3dSpec): Avatar3dSpec => b;
/** The picture of a 3D avatar these options ask for; null for a drawn one. */
export function avatarShot(
  spec: AvatarSpec,
  o: {
    sticker?: AvatarStickerInfo | null;
    pose?: AvatarPose;
    expression?: AvatarExpression;
    animate?: AvatarAnimation;
    cutout?: boolean;
  },
): AvatarShot | null {
  if (!spec.body3d) return null;
  const hat = o.sticker?.hat;
  return {
    spec: still3d(spec.body3d),
    pose: o.sticker?.pose ?? o.pose ?? spec.pose,
    expression: o.sticker?.expression ?? o.expression ?? spec.expression,
    // Breathing is too small to see in a picture; it only moves in the studio.
    motion: !o.animate || o.animate === 'idle' ? 'none' : o.animate,
    view: o.sticker || o.cutout ? 'sticker' : 'portrait',
    hat: hat === 'party-hat' || hat === 'santa-hat' ? hat : null,
  };
}

/** How each sticker moves when animations are on ('none' = a still sticker). */
export function stickerAnimation(id: string): AvatarAnimation {
  return avatarSticker(id)?.motion ?? 'none';
}

/** Animated reactions, for the picker's Animated tab. */
export function isAnimatedSticker(id: string) {
  return !!avatarSticker(id)?.motion;
}

/** Comments on posts and statuses can be an avatar sticker too (the caption is the text). */
export const AvatarStickerCommentSchema = AvatarStickerMessageSchema;

// ------------------------------------------------------------------------- festival mode

export interface AvatarFestivalPack {
  id: Exclude<AvatarFestival, 'none'>;
  name: string;
  emoji: string;
  /** Months it usually falls in (lunar festivals move), for "coming up". */
  months: readonly number[];
  /** Greeting occasion ids it matches. */
  occasions: readonly string[];
  /** Background suggested with it. The face, hair and outfit stay yours. */
  background: AvatarSpec['background'];
  bg1: string;
  bg2: string;
}

export const AVATAR_FESTIVAL_PACKS: readonly AvatarFestivalPack[] = [
  {
    id: 'diwali',
    name: 'Diwali',
    emoji: '🪔',
    months: [10, 11],
    occasions: ['diwali', 'bhai-dooj'],
    background: 'glow',
    bg1: '#4C1D95',
    bg2: '#C2410C',
  },
  {
    id: 'holi',
    name: 'Holi',
    emoji: '🎨',
    months: [3],
    occasions: ['holi'],
    background: 'confetti',
    bg1: '#FFF4D6',
    bg2: '#FFC2E2',
  },
  {
    id: 'eid',
    name: 'Eid',
    emoji: '🌙',
    months: [3, 4, 5, 6],
    occasions: ['eid-ul-fitr', 'eid-al-adha', 'ramadan'],
    background: 'space',
    bg1: '#0F2A3D',
    bg2: '#1F6E5C',
  },
  {
    id: 'christmas',
    name: 'Christmas',
    emoji: '🎄',
    months: [12],
    occasions: ['christmas'],
    background: 'gradient',
    bg1: '#0E4D3A',
    bg2: '#B91C1C',
  },
  {
    id: 'new-year',
    name: 'New Year',
    emoji: '🎆',
    months: [12, 1],
    occasions: ['new-year'],
    background: 'space',
    bg1: '#111133',
    bg2: '#4C1D95',
  },
  {
    id: 'navratri',
    name: 'Navratri',
    emoji: '💃',
    months: [9, 10],
    occasions: ['navratri', 'durga-puja', 'dussehra'],
    background: 'sunburst',
    bg1: '#FDE68A',
    bg2: '#F97316',
  },
  {
    id: 'onam',
    name: 'Onam',
    emoji: '🌼',
    months: [8, 9],
    occasions: ['onam'],
    background: 'gradient',
    bg1: '#FEF3C7',
    bg2: '#65A30D',
  },
  {
    id: 'kites',
    name: 'Makar Sankranti / Pongal',
    emoji: '🪁',
    months: [1],
    occasions: ['makar-sankranti', 'pongal', 'lohri'],
    background: 'gradient',
    bg1: '#BAE6FD',
    bg2: '#FEF9C3',
  },
  {
    id: 'tricolour',
    name: 'Independence / Republic Day',
    emoji: '🇮🇳',
    months: [1, 8],
    occasions: ['independence-day', 'republic-day'],
    background: 'gradient',
    bg1: '#FFE0C2',
    bg2: '#D1FAE5',
  },
  {
    id: 'lunar-new-year',
    name: 'Lunar New Year',
    emoji: '🏮',
    months: [1, 2],
    occasions: ['lunar-new-year'],
    background: 'glow',
    bg1: '#7F1D1D',
    bg2: '#DC2626',
  },
  {
    id: 'halloween',
    name: 'Halloween',
    emoji: '🎃',
    months: [10],
    occasions: ['halloween'],
    background: 'space',
    bg1: '#1C1033',
    bg2: '#4A1D6B',
  },
  {
    id: 'pride',
    name: 'Pride',
    emoji: '🏳️‍🌈',
    months: [6],
    occasions: ['pride'],
    background: 'gradient',
    bg1: '#FDF2F8',
    bg2: '#E0F2FE',
  },
];

export function avatarFestivalPack(id: string) {
  return AVATAR_FESTIVAL_PACKS.find((f) => f.id === id) ?? null;
}

/** Festival packs that usually fall this month or next, soonest first. A hint, not a calendar. */
export function upcomingFestivalPacks(now: Date = new Date()): AvatarFestivalPack[] {
  const m = now.getMonth() + 1;
  const next = (m % 12) + 1;
  const rank = (f: AvatarFestivalPack) =>
    f.months.includes(m) ? 0 : f.months.includes(next) ? 1 : 2;
  return AVATAR_FESTIVAL_PACKS.filter((f) => rank(f) < 2).sort((a, b) => rank(a) - rank(b));
}

/**
 * The avatar dressed for a festival: decorations and a matching background, nothing about the
 * person changes. Festival mode only previews this; saving it is the person's choice.
 */
export function festivalLook(spec: AvatarSpec, id: AvatarFestival): AvatarSpec {
  const f = avatarFestivalPack(id);
  if (!f) return { ...spec, festival: 'none' };
  return { ...spec, festival: f.id, background: f.background, bg1: f.bg1, bg2: f.bg2 };
}

// ----------------------------------------------------------------------- studio state

export const AVATAR_LOOK_PRESETS = [
  'Everyday',
  'Professional',
  'Gaming',
  'Party',
  'Festival',
  'Travel',
  'Creative',
] as const;
export const MAX_AVATAR_LOOKS = 20;
export const MAX_AVATAR_VERSIONS = 30;

export const AvatarAudienceSchema = z.enum(['everyone', 'connections', 'nobody']);
export type AvatarAudience = z.infer<typeof AvatarAudienceSchema>;

export const AvatarPrivacySchema = z.object({
  /** Who sees your avatar card on your profile. Your profile photo keeps its own setting. */
  visibility: AvatarAudienceSchema,
  /** Who may include your avatar in shared content (duos, group pictures; needs your OK). */
  allowUse: AvatarAudienceSchema,
  /** Others can invite your avatar into duos, group pictures and challenges. */
  invitations: z.boolean(),
  /** Collaborative avatar stories and creations. */
  collaborations: z.boolean(),
  /** Your avatar's face follows the mood you set on your profile. Off until you turn it on. */
  moodAvatar: z.boolean(),
  /** Who sees the mood expression (others see your usual expression). */
  moodAudience: AvatarAudienceSchema,
  /** When you save, also update your profile picture (if it came from your avatar). */
  syncPhoto: z.boolean(),
  /** Simpler editor: fewer, larger choices and no motion. */
  simpleMode: z.boolean(),
  /** Play avatar and sticker animations (the device's reduced-motion setting also stops them). */
  animate: z.boolean(),
  /** Who sees your status avatar (In a meeting, On leave…). */
  statusAudience: AvatarAudienceSchema,
  /** With no status picked, your avatar follows your presence badge. Off until you turn it on. */
  statusFromPresence: z.boolean(),
  /** Your avatar appears next to your name in member lists, People and Contacts. Your photo stays. */
  showInLists: z.boolean(),
});
export type AvatarPrivacy = z.infer<typeof AvatarPrivacySchema>;
export const DEFAULT_AVATAR_PRIVACY: AvatarPrivacy = {
  visibility: 'everyone',
  allowUse: 'connections',
  invitations: true,
  collaborations: true,
  moodAvatar: false,
  moodAudience: 'connections',
  syncPhoto: true,
  simpleMode: false,
  animate: true,
  statusAudience: 'connections',
  statusFromPresence: false,
  showInLists: true,
};

export interface AvatarLook {
  id: string;
  name: string;
  spec: AvatarSpec;
  createdAt: string;
  updatedAt: string;
}
export interface AvatarVersion {
  id: string;
  spec: AvatarSpec;
  note: string | null;
  createdAt: string;
}
export interface AvatarStudioState {
  avatar: AvatarSpec | null;
  /** The profile picture was last set from this avatar. */
  usedAsPhoto: boolean;
  looks: AvatarLook[];
  versions: AvatarVersion[];
  privacy: AvatarPrivacy;
  /** The status you picked (null = none, or it ran out). */
  status: AvatarStatusChoice | null;
  updatedAt: string | null;
}

export const SaveAvatarSchema = z.object({
  spec: AvatarSpecSchema,
  note: z.string().trim().max(60).nullable().optional(),
  /** Set when the client also made this the profile picture. */
  usedAsPhoto: z.boolean().optional(),
});
export const SaveAvatarLookSchema = z.object({
  name: z.string().trim().min(1).max(30),
  spec: AvatarSpecSchema,
});
export const UpdateAvatarLookSchema = z.object({
  name: z.string().trim().min(1).max(30).optional(),
  spec: AvatarSpecSchema.optional(),
});
export const UpdateAvatarPrivacySchema = AvatarPrivacySchema.partial();

/** POST /v1/avatar-studio/users/lookup: several people's avatars at once (leaderboards, lists). */
export const AvatarLookupSchema = z.object({
  userIds: z.array(ServerIdSchema).min(1).max(100),
});

/** Someone's avatar as you may see it (GET /v1/avatar-studio/users/:id). */
export interface PublicAvatar {
  userId: string;
  avatar: AvatarSpec | null;
  /** Expression from their mood, when they share it with you. */
  moodExpression: AvatarExpression | null;
  /** Status they picked, when they share it with you. */
  status: AvatarStatusId | null;
  /** Their avatar follows their presence badge (when they share it with you). */
  statusFromPresence: boolean;
  /** They let their avatar show next to their name in lists. */
  inLists: boolean;
}
