import { LOOK_PALETTE_IDS, type LookMotionId, type LookPaletteId } from '@sampledge/contracts';
import { CALL_BACKGROUND_PRESETS } from '@sampledge/contracts';
import { animeBust } from './anime';
import { person } from './body';
import { SCENES } from './scenes';

/** The ready designs of the Avatar & Cover Studio (docs/avatar-cover-studio.md → Collections). */
export type Art =
  /** A picture that fills the circle, with a see-through background. */
  | { kind: 'image'; src: string; inset: number }
  | { kind: 'stack'; src: [string, string, string] }
  | { kind: 'svg'; svg: () => string };

export const PHOTO_SHELVES = [
  { id: 'anime', name: 'Anime style' },
  { id: '3d', name: '3D' },
  { id: 'cartoon', name: 'Cartoon' },
  { id: 'emoji', name: 'Emoji art' },
  { id: 'gaming', name: 'Gaming' },
  { id: 'art', name: 'Artistic' },
  { id: 'moving', name: 'Animated' },
] as const;
export type PhotoShelf = (typeof PHOTO_SHELVES)[number]['id'];

export const LOOK_MOODS = [
  'happy',
  'funny',
  'cool',
  'friendly',
  'confident',
  'professional',
  'adventurous',
  'mysterious',
  'energetic',
  'calm',
] as const;
type Mood = (typeof LOOK_MOODS)[number];

export interface PhotoDesign {
  id: string;
  name: string;
  shelf: PhotoShelf;
  mood: Mood;
  palette: LookPaletteId;
  motion: LookMotionId;
  art: Art;
}

