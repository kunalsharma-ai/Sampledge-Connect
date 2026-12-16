import type { TenantPermission } from '@sampledge/contracts';
import {
  Bell,
  BookUser,
  CakeSlice,
  Bookmark,
  Bot,
  CalendarClock,
  ChartNoAxesCombined,
  Clapperboard,
  CreditCard,
  CheckSquare,
  FolderKanban,
  FolderOpen,
  UsersRound,
  UserRoundPlus,
  Hash,
  House,
  Inbox,
  Palette,
  Phone,
  MessagesSquare,
  Plug,
  Search,
  Settings,
  HardDrive,
  ShieldCheck,
  Crown,
  TrendingUp,
  LifeBuoy,
  Newspaper,
  LayoutGrid,
  CircleUserRound,
  QrCode,
  SlidersHorizontal,
  Stamp,
  Radar,
  ShieldEllipsis,
  type LucideIcon,
} from 'lucide-react';

export type ModuleId =
  | 'home'
  | 'messages'
  | 'calls'
  | 'contacts'
  | 'team-status'
  | 'channels'
  | 'projects'
  | 'client-inbox'
  | 'meetings'
  | 'recordings'
  | 'files'
  | 'tasks'
  | 'approvals'
  | 'notifications'
  | 'saved'
  | 'chat-management'
  | 'storage'
  | 'search'
  | 'ai'
  | 'analytics'
  | 'integrations'
  | 'billing'
  | 'branding'
  | 'admin'
  | 'platform'
  | 'settings'
  | 'network'
  | 'network-home'
  | 'people'
  | 'communities'
  | 'games'
  | 'celebrations'
  | 'help'
  | 'profile'
  | 'scan-profile'
  | 'insights'
  | 'feed'
  | 'content'
  | 'compliance';

export interface ModuleDef {
  id: ModuleId;
  label: string;
  icon: LucideIcon;
  /** false = shown as Planned, not presented as functional. */
  built: boolean;
  phase?: string;
  /**
   * Workspace governance: the primary super admin sees it, and anyone they delegated one of
   * `needs` to (docs/workspace-admins.md). The API refuses everyone else too.
   */
  ownerOnly?: boolean;
  /** Admin powers that open an `ownerOnly` entry for an extra super admin (any of them). */
  needs?: TenantPermission[];
  /** Only platform admins (the super admin console). */
  platformOnly?: boolean;
  /** Only the owner and people given a compliance role (docs/compliance.md). */
  complianceOnly?: boolean;
  /** Drawn as a coloured, eye-catching entry (Calls, Contacts). */
  highlight?: boolean;
  /**
   * Not listed in the navigation: reached another way (your profile opens from your photo or
   * name in the side bar, like WhatsApp, Instagram, Facebook and X).
   */
  hidden?: boolean;
  /**
   * Shown as a tab inside another entry instead of its own menu item (My content inside Feed,
   * Recordings inside Files, Billing inside Workspace admin...). The menu highlights the parent.
   */
  parent?: ModuleId;
  /** The entry's own tab name when it has tabs (e.g. "Overview" for Workspace admin). */
  tabLabel?: string;
}

/**
 * Work space navigation (docs/navigation.md). Everyday places only; the rest is one tap away:
 * your profile, Scan Profile, status, Saved, Settings and Help sit in the account menu at the
 * bottom of the side bar; Notifications and Search are the header's bell and search bar;
 * related screens are tabs of one entry (`parent`). Admin areas are the workspace owner's.
 */
