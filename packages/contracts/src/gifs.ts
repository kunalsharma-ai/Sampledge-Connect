import { z } from 'zod';

/**
 * GIFs in chats (docs/gifs.md): search, trending, categories, favourites, recents and personal
 * uploads, sent as native chat messages (`metadata.gif`).
 *
 * Where GIFs come from:
 * - a third-party catalogue (GIPHY or KLIPY), with the API key saved by an admin in
 *   Integrations (database, encrypted; never env, never the apps). Tenor's public API was
 *   shut down by Google on 30 June 2026, so it is not offered.
 * - the workspace's own GIF library (admins upload GIFs), which also works with no provider.
 * - GIF files people upload from their device.
 *
 * Provider pictures are never loaded from the provider by the apps: the server hands out
 * signed links under `/v1/gifs/media/…` and streams the bytes through, so viewers' addresses
 * aren't shared with the provider and the web CSP stays `img-src 'self'`.
 */

export const GIF_PROVIDERS = ['giphy', 'klipy'] as const;
export const GifProviderIdSchema = z.enum(GIF_PROVIDERS);
export type GifProviderId = z.infer<typeof GifProviderIdSchema>;

/** Where a GIF in a chat came from. */
export const GIF_SOURCES = ['giphy', 'klipy', 'library', 'upload'] as const;
export const GifSourceSchema = z.enum(GIF_SOURCES);
export type GifSource = z.infer<typeof GifSourceSchema>;

export const GIF_PROVIDER_INFO: Record<
  GifProviderId,
  { name: string; attribution: string; privacy: string; site: string }
> = {
  giphy: {
    name: 'GIPHY',
    attribution: 'Powered by GIPHY',
    privacy:
      'Searches go to GIPHY through SampConnect’s server. GIPHY doesn’t see who you are or who you chat with.',
    site: 'https://giphy.com',
  },
  klipy: {
    name: 'KLIPY',
    attribution: 'Powered by KLIPY',
    privacy:
      'Searches go to KLIPY through SampConnect’s server with an anonymous id. KLIPY doesn’t see who you are or who you chat with.',
    site: 'https://klipy.com',
  },
};

/**
 * Animated formats a GIF can be stored in. Uploads may be a classic GIF, an animated WebP or a
 * short MP4 (muted, looped: how WhatsApp, X and Telegram send "GIFs", 5-10x lighter than GIF).
 */
export const GIF_FORMATS = ['gif', 'webp', 'mp4'] as const;
export const GifFormatSchema = z.enum(GIF_FORMATS);
export type GifFormat = z.infer<typeof GifFormatSchema>;
export const GIF_FORMAT_MIME: Record<GifFormat, string> = {
  gif: 'image/gif',
  webp: 'image/webp',
  mp4: 'video/mp4',
};
export function gifFormatOfMime(mime: string | null | undefined): GifFormat | null {
  const m = (mime ?? '').toLowerCase();
  return (GIF_FORMATS.find((f) => GIF_FORMAT_MIME[f] === m) ?? null) as GifFormat | null;
}
/** What the file pickers accept. */
export const GIF_UPLOAD_ACCEPT = 'image/gif,image/webp,video/mp4,.gif,.webp,.mp4';
/** Longest MP4 "GIF" (seconds): longer clips are videos, not GIFs. */
export const GIF_MAX_VIDEO_SECONDS = 30;

/** Content rating the workspace allows (provider filters; `g` is the safest). */
export const GIF_RATINGS = ['g', 'pg', 'pg-13', 'r'] as const;
export const GifRatingSchema = z.enum(GIF_RATINGS);
export type GifRating = z.infer<typeof GifRatingSchema>;
export const GIF_RATING_LABEL: Record<GifRating, string> = {
  g: 'G: suitable for everyone',
  pg: 'PG: mild (recommended for work)',
  'pg-13': 'PG-13: some mature humour',
  r: 'R: adult (not recommended)',
};

