import { z } from 'zod';

/**
 * Built-in sticker library (docs/messaging.md → Stickers): original SampConnect word stickers,
 * drawn by the apps from this list (no image files, nothing fetched), so they look the same on
 * web, desktop and phones and cost the server nothing. Packs can grow: add entries here.
 * Avatar stickers (avatar.ts) are their own tab in the same picker.
 */
export const STICKER_TONES = [
  'mint',
  'sun',
  'berry',
  'sky',
  'coral',
  'grape',
  'leaf',
  'ink',
] as const;
export type StickerTone = (typeof STICKER_TONES)[number];

/** Gradient (from, to) and caption colour for each tone; the same on web and phones. */
export const STICKER_TONE_COLORS: Record<StickerTone, { from: string; to: string; text: string }> =
  {
    mint: { from: '#34d399', to: '#0d9488', text: '#ffffff' },
    sun: { from: '#fde047', to: '#f59e0b', text: '#3b2300' },
    berry: { from: '#f472b6', to: '#be185d', text: '#ffffff' },
    sky: { from: '#7dd3fc', to: '#2563eb', text: '#ffffff' },
    coral: { from: '#fdba74', to: '#ef4444', text: '#ffffff' },
    grape: { from: '#c4b5fd', to: '#7c3aed', text: '#ffffff' },
    leaf: { from: '#bef264', to: '#16a34a', text: '#0b2a12' },
    ink: { from: '#475569', to: '#0f172a', text: '#ffffff' },
  };

export interface StickerPack {
  id: string;
  name: string;
  /** The emoji on the pack's tab. */
  icon: string;
}
export const STICKER_PACKS: readonly StickerPack[] = [
  { id: 'office', name: 'Work & office', icon: '💼' },
  { id: 'reactions', name: 'Reactions', icon: '😄' },
  { id: 'celebrate', name: 'Celebrate', icon: '🎉' },
  { id: 'greetings', name: 'Greetings', icon: '👋' },
];

export interface StickerDef {
  id: string;
  pack: string;
  caption: string;
  emoji: string;
  tone: StickerTone;
  /** Extra words people search with. */
  keywords: string[];
}

const s = (
  pack: string,
  id: string,
  emoji: string,
  caption: string,
  tone: StickerTone,
  keywords: string,
): StickerDef => ({ id, pack, emoji, caption, tone, keywords: keywords.split(' ') });