export const MODULES: ModuleDef[] = [
  { id: 'home', label: 'Home', icon: House, built: true },
  { id: 'messages', label: 'Messages', icon: MessagesSquare, built: true },
  { id: 'calls', label: 'Calls', icon: Phone, built: true, highlight: true },
  { id: 'contacts', label: 'Contacts', icon: BookUser, built: true, highlight: true },
  { id: 'team-status', label: 'Team status', icon: Radar, built: true },
  { id: 'feed', label: 'Feed', icon: Newspaper, built: true },
  { id: 'channels', label: 'Teams & Channels', icon: Hash, built: true },
  { id: 'meetings', label: 'Calendar & Meetings', icon: CalendarClock, built: true },
  { id: 'projects', label: 'Projects', icon: FolderKanban, built: true },
  { id: 'tasks', label: 'Tasks', icon: CheckSquare, built: true },
  { id: 'approvals', label: 'Approvals', icon: Stamp, built: true },
  // Client Inbox left the menu (Kunal 2026-12-16). Its data stays; old links go Home.
  { id: 'client-inbox', label: 'Client Inbox', icon: Inbox, built: true, hidden: true },
  { id: 'files', label: 'Files', icon: FolderOpen, built: true },
  { id: 'celebrations', label: 'Celebrations', icon: CakeSlice, built: true },
  { id: 'insights', label: 'Insights', tabLabel: 'Your insights', icon: TrendingUp, built: true },
  {
    id: 'ai',
    label: 'AI Assistant',
    icon: Bot,
    built: true,
    ownerOnly: true,
    needs: ['ai.use', 'ai.manage'],
  },
  {
    id: 'admin',
    label: 'Workspace admin',
    tabLabel: 'Overview',
    icon: ShieldCheck,
    built: true,
    ownerOnly: true,
    needs: [
      'members.invite',
      'members.manage',
      'admins.delegate',
      'storage.manage',
      'devices.revoke.any',
      'audit.read',
      'analytics.org',
      'tenant.manage',
      'themes.manage',
      'messages.manage',
      'integrations.manage',
      'connectors.manage',
    ],
  },
  {
    id: 'compliance',
    label: 'Security & Compliance',
    icon: ShieldEllipsis,
    built: true,
    complianceOnly: true,
  },
  // Tabs of the entries above.
  {
    id: 'content',
    label: 'My content',
    icon: LayoutGrid,
    built: true,
    hidden: true,
    parent: 'feed',
  },
  {
    id: 'recordings',
    label: 'Recordings',
    icon: Clapperboard,
    built: true,
    hidden: true,
    parent: 'files',
  },
  {
    id: 'analytics',
    label: 'Work analytics',
    icon: ChartNoAxesCombined,
    built: true,
    hidden: true,
    parent: 'insights',
  },
  {
    id: 'integrations',
    label: 'Integrations',
    icon: Plug,
    built: true,
    ownerOnly: true,
    needs: ['integrations.manage'],
    hidden: true,
    parent: 'admin',
  },
  {
    id: 'branding',
    label: 'Branding',
    icon: Palette,
    built: true,
    ownerOnly: true,
    needs: ['tenant.manage'],
    hidden: true,
    parent: 'admin',
  },
  {
    id: 'billing',
    label: 'Billing',
    icon: CreditCard,
    built: true,
    ownerOnly: true,
    needs: ['tenant.manage'],
    hidden: true,
    parent: 'admin',
  },
  // Reached from the account menu or the header, not listed.
  // The SampConnect console (Super admin) is its own app at its own address, never part of a
  // workspace menu (Kunal 2026-12-10); this id only keeps old links working until it moves.
  {
    id: 'platform',
    label: 'Super admin',
    icon: Crown,
    built: true,
    platformOnly: true,
    hidden: true,
  },
  { id: 'profile', label: 'My profile', icon: CircleUserRound, built: true, hidden: true },
  { id: 'scan-profile', label: 'Scan Profile', icon: QrCode, built: true, hidden: true },
  { id: 'notifications', label: 'Notifications', icon: Bell, built: true, hidden: true },
  { id: 'search', label: 'Search', icon: Search, built: true, hidden: true },
  { id: 'saved', label: 'Saved', icon: Bookmark, built: true, hidden: true },
  { id: 'help', label: 'Help', icon: LifeBuoy, built: true, hidden: true },
  { id: 'settings', label: 'Settings', icon: Settings, built: true, hidden: true },
  {
    id: 'storage',
    label: 'Manage storage',
    icon: HardDrive,
    built: true,
    hidden: true,
    parent: 'settings',
  },
  {
    id: 'chat-management',
    label: 'Chat management',
    icon: SlidersHorizontal,
    built: true,
    hidden: true,
    parent: 'settings',
  },
];

/**
 * Network space: the same everyday places plus People and Communities. No organization modules.
 * There is no separate "SampConnect Network" entry: the Work ⇄ Network switch does that.
 */
export const NETWORK_MODULES: ModuleDef[] = [
  { id: 'network-home', label: 'Home', icon: House, built: true },
  { id: 'messages', label: 'Messages', icon: MessagesSquare, built: true },
  { id: 'calls', label: 'Calls', icon: Phone, built: true, highlight: true },
  { id: 'contacts', label: 'Contacts', icon: BookUser, built: true, highlight: true },
  { id: 'team-status', label: 'Team status', icon: Radar, built: true },
  { id: 'feed', label: 'Feed', icon: Newspaper, built: true },
  { id: 'people', label: 'People', icon: UserRoundPlus, built: true },
  { id: 'communities', label: 'Communities', icon: UsersRound, built: true },
  { id: 'celebrations', label: 'Celebrations', icon: CakeSlice, built: true },
  { id: 'insights', label: 'Insights', icon: TrendingUp, built: true },
  {
    id: 'content',
    label: 'My content',
    icon: LayoutGrid,
    built: true,
    hidden: true,
    parent: 'feed',
  },
  { id: 'profile', label: 'My profile', icon: CircleUserRound, built: true, hidden: true },
  { id: 'scan-profile', label: 'Scan Profile', icon: QrCode, built: true, hidden: true },
  { id: 'notifications', label: 'Notifications', icon: Bell, built: true, hidden: true },
  { id: 'saved', label: 'Saved', icon: Bookmark, built: true, hidden: true },
  { id: 'help', label: 'Help', icon: LifeBuoy, built: true, hidden: true },
  { id: 'settings', label: 'Settings', icon: Settings, built: true, hidden: true },
  {
    id: 'storage',
    label: 'Manage storage',
    icon: HardDrive,
    built: true,
    hidden: true,
    parent: 'settings',
  },
  {
    id: 'chat-management',
    label: 'Chat management',
    icon: SlidersHorizontal,
    built: true,
    hidden: true,
    parent: 'settings',
  },
];