/** Largest GIF a person can upload (MB, ceiling for the admin setting). */
export const GIF_MAX_UPLOAD_MB = 25;
export const GIF_DEFAULT_UPLOAD_MB = 10;

/** Workspace rules: Settings → Messages → GIFs (owners and admins, `themes.manage`). */
export const GifPolicySchema = z.object({
  /** Off hides the GIF button for everyone; GIFs already sent stay in chats. */
  enabled: z.boolean().default(true),
  /** Which catalogue to search. `auto` = the first provider with a key; `library` = own GIFs only. */
  provider: z.enum(['auto', 'giphy', 'klipy', 'library']).default('auto'),
  rating: GifRatingSchema.default('pg'),
  /** People may send GIF files from their device. */
  allowUploads: z.boolean().default(true),
  maxUploadMb: z.number().int().min(1).max(GIF_MAX_UPLOAD_MB).default(GIF_DEFAULT_UPLOAD_MB),
  /**
   * Words the workspace doesn't want in GIF searches or titles (on top of the built-in list
   * of explicit terms, which applies unless the rating is R).
   */
  blockedTerms: z.array(z.string().trim().toLowerCase().min(2).max(40)).max(200).default([]),
});
export type GifPolicy = z.infer<typeof GifPolicySchema>;
export const DEFAULT_GIF_POLICY: GifPolicy = GifPolicySchema.parse({});

/** A signed provider media link handed out by the server (the server checks the signature). */
export const GIF_MEDIA_PATH = /^\/v1\/gifs\/media\/[A-Za-z0-9_-]{16,64}\/[A-Za-z0-9_-]{8,3000}$/;
const MediaPath = z.string().max(3200);

/** One GIF as the picker, favourites and recents show it. */
export const GifItemSchema = z.object({
  /** Unique across sources: `giphy:<id>`, `klipy:<slug>`, `library:<id>`, `upload:<attachmentId>`. */
  id: z.string().min(3).max(260),
  source: GifSourceSchema,
  /** The provider's id or slug, the library item id, or the uploaded file's attachment id. */
  providerId: z.string().min(1).max(240),
  title: z.string().max(140).default(''),
  width: z.number().int().min(1).max(8192),
  height: z.number().int().min(1).max(8192),
  /** Small animated picture for grids. Library/upload: a short-lived signed file link. */
  preview: MediaPath,
  /** The full animation (a GIF). */
  url: MediaPath,
  /** Same animation as a short video (much lighter), when the provider has one. */
  mp4: MediaPath.nullable().default(null),
  /** First frame (still picture), for paused GIFs and data saver. */
  still: MediaPath.nullable().default(null),
  /** The GIF's public page on the provider ("Copy GIF link"); null for private GIFs. */
  pageUrl: z.string().url().max(600).nullable().default(null),
  sizeBytes: z.number().int().nonnegative().nullable().default(null),
  /** How `url` is stored: `mp4` plays as a muted looping video. */
  format: GifFormatSchema.optional(),
});
export type GifItem = z.infer<typeof GifItemSchema>;

/** A recently used GIF with how often it was sent ("Frequently used"). */
export const GifRecentSchema = GifItemSchema.extend({
  uses: z.number().int().min(1).default(1),
  lastUsedAt: z.string().datetime(),
});
export type GifRecent = z.infer<typeof GifRecentSchema>;

export const MAX_GIF_FAVORITES = 200;
export const MAX_GIF_RECENTS = 60;
export const MAX_GIF_SEARCHES = 15;

/** Your GIF library, synced to every device: GET /v1/me/gifs. */
export const GifPrefsSchema = z.object({
  favorites: z.array(GifItemSchema),
  recents: z.array(GifRecentSchema),
  searches: z.array(z.string()),
  updatedAt: z.string().datetime().nullable(),
});
export type GifPrefs = z.infer<typeof GifPrefsSchema>;
export const EMPTY_GIF_PREFS: GifPrefs = {
  favorites: [],
  recents: [],
  searches: [],
  updatedAt: null,
};

