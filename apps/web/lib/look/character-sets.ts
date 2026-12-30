import {
  CHARACTER_BACK,
  CHARACTER_BEARDS,
  CHARACTER_BOTTOMS,
  CHARACTER_EXPRESSIONS,
  CHARACTER_EYES,
  CHARACTER_FACES,
  CHARACTER_FACE_WEAR,
  CHARACTER_HAIR,
  CHARACTER_HATS,
  CHARACTER_HOLD,
  CHARACTER_NECK,
  CHARACTER_OVER,
  CHARACTER_PATTERNS,
  CHARACTER_POSES,
  CHARACTER_SHOES,
  CHARACTER_TOPS,
  DEFAULT_CHARACTER,
  LOOK_PALETTE_IDS,
  type Character,
} from '@sampledge/contracts';

/** Ready characters, outfits and colours of the 2D character studio. All original designs. */
export interface CharacterSet {
  id: string;
  name: string;
  look: Partial<Character>;
}

// prettier-ignore
export const SKINS = [
  '#fde3d0', '#f6cfae', '#eebb94', '#e0a57c', '#cf9264', '#b97a4c', '#9c6238', '#7f4d2b', '#623820', '#472716',
  '#c9b58a', '#9fd8c8', '#a9b9ff', '#c9a2f2', '#a9d977', '#c3cad8',
];
// prettier-ignore
export const HAIR_COLOURS = [
  '#17131f', '#2b2033', '#4a2c1c', '#7a4a24', '#b3712e', '#e8c06a', '#c2452d', '#f4f1ee', '#9aa0ad', '#2f6bff',
  '#7c4dff', '#ff6fb5', '#19b38a', '#e8443a', '#ffb52e',
];
// prettier-ignore
export const EYE_COLOURS = [
  '#3b2314', '#7a4a24', '#b07a2a', '#2f8f5b', '#2f7bff', '#31c5d8', '#7a5cff', '#d93a5e', '#7c8798', '#ffb52e',
];
// prettier-ignore
export const CLOTH_COLOURS = [
  '#ffffff', '#dfe4ee', '#8c95a8', '#3a4158', '#17182a', '#e8443a', '#ff8a3c', '#ffc53a', '#22a86b', '#0f7f86',
  '#2f7bff', '#2b3a8c', '#7c4dff', '#ee5fb0', '#8a2445', '#6b4a2c', '#d9b98a', '#2f4a86',
];

export const BODIES: CharacterSet[] = [
  { id: 'average', name: 'Average', look: { head: 62, build: 50, shoulder: 50, legs: 60 } },
  { id: 'slim', name: 'Slim', look: { head: 58, build: 18, shoulder: 36, legs: 72 } },
  { id: 'athletic', name: 'Athletic', look: { head: 56, build: 58, shoulder: 72, legs: 74 } },
  { id: 'strong', name: 'Strong', look: { head: 52, build: 92, shoulder: 100, legs: 66 } },
  { id: 'broad', name: 'Broad', look: { head: 64, build: 100, shoulder: 62, legs: 44 } },
  { id: 'tall', name: 'Tall', look: { head: 46, build: 40, shoulder: 56, legs: 100 } },
  { id: 'cute', name: 'Chibi', look: { head: 100, build: 40, shoulder: 22, legs: 0 } },
];

// prettier-ignore
const CLEAR: Partial<Character> = {
  pat: 'plain', over: 'none', hat: 'none', wear: 'none', neck: 'none', wrist: 'none', back: 'none', hold: 'none',
};
const set = (id: string, name: string, look: Partial<Character>): CharacterSet => ({ id, name, look }); // prettier-ignore