type Hero = [string, Mood, LookPaletteId, Record<string, string | number>];
const HEROES: Hero[] = [
  [
    'Street Spark',
    'energetic',
    'coral',
    {
      hair: 'spiky',
      top: 'tee',
      tc: '#1c2447',
      over: 'jacket',
      oc: '#e8443a',
      low: 'jeans',
      lc: '#2f4a86',
      acc: 'chain',
      pose: 'hips',
      exp: 'bold',
    },
  ],
  [
    'Blade of Dawn',
    'adventurous',
    'amber',
    {
      hair: 'messy',
      hc: '#ffcf5a',
      eye: '#3c6df0',
      top: 'armor',
      tc: '#3c6df0',
      low: 'armor',
      lc: '#20264a',
      shoe: 'boots',
      sc: '#3c6df0',
      acc: 'sword',
      pose: 'battle',
      exp: 'bold',
      extra: 'scar',
    },
  ],
  [
    'Neko Beat',
    'funny',
    'pink',
    {
      hair: 'twin',
      hc: '#e9ecff',
      eye: '#7a4bff',
      top: 'crop',
      tc: '#7a4bff',
      low: 'pleated',
      lc: '#20264a',
      over: 'jacket',
      oc: '#ff6fae',
      pose: 'peace',
      exp: 'wink',
      extra: 'ears',
    },
  ],
  [
    'Wind Monk',
    'calm',
    'teal',
    {
      hair: 'buns',
      eye: '#1fb57a',
      top: 'robe',
      tc: '#1b8f83',
      low: 'joggers',
      lc: '#173b4a',
      pose: 'jump',
      acc: 'wings',
      exp: 'happy',
    },
  ],
  [
    'Night Runner',
    'mysterious',
    'navy',
    {
      hair: 'swept',
      hc: '#23213a',
      eye: '#d8456a',
      top: 'robe',
      tc: '#24305e',
      tc2: '#9aa3b8',
      low: 'joggers',
      lc: '#1a1f3a',
      shoe: 'boots',
      sc: '#24305e',
      acc: 'scarf',
      ac: '#d8456a',
      pose: 'run',
      exp: 'cool',
    },
  ],
  [
    'Beat Maker',
    'happy',
    'green',
    {
      hair: 'curly',
      skin: '#7d4a2c',
      eye: '#7b4a22',
      top: 'hoodie',
      tc: '#ffb52e',
      low: 'joggers',
      lc: '#20264a',
      pose: 'dance',
      exp: 'happy',
      extra: 'phones',
      acc: 'watch',
    },
  ],
  [
    'Punjabi Star',
    'happy',
    'blue',
    {
      hair: 'turban',
      skin: '#b87848',
      eye: '#7b4a22',
      top: 'kurta',
      tc: '#fff1d6',
      tc2: '#d99a1f',
      low: 'formal',
      lc: '#fff1d6',
      shoe: 'formal',
      sc: '#7a3b1c',
      beard: 'beard',
      pose: 'wave',
      exp: 'happy',
      ac: '#e8443a',
    },
  ],
  [
    'Festive Meera',
    'friendly',
    'rose',
    {
      hair: 'pony',
      skin: '#e2a878',
      hc: '#3a2320',
      eye: '#7b4a22',
      top: 'crop',
      tc: '#d81e6b',
      low: 'lehenga',
      lc: '#d81e6b',
      shoe: 'sandals',
      pose: 'wave',
      exp: 'happy',
      ac: '#ffc53a',
      extra: 'flower',
    },
  ],
  [
    'Boardroom Ace',
    'professional',
    'navy',
    {
      hair: 'swept',
      hc: '#23213a',
      skin: '#e2a878',
      top: 'shirt',
      tc: '#ffffff',
      tc2: '#e8efff',
      over: 'blazer',
      oc: '#24305e',
      low: 'formal',
      lc: '#24305e',
      shoe: 'formal',
      sc: '#5a2f1c',
      acc: 'tie',
      extra: 'glasses',
      exp: 'cool',
      pose: 'stand',
    },
  ],
  [
    'Amira',
    'confident',
    'teal',
    {
      hair: 'hijab',
      skin: '#c98a56',
      eye: '#1fb57a',
      top: 'kurta',
      tc: '#fff1d6',
      tc2: '#1b8f83',
      over: 'coat',
      oc: '#1b8f83',
      low: 'formal',
      lc: '#24305e',
      shoe: 'sneakers',
      ac: '#1b8f83',
      pose: 'hips',
      exp: 'calm',
    },
  ],
  [
    'Neon Pilot',
    'cool',
    'violet',
    {
      hair: 'bob',
      hc: '#2aa7c9',
      eye: '#38e6ff',
      top: 'tank',
      tc: '#20264a',
      over: 'jacket',
      oc: '#7a4bff',
      low: 'armor',
      lc: '#20264a',
      shoe: 'boots',
      sc: '#7a4bff',
      ac: '#38e6ff',
      pose: 'think',
      extra: 'visor',
      exp: 'calm',
    },
  ],
  [
    'Caped Comet',
    'confident',
    'coral',
    {
      hair: 'messy',
      hc: '#23213a',
      top: 'armor',
      tc: '#ffb52e',
      tc2: '#ffffff',
      low: 'joggers',
      lc: '#24305e',
      shoe: 'boots',
      sc: '#ffb52e',
      acc: 'cape',
      ac: '#e8443a',
      pose: 'hips',
      exp: 'happy',
    },
  ],
  [
    'Trail Buddy',
    'adventurous',
    'green',
    {
      hair: 'pony',
      hc: '#a8683a',
      skin: '#fbe0c8',
      eye: '#1fb57a',
      top: 'tee',
      tc: '#ff7a2e',
      pat: 'stripes',
      low: 'shorts',
      lc: '#6b3f2a',
      shoe: 'boots',
      sc: '#6b3f2a',
      acc: 'bag',
      ac: '#3fae6a',
      pose: 'run',
      exp: 'happy',
      extra: 'freckles',
    },
  ],
  [
    'Little Oni',
    'funny',
    'rose',
    {
      hair: 'long',
      hc: '#ff7ab8',
      eye: '#e08a12',
      top: 'robe',
      tc: '#d8456a',
      low: 'pleated',
      lc: '#24305e',
      pose: 'cheer',
      exp: 'happy',
      extra: 'horns',
      head: 100,
      legs: 20,
    },
  ],
  [
    'Royal Heir',
    'confident',
    'sand',
    {
      hair: 'curly',
      skin: '#4f2e1c',
      eye: '#e08a12',
      top: 'shirt',
      tc: '#ffffff',
      over: 'coat',
      oc: '#d81e6b',
      low: 'formal',
      lc: '#24305e',
      shoe: 'formal',
      sc: '#20264a',
      acc: 'chain',
      extra: 'crown',
      pose: 'hips',
      exp: 'calm',
    },
  ],
  [
    'Study Panda',
    'friendly',
    'violet',
    {
      hair: 'buns',
      hc: '#23213a',
      top: 'hoodie',
      tc: '#d7b8ff',
      low: 'skirt',
      lc: '#20264a',
      shoe: 'sneakers',
      pose: 'think',
      extra: 'glasses',
      exp: 'calm',
      head: 96,
      legs: 26,
    },
  ],
];

