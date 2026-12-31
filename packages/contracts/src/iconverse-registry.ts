import { ACTION_SYMBOLS, OTHER_SYMBOLS, STATUS_SYMBOLS } from './iconverse-symbols.js';

/**
 * Every icon that can be customized, each with one id that never changes (docs/iconverse.md).
 *
 *   side.*    the Work | Connect | Business switch
 *   nav.*     a section, tab or settings page; the part after the dot is its module id
 *   action.*  a button's symbol        status.*  a state or notification symbol
 *   symbol.*  any other small symbol
 */
export type IconSide = 'work' | 'connect' | 'business' | 'both';
export type IconKind = 'side' | 'module' | 'submodule' | 'action' | 'status' | 'symbol';

export interface IconEntry {
  id: string;
  label: string;
  kind: IconKind;
  side: IconSide;
  /** Its normal drawing on the web (icon library name). */
  glyph: string;
  /** SampConnect's own animated drawing for it (design-tokens icon-art.ts). */
  art?: string;
  /** Ionicons name on the phone, without `-outline`. */
  ion?: string;
  /** Position in the registry: packs hand out their colours by it. */
  order: number;
}

type Nav = [id: string, label: string, glyph: string, art: string, ion?: string];

const SIDES: Nav[] = [
  ['work', 'Work', 'briefcase-business', 'briefcase-shine', 'briefcase'],
  ['connect', 'Connect', 'party-popper', 'network-nodes', 'sparkles'],
  ['business', 'Business', 'store', 'city-growth', 'storefront'],
];
const WORK: Nav[] = [
  ['messages', 'Messages', 'messages-square', 'chat-duo', 'chatbubbles'],
  ['calls', 'Calls', 'phone', 'phone-ringing', 'call'],
  ['contacts', 'Contacts', 'book-user', 'contact-card', 'book'],
  ['team-status', 'Team status', 'radar', 'radar-sweep', 'radio'],
  ['channels', 'Community Hub', 'hash', 'people-circle', 'grid'],
  ['meetings', 'Calendar & Meetings', 'calendar-clock', 'calendar-flip', 'calendar'],
  ['projects', 'Projects', 'folder-kanban', 'board-flow', 'folder-open'],
  ['tasks', 'Tasks', 'square-check-big', 'task-tick', 'checkbox'],
  ['approvals', 'Approvals', 'stamp', 'stamp-approve', 'shield-checkmark'],
  ['analytics', 'Work Analytics', 'chart-no-axes-combined', 'chart-grow', 'stats-chart'],
  ['knowledge', 'Knowledge Hub', 'library-big', 'book-open-live', 'library'],
  ['vault', 'Vault', 'vault', 'vault-dial', 'lock-closed'],
  ['apps', 'My Applications', 'app-window', 'app-tiles', 'apps'],
];
const CONNECT: Nav[] = [
  ['home', 'MySpace', 'house', 'home-warm', 'home'],
  ['my-calendy', 'My Calendar', 'calendar-heart', 'calendar-love', 'calendar-number'],
  ['journey', 'My Journey', 'sprout', 'sprout-grow', 'leaf'],
  ['feed', 'Feed', 'newspaper', 'feed-scroll', 'newspaper'],
  ['live', 'Vibe Live', 'radio', 'video-live', 'radio'],
  ['streaks', 'Streaks & Rewards', 'flame', 'flame-streak', 'flame'],
  ['rankings', 'Rankings', 'trophy', 'trophy-win', 'trophy'],
  ['benefits', 'Rewards & Benefits', 'gift', 'gift-open', 'gift'],
  ['avatar', '3D Avatar Studio', 'face-slightly-smiling', 'people-wave', 'happy'],
  ['publishing', 'Social Studio', 'send', 'plane-send', 'megaphone'],
  ['celebrations', 'Celebrations', 'cake-slice', 'cake-candle', 'balloon'],
  ['insights', 'Insights', 'trending-up', 'chart-trend', 'trending-up'],
  ['communities', 'Communities', 'users-round', 'people-circle', 'people'],
  ['games', 'Games', 'gamepad-2', 'gamepad-play', 'game-controller'],
  ['brain', 'Brain Arena', 'brain', 'brain-spark', 'bulb'],
  ['reading', 'Knowledge Hub', 'book-open-text', 'book-open-live', 'book'],
  ['my-notes', 'My Notes', 'notebook-pen', 'book-spark', 'bookmarks'],
  ['learning', 'Discovery Hub', 'earth', 'globe-spin', 'earth'],
  ['languages', 'Language Universe', 'languages', 'globe-spin', 'language'],
  ['people', 'Network', 'user-round-plus', 'people-wave', 'person-add'],
  ['live-now', 'LIVE NOW', 'mic-signal', 'network-nodes', 'radio'],
  ['community-posts', 'Community Posts', 'megaphone', 'megaphone-live', 'megaphone'],
  ['jobs', 'Jobs', 'briefcase-business', 'briefcase-shine', 'briefcase'],
];
const BUSINESS: Nav[] = [
  ['business-inbox', 'Business Inbox', 'inbox', 'inbox-drop', 'mail'],
  ['chatbot', 'Chatbot', 'bot-message-square', 'robot-blink', 'chatbubbles'],
  ['webchat', 'Website Chat', 'app-window', 'globe-spin', 'globe'],
  ['crm', 'CRM & Leads', 'handshake', 'handshake-deal', 'people-circle'],
  ['orders', 'Orders', 'package-check', 'gift-open', 'cube'],
  ['bookings', 'Bookings', 'calendar-check', 'calendar-flip', 'calendar-number'],
  ['catalog', 'Catalogue & Shop', 'shopping-bag', 'shop-front', 'bag-handle'],
  ['campaigns', 'Campaigns', 'target', 'target-hit', 'flag'],
  ['broadcasts', 'Broadcasts', 'megaphone', 'megaphone-live', 'megaphone'],
  ['automation', 'Automation', 'workflow', 'workflow-run', 'git-branch'],
  ['business-reports', 'Analytics & Reports', 'chart-column', 'chart-grow', 'bar-chart'],
  ['loyalty', 'Loyalty & Feedback', 'gift', 'gift-open', 'gift'],
  ['business-integrations', 'Integrations', 'plug', 'plug-connect', 'git-network'],
  ['support-desk', 'Tickets & Help', 'life-buoy', 'headset-care', 'help-buoy'],
  ['business-profile', 'Business profile', 'store', 'shop-front', 'storefront'],
];
/** Account and header places, on every side. */
const SHARED: Nav[] = [
  ['notifications', 'Notifications', 'bell', 'bell-ringing', 'notifications'],
  ['search', 'Find', 'search', 'search-scan', 'search'],
  ['settings', 'Settings', 'settings', 'gears-turning', 'settings'],
  ['profile', 'My profile', 'circle-user-round', 'contact-card', 'person-circle'],
  ['scan-profile', 'Scan Profile', 'qr-code', 'app-tiles', 'qr-code'],
  ['saved', 'Saved', 'bookmark', 'star-sparkle', 'bookmark'],
  ['voice', 'Your Voice', 'message-square-heart', 'chat-lines', 'chatbox-ellipses'],
  ['help', 'Help and guides', 'life-buoy', 'headset-care', 'help-buoy'],
];
/** Tabs inside a section, and the pages of Settings. */
const TABS: Nav[] = [
  ['your-day', 'Your day', 'sun', 'calendar-flip', 'sunny'],
  ['call-records', 'Recordings & transcripts', 'clapperboard', 'voice-bars', 'recording'],
  ['content', 'My content', 'layout-grid', 'dashboard-live', 'albums'],
  ['recordings', 'Recordings', 'clapperboard', 'video-live', 'videocam'],
  ['settings-privacy', 'Status and privacy', 'eye-off', 'shield-check-live', 'eye-off'],
  [
    'settings-profile-privacy',
    'Profile privacy & visibility',
    'scan-eye',
    'shield-check-live',
    'eye',
  ],
  [
    'settings-safety',
    'My Safety & Privacy',
    'shield-check',
    'shield-check-live',
    'shield-checkmark',
  ],
  ['settings-security', 'Sign-in and security', 'key-round', 'key-turn', 'key'],
  ['settings-threats', 'Threat protection', 'shield-alert', 'shield-check-live', 'shield-half'],
  ['settings-appearance', 'Appearance and language', 'palette', 'palette-mix', 'color-palette'],
  ['settings-icons', 'Iconverse Studio', 'shapes', 'star-sparkle', 'shapes'],
  ['settings-notifications', 'Notifications and sounds', 'bell', 'bell-ringing', 'notifications'],
  ['settings-calls', 'Call settings', 'phone', 'phone-waves', 'call'],
  ['settings-translation', 'Translation', 'languages', 'globe-spin', 'language'],
  ['settings-shortcuts', 'Keyboard shortcuts', 'keyboard', 'app-tiles', 'keypad'],
  ['chat-management', 'Chat settings', 'sliders-horizontal', 'chat-lines', 'options'],
  ['storage', 'Storage', 'hard-drive', 'cloud-sync-live', 'server'],
  ['settings-apps', 'Connected apps', 'link-horizontal', 'plug-connect', 'link'],
  ['ai', 'AI Assistant', 'bot', 'robot-blink', 'sparkles'],
  ['admin', 'Workspace admin', 'shield-check', 'shield-check-live', 'shield-checkmark'],
  ['integrations', 'Integrations', 'plug', 'plug-connect', 'extension-puzzle'],
  ['apps-admin', 'My Applications (admin)', 'app-window', 'app-tiles', 'apps'],
  ['billing', 'Billing and plans', 'credit-card', 'wallet-pay', 'card'],
  ['branding', 'Branding', 'palette', 'palette-mix', 'color-palette'],
  ['business-access', 'Business access', 'briefcase-business', 'briefcase-rise', 'briefcase'],
  ['settings-recording', 'Call recording', 'mic', 'mic-live', 'mic'],
  ['compliance', 'Security and compliance', 'shield-ellipsis', 'lock-close', 'shield-half'],
];