/** Whole outfits. Face, hair, body and pose stay as they are. */
export const OUTFITS: CharacterSet[] = [
  set('casual', 'Casual', { top: 'tee', tc: '#ffffff', tc2: '#2f7bff', over: 'jacket', oc: '#2f4a86', low: 'jeans', lc: '#3a4158', shoe: 'sneakers', sc: '#ffffff' }), // prettier-ignore
  set('street', 'Streetwear', { top: 'hoodie', tc: '#17182a', tc2: '#ffc53a', low: 'cargo', lc: '#6b4a2c', shoe: 'hightops', sc: '#e8443a', hat: 'cap', hatc: '#ffc53a', neck: 'chain', neckc: '#ffc53a' }), // prettier-ignore
  set('office', 'Office', { top: 'shirt', tc: '#ffffff', tc2: '#ffffff', low: 'formal', lc: '#3a4158', shoe: 'formal', sc: '#3b2314', neck: 'tie', neckc: '#2b3a8c', wrist: 'watch', wristc: '#17182a' }), // prettier-ignore
  set('executive', 'Executive', { top: 'shirt', tc: '#ffffff', tc2: '#ffffff', over: 'blazer', oc: '#1f2a4d', low: 'formal', lc: '#1f2a4d', shoe: 'formal', sc: '#17182a', neck: 'tie', neckc: '#8a2445' }), // prettier-ignore
  set('sports', 'Sports', { top: 'jersey', tc: '#e8443a', tc2: '#ffffff', low: 'shorts', lc: '#17182a', shoe: 'sports', sc: '#ffffff', hat: 'headband', hatc: '#ffffff', wrist: 'bands', wristc: '#e8443a' }), // prettier-ignore
  set('cricket', 'Cricket', { top: 'jersey', tc: '#2f7bff', tc2: '#ff8a3c', low: 'track', lc: '#2f7bff', shoe: 'sports', sc: '#ffffff', hat: 'cap', hatc: '#2f7bff', hold: 'bat', holdc: '#e8443a', wrist: 'gloves', wristc: '#ffffff' }), // prettier-ignore
  set('gamer', 'Gamer', { top: 'hoodie', tc: '#7c4dff', tc2: '#7fffd4', low: 'joggers', lc: '#17182a', shoe: 'hightops', sc: '#7c4dff', hat: 'phones', hatc: '#31c5d8', hold: 'gamepad', holdc: '#ffffff' }), // prettier-ignore
  set('kurta', 'Kurta', { top: 'kurta', tc: '#ffc53a', tc2: '#8a2445', low: 'leggings', lc: '#ffffff', shoe: 'jutti', sc: '#8a2445', hatc: '#ffc53a' }), // prettier-ignore
  set('sherwani', 'Sherwani', { top: 'sherwani', tc: '#8a2445', tc2: '#ffd98a', low: 'leggings', lc: '#fff3dc', shoe: 'jutti', sc: '#d9b98a', neck: 'pearls', neckc: '#ffffff' }), // prettier-ignore
  set('lehenga', 'Lehenga', { top: 'crop', tc: '#ee5fb0', tc2: '#ffd257', low: 'lehenga', lc: '#8a2445', over: 'dupatta', oc: '#ff8a3c', shoe: 'jutti', sc: '#ffc53a', wear: 'bindi', wearc: '#e8443a', wrist: 'bands', wristc: '#ffc53a', neck: 'pendant', neckc: '#22a86b', hatc: '#ffc53a' }), // prettier-ignore
  set('dress', 'Party dress', { top: 'gown', tc: '#7c4dff', tc2: '#ffd3ee', pat: 'fade', low: 'leggings', lc: '#17182a', shoe: 'formal', sc: '#ee5fb0', neck: 'pearls', neckc: '#ffffff', hat: 'bow', hatc: '#ee5fb0' }), // prettier-ignore
  set('winter', 'Winter', { top: 'sweater', tc: '#8a2445', tc2: '#ffffff', over: 'coat', oc: '#d9b98a', low: 'jeans', lc: '#17182a', shoe: 'boots', sc: '#6b4a2c', hat: 'beanie', hatc: '#ffffff', neck: 'scarf', neckc: '#ffc53a' }), // prettier-ignore
  set('school', 'Anime school', { top: 'shirt', tc: '#ffffff', tc2: '#2b3a8c', over: 'vest', oc: '#2b3a8c', low: 'pleated', lc: '#2b3a8c', shoe: 'formal', sc: '#3b2314', neck: 'bowtie', neckc: '#e8443a', back: 'bag', backc: '#6b4a2c' }), // prettier-ignore
  set('ninja', 'Ninja', { top: 'robe', tc: '#17182a', tc2: '#8c95a8', low: 'joggers', lc: '#17182a', shoe: 'boots', sc: '#3a4158', hat: 'headband', hatc: '#e8443a', wear: 'mask', wearc: '#17182a', back: 'sword', backc: '#e8443a', wrist: 'gloves', wristc: '#3a4158' }), // prettier-ignore
  set('knight', 'Knight', { top: 'armor', tc: '#8c95a8', tc2: '#ffd257', low: 'armor', lc: '#3a4158', shoe: 'boots', sc: '#8c95a8', back: 'cape', backc: '#8a2445', hat: 'crown', hatc: '#ffc53a', wrist: 'gloves', wristc: '#3a4158' }), // prettier-ignore
  set('space', 'Space', { top: 'space', tc: '#ffffff', tc2: '#ff8a3c', low: 'track', lc: '#dfe4ee', shoe: 'boots', sc: '#ffffff', hat: 'helmet', hatc: '#ff8a3c', back: 'jetpack', backc: '#ff8a3c', wrist: 'gloves', wristc: '#ff8a3c' }), // prettier-ignore
  set('hero', 'Superhero', { top: 'armor', tc: '#2f7bff', tc2: '#ffc53a', low: 'leggings', lc: '#2b3a8c', shoe: 'boots', sc: '#ffc53a', back: 'cape', backc: '#ff8a3c', wrist: 'gloves', wristc: '#ffc53a' }), // prettier-ignore
  set('popstar', 'Pop star', { top: 'crop', tc: '#ff6fb5', tc2: '#ffffff', pat: 'stars', over: 'varsity', oc: '#7c4dff', low: 'leggings', lc: '#17182a', shoe: 'hightops', sc: '#ff6fb5', wear: 'shades', wearc: '#17182a', hold: 'mic', holdc: '#ffc53a' }), // prettier-ignore
].map((o) => ({ ...o, look: { ...CLEAR, ...o.look } }));