/**
 * One change to your GIF library. Apps queue them while offline and send them in order on
 * reconnect (POST /v1/me/gifs/changes); every change is safe to replay.
 */
export const GifPrefsChangeSchema = z.discriminatedUnion('op', [
  z.object({
    op: z.literal('favorite'),
    item: GifItemSchema,
    at: z.string().datetime().optional(),
  }),
  z.object({ op: z.literal('unfavorite'), id: z.string().min(3).max(260) }),
  z.object({ op: z.literal('used'), item: GifItemSchema, at: z.string().datetime().optional() }),
  z.object({ op: z.literal('remove-recent'), id: z.string().min(3).max(260) }),
  z.object({ op: z.literal('clear-recents') }),
  z.object({ op: z.literal('searched'), q: z.string().trim().min(1).max(80) }),
  z.object({ op: z.literal('clear-searches') }),
]);
export type GifPrefsChange = z.infer<typeof GifPrefsChangeSchema>;
export const GifPrefsChangesRequestSchema = z.object({
  changes: z.array(GifPrefsChangeSchema).min(1).max(100),
});

/** Applies changes to a library (the server and the apps' optimistic copy use the same rules). */
export function applyGifChanges(prefs: GifPrefs, changes: GifPrefsChange[], now: Date): GifPrefs {
  let { favorites, recents, searches } = prefs;
  for (const c of changes) {
    const at = ('at' in c && c.at) || now.toISOString();
    switch (c.op) {
      case 'favorite':
        favorites = [c.item, ...favorites.filter((f) => f.id !== c.item.id)].slice(
          0,
          MAX_GIF_FAVORITES,
        );
        break;
      case 'unfavorite':
        favorites = favorites.filter((f) => f.id !== c.id);
        break;
      case 'used': {
        const prev = recents.find((r) => r.id === c.item.id);
        recents = [
          { ...c.item, uses: (prev?.uses ?? 0) + 1, lastUsedAt: at },
          ...recents.filter((r) => r.id !== c.item.id),
        ].slice(0, MAX_GIF_RECENTS);
        break;
      }
      case 'remove-recent':
        recents = recents.filter((r) => r.id !== c.id);
        break;
      case 'clear-recents':
        recents = [];
        break;
      case 'searched': {
        const q = c.q.trim();
        searches = [q, ...searches.filter((s) => s.toLowerCase() !== q.toLowerCase())].slice(
          0,
          MAX_GIF_SEARCHES,
        );
        break;
      }
      case 'clear-searches':
        searches = [];
        break;
    }
  }
  return { favorites, recents, searches, updatedAt: now.toISOString() };
}

/** "Frequently used": recents ordered by how often they were sent. */
export function frequentGifs(prefs: Pick<GifPrefs, 'recents'>, limit = 12): GifRecent[] {
  return [...prefs.recents]
    .filter((r) => r.uses > 1)
    .sort((a, b) => b.uses - a.uses || b.lastUsedAt.localeCompare(a.lastUsedAt))
    .slice(0, limit);
}

/** Search within favourites (title words). */
export function searchGifFavorites(items: GifItem[], q: string): GifItem[] {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return items;
  return items.filter((g) => {
    const t = g.title.toLowerCase();
    return words.every((w) => t.includes(w));
  });
}

/**
 * A GIF category in the picker. `query` is what the provider is searched for (phrased to find
 * real reaction GIFs: people, animals, film and TV moments), `more` are extra searches shown as
 * chips inside the category. Add entries any time; ids are stored on library GIFs, so never
 * rename one.
 */
export interface GifCategory {
  id: string;
  label: string;
  emoji: string;
  query: string;
  /** Related searches shown as chips inside the category (first one = `query`). */
  more?: readonly string[];
  /** Gradient for the category tile while its preview loads (and with no provider). */
  colors: [string, string];
  /** Shown in the picker? (old ids kept for library GIFs filed under them) */
  hidden?: boolean;
}