export const STICKERS: readonly StickerDef[] = [
  s('office', 'on-it', '💪', 'On it!', 'sky', 'working doing will do ok'),
  s('office', 'done', '✅', 'Done!', 'mint', 'finished complete shipped'),
  s('office', 'approved', '👍', 'Approved', 'leaf', 'yes ok agree thumbs up'),
  s('office', 'in-meeting', '📅', 'In a meeting', 'grape', 'busy call meeting later'),
  s('office', 'brb', '⏳', 'Be right back', 'sun', 'brb wait later away'),
  s('office', 'lets-sync', '🔄', "Let's sync", 'sky', 'meeting talk call discuss'),
  s('office', 'deadline', '⏰', 'Deadline!', 'coral', 'urgent due time asap'),
  s('office', 'coffee', '☕', 'Coffee break', 'sun', 'break tea pause'),
  s('office', 'great-idea', '💡', 'Great idea', 'sun', 'idea smart brilliant'),
  s('office', 'looking', '👀', 'Looking into it', 'ink', 'checking review investigating'),
  s('office', 'ship-it', '🚀', 'Ship it!', 'grape', 'launch release go deploy'),
  s('office', 'teamwork', '🤝', 'Teamwork', 'mint', 'together team thanks collaboration'),
  s('reactions', 'lol', '😂', 'LOL', 'sun', 'funny laugh haha laughing'),
  s('reactions', 'wow', '😮', 'Wow!', 'sky', 'surprised amazing omg'),
  s('reactions', 'love-it', '😍', 'Love it', 'berry', 'love heart awesome like'),
  s('reactions', 'sad', '😢', 'Oh no', 'sky', 'sad sorry cry'),
  s('reactions', 'facepalm', '🤦', 'Facepalm', 'coral', 'oops mistake ugh'),
  s('reactions', 'mind-blown', '🤯', 'Mind blown', 'grape', 'wow amazing shocked'),
  s('reactions', 'thinking', '🤔', 'Hmm…', 'ink', 'thinking wonder maybe'),
  s('reactions', 'nope', '🙅', 'Nope', 'coral', 'no disagree reject'),
  s('reactions', 'yes', '🙌', 'Yes!', 'leaf', 'yay agree happy'),
  s('reactions', 'sorry', '🙏', 'Sorry!', 'berry', 'apology please forgive'),
  s('reactions', 'angry', '😤', 'Grr', 'coral', 'angry mad annoyed'),
  s('reactions', 'cool', '😎', 'Cool', 'sky', 'nice chill awesome'),
  s('celebrate', 'congrats', '🎉', 'Congrats!', 'grape', 'congratulations celebration party'),
  s('celebrate', 'birthday', '🎂', 'Happy birthday', 'berry', 'birthday cake bday'),
  s('celebrate', 'applause', '👏', 'Applause', 'sun', 'clap bravo well done'),
  s('celebrate', 'well-done', '🏆', 'Well done', 'sun', 'winner trophy great job'),
  s('celebrate', 'cheers', '🥂', 'Cheers!', 'mint', 'toast party celebrate'),
  s('celebrate', 'star', '⭐', 'Superstar', 'sun', 'star great amazing'),
  s('celebrate', 'fire', '🔥', 'On fire', 'coral', 'hot lit amazing'),
  s('celebrate', 'promotion', '📈', 'Promoted!', 'leaf', 'promotion growth career'),
  s('celebrate', 'welcome-aboard', '🎈', 'Welcome aboard', 'sky', 'welcome new joiner'),
  s('celebrate', 'weekend', '🏖️', 'Weekend!', 'sun', 'weekend friday holiday'),
  s('celebrate', 'motivation', '💥', 'You got this', 'grape', 'motivation go strong'),
  s('celebrate', 'thank-you', '💐', 'Thank you!', 'berry', 'thanks grateful thankyou'),
  s('greetings', 'good-morning', '🌅', 'Good morning', 'sun', 'morning gm'),
  s('greetings', 'good-night', '🌙', 'Good night', 'ink', 'night gn sleep'),
  s('greetings', 'hello', '👋', 'Hello!', 'sky', 'hi hey wave'),
  s('greetings', 'bye', '🙋', 'Bye!', 'grape', 'goodbye see you later'),
  s('greetings', 'welcome', '🤗', 'Welcome!', 'mint', 'welcome hug'),
  s('greetings', 'thanks', '🙏', 'Thanks', 'leaf', 'thank you grateful'),
  s('greetings', 'happy-diwali', '🪔', 'Happy Diwali', 'sun', 'diwali festival lights seasonal'),
  s('greetings', 'merry-xmas', '🎄', 'Merry Christmas', 'leaf', 'christmas xmas festival seasonal'),
  s('greetings', 'happy-new-year', '🎆', 'Happy New Year', 'grape', 'new year festival seasonal'),
  s('greetings', 'happy-holi', '🎨', 'Happy Holi', 'berry', 'holi colours festival seasonal'),
  s('greetings', 'eid-mubarak', '🌙', 'Eid Mubarak', 'mint', 'eid festival seasonal'),
  s('greetings', 'get-well', '🌷', 'Get well soon', 'berry', 'sick health care'),
];

export const STICKER_IDS = STICKERS.map((x) => x.id) as [string, ...string[]];
const BY_ID = new Map(STICKERS.map((x) => [x.id, x]));
export const stickerById = (id: string): StickerDef | null => BY_ID.get(id) ?? null;

