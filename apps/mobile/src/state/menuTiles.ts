import { Ionicons } from '@expo/vector-icons';
import {
  MENU_ORDER_FEATURE,
  applyMenuOrder,
  featureUsable,
  iconEntry,
  navIconId,
  sectionState,
  type BusinessModuleKey,
  type IconEntry,
  GAMING_CENTER,
} from '@sampledge/contracts';
import type { SectionId } from '@sampledge/design-tokens';
import type { Href } from 'expo-router';
import { useMyEntitlements } from '../components/PlanBits';
import { useNetworkSection } from '../components/network/Connect';
import { useTheme } from '../theme/ThemeProvider';
import { useApp } from './AppProvider';
import { entryForTile } from './icons';
import type { MenuSide } from './menuSide';
import { useBusinessMe } from './useBusiness';
import { useInNetwork } from './useNetwork';

type IconName = keyof typeof Ionicons.glyphMap;
/** Tiles that are a menu section under another name (Sections & menus). */
const TILE_SECTION: Record<string, string> = {
  team: 'team-status',
  comm: 'communities',
  invite: 'people',
  groups: 'messages',
};

export interface MenuTile {
  locked?: boolean;
  key: string;
  title: string;
  icon: IconName;
  section: SectionId;
  href: Href;
  /** Which account opens it (one app: People in Network, work tools in your organization). */
  account?: 'work' | 'network';
}

/** Each hub tile in the look of the section it opens (design-tokens section-identity.ts). */
export const TILE_LOOK: Record<string, string> = {
  messages: 'messages',
  calls: 'calls',
  groups: 'messages',
  knowledge: 'knowledge',
  day: 'home',
  people: 'people',
  comm: 'communities',
  invite: 'people',
  contacts: 'contacts',
  approvals: 'approvals',
  analytics: 'analytics',
  projects: 'projects',
  feed: 'feed',
  celebrations: 'celebrations',
  insights: 'insights',
  saved: 'saved',
  help: 'help',
  voice: 'voice',
  live: 'live',
  apps: 'apps',
  vault: 'vault',
  'my-calendy': 'my-calendy',
  journey: 'journey',
  team: 'team-status',
  avatar: 'avatar',
  streaks: 'streaks',
  rankings: 'rankings',
  benefits: 'benefits',
  brain: 'brain',
  reading: 'reading',
  'my-notes': 'my-notes',
  learning: 'learning',
  languages: 'languages',
  'business-inbox': 'business-inbox',
  crm: 'crm',
  campaigns: 'campaigns',
  broadcasts: 'broadcasts',
  automation: 'automation',
  chatbot: 'chatbot',
  webchat: 'webchat',
  bookings: 'bookings',
  'support-desk': 'support-desk',
  'business-integrations': 'business-integrations',
  loyalty: 'loyalty',
  'business-reports': 'business-reports',
  orders: 'orders',
  catalog: 'catalog',
  'business-profile': 'business-profile',
};

const BUSINESS_TILES: (Omit<MenuTile, 'account'> & { module: BusinessModuleKey })[] = [
  {
    module: 'inbox',
    key: 'business-inbox',
    title: 'Inbox',
    icon: 'mail',
    section: 'messages',
    href: '/(tabs)/inbox' as Href,
  },
  {
    module: 'crm',
    key: 'crm',
    title: 'CRM & Leads',
    icon: 'people-circle',
    section: 'tasks',
    href: '/(tabs)/business' as Href,
  },
  {
    module: 'analytics',
    key: 'business-reports',
    title: 'Analytics & Reports',
    icon: 'bar-chart',
    section: 'tasks',
    href: '/business/reports' as Href,
  },
  {
    module: 'loyalty',
    key: 'loyalty',
    title: 'Loyalty & Feedback',
    icon: 'gift',
    section: 'tasks',
    href: '/business/loyalty' as Href,
  },
  {
    module: 'integrations',
    key: 'business-integrations',
    title: 'Integrations',
    icon: 'git-network',
    section: 'settings',
    href: '/business/integrations' as Href,
  },
  {
    module: 'support',
    key: 'support-desk',
    title: 'Tickets & Help',
    icon: 'help-buoy',
    section: 'inbox',
    href: '/business/support-desk' as Href,
  },
  {
    module: 'bookings',
    key: 'bookings',
    title: 'Bookings',
    icon: 'calendar-number',
    section: 'meetings',
    href: '/business/bookings' as Href,
  },
  {
    module: 'orders',
    key: 'orders',
    title: 'Orders',
    icon: 'cube',
    section: 'tasks',
    href: '/business/orders' as Href,
  },
  {
    module: 'catalog',
    key: 'catalog',
    title: 'Catalogue & Shop',
    icon: 'bag-handle',
    section: 'network',
    href: '/business/catalog' as Href,
  },
  {
    module: 'campaigns',
    key: 'campaigns',
    title: 'Campaigns',
    icon: 'flag',
    section: 'network',
    href: '/business/campaigns' as Href,
  },
  {
    module: 'broadcasts',
    key: 'broadcasts',
    title: 'Broadcasts',
    icon: 'megaphone',
    section: 'network',
    href: '/business/broadcasts' as Href,
  },
  {
    module: 'automation',
    key: 'automation',
    title: 'Automation',
    icon: 'git-branch',
    section: 'settings',
    href: '/business/automation' as Href,
  },
  {
    module: 'chatbot',
    key: 'chatbot',
    title: 'Chatbot',
    icon: 'hardware-chip',
    section: 'messages',
    href: '/business/chatbot' as Href,
  },
  {
    module: 'webchat',
    key: 'webchat',
    title: 'Website Chat',
    icon: 'globe',
    section: 'network',
    href: '/business/webchat' as Href,
  },
  {
    module: 'profile',
    key: 'business-profile',
    title: 'Business profile',
    icon: 'storefront',
    section: 'home',
    href: '/business/profile' as Href,
  },
];