const cat = (
  id: string,
  label: string,
  emoji: string,
  query: string,
  colors: [string, string],
  more: string[] = [],
  hidden = false,
): GifCategory => ({ id, label, emoji, query, colors, more, ...(hidden ? { hidden } : {}) });

/**
 * The categories people reach for in WhatsApp, Instagram, Messenger, Teams and X. `trending`
 * and `popular` are special: trending is the provider's live trending feed, popular is what
 * your workspace sends most (then the provider's popular reactions).
 */
export const GIF_CATEGORIES: readonly GifCategory[] = [
  cat('trending', 'Trending', '🔥', '', ['#f97316', '#ef4444']),
  cat(
    'popular',
    'Popular',
    '⭐',
    'reaction',
    ['#f59e0b', '#f97316'],
    ['reaction', 'yes', 'no', 'ok'],
  ),
  cat(
    'funny',
    'Funny & Comedy',
    '😂',
    'funny',
    ['#f59e0b', '#eab308'],
    ['funny', 'comedy', 'fail', 'prank'],
  ),
  cat(
    'laughing',
    'Laughing & Crying',
    '🤣',
    'lol laughing',
    ['#facc15', '#f97316'],
    ['lol', 'laughing', 'crying laughing', 'tears of joy'],
  ),
  cat(
    'love',
    'Love & Romance',
    '💞',
    'love',
    ['#f43f5e', '#fb7185'],
    ['love', 'hug', 'kiss', 'miss you', 'friendship'],
  ),
  cat(
    'happy',
    'Happy & Excited',
    '😄',
    'happy excited',
    ['#22c55e', '#eab308'],
    ['happy', 'excited', 'yay', 'smile'],
  ),
  cat(
    'sad',
    'Sad & Emotional',
    '😢',
    'sad',
    ['#3b82f6', '#6366f1'],
    ['sad', 'crying', 'emotional', 'heartbroken'],
  ),
  cat(
    'angry',
    'Angry & Frustrated',
    '😠',
    'angry',
    ['#ef4444', '#b91c1c'],
    ['angry', 'frustrated', 'annoyed', 'rage'],
  ),
  cat(
    'surprised',
    'Surprised & Shocked',
    '😱',
    'shocked surprised',
    ['#8b5cf6', '#ec4899'],
    ['omg', 'shocked', 'mind blown', 'wow'],
  ),
  cat(
    'greetings',
    'Greetings & Wishes',
    '👋',
    'hello',
    ['#14b8a6', '#06b6d4'],
    ['hello', 'hi', 'bye', 'best wishes'],
  ),
  cat(
    'good-morning',
    'Good Morning & Night',
    '🌅',
    'good morning',
    ['#f59e0b', '#6366f1'],
    ['good morning', 'good night', 'good afternoon', 'sweet dreams'],
  ),
  cat(
    'congrats',
    'Congratulations',
    '🏆',
    'congratulations',
    ['#eab308', '#d97706'],
    ['congratulations', 'well done', 'proud of you', 'great job'],
  ),
  cat(
    'thank-you',
    'Thank You',
    '🙏',
    'thank you',
    ['#10b981', '#14b8a6'],
    ['thank you', 'thanks', 'grateful', 'appreciate it'],
  ),
  cat(
    'sorry',
    'Sorry & Apologies',
    '🥺',
    'sorry',
    ['#a78bfa', '#818cf8'],
    ['sorry', 'my bad', 'oops', 'forgive me'],
  ),
  cat(
    'welcome',
    'Welcome',
    '🤗',
    'welcome',
    ['#06b6d4', '#22c55e'],
    ['welcome', 'welcome to the team', 'glad to have you'],
  ),
  cat(
    'celebration',
    'Celebration & Party',
    '🎉',
    'celebration party',
    ['#d946ef', '#a855f7'],
    ['party', 'celebrate', 'cheers', 'confetti'],
  ),
  cat(
    'birthday',
    'Birthday',
    '🎂',
    'happy birthday',
    ['#ec4899', '#f59e0b'],
    ['happy birthday', 'birthday cake', 'birthday party'],
  ),
  cat(
    'seasonal',
    'Festivals & Holidays',
    '🎆',
    'festival holiday',
    ['#a855f7', '#ec4899'],
    ['happy diwali', 'merry christmas', 'happy new year', 'eid mubarak', 'happy holi'],
  ),
  cat(
    'motivation',
    'Motivation',
    '💪',
    'motivation you got this',
    ['#10b981', '#0d9488'],
    ['you got this', 'keep going', 'lets go', 'never give up'],
  ),
  cat(
    'work',
    'Work & Office',
    '💼',
    'office work',
    ['#0ea5e9', '#2563eb'],
    ['working', 'busy', 'monday', 'coffee', 'deadline'],
  ),
  cat(
    'business',
    'Business',
    '🤝',
    'business deal',
    ['#334155', '#2563eb'],
    ['deal', 'meeting', 'handshake', 'teamwork', 'presentation'],
  ),
  cat(
    'thumbs-up',
    'Thumbs Up & Approval',
    '👍',
    'thumbs up',
    ['#22c55e', '#0ea5e9'],
    ['thumbs up', 'approved', 'perfect', 'no problem', 'awesome'],
  ),
  cat(
    'facepalm',
    'Facepalm & Reactions',
    '🤦',
    'facepalm',
    ['#64748b', '#8b5cf6'],
    ['facepalm', 'eye roll', 'really', 'awkward'],
  ),
  cat(
    'memes',
    'Memes',
    '🤪',
    'meme',
    ['#eab308', '#f97316'],
    ['meme', 'internet', 'viral', 'mood'],
  ),
  cat(
    'animals',
    'Animals & Pets',
    '🐶',
    'cute animals',
    ['#84cc16', '#22c55e'],
    ['dog', 'cat', 'puppy', 'funny animals'],
  ),
  cat(
    'food',
    'Food & Lifestyle',
    '🍕',
    'food',
    ['#f97316', '#dc2626'],
    ['hungry', 'pizza', 'coffee', 'chai', 'weekend'],
  ),
  cat(
    'sports',
    'Sports',
    '🏏',
    'sports',
    ['#22c55e', '#16a34a'],
    ['cricket', 'football', 'goal', 'win'],
  ),
  cat(
    'dancing',
    'Dancing & Music',
    '💃',
    'dancing',
    ['#ec4899', '#8b5cf6'],
    ['dance', 'happy dance', 'music', 'bollywood dance'],
  ),
  cat(
    'entertainment',
    'Movies & Pop Culture',
    '🎬',
    'movie reaction',
    ['#6366f1', '#3b82f6'],
    ['movie', 'tv show', 'bollywood', 'cartoon'],
  ),
  cat(
    'everyday',
    'Everyday Conversations',
    '💬',
    'ok',
    ['#0ea5e9', '#14b8a6'],
    ['ok', 'yes', 'no', 'what', 'see you', 'on my way'],
  ),
  // Earlier ids (library GIFs may be filed under them).
  cat('reactions', 'Reactions', '😮', 'reaction', ['#8b5cf6', '#6366f1'], [], true),
  cat('emotions', 'Emotions', '🥹', 'emotions', ['#ec4899', '#f43f5e'], [], true),
];