const all: IconEntry[] = [];
const seen = new Set<string>();
function add(kind: IconKind, prefix: string, side: IconSide, rows: Nav[]) {
  for (const [key, label, glyph, art, ion] of rows)
    push({
      id: `${prefix}.${key}`,
      label,
      kind,
      side,
      glyph,
      art,
      ...(ion ? { ion } : {}),
      order: 0,
    });
}
function push(e: IconEntry) {
  if (seen.has(e.id)) throw new Error(`Duplicate icon id ${e.id}`);
  seen.add(e.id);
  all.push({ ...e, order: all.length });
}
add('side', 'side', 'both', SIDES);
for (const e of all) e.side = e.id.slice(5) as IconSide;
add('module', 'nav', 'work', WORK);
add('module', 'nav', 'connect', CONNECT);
add('module', 'nav', 'business', BUSINESS);
add('module', 'nav', 'both', SHARED);
add('submodule', 'nav', 'both', TABS);

const words = (glyph: string) => {
  const t = glyph.replace(/-/g, ' ');
  return t.charAt(0).toUpperCase() + t.slice(1);
};
const symbols = (kind: IconKind, rows: readonly (readonly [string, string, string?])[]) => {
  for (const [glyph, label, ion] of rows)
    push({
      id: `${kind}.${glyph}`,
      label,
      kind,
      side: 'both',
      glyph,
      ...(ion ? { ion } : {}),
      order: 0,
    });
};
symbols('action', ACTION_SYMBOLS);
symbols('status', STATUS_SYMBOLS);
symbols(
  'symbol',
  OTHER_SYMBOLS.map((g) => [g, words(g)] as const),
);

