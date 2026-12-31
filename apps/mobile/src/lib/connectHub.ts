/**
 * How the Connect tab groups what you may open (docs/navigation.md → "Phone"): a few named
 * categories per side, a search over all of them, and your own shortcuts at the top. It only
 * groups; which sections exist and who may open them stays with useMenuTiles.
 */
export interface HubCategory {
  id: string;
  /** English, translated where it is shown. */
  title: string;
  hint: string;
  keys: readonly string[];
}

export const HUB_CATEGORIES: Record<'work' | 'social' | 'business', readonly HubCategory[]> = {
  work: [
    {
      id: 'talk',
      title: 'Talk',
      hint: 'Chats, calls and your team',
      keys: ['messages', 'calls', 'contacts', 'groups', 'channels', 'team'],
    },
    {
      id: 'plan',
      title: 'Plan and get done',
      hint: 'Meetings, tasks, approvals and projects',
      keys: ['meetings', 'tasks', 'approvals', 'projects'],
    },
    {
      id: 'apps',
      title: 'Samp apps and figures',
      hint: 'SampForce, SampCrew and more',
      keys: ['apps', 'analytics'],
    },
    {
      id: 'files',
      title: 'Files and knowledge',
      hint: 'Documents, notes and recordings',
      keys: ['vault', 'knowledge', 'recordings'],
    },
  ],
  social: [
    {
      id: 'people',
      title: 'People and communities',
      hint: 'Meet, follow and join',
      keys: ['people', 'comm', 'invite', 'team'],
    },
    {
      id: 'share',
      title: 'Share and watch',
      hint: 'Posts, live and celebrations',
      keys: ['feed', 'live', 'publishing', 'celebrations', 'avatar'],
    },
    {
      id: 'play',
      title: 'Learn and play',
      hint: 'Reading, discovering, games and brain training',
      keys: ['rankings', 'reading', 'my-notes', 'learning', 'languages', 'games', 'brain'],
    },
    {
      id: 'grow',
      title: 'Your days and growth',
      hint: 'Calendar, streaks and progress',
      keys: ['my-calendy', 'journey', 'streaks', 'benefits', 'insights', 'day'],
    },
  ],
  business: [
    {
      id: 'customers',
      title: 'Customers',
      hint: 'Inbox, chatbot, contacts and deals',
      keys: ['business-inbox', 'chatbot', 'webchat', 'crm', 'business-profile', 'support-desk'],
    },
    {
      id: 'sell',
      title: 'Sell',
      hint: 'Your shop, orders and bookings',
      keys: ['bookings', 'orders', 'catalog'],
    },
    {
      id: 'reach',
      title: 'Reach out',
      hint: 'Campaigns, broadcasts and automation',
      keys: [
        'campaigns',
        'broadcasts',
        'automation',
        'business-reports',
        'loyalty',
        'business-integrations',
      ],
    },
  ],
};

/**
 * The tiles of one side in its categories, each keeping the order of `tiles` (yours, when you
 * arranged the menu). A section no category knows yet, such as a new one, goes under More.
 */
export function groupTiles<T extends { key: string }>(
  side: keyof typeof HUB_CATEGORIES,
  tiles: readonly T[],
): { category: HubCategory; tiles: T[] }[] {
  const placed = new Set<string>();
  const out = HUB_CATEGORIES[side].map((category) => {
    const mine = tiles.filter((x) => category.keys.includes(x.key));
    mine.forEach((x) => placed.add(x.key));
    return { category, tiles: mine };
  });
  const rest = tiles.filter((x) => !placed.has(x.key));
  if (rest.length)
    out.push({
      category: { id: 'more', title: 'More', hint: 'Everything else you can open', keys: [] },
      tiles: rest,
    });
  return out.filter((g) => g.tiles.length);
}

export const MAX_SHORTCUTS = 8;
export const DEFAULT_SHORTCUTS = ['messages', 'calls', 'contacts', 'groups'] as const;

/** Your shortcuts among the tiles you may open; the defaults until you choose some. */
export function shortcutTiles<T extends { key: string }>(
  tiles: readonly T[],
  saved: readonly string[] | null | undefined,
): T[] {
  const by = new Map(tiles.map((x) => [x.key, x]));
  const pick = (ids: readonly string[]) =>
    [...new Set(ids)].flatMap((id) => by.get(id) ?? []).slice(0, MAX_SHORTCUTS);
  const mine = saved ? pick(saved) : [];
  return mine.length ? mine : pick(DEFAULT_SHORTCUTS);
}

/** Adds or removes a shortcut; at least one stays and there are never more than fit. */
export function toggleShortcut(current: readonly string[], key: string): string[] {
  if (current.includes(key))
    return current.length > 1 ? current.filter((k) => k !== key) : [...current];
  return current.length >= MAX_SHORTCUTS ? [...current] : [...current, key];
}

/**
 * Sections whose name has what was typed, names that start with it first. When no name fits, the
 * sections of a category that does ("documents" finds the Vault).
 */
export function searchTiles<T extends { key: string; title: string }>(
  tiles: readonly T[],
  query: string,
): T[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const words = new Map<string, string>();
  for (const list of Object.values(HUB_CATEGORIES))
    for (const cat of list)
      for (const k of cat.keys)
        words.set(k, `${words.get(k) ?? ''} ${cat.title} ${cat.hint}`.toLowerCase());
  const seen = new Set<string>();
  const rank = (x: T) => {
    const title = x.title.toLowerCase();
    if (title.startsWith(q)) return 0;
    if (title.includes(q)) return 1;
    return words.get(x.key)?.includes(q) ? 2 : 3;
  };
  const found = tiles
    .filter((x) => !seen.has(x.key) && seen.add(x.key) && rank(x) < 3)
    .sort((a, b) => rank(a) - rank(b));
  const named = found.filter((x) => rank(x) < 2);
  return named.length ? named : found;
}