/** The categories shown in the picker, in order. */
export const GIF_PICKER_CATEGORIES: readonly GifCategory[] = GIF_CATEGORIES.filter(
  (c) => !c.hidden,
);

export function gifCategory(id: string): GifCategory | null {
  return GIF_CATEGORIES.find((c) => c.id === id) ?? null;
}

/** Quick searches shown under the search box (and when a provider has no suggestions). */
export const GIF_SUGGESTED_SEARCHES: readonly string[] = [
  'Happy',
  'LOL',
  'Thank you',
  'Good morning',
  'Congratulations',
  'Mind blown',
  'OMG',
  'Sad',
  'Angry',
  'Dancing',
  'Welcome',
  'Birthday',
  'Working',
  'Busy',
  'Awesome',
  'Perfect',
  'No problem',
  'Great job',
  'Good night',
  'Sorry',
  'Thumbs up',
  'Facepalm',
  'Applause',
  'Celebration',
  'Weekend',
  'Monday',
  'Coffee',
  'Yes',
  'No',
  'Hug',
];

/** Search suggestions from the built-in list (typeahead when the provider has none). */
export function suggestGifSearches(q: string, extra: readonly string[] = [], limit = 8): string[] {
  const s = q.trim().toLowerCase();
  const all = [...extra, ...GIF_SUGGESTED_SEARCHES];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const term of all) {
    const k = term.toLowerCase();
    if (seen.has(k) || (s && !k.includes(s)) || k === s) continue;
    seen.add(k);
    out.push(term);
    if (out.length >= limit) break;
  }
  return out;
}