/** The id a tile is saved under in your menu order: the web's section id where both have it. */
export const tileOrderId = (t: Pick<MenuTile, 'key'>) =>
  t.key === 'invite' || t.key === 'groups' ? t.key : (TILE_SECTION[t.key] ?? t.key);

/** The icon a tile stands for in Iconverse Studio: the same one as on the web. */
export const tileIconEntry = (t: MenuTile): IconEntry | null =>
  iconEntry(navIconId(t.key === 'day' ? 'your-day' : tileOrderId(t))) ??
  entryForTile(TILE_LOOK[t.key] ?? t.section, t.icon);

/**
 * The sections of one side of the menu on the phone (Me tab and Arrange menu): what this person
 * may open, with the console's names, order and hidden sections, then in their own order.
 */
export function useMenuTiles(side: MenuSide): { tiles: MenuTile[]; canArrange: boolean } {
  const { sessionState, sessions } = useApp();
  const network = useInNetwork();
  const { appearance } = useTheme();
  const business = useBusinessMe();
  const dual = sessionState !== 'demo' && !sessions.isPersonal && !!sessions.primary;
  // Called what the Console calls it, and gone when it is switched off (docs/network.md).
  const section = useNetworkSection();
  const people: MenuTile[] =
    network || dual
      ? [
          ...(section.enabled
            ? [
                {
                  key: 'people',
                  title: section.name,
                  icon: 'people' as const,
                  section: 'network' as const,
                  href: '/people' as Href,
                  account: 'network' as const,
                },
              ]
            : []),
          {
            key: 'comm',
            title: 'Communities',
            icon: 'people-circle',
            section: 'communities',
            href: '/network/communities',
            account: 'network',
          },
          {
            key: 'invite',
            title: 'Invite',
            icon: 'person-add',
            section: 'network',
            href: '/network/invite',
            account: 'network',
          },
        ]
      : [];
  const { e: mine } = useMyEntitlements();
  const workTool = (
    list: readonly (readonly [string, string, IconName, SectionId, Href])[],
  ): MenuTile[] =>
    !dual && network
      ? []
      : list.map(([key, title, icon, section, href]) => ({
          key,
          title,
          icon,
          section,
          href,
          account: 'work',
        }));
  const workTiles: MenuTile[] = [
    // One inbox and one call log for both accounts (docs/unified-app.md).
    {
      key: 'messages',
      title: 'Messages',
      icon: 'chatbubbles',
      section: 'messages',
      href: '/messages?filter=all' as Href,
    },
    { key: 'calls', title: 'Calls', icon: 'call', section: 'calls', href: '/calls' as Href },
    {
      key: 'groups',
      title: 'Groups',
      icon: 'people-circle',
      section: 'messages',
      href: '/messages?filter=groups' as Href,
    },
    {
      key: 'contacts',
      title: 'Contacts',
      icon: 'book',
      section: 'calls',
      href: '/contacts' as Href,
    },
    {
      key: 'team',
      title: 'Team status',
      icon: 'radio',
      section: 'home',
      href: '/team-status' as Href,
      account: 'work',
    },
    ...workTool([
      ['channels', 'Community Hub', 'grid', 'messages', '/channels'],
      ['meetings', 'Calendar', 'videocam', 'meetings', '/calendar'],
      ['tasks', 'Tasks', 'checkbox', 'tasks', '/tasks'],
      ['projects', 'Projects', 'folder-open', 'tasks', '/projects'],
    ] as const),
    ...(!dual && network
      ? []
      : [
          {
            key: 'approvals',
            title: 'Approvals',
            icon: 'shield-checkmark',
            section: 'tasks',
            href: '/approvals',
            account: 'work',
          } as MenuTile,
          // Work's own figures (docs/analytics.md): never on the Connect side.
          {
            key: 'analytics',
            title: 'Analytics',
            icon: 'stats-chart',
            section: 'home',
            href: '/work-analytics' as Href,
            account: 'work',
          } as MenuTile,
        ]),
    {
      key: 'apps',
      title: 'My Apps',
      icon: 'apps',
      section: 'settings',
      href: '/applications' as Href,
      account: 'work',
    } as MenuTile,
    // Each account has its own Vault (docs/vault.md).
    { key: 'vault', title: 'Vault', icon: 'lock-closed', section: 'files', href: '/vault' as Href },
    {
      key: 'knowledge',
      title: 'Knowledge Hub',
      icon: 'library',
      section: 'files',
      href: '/knowledge' as Href,
    },
    ...workTool([['recordings', 'Recordings', 'recording', 'calls', '/recordings']] as const),
  ];
  const socialTiles: MenuTile[] = [
    {
      key: 'my-calendy',
      title: 'My Calendar',
      icon: 'calendar-number',
      section: 'meetings',
      href: '/my-calendy' as Href,
      account: 'work',
    },
    {
      key: 'journey',
      title: 'My Journey',
      icon: 'leaf',
      section: 'home',
      href: '/journey' as Href,
    },
    { key: 'feed', title: 'Feed', icon: 'newspaper', section: 'home', href: '/posts' },
    {
      key: 'celebrations',
      title: 'Celebrations',
      icon: 'balloon',
      section: 'home',
      href: '/celebrations' as Href,
    },
    {
      key: 'publishing',
      title: 'Social Studio',
      icon: 'megaphone',
      section: 'network',
      href: '/publishing' as Href,
    },
    {
      key: 'avatar',
      title: '3D Avatar Studio',
      icon: 'happy',
      section: 'statuses',
      href: '/avatar' as Href,
    },
    {
      key: 'streaks',
      title: 'Streaks',
      icon: 'flame',
      section: 'statuses',
      href: '/streaks' as Href,
    },
    {
      key: 'rankings',
      title: 'Rankings',
      icon: 'trophy',
      section: 'statuses',
      href: '/rankings' as Href,
    },
    // Only once MADP switched it on (docs/rewards-benefits.md).
    ...(section.benefits
      ? [
          {
            key: 'benefits',
            title: 'Rewards & Benefits',
            icon: 'gift',
            section: 'statuses',
            href: '/benefits' as Href,
            account: 'network',
          } as MenuTile,
        ]
      : []),
    {
      // Your Games and Brain Arena, one entry as in the web's menu (docs/gaming-center.md).
      key: 'games',
      title: GAMING_CENTER,
      icon: 'game-controller',
      section: 'communities',
      href: '/games' as Href,
    },
    // My Library (docs/learning-hub.md → Two hubs).
    {
      key: 'reading',
      title: 'Knowledge Hub',
      icon: 'book',
      section: 'communities',
      href: '/learning?hub=knowledge' as Href,
    },
    {
      key: 'my-notes',
      title: 'My Notes',
      icon: 'bookmarks',
      section: 'communities',
      href: '/learning?hub=notes' as Href,
    },
    {
      key: 'learning',
      title: 'Discovery Hub',
      icon: 'earth',
      section: 'communities',
      href: '/learning' as Href,
    },
    {
      key: 'languages',
      title: 'Language Universe',
      icon: 'language',
      section: 'communities',
      href: '/learning?hub=languages' as Href,
    },
    {
      key: 'insights',
      title: 'Insights',
      icon: 'trending-up',
      section: 'home',
      href: '/insights',
      account: 'network',
    },
    ...people,
    // Your Voice (docs/your-voice.md).
    {
      key: 'voice',
      title: 'Your Voice',
      icon: 'chatbox-ellipses',
      section: 'network',
      href: '/voice' as Href,
    },
    { key: 'day', title: 'Your day', icon: 'sunny', section: 'home', href: '/your-day' },
  ];
  // Business (docs/business.md): the modules the workspace owner gave this person.
  const businessTiles: MenuTile[] = BUSINESS_TILES.filter((b) =>
    business.modules.includes(b.module),
  ).map(({ module: _module, ...tile }) => ({ ...tile, account: 'work' }));
  // Sections & menus (docs/feature-allocation.md): the console's names, order and hidden
  // sections; a section whose features SampConnect turned off disappears, locked ones show a lock.
  const sideTiles = (
    side === 'work' ? workTiles : side === 'business' ? businessTiles : socialTiles
  )
    .flatMap((t, i): (MenuTile & { rank: number })[] => {
      if (!mine) return [{ ...t, rank: 1000 + i }];
      const id = TILE_SECTION[t.key] ?? t.key;
      const setting = mine.sections[id];
      const state = sectionState(id, mine.features, setting);
      if (state === 'hidden') return [];
      return [
        {
          ...t,
          title: setting?.label || t.title,
          locked: state === 'locked',
          rank: setting?.order ?? 1000 + i,
        },
      ];
    })
    .sort((a, b) => a.rank - b.rank);
  // Then your own order (docs/navigation.md → "Your menu order"): it only sorts.
  const canArrange = featureUsable(mine, MENU_ORDER_FEATURE);
  return {
    tiles: canArrange
      ? applyMenuOrder(sideTiles, tileOrderId, appearance.menuOrder?.[side])
      : sideTiles,
    canArrange,
  };
}