export const ICON_REGISTRY: readonly IconEntry[] = all;
const byId = new Map(all.map((e) => [e.id, e]));
export const iconEntry = (id: string): IconEntry | undefined => byId.get(id);
export const isMenuIcon = (e: IconEntry) =>
  e.kind === 'side' || e.kind === 'module' || e.kind === 'submodule';

const symbolOf = new Map<string, IconEntry>();
const symbolByIon = new Map<string, IconEntry>();
for (const e of all) {
  if (isMenuIcon(e)) continue;
  symbolOf.set(e.glyph, e);
  if (e.ion && !symbolByIon.has(e.ion)) symbolByIon.set(e.ion, e);
}
/** The small-symbol entry for a drawing, on the web and on the phone. */
export const symbolForGlyph = (glyph: string) => symbolOf.get(glyph);
export const symbolForIonicon = (name: string) =>
  symbolByIon.get(name.replace(/-(outline|sharp)$/, ''));

/** A module or tab id as the registry knows it (MySpace is one place in both accounts). */
export const navIconId = (moduleId: string) =>
  `nav.${moduleId === 'network-home' ? 'home' : moduleId === 'activity' ? 'notifications' : moduleId}`;

/**
 * The entry a tile stands for: a tile is drawn with a section and a drawing, and a screen's
 * header may use another section's drawing (Billing inside Workspace admin). When no menu entry
 * uses that drawing it is the section itself.
 */
export function menuIconFor(section: string, glyph?: string): IconEntry | undefined {
  const own = byId.get(navIconId(section));
  if (!glyph || own?.glyph === glyph) return own;
  const others = all.filter((e) => e.kind === 'submodule' && e.glyph === glyph);
  return others.length === 1 ? others[0] : own;
}