/** GET /v1/gifs/config: what the GIF button can do for you here. */
export interface GifConfig {
  enabled: boolean;
  /** Why it's off: the workspace switched GIFs off, or the plan doesn't include them. */
  reason: 'off' | 'plan' | null;
  /** The catalogue searched, or null when only the workspace library is available. */
  provider: { id: GifProviderId; name: string; attribution: string; privacy: string } | null;
  /** The workspace has its own GIFs. */
  library: boolean;
  allowUploads: boolean;
  maxUploadBytes: number;
  rating: GifRating;
  /** You can change the GIF rules and connect a provider (shows the setup card when empty). */
  canManage: boolean;
  /** GIFs the workspace blocked (`giphy:abc`, `library:x`…): hidden in chats and the picker. */
  blocked: string[];
}

/** GET /v1/gifs/search|trending|library: one page of GIFs. */
export interface GifPage {
  items: GifItem[];
  /** Pass as `cursor` for the next page; null at the end. */
  next: string | null;
  /** Where these came from (show its attribution under the grid). */
  source: GifSource;
  /** The search used a word your workspace doesn't allow (no results on purpose). */
  blocked?: boolean;
}

export const GifSearchQuerySchema = z.object({
  q: z.string().trim().max(80).default(''),
  cursor: z
    .string()
    .regex(/^\d{1,4}$/)
    .optional(),
  /** Search the workspace library only. */
  library: z.coerce.boolean().optional(),
});

/** What a GIF message carries (`metadata.gif`, and `gif` when sending). */
export const GifMessageSchema = z.object({
  source: GifSourceSchema,
  /** Provider id/slug or library item id. For `upload`: an earlier GIF file to send again (optional). */
  providerId: z.string().max(240).default(''),
  title: z.string().max(140).default(''),
  width: z.number().int().min(1).max(8192),
  height: z.number().int().min(1).max(8192),
  /** Provider GIFs only (signed `/v1/gifs/media/…` links); library and upload GIFs are files. */
  url: MediaPath.nullable().default(null),
  preview: MediaPath.nullable().default(null),
  mp4: MediaPath.nullable().default(null),
  still: MediaPath.nullable().default(null),
  pageUrl: z.string().url().max(600).nullable().default(null),
  /** Uploads and library GIFs: the stored file's format (mp4 plays as a looping video). */
  format: GifFormatSchema.optional(),
});
export type GifMessage = z.infer<typeof GifMessageSchema>;
export type GifMessageInput = z.input<typeof GifMessageSchema>;

export function gifOf(m: { metadata?: Record<string, unknown> }): GifMessage | null {
  const r = GifMessageSchema.safeParse(m.metadata?.gif);
  return r.success ? r.data : null;
}