/** Sent with a message as `metadata.sticker`; the text is the caption with its emoji. */
export const StickerMessageSchema = z.object({ id: z.enum(STICKER_IDS) });
export type StickerMessage = z.infer<typeof StickerMessageSchema>;
export function stickerOf(m: { metadata?: Record<string, unknown> }): StickerDef | null {
  const r = StickerMessageSchema.safeParse(m.metadata?.sticker);
  return r.success ? stickerById(r.data.id) : null;
}
export function stickerText(id: string): string {
  const x = stickerById(id);
  return x ? `${x.emoji} ${x.caption}` : '';
}

/** Search by caption, pack name and keywords; every word must match the start of a word. */
export function searchStickers(query: string): StickerDef[] {
  const words = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
  if (!words.length) return [...STICKERS];
  return STICKERS.filter((x) => {
    const pack = STICKER_PACKS.find((p) => p.id === x.pack)?.name ?? '';
    const hay = `${x.caption} ${pack} ${x.keywords.join(' ')}`.toLowerCase().split(/[^a-z0-9]+/);
    return words.every((w) => hay.some((h) => h.startsWith(w)));
  });
}

/** Per person, synced to every device inside the appearance value (`appearance.stickers`). */
export const STICKER_RECENT_MAX = 24;
export const STICKER_FAVOURITES_MAX = 60;
export const STICKER_SEARCHES_MAX = 8;
export const STICKER_USES_MAX = 40;
const StickerRef = z.string().min(1).max(40);
export const StickerPrefsSchema = z
  .object({
    recent: z.array(StickerRef).max(STICKER_RECENT_MAX).default([]),
    favourites: z.array(StickerRef).max(STICKER_FAVOURITES_MAX).default([]),
    /** Recent picker searches, newest first. */
    searches: z.array(z.string().trim().min(1).max(40)).max(STICKER_SEARCHES_MAX).optional(),
    /** How often each sticker was sent (for "Most used"); capped to the busiest entries. */
    uses: z
      .record(StickerRef, z.number().int().min(1).max(1_000_000))
      .refine((r) => Object.keys(r).length <= STICKER_USES_MAX, 'Too many entries')
      .optional(),
  })
  .strict();
export type StickerPrefs = z.infer<typeof StickerPrefsSchema>;

/**
 * Moves a sticker to the front of recents and counts the use (avatar stickers use
 * `avatar:<id>`). The use counts keep only the busiest STICKER_USES_MAX entries.
 */
export function pushRecentSticker(prefs: StickerPrefs, ref: string): StickerPrefs {
  const uses = { ...(prefs.uses ?? {}), [ref]: Math.min(1_000_000, (prefs.uses?.[ref] ?? 0) + 1) };
  const kept = Object.entries(uses)
    .sort((a, b) => b[1] - a[1] || (a[0] === ref ? -1 : b[0] === ref ? 1 : 0))
    .slice(0, STICKER_USES_MAX);
  return {
    ...prefs,
    recent: [ref, ...prefs.recent.filter((r) => r !== ref)].slice(0, STICKER_RECENT_MAX),
    uses: Object.fromEntries(kept),
  };
}

/** The stickers you send most, busiest first (at least twice each). */
export function mostUsedStickers(prefs: StickerPrefs, limit = 12): string[] {
  return Object.entries(prefs.uses ?? {})
    .filter(([, n]) => n >= 2)
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([ref]) => ref);
}

/** Remembers a picker search (newest first, no repeats, case-insensitive). */
export function pushStickerSearch(prefs: StickerPrefs, query: string): StickerPrefs {
  const q = query.trim().slice(0, 40);
  if (!q) return prefs;
  const rest = (prefs.searches ?? []).filter((x) => x.toLowerCase() !== q.toLowerCase());
  return { ...prefs, searches: [q, ...rest].slice(0, STICKER_SEARCHES_MAX) };
}
export function toggleFavouriteSticker(prefs: StickerPrefs, ref: string): StickerPrefs {
  const has = prefs.favourites.includes(ref);
  return {
    ...prefs,
    favourites: has
      ? prefs.favourites.filter((r) => r !== ref)
      : [ref, ...prefs.favourites].slice(0, STICKER_FAVOURITES_MAX),
  };
}