const wearing = (id: string) => OUTFITS.find((o) => o.id === id)!.look;
// prettier-ignore
const ready = (id: string, name: string, outfit: string, look: Partial<Character>): CharacterSet & { look: Character } => ({
  id, name, look: { ...DEFAULT_CHARACTER, ...wearing(outfit), ...look },
});

/** Characters to start from. Everything about them can be changed. */
export const READY = [
  ready('arjun', 'City explorer', 'casual', { hair: 'undercut', pose: 'wave', exp: 'happy', scene: 'sky', palette: 'blue' }), // prettier-ignore
  ready('meera', 'Festival star', 'lehenga', { hair: 'braid', hc: '#17131f', eyes: 'lashes', exp: 'happy', skin: '#cf9264', pose: 'namaste', scene: 'diwali', palette: 'rose' }), // prettier-ignore
  ready('kai', 'Night ninja', 'ninja', { hair: 'spiky', hc: '#e8443a', hc2: '#ffb52e', eye: '#d93a5e', exp: 'bold', pose: 'ninja', skin: '#f6cfae', scene: 'lanterns', palette: 'rose' }), // prettier-ignore
  ready('zara', 'Pixel gamer', 'gamer', { hair: 'twin', hc: '#7c4dff', hc2: '#31c5d8', eyes: 'star', eye: '#31c5d8', exp: 'excited', skin: '#fde3d0', pose: 'victory', scene: 'neon', palette: 'violet' }), // prettier-ignore
  ready('dev', 'Team leader', 'executive', { hair: 'sidepart', beard: 'short', skin: '#b97a4c', exp: 'calm', pose: 'crossed', wear: 'glasses', wearc: '#17182a', scene: 'biz', palette: 'navy' }), // prettier-ignore
  ready('noor', 'Bright mind', 'office', { hair: 'hijab', hc: '#0f7f86', neck: 'none', over: 'coat', oc: '#ffffff', eyes: 'lashes', skin: '#e0a57c', hold: 'book', holdc: '#ff8a3c', pose: 'present', scene: 'biz', palette: 'teal' }), // prettier-ignore
  ready('rex', 'Silver knight', 'knight', { hair: 'long', hc: '#f4f1ee', eye: '#2f7bff', exp: 'serious', pose: 'battle', skin: '#eebb94', build: 70, shoulder: 80, scene: 'isles', palette: 'violet' }), // prettier-ignore
  ready('nova', 'Star pilot', 'space', { hair: 'bob', hc: '#ff6fb5', eye: '#7a5cff', exp: 'excited', pose: 'jump', skin: '#7f4d2b', scene: 'space', palette: 'violet' }), // prettier-ignore
  ready('blaze', 'Flame guardian', 'hero', { hair: 'flame', hc: '#ff8a3c', hc2: '#ffe27a', eyes: 'glow', eye: '#ffb52e', exp: 'bold', pose: 'flex', build: 80, shoulder: 92, scene: 'speed', palette: 'coral' }), // prettier-ignore
  ready('singh', 'Bhangra king', 'kurta', { hair: 'turban', hc: '#ff8a3c', beard: 'beard', bc: '#2b2033', skin: '#cf9264', exp: 'laugh', pose: 'cheer', scene: 'bday', palette: 'amber' }), // prettier-ignore
  ready('luna', 'Moon mage', 'dress', { top: 'robe', tc: '#2b3a8c', tc2: '#c9a2f2', hair: 'wavy', hc: '#c9a2f2', hc2: '#7c4dff', eyes: 'cat', eye: '#7a5cff', hat: 'halo', hold: 'wand', holdc: '#ffc53a', exp: 'mystery', pose: 'zen', skin: '#fde3d0', scene: 'aurora', palette: 'violet' }), // prettier-ignore
  ready('chintu', 'Chibi champ', 'cricket', { hair: 'messy', head: 100, legs: 0, shoulder: 22, build: 40, exp: 'laugh', pose: 'victory', scene: 'peaks', palette: 'green' }), // prettier-ignore
  ready('robo', 'Robo buddy', 'hero', { hair: 'bald', skin: '#c3cad8', eyes: 'glow', eye: '#31c5d8', brows: 'none', hat: 'phones', hatc: '#ff8a3c', back: 'none', top: 'space', tc: '#8c95a8', tc2: '#31c5d8', low: 'armor', lc: '#8c95a8', exp: 'serious', face: 'square', pose: 'salute', scene: 'circuit', palette: 'teal' }), // prettier-ignore
  ready('riya', 'Pop star', 'popstar', { hair: 'highpony', hc: '#ff6fb5', eyes: 'lashes', exp: 'wink', pose: 'disco', skin: '#9c6238', scene: 'newyear', palette: 'pink' }), // prettier-ignore
];