/** What to send for a picked GIF. */
export function gifMessageFor(item: GifItem): GifMessageInput {
  const provider = item.source === 'giphy' || item.source === 'klipy';
  return {
    source: item.source,
    providerId: item.providerId,
    title: item.title,
    width: item.width,
    height: item.height,
    format: item.format,
    ...(provider
      ? {
          url: item.url,
          preview: item.preview,
          mp4: item.mp4,
          still: item.still,
          pageUrl: item.pageUrl,
        }
      : {}),
  };
}

/** A GIF in a chat as a picker item (to favourite it, or send it again). */
export function gifItemOf(
  g: GifMessage,
  file?: { attachmentId: string; width: number | null; height: number | null } | null,
): GifItem | null {
  if (g.source === 'giphy' || g.source === 'klipy') {
    if (!g.url) return null;
    return {
      id: `${g.source}:${g.providerId}`,
      source: g.source,
      providerId: g.providerId,
      title: g.title,
      width: g.width,
      height: g.height,
      preview: g.preview ?? g.url,
      url: g.url,
      mp4: g.mp4,
      still: g.still,
      pageUrl: g.pageUrl,
      sizeBytes: null,
      format: 'gif',
    };
  }
  const id = g.source === 'library' ? g.providerId : (file?.attachmentId ?? g.providerId);
  if (!id) return null;
  return {
    id: `${g.source}:${id}`,
    source: g.source,
    providerId: id,
    title: g.title,
    width: file?.width ?? g.width,
    height: file?.height ?? g.height,
    preview: '',
    url: '',
    mp4: null,
    still: null,
    pageUrl: null,
    sizeBytes: null,
    format: g.format,
  };
}

/** Notification and quote text for a GIF message. */
export function gifPreview(g: Pick<GifMessage, 'title'>, caption: string): string {
  const c = caption.trim();
  if (c) return `GIF · ${c}`;
  return g.title ? `GIF · ${g.title}` : 'GIF';
}

/** True when the bytes start like a GIF file (GIF87a / GIF89a), whatever the file is called. */
export function isGifBytes(head: ArrayLike<number>): boolean {
  if (head.length < 6) return false;
  const sig = [0x47, 0x49, 0x46, 0x38]; // "GIF8"
  for (let i = 0; i < 4; i++) if (head[i] !== sig[i]) return false;
  return (head[4] === 0x37 || head[4] === 0x39) && head[5] === 0x61; // "7a" | "9a"
}

/** Reads a GIF's logical screen size from its header (bytes 6..9, little endian). */
export function gifSize(head: ArrayLike<number>): { width: number; height: number } | null {
  if (head.length < 10 || !isGifBytes(head)) return null;
  const width = head[6]! | (head[7]! << 8);
  const height = head[8]! | (head[9]! << 8);
  return width > 0 && height > 0 ? { width, height } : null;
}

/**
 * Recognises an animated file by its first bytes (at least 32): a GIF, an animated WebP
 * (VP8X with the animation flag; a still WebP is refused) or an MP4. Returns the size when
 * the header holds it (GIF, WebP; an MP4's size comes from the player).
 */
export function sniffAnimated(
  head: ArrayLike<number>,
): { format: GifFormat; width: number | null; height: number | null } | null {
  if (isGifBytes(head)) {
    const s = gifSize(head);
    return s ? { format: 'gif', ...s } : null;
  }
  const ascii = (from: number, to: number) => {
    let out = '';
    for (let i = from; i < to && i < head.length; i++) out += String.fromCharCode(head[i]!);
    return out;
  };
  if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') {
    if (ascii(12, 16) !== 'VP8X' || head.length < 30) return null;
    const animated = (head[20]! & 0x02) !== 0;
    if (!animated) return null;
    const width = 1 + (head[24]! | (head[25]! << 8) | (head[26]! << 16));
    const height = 1 + (head[27]! | (head[28]! << 8) | (head[29]! << 16));
    return { format: 'webp', width, height };
  }
  if (ascii(4, 8) === 'ftyp') return { format: 'mp4', width: null, height: null };
  return null;
}