const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
const emoji = (e: string) => `/creative/emoji/3d/${e}.webp`;
const out: PhotoDesign[] = [];
const add = (
  name: string,
  shelf: PhotoShelf,
  mood: Mood,
  palette: LookPaletteId,
  art: Art,
  motion: LookMotionId = 'none',
) => out.push({ id: `${shelf}-${slug(name)}`, name, shelf, mood, palette, motion, art });

for (const [name, mood, palette, c] of HEROES)
  add(name, 'anime', mood, palette, { kind: 'svg', svg: () => person({ ...c, crop: 'face' }) });

// Original portraits: hair, clothes, face and colours chosen so no two look alike.
const BUSTS =
  'Akira|Hana|Ren|Yuki|Sora|Mei|Kaito|Rin|Haru|Aoi|Taro|Nori|Kenji|Emi|Ryo|Suki|Daichi|Kira|Shin|Momo|Isha|Vihaan|Anika|Reyansh|Diya|Ayaan|Kavya|Zain|Noor|Harpreet|Leila|Tomo|Juno|Raiden|Saki|Yuna|Hiro|Mika|Jin|Nami|Riku|Asha|Koji|Tara|Zen|Lumi|Aiko|Blaze'.split(
    '|',
  );
const pick = <T>(a: readonly T[], i: number): T => a[i % a.length]!;
const HAIR = ['spiky', 'long', 'messy', 'bob', 'swept', 'pony', 'curly', 'twin', 'buns'];
const HAIR_COLOURS = ['#23213a', '#d8456a', '#5a3a28', '#e9ecff', '#2aa7c9', '#ffcf5a', '#7a4bff', '#a8683a', '#ff7ab8', '#3fae6a', '#ff7a2e']; // prettier-ignore
const SKINS = ['#f6cfae', '#e2a878', '#fbe0c8', '#b87848', '#c98a56', '#7d4a2c', '#8f5733'];
const EYES = ['#2f7bff', '#1fb57a', '#7b4a22', '#d8456a', '#e08a12', '#7a4bff'];
const WEARS = ['jacket', 'hoodie', 'robe', 'suit', 'scarf', 'armor'];
const WEAR_COLOURS = ['#e8443a', '#3c6df0', '#ffb52e', '#1b8f83', '#7a4bff', '#24305e', '#ff6fae', '#3fae6a']; // prettier-ignore
const FACES = ['calm', 'bold', 'happy', 'cool', 'wink'];
const EXTRAS = ['none', 'phones', 'none', 'glasses', 'ears', 'none', 'scar', 'flower', 'none', 'freckles', 'horns', 'visor', 'crown']; // prettier-ignore
const FACE_MOOD: Record<string, Mood> = {
  calm: 'calm',
  bold: 'energetic',
  happy: 'happy',
  cool: 'cool',
  wink: 'funny',
};
BUSTS.forEach((name, i) => {
  const cover = name === 'Harpreet' ? 'turban' : name === 'Noor' || name === 'Leila' ? 'hijab' : '';
  const exp = pick(FACES, i * 3 + ((i / 5) | 0));
  const c = {
    hair: cover || pick(HAIR, i),
    hc: pick(HAIR_COLOURS, i * 3 + ((i / 9) | 0)),
    skin: pick(SKINS, i * 2 + ((i / 7) | 0)),
    eye: pick(EYES, i + ((i / 6) | 0)),
    exp,
    wear: pick(WEARS, i + ((i / 6) | 0)),
    wc: pick(WEAR_COLOURS, i * 3 + ((i / 8) | 0)),
    extra: cover ? 'none' : pick(EXTRAS, i),
    ...(cover === 'turban' ? { beard: 'beard', hc: '#23213a' } : {}),
  };
  add(name, 'anime', FACE_MOOD[exp]!, pick(LOOK_PALETTE_IDS, i * 3 + ((i / 10) | 0)), {
    kind: 'svg',
    svg: () => animeBust(c),
  });
});