const pick = <T>(l: readonly T[]) => l[Math.floor(Math.random() * l.length)]!;
/** "Surprise me": an outfit that goes together on somebody new. */
export function surprise(): Character {
  const id = <T extends string>(l: readonly { id: T }[]) => pick(l).id;
  const some = <T extends string>(l: readonly { id: T }[], chance: number) =>
    Math.random() < chance ? id(l) : (l[0]!.id as T);
  const human = Math.random() < 0.9;
  return {
    ...DEFAULT_CHARACTER,
    ...pick(OUTFITS).look,
    skin: human ? pick(SKINS.slice(0, 10)) : pick(SKINS.slice(10)),
    face: id(CHARACTER_FACES),
    eyes: some(CHARACTER_EYES, 0.6),
    eye: pick(EYE_COLOURS),
    exp: id(CHARACTER_EXPRESSIONS.filter((e) => e.id !== 'sad' && e.id !== 'angry')),
    hair: id(CHARACTER_HAIR),
    hc: pick(HAIR_COLOURS),
    hc2: Math.random() < 0.25 ? pick(HAIR_COLOURS) : null,
    beard: some(CHARACTER_BEARDS, 0.2),
    bc: '#2b2033',
    pose: id(CHARACTER_POSES),
    ...pick(BODIES).look,
    palette: pick(LOOK_PALETTE_IDS),
  };
}

/** Every list a character is made of, for the tests. */
// prettier-ignore
export const PARTS = {
  hair: CHARACTER_HAIR, face: CHARACTER_FACES, eyes: CHARACTER_EYES, exp: CHARACTER_EXPRESSIONS, beard: CHARACTER_BEARDS,
  top: CHARACTER_TOPS, over: CHARACTER_OVER, low: CHARACTER_BOTTOMS, shoe: CHARACTER_SHOES, pat: CHARACTER_PATTERNS,
  hat: CHARACTER_HATS, wear: CHARACTER_FACE_WEAR, neck: CHARACTER_NECK, back: CHARACTER_BACK, hold: CHARACTER_HOLD,
  pose: CHARACTER_POSES,
} as const;
