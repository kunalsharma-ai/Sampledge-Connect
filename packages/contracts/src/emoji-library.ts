import { EMOJI_LIBRARY_DATA } from './emoji-library-data.js';

/**
 * The full emoji library (docs/creative-studio.md): every Unicode emoji with its name, search
 * words, categories and skin tones, and whether a 3D and an animated picture exist. It is its
 * own entry point (`@sampledge/contracts/emoji-library`) so apps load it only when a picker
 * opens. Made by scripts/build-emoji-library.py.
 */
export interface LibraryEmoji {
  e: string;
  name: string;
  words: string[];
  categories: EmojiCategoryId[];
  has3d: boolean;
  animated: boolean;
  /** Unicode 14 or newer, so an older device may have no drawing of its own. */
  recent: boolean;
  /** Light to dark; empty when the emoji has no skin tones. */
  tones: string[];
  /** Two people with different tones (handshake, couples). */
  mixedTones: string[];
}

/** In the order the data file uses: `a` is the first. Append new ones at the end only. */
export const EMOJI_CATEGORIES = [
  { id: 'smileys', name: 'Smileys & emotions', icon: '😀' },
  { id: 'people', name: 'People & gestures', icon: '👋' },
  { id: 'love', name: 'Love & romance', icon: '🥰' },
  { id: 'hearts', name: 'Hearts & relationships', icon: '❤️' },
  { id: 'nature', name: 'Animals & nature', icon: '🐶' },
  { id: 'food', name: 'Food & drinks', icon: '🍔' },
  { id: 'travel', name: 'Travel & places', icon: '✈️' },
  { id: 'activities', name: 'Activities & sports', icon: '⚽' },
  { id: 'celebrations', name: 'Celebrations & parties', icon: '🎉' },
  { id: 'objects', name: 'Objects & accessories', icon: '👜' },
  { id: 'business', name: 'Business & work', icon: '💼' },
  { id: 'tech', name: 'Technology & digital', icon: '💻' },
  { id: 'education', name: 'Education & learning', icon: '🎓' },
  { id: 'health', name: 'Health & medical', icon: '🩺' },
  { id: 'finance', name: 'Money & finance', icon: '💰' },
  { id: 'weather', name: 'Weather & seasons', icon: '🌦️' },
  { id: 'flags', name: 'Flags & countries', icon: '🏁' },
  { id: 'symbols', name: 'Symbols & signs', icon: '✅' },
  { id: 'occasions', name: 'Special occasions', icon: '🎂' },
] as const;
export type EmojiCategoryId = (typeof EMOJI_CATEGORIES)[number]['id'];

export const EMOJI_LIBRARY: readonly LibraryEmoji[] = EMOJI_LIBRARY_DATA.split('\n').map((line) => {
  const [e, name, words, cats, flags, tones, mixed] = line.split('|');
  const bits = Number(flags ?? 0);
  return {
    e: e!,
    name: name!,
    words: (words ?? '').split(' ').filter(Boolean),
    categories: [...(cats ?? '')].map((c) => EMOJI_CATEGORIES[c.charCodeAt(0) - 97]!.id),
    has3d: (bits & 1) > 0,
    animated: (bits & 2) > 0,
    recent: (bits & 4) > 0,
    tones: tones ? tones.split(' ') : [],
    mixedTones: mixed ? mixed.split(' ') : [],
  };
});

const BY_EMOJI = new Map<string, LibraryEmoji>();
const bare = (e: string) => e.replaceAll('\uFE0F', '');
for (const x of EMOJI_LIBRARY) {
  BY_EMOJI.set(bare(x.e), x);
  for (const t of x.tones) BY_EMOJI.set(bare(t), x);
  for (const t of x.mixedTones) BY_EMOJI.set(bare(t), x);
}
/** Finds an emoji's entry, also from one of its skin tones. */
export const libraryEmoji = (emoji: string): LibraryEmoji | null =>
  BY_EMOJI.get(bare(emoji)) ?? null;

/** The emoji in your chosen skin tone (0 = as is). */
export const withTone = (x: LibraryEmoji, tone: number): string => x.tones[tone - 1] ?? x.e;

export type EmojiKind = 'all' | '3d' | 'anim';
const ofKind = (x: LibraryEmoji, kind: EmojiKind) =>
  kind === 'all' || (kind === '3d' ? x.has3d : x.animated);

const GROUPED = new Map<string, LibraryEmoji[]>();
export function emojiInCategory(
  category: EmojiCategoryId,
  kind: EmojiKind = 'all',
): LibraryEmoji[] {
  const k = `${category}:${kind}`;
  let list = GROUPED.get(k);
  if (!list)
    GROUPED.set(
      k,
      (list = EMOJI_LIBRARY.filter((x) => x.categories.includes(category) && ofKind(x, kind))),
    );
  return list;
}

/**
 * Search by name, keyword or category, best first. Every typed word must start a word of the
 * emoji's name, keywords or category ("thumbs up", "lol", "medical"). EXTRA_WORDS adds
 * words the Unicode names miss (rakhi, namaste).
 */
export function searchEmojiLibrary(
  query: string,
  kind: EmojiKind = 'all',
  limit = 160,
): LibraryEmoji[] {
  const direct = libraryEmoji(query.trim());
  if (direct) return ofKind(direct, kind) ? [direct] : [];
  const words = query
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
  if (!words.length) return [];
  const hits: { x: LibraryEmoji; score: number }[] = [];
  for (const x of EMOJI_LIBRARY) {
    if (!ofKind(x, kind)) continue;
    const name = x.name.toLowerCase().split(/[^\p{L}\p{N}]+/u);
    const extra = EXTRA_WORDS[bare(x.e)]?.split(' ') ?? [];
    let score = 0;
    const ok = words.every((w) => {
      let best = 0;
      for (const n of name) if (n.startsWith(w)) best = Math.max(best, n === w ? 6 : 3);
      for (const t of [...x.words, ...extra])
        if (t.startsWith(w)) best = Math.max(best, t === w ? 5 : 2);
      if (!best)
        for (const c of x.categories)
          if (CATEGORY_WORDS.get(c)!.some((t) => t.startsWith(w))) best = 1;
      score += best;
      return best > 0;
    });
    if (ok) hits.push({ x, score });
  }
  // Same score: keep the Unicode order (sort is stable).
  return hits
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((h) => h.x);
}
const CATEGORY_WORDS = new Map<string, string[]>(
  EMOJI_CATEGORIES.map((c) => [
    c.id,
    `${c.id} ${c.name}`
      .toLowerCase()
      .split(/[^a-z]+/)
      .filter(Boolean),
  ]),
);
const EXTRA_WORDS: Record<string, string> = {
  '🪔': 'diwali deepavali diya festival lights',
  '🙏': 'namaste namaskar thanks please',
  '🧵': 'rakhi raksha bandhan',
  '🎨': 'holi colours rang',
  '🌙': 'eid ramadan mubarak',
  '🕌': 'eid ramadan mubarak',
  '🐘': 'ganesh ganpati onam',
  '🌾': 'pongal baisakhi lohri harvest onam',
  '🪁': 'makar sankranti uttarayan patang',
  '🪷': 'lotus lakshmi puja kamal',
  '🌼': 'onam pookalam marigold puja',
  '🏹': 'dussehra ram navami',
  '🦚': 'janmashtami krishna',
  '🥁': 'dhol navratri garba baisakhi',
  '💃': 'garba navratri dance',
  '🇮🇳': 'bharat independence republic day',
  '☕': 'chai tea coffee',
  '🎆': 'diwali new year fireworks',
  '🧨': 'diwali patakha crackers',
};