const list = (s: string) =>
  s.split('|').map((x) => {
    const p = x.split(' ');
    return { codes: p.slice(0, -2), name: p.at(-2)!.replace(/-/g, ' '), palette: p.at(-1) as LookPaletteId }; // prettier-ignore
  });
const single = (code: string): Art => ({ kind: 'image', src: emoji(code), inset: 0.13 });

list(
  '1f98a Fox amber|1f43c Panda teal|1f981 Lion coral|1f42f Tiger blue|1f428 Koala pink|1f984 Unicorn violet|1f432 Dragon amber|1f989 Owl navy|1f427 Penguin blue|1f438 Frog pink|1f430 Bunny green|1f431 Cat violet|1f436 Puppy teal|1f435 Monkey green|1f916 Robot violet|1f47d Alien navy|1f47e Pixel-Monster teal|1f47b Ghost violet|1f9d9 Wizard navy|1f9da Fairy green|1f9b8-1f3fd Hero blue|1f977-1f3fd Ninja coral|1f9d1-1f3fd-200d-1f680 Astronaut navy|1f478-1f3fd Princess pink|1f934-1f3fd Prince blue|1f9dd-1f3fd-200d-2640 Elf green|1f9d1-1f3fd-200d-1f3a4 Singer violet|1f9d1-1f3fd-200d-1f3a8 Painter teal|1f9d1-1f3fd-200d-1f4bb Coder navy|1f98e Lizard green|1f42c Dolphin blue|1f433 Whale teal|1f98b Butterfly pink|1f41d Bee amber|1f422 Turtle green|1f437 Piglet pink|1f42e Cow sand|1f434 Horse amber|1f43a Wolf navy|1f98c Deer sand|1f994 Hedgehog rose|1f9a5 Sloth teal|1f985 Eagle blue|1f99a Peacock teal|1f418 Elephant violet',
).forEach(
  (x, i) =>
  add(x.name, '3d', pick(['cool', 'friendly', 'confident', 'funny', 'mysterious'] as const, i), x.palette, single(x.codes[0]!)), // prettier-ignore
);
list(
  '1f60e 1f525 26a1 Cool-Fire violet|1f602 1f389 2728 Party-Laugh blue|1f973 1f389 1f388 Birthday-Mood teal|1f60d 1f496 2728 Heart-Eyes violet|1f929 1f31f 2728 Star-Struck navy|1f61c 26a1 1f308 Wild-Side pink|1f913 1f48e 1f680 Smart-One teal|1f970 1f496 1fab7 Soft-Heart coral|1f607 2728 1f31f Good-Soul blue|1f920 1f334 1f31f Desert-Rider coral|1f60e 1f3a7 1f3b8 Music-Mood pink|1f60e 1f3ae 26a1 Player-One navy|1f525 2728 26a1 On-Fire navy|1f31f 1f319 2728 Night-Star violet|1f451 1f48e 2728 Royal rose|1f680 1fa90 1f31f Lift-Off violet|1fab7 1f98b 2728 Lotus teal|1f98b 1f308 1f340 Butterfly pink|1f3c6 1f389 1f31f Champion blue|1f3a8 1f308 2728 Creative navy|1f3b8 1f525 1f31f Rock-Star navy|1fa90 1f31f 1f319 Saturn violet|1f340 2728 1f308 Lucky sand|1f48e 2728 1f451 Diamond pink',
).forEach(
  (x, i) =>
  add(x.name, 'emoji', pick(['happy', 'cool', 'funny', 'friendly', 'confident'] as const, i), x.palette, { kind: 'stack', src: x.codes.map(emoji) as [string, string, string] }), // prettier-ignore
);
list(
  '1f3ae Controller violet|1f579 Joystick coral|1f3af Bullseye rose|1f3b2 Dice amber|1f9e9 Puzzle green|2694 Swords navy|1f6e1 Shield blue|1f409 Dragon-Quest green',
).forEach(
  (x, i) =>
  add(x.name, 'gaming', pick(['energetic', 'confident', 'adventurous'] as const, i), x.palette, single(x.codes[0]!)), // prettier-ignore
);
list(
  '1f602 Laughing blue|1f973 Party teal|1f60d In-love rose|1f970 Loved pink|1f929 Starstruck violet|1f618 Kisses coral|1f917 Hugs amber|1f642 Smile green|1f634 Sleepy navy|1f92f Mind-blown coral|1f920 Cowboy sand|1f525 Fire navy|2728 Sparkles violet|1f496 Sparkling-heart rose|1f389 Celebration teal|1f4a5 Boom amber',
).forEach(
  (x, i) =>
  add(x.name, 'moving', pick(['happy', 'funny', 'energetic'] as const, i), x.palette, single(x.codes[0]!), pick(['float', 'pulse', 'glow'] as const, i)), // prettier-ignore
);