/** Explicit terms kept out of GIF searches unless the workspace allows R-rated GIFs. */
export const GIF_DEFAULT_BLOCKED_TERMS: readonly string[] = [
  'nsfw',
  'porn',
  'porno',
  'xxx',
  'nude',
  'nudes',
  'naked',
  'sex',
  'sexy',
  'boobs',
  'hentai',
  'onlyfans',
  'gore',
  'nazi',
  'kkk',
  'suicide',
  'self harm',
  'drugs',
  'cocaine',
];

/** The blocked term found in `text` (whole words or phrases), or null. */
export function gifBlockedTerm(text: string, terms: readonly string[]): string | null {
  const t = ` ${text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ')} `;
  for (const raw of terms) {
    const w = raw
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, ' ')
      .trim();
    if (w && t.includes(` ${w} `)) return raw;
  }
  return null;
}

/** The terms in force for a workspace policy. */
export function gifBlockedTerms(policy: Pick<GifPolicy, 'rating' | 'blockedTerms'>): string[] {
  return [...(policy.rating === 'r' ? [] : GIF_DEFAULT_BLOCKED_TERMS), ...policy.blockedTerms];
}

// ─── reports ──────────────────────────────────────────────────────────────────────────────

export const GIF_REPORT_REASONS = ['explicit', 'offensive', 'violent', 'spam', 'other'] as const;
export const GifReportReasonSchema = z.enum(GIF_REPORT_REASONS);
export type GifReportReason = z.infer<typeof GifReportReasonSchema>;
export const GIF_REPORT_REASON_LABEL: Record<GifReportReason, string> = {
  explicit: 'Sexual or explicit',
  offensive: 'Hateful or offensive',
  violent: 'Violent or disturbing',
  spam: 'Spam or advertising',
  other: 'Something else',
};

/** POST /v1/gifs/reports: report a GIF from the picker or a chat. */
export const GifReportRequestSchema = z.object({
  item: GifItemSchema,
  reason: GifReportReasonSchema,
  note: z.string().trim().max(300).default(''),
  /** The chat message it was in, when reported from a chat. */
  messageId: z.string().max(64).nullable().default(null),
});

/** A reported GIF as workspace admins see it (Settings → Administration → GIFs). */
export interface GifReportView {
  gifId: string;
  item: GifItem;
  reasons: Partial<Record<GifReportReason, number>>;
  notes: string[];
  reporters: number;
  firstAt: string;
  lastAt: string;
  status: 'open' | 'blocked' | 'dismissed';
}

/** A GIF the workspace blocked. */
export interface GifBlockView {
  gifId: string;
  item: GifItem;
  blockedBy: string;
  blockedAt: string;
}

/** POST /v1/admin/gifs/test: does the connected provider really answer? */
export interface GifProviderTest {
  ok: boolean;
  provider: GifProviderId | null;
  /** Plain-words result, e.g. "GIPHY answered with 24 GIFs for “thank you”". */
  message: string;
  /** What to do next when it failed. */
  hint: string | null;
  items: GifItem[];
}

/** A GIF item for the workspace library (admin upload). */
export const GifLibraryItemRequestSchema = z.object({
  uploadId: z.string().min(1).max(64),
  title: z.string().trim().min(1).max(80),
  tags: z.array(z.string().trim().min(1).max(30)).max(15).default([]),
  category: z.string().max(40).nullable().default(null),
  /** MP4 only: the size the player reported (MP4 headers aren't read on the server). */
  width: z.number().int().min(1).max(4096).optional(),
  height: z.number().int().min(1).max(4096).optional(),
});

export interface GifLibraryEntry {
  item: GifItem;
  tags: string[];
  category: string | null;
  addedBy: string;
  createdAt: string;
}
