import type { NetworkChangedEvent } from '@sampledge/contracts';

/**
 * Routes a SampConnect Network session may call (the same list the server's NetworkGate
 * enforces). Everything else is organization-only: in the network space the app doesn't ask
 * for it, and hides the screens that need it.
 */
const ALLOWED: { prefix: string; methods?: string[] }[] = [
  { prefix: '/v1/network' },
  // Everybody in the Network, page by page (docs/discovery.md → Everyone).
  { prefix: '/v1/connect/people', methods: ['GET'] },
  { prefix: '/v1/auth' },
  { prefix: '/v1/me' },
  { prefix: '/v1/users', methods: ['GET'] },
  { prefix: '/v1/profiles', methods: ['GET'] },
  { prefix: '/v1/presence', methods: ['GET'] },
  { prefix: '/v1/devices' },
  { prefix: '/v1/conversations' },
  { prefix: '/v1/messages' },
  { prefix: '/v1/sync' },
  { prefix: '/v1/uploads' },
  { prefix: '/v1/attachments' },
  { prefix: '/v1/calls' },
  { prefix: '/v1/notifications' },
  // The security gate's answers, and reports (docs/security.md).
  { prefix: '/v1/security' },
  // My Safety & Privacy, account standing and appeals work in both accounts (docs/safety.md).
  { prefix: '/v1/safety' },
  { prefix: '/v1/push' },
  { prefix: '/v1/bookmarks' },
  { prefix: '/v1/link-preview', methods: ['GET'] },
  // Recently Deleted and the delete/undo rules (docs/messaging.md).
  { prefix: '/v1/recently-deleted' },
  { prefix: '/v1/message-editing', methods: ['GET'] },
  // Scan Profile: open a scanned card (your own card lives under /v1/me).
  { prefix: '/v1/scan' },
  { prefix: '/v1/celebrations' },
  { prefix: '/v1/calendy' },
  { prefix: '/v1/journey' },
  // Streaks and badges on profiles, and the learning pages (docs/streaks.md, docs/learning.md).
  { prefix: '/v1/streaks' },
  { prefix: '/v1/rewards' },
  { prefix: '/v1/learning' },
  // Archived Chats and My Personal Space work in both accounts (docs/chat-spaces.md).
  { prefix: '/v1/reminders' },
  // Contacts work in both accounts (docs/contacts.md).
  { prefix: '/v1/contacts' },
  { prefix: '/v1/message-editing', methods: ['GET'] },
  { prefix: '/v1/greetings/policy', methods: ['GET'] },
  // Your Voice works in both accounts; its desk is the workspace's (docs/your-voice.md).
  { prefix: '/v1/voice' },
  // Avatar Studio works in both accounts (docs/avatar-studio.md).
  { prefix: '/v1/avatar-studio' },
  // GIF search, the privacy proxy and GIF settings work in both accounts (docs/gifs.md).
  { prefix: '/v1/gifs', methods: ['GET'] },
  // Games, Find an Opponent and Brain Arena work in both accounts (docs/multiplayer.md).
  { prefix: '/v1/games' },
  { prefix: '/v1/brain' },
  // Rankings of every section (docs/rankings.md).
  { prefix: '/v1/rankings' },
  // Rewards & Benefits (docs/rewards-benefits.md).
  { prefix: '/v1/benefits' },
];

export function networkAllows(method: string, path: string): boolean {
  const p = path.split('?')[0]!;
  return ALLOWED.some(
    (a) =>
      (p === a.prefix || p.startsWith(`${a.prefix}/`)) &&
      (!a.methods || a.methods.includes(method.toUpperCase())),
  );
}

export type NetworkScope = NetworkChangedEvent['scope'];
export const NETWORK_SCOPES: NetworkScope[] = [
  'profile',
  'requests',
  'connections',
  'follows',
  'blocks',
  'statuses',
  'statusLists',
  'communities',
  'invites',
  'reports',
  'insights',
  'posts',
  'prospects',
  'recentSearches',
  'savedSearches',
  'config',
];

/** Which cached network lists belong to a scope (refetched when the server says it changed). */
const SCOPE_PATHS: Record<NetworkScope, RegExp> = {
  profile: /^\/v1\/network\/(me|people|home|suggestions)/,
  requests: /^\/v1\/network\/(requests|search|people|home|suggestions|config)/,
  connections:
    /^\/v1\/network\/(me$|connections|search|people|requests|statuses|home|suggestions|prospects|invites\/personal)/,
  follows: /^\/v1\/network\/(me$|follows|search|people|statuses|home)/,
  blocks: /^\/v1\/network\/(blocks|search|people|connections|follows|home|recent-searches)/,
  statuses: /^\/v1\/network\/(statuses|home)/,
  statusLists: /^\/v1\/network\/status-lists/,
  communities: /^\/v1\/network\/communit/,
  invites: /^\/v1\/network\/invites/,
  /** A community's report queue (moderators). */
  reports: /^\/v1\/network\/communities\/[^/]+\/reports/,
  /** Your Analytics & Insights. Hub sections are re-read by the screen showing them. */
  insights: /^\/v1\/network\/(insights(?!\/hub)|home)/,
  /** Posts, the feed and My content (docs/posts.md). */
  posts: /^\/v1\/network\/(posts|home)/,
  /** Your To invite list and who joined from your invites (docs/discovery.md). */
  prospects: /^\/v1\/network\/(prospects|invites\/personal)/,
  /** Recent People searches under the search bar (docs/discovery.md → Search bar). */
  recentSearches: /^\/v1\/network\/recent-searches/,
  savedSearches: /^\/v1\/network\/saved-searches/,
  /** The Console changed the section: its name, parts or limits. */
  config: /^\/v1\/network\/(config|link|me$|suggestions|active)/,
};

export const pathInScopes = (path: string, scopes: readonly NetworkScope[]): boolean =>
  scopes.some((s) => SCOPE_PATHS[s].test(path));