/** Drawn portraits in public/look (licences: public/look/CREDITS.md). */
const DRAWN: [string, string, PhotoShelf, number, number[]?][] = [
  ['adventurer', 'Adventurer', 'cartoon', 16],
  ['big-smile', 'Big grin', 'cartoon', 10, [4, 6]],
  ['toon-head', 'Toon', 'cartoon', 12],
  ['avataaars', 'Classic', 'cartoon', 14],
  ['micah', 'Portrait', 'cartoon', 12],
  ['personas', 'Persona', 'cartoon', 14],
  ['bottts', 'Robot', 'gaming', 20],
  ['pixel-art', 'Pixel', 'gaming', 18, [12]],
  ['notionists', 'Sketch', 'art', 12],
  ['open-peeps', 'Peep', 'art', 14, [1]],
  ['lorelei', 'Ink', 'art', 14],
];
DRAWN.forEach(([file, name, shelf, count, skip], n) => {
  let no = 0;
  for (let i = 0; i < count; i++) {
    if (skip?.includes(i)) continue;
    add(
      `${name} ${++no}`,
      shelf,
      pick(['happy', 'friendly', 'cool', 'confident', 'funny', 'calm', 'professional'] as const, i),
      pick(
        shelf === 'art'
          ? (['sand', 'teal', 'pink', 'amber', 'blue', 'rose', 'green', 'violet'] as const)
          : (['blue', 'amber', 'teal', 'pink', 'green', 'coral', 'violet', 'sand'] as const),
        i * 3 + n,
      ),
      { kind: 'image', src: `/look/${file}-${i}.webp`, inset: 0 },
    );
  }
});

export const PHOTO_DESIGNS: readonly PhotoDesign[] = out;
const byId = new Map(out.map((d) => [d.id, d]));
export const photoDesign = (id: string) => byId.get(id) ?? null;

export const COVER_SHELVES = [
  'Nature',
  'Anime & cartoon',
  'Premium',
  'Professional',
  'Gaming & space',
  'Festivals',
  'Photos',
] as const;
export interface CoverDesign {
  id: string;
  name: string;
  shelf: string;
  palette: LookPaletteId;
  /** A photo (its colours can't be changed); otherwise it is drawn. */
  photo: string | null;
  thumb: string | null;
}
export const COVER_DESIGNS: readonly CoverDesign[] = [
  ...SCENES.map((s) => ({
    id: s.id,
    name: s.name,
    shelf: s.category,
    palette: s.palette,
    photo: null,
    thumb: null,
  })),
  ...CALL_BACKGROUND_PRESETS.map((b) => ({
    id: `photo-${b.id}`,
    name: b.name,
    shelf: 'Photos',
    palette: 'navy' as const,
    photo: `/backgrounds/${b.id}.jpg`,
    thumb: `/backgrounds/thumbs/${b.id}.jpg`,
  })),
];
const coverById = new Map(COVER_DESIGNS.map((d) => [d.id, d]));
export const coverDesign = (id: string) => coverById.get(id) ?? null;