/** The menu entry a screen belongs to (a tab's parent, else itself). */
export function navEntryOf(id: ModuleId, list: ModuleDef[] = MODULES): ModuleId {
  return list.find((m) => m.id === id)?.parent ?? id;
}

/** The tabs shown on top of an entry: the entry itself plus every module that names it as parent. */
export function tabsOf(
  id: ModuleId,
  list: ModuleDef[],
  allowed: (m: ModuleDef) => boolean,
): ModuleDef[] {
  const entry = navEntryOf(id, list);
  const parent = list.find((m) => m.id === entry);
  if (!parent) return [];
  const kids = list.filter((m) => m.parent === entry && allowed(m));
  return kids.length ? [parent, ...kids] : [];
}

/**
 * One app, one menu (docs/unified-app.md). Your organization's entries plus People and
 * Communities, which open with your SampConnect Network identity. The same list shows whichever
 * account is on screen; `ACCOUNT_OF` says which account renders an entry.
 */
const NETWORK_ENTRIES: ModuleId[] = ['people', 'communities'];
export function unifiedMenu(org: ModuleDef[], networkAllowed: boolean): ModuleDef[] {
  const out: ModuleDef[] = [];
  for (const m of org) {
    if (m.id === 'client-inbox') continue;
    out.push(m);
    if (m.id === 'contacts' && networkAllowed)
      for (const id of NETWORK_ENTRIES) out.push(NETWORK_MODULES.find((n) => n.id === id)!);
  }
  return out;
}

/**
 * Which account renders a menu entry when both are loaded: People and Communities live in
 * SampConnect Network; Messages, Calls, Contacts and your own pages show in whichever account
 * is on screen (they merge both); everything else is your organization's.
 */
export function accountOf(id: ModuleId): 'work' | 'network' | 'current' {
  if (id === 'people' || id === 'communities' || id === 'network-home') return 'network';
  if (
    [
      'messages',
      'calls',
      'contacts',
      'notifications',
      'search',
      'saved',
      'help',
      'settings',
      'chat-management',
      'storage',
      'profile',
      'scan-profile',
    ].includes(id)
  )
    return 'current';
  return 'work';
}

// ── Work | Social (docs/navigation.md → "Work and Social") ──
// Two groupings of the one menu. Navigation only: one inbox, one notification centre and one
// People model keep running whichever side is open.

export type MenuSide = 'work' | 'social';

/** Work: communication and productivity, like Teams. Messages is where Work opens. */
export const WORK_ENTRIES: ModuleId[] = [
  'messages',
  'calls',
  'contacts',
  'channels',
  'meetings',
  'projects',
  'tasks',
  'approvals',
];
/** Workspace tools for the owner and delegated admins: listed after Work's eight. */
const WORK_ADMIN: ModuleId[] = ['ai', 'admin', 'compliance', 'platform'];
/** Social: engagement, recognition and community. Home is where Social opens. */
export const SOCIAL_ENTRIES: ModuleId[] = [
  'home',
  'network-home',
  'feed',
  'team-status',
  'celebrations',
  'insights',
  'communities',
  // The Games hub (its own thread) shows here once its menu entry exists.
  'games',
  'people',
  'files',
];

export const SIDE_HOME: Record<MenuSide, ModuleId> = { work: 'messages', social: 'home' };

/**
 * The menu for one side. Same module definitions, only grouped: Files is a Social entry, and in
 * Work it (with call Recordings) is a tab of Teams & Channels, like a channel's Files tab in
 * Teams, so company documents are one tap away without a second Files entry in the Work menu.
 */
export function menuForSide(list: ModuleDef[], side: MenuSide): ModuleDef[] {
  const order = side === 'work' ? [...WORK_ENTRIES, ...WORK_ADMIN] : SOCIAL_ENTRIES;
  const entries = order
    .map((id) => list.find((m) => m.id === id && !m.hidden))
    .filter((m): m is ModuleDef => !!m);
  const tabs = list.filter(
    (m) => m.hidden || (!order.includes(m.id) && m.parent) || (side === 'work' && m.id === 'files'),
  );
  const out = [...entries, ...tabs.filter((m) => !entries.includes(m))];
  if (side !== 'work' || !entries.some((m) => m.id === 'channels')) return out;
  return out.map((m) =>
    m.id === 'channels'
      ? { ...m, tabLabel: 'Channels' }
      : m.id === 'files' || m.id === 'recordings'
        ? { ...m, hidden: true, parent: 'channels' as ModuleId }
        : m,
  );
}

/** Where a screen lives: one side, or both (Files; your own pages, Settings, Search...). */
export function sideOf(id: ModuleId, list: ModuleDef[] = MODULES): MenuSide | 'both' {
  if (id === 'files' || id === 'recordings') return 'both';
  const entry = navEntryOf(id, list);
  if (WORK_ENTRIES.includes(entry) || WORK_ADMIN.includes(entry)) return 'work';
  if (SOCIAL_ENTRIES.includes(entry)) return 'social';
  return 'both';
}
