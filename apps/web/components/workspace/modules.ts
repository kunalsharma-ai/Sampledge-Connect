import {
  GAMING_CENTER,
  applyMenuOrder,
  sectionState,
  type MenuOrder,
  type BusinessModuleKey,
  type MyEntitlements,
  type TenantPermission,
  LIVE_NOW_LABEL,
  type NetworkPart,
} from '@sampledge/contracts';
import {
  Bell,
  ChartColumn,
  BookUser,
  CakeSlice,
  Bookmark,
  CalendarCheck,
  Bot,
  Globe,
  CalendarClock,
  CalendarHeart,
  ChartNoAxesCombined,
  Clapperboard,
  CreditCard,
  CheckSquare,
  FolderKanban,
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
  ShieldAlert,
  Shapes,
  HardDrive,
  ScanEye,
  ShieldCheck,
  Crown,
  TrendingUp,
  Trophy,
  LifeBuoy,
  Newspaper,
  LayoutGrid,
  CircleUserRound,
  QrCode,
  SlidersHorizontal,
  Sprout,
  Stamp,
  Radar,
  ShieldEllipsis,
  EyeOff,
  Keyboard,
  Languages,
  KeyRound,
  Link2,
  type LucideIcon,
  Gamepad2,
  Gift,
  Send,
  Flame,
  Handshake,
  Store,
  BriefcaseBusiness,
  Mic,
  Smile,
  Megaphone,
  Podcast,
  MessageSquareHeart,
  Target,
  Workflow,
  AppWindow,
  Brain,
  BookOpenText,
  NotebookPen,
  Earth,
  LibraryBig,
  Vault,
  PackageCheck,
  ShoppingBag,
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
  | 'vault'
  | 'tasks'
  | 'approvals'
  | 'knowledge'
  | 'my-calendy'
  | 'journey'
  | 'brain'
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
  | 'live-now'
  | 'community-posts'
  | 'jobs'
  | 'communities'
  | 'games'
  | 'streaks'
  | 'rankings'
  | 'benefits'
  // SampConnect in a panel only (components/connect/menu.ts).
  | 'avatar'
  | 'publishing'
  | 'celebrations'
  | 'help'
  | 'voice'
  | 'reading'
  | 'my-notes'
  | 'learning'
  | 'languages'
  | 'profile'
  | 'scan-profile'
  | 'insights'
  | 'feed'
  | 'content'
  | 'compliance'
  | 'settings-appearance'
  | 'settings-icons'
  | 'settings-notifications'
  | 'settings-calls'
  | 'settings-privacy'
  | 'settings-profile-privacy'
  | 'settings-security'
  | 'settings-safety'
  | 'settings-threats'
  | 'settings-apps'
  | 'settings-shortcuts'
  | 'settings-translation'
  | 'business-inbox'
  | 'crm'
  | 'broadcasts'
  | 'automation'
  | 'campaigns'
  | 'chatbot'
  | 'webchat'
  | 'catalog'
  | 'orders'
  | 'bookings'
  | 'support-desk'
  | 'business-integrations'
  | 'loyalty'
  | 'business-reports'
  | 'business-profile'
  | 'business-access'
  | 'call-records'
  | 'settings-recording'
  | 'apps'
  | 'apps-admin';

/** The groups of the one Settings area (docs/settings.md). */
export type SettingsGroup = 'account' | 'app' | 'workspace' | 'support';
export const SETTINGS_GROUPS: { id: SettingsGroup; label: string }[] = [
  { id: 'account', label: 'Your account' },
  { id: 'app', label: 'App and communication' },
  { id: 'workspace', label: 'Workspace' },
  { id: 'support', label: 'Help' },
];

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
  /** Only Console Admins (the SampConnect Console). */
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
  /** Entries next to each other with the same group stand under one heading (My Library). */
  group?: string;
  /**
   * Shown as a tab inside another entry instead of its own menu item (My content inside Feed,
   * Recordings inside Vault, Billing inside Workspace admin...). The menu highlights the parent.
   */
  parent?: ModuleId;
  /** Opened from inside this entry, which the menu then highlights (Brain Arena in the Gaming Center). */
  inside?: ModuleId;
  /** Locked by SampConnect's plan: listed with a lock (Sections & menus, docs/feature-allocation.md). */
  locked?: boolean;
  /** The console's position for this entry within its side (Sections & menus). */
  order?: number | null;
  /** The entry's own tab name when it has tabs (e.g. "Account" for Settings). */
  tabLabel?: string;
  /** A tab of Settings: which group of the Settings side list it sits in. */
  settingsGroup?: SettingsGroup;
  /** One line under the tab name in Settings. */
  hint?: string;
  /** A Business module (docs/business.md): shown only to people given it. */
  business?: BusinessModuleKey;
}

/**
 * One Settings area (Kunal 2026-12-16, docs/settings.md): everything that sets the app up rather
 * than being used every day sits here, in groups, instead of in the Work or Social menu. Each tab
 * is its own section id, so links (/app?s=billing), notifications, Back and refresh open the
 * right tab. Who sees a tab is unchanged: workspace tabs keep `ownerOnly` + `needs` (owner and
 * delegated super admins, docs/workspace-admins.md) and `complianceOnly`; the API refuses
 * everyone else too.
 */
const tab = (
  d: Omit<ModuleDef, 'built' | 'hidden' | 'parent'> & { group: SettingsGroup },
): ModuleDef => {
  const { group, ...rest } = d;
  return { ...rest, built: true, hidden: true, parent: 'settings', settingsGroup: group };
};
/** What the Network section is called until the Console names it. */
const NETWORK_LABEL = 'Network';
export const PERSONAL_SETTINGS: ModuleDef[] = [
  {
    id: 'settings',
    label: 'Settings',
    tabLabel: 'Account and profile',
    hint: 'Your details, plan and usage',
    icon: Settings,
    built: true,
    hidden: true,
    settingsGroup: 'account',
  },
  tab({
    id: 'settings-privacy',
    label: 'Status and privacy',
    hint: 'Status, working hours, time zone, quiet hours, who sees you online',
    icon: EyeOff,
    group: 'account',
  }),
  // Who sees each part of your profile in the Network (docs/network.md): only with a Network.
  tab({
    id: 'settings-profile-privacy',
    label: 'Profile privacy & visibility',
    hint: 'Who sees your photo, name, work, links and connections',
    icon: ScanEye,
    group: 'account',
  }),
  tab({
    id: 'settings-safety',
    label: 'My Safety & Privacy',
    hint: 'Blocked people, your reports, who can write to you',
    icon: ShieldCheck,
    group: 'account',
  }),
  tab({
    id: 'settings-security',
    label: 'Sign-in and security',
    hint: 'Password, 2-step, devices, sign-in history',
    icon: KeyRound,
    group: 'account',
  }),
  tab({
    id: 'settings-threats',
    label: 'Threat protection',
    hint: 'Viruses and dangerous links: what was stopped, decisions, rules',
    icon: ShieldAlert,
    group: 'account',
  }),
  tab({
    id: 'settings-appearance',
    label: 'Appearance and language',
    hint: 'Themes, chat looks, language',
    icon: Palette,
    group: 'app',
  }),
  tab({
    id: 'settings-icons',
    label: 'Iconverse Studio',
    hint: 'Icons, styles, colours and movement',
    icon: Shapes,
    group: 'app',
  }),
  tab({
    id: 'settings-notifications',
    label: 'Notifications and sounds',
    hint: 'Alerts, pop-ups, tones',
    icon: Bell,
    group: 'app',
  }),
  tab({
    id: 'settings-calls',
    label: 'Calls',
    hint: 'Ringtones and call test',
    icon: Phone,
    group: 'app',
  }),
  tab({
    id: 'settings-translation',
    label: 'Translation',
    hint: 'Translate messages, never translate',
    icon: Languages,
    group: 'app',
  }),
  tab({
    id: 'settings-shortcuts',
    label: 'Keyboard shortcuts',
    hint: 'Keys for the app and games',
    icon: Keyboard,
    group: 'app',
  }),
  tab({
    id: 'chat-management',
    label: 'Chats',
    hint: 'Archive, backups, chat tools',
    icon: SlidersHorizontal,
    group: 'app',
  }),
  tab({
    id: 'storage',
    label: 'Storage',
    hint: 'What uses your space',
    icon: HardDrive,
    group: 'app',
  }),
  tab({
    id: 'settings-apps',
    label: 'Connected apps',
    hint: 'Apps your admin gave you',
    icon: Link2,
    group: 'app',
  }),
  tab({
    id: 'help',
    label: 'Help and guides',
    hint: 'Feature guides, FAQs, support',
    icon: LifeBuoy,
    group: 'support',
  }),
];
export const WORKSPACE_SETTINGS: ModuleDef[] = [
  // AI Assistant moved into Settings too (Kunal 2026-12-16). Same access: the owner, or a super
  // admin given AI powers (ai.use is the owner's by default and can be granted).
  tab({
    id: 'ai',
    label: 'AI Assistant',
    hint: 'Ask, catch up, needs you',
    icon: Bot,
    group: 'workspace',
    ownerOnly: true,
    needs: ['ai.use', 'ai.manage'],
  }),
  tab({
    id: 'admin',
    label: 'Workspace admin',
    hint: 'Members, admins, devices, audit',
    icon: ShieldCheck,
    group: 'workspace',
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
      'features.share',
      'themes.manage',
      'messages.manage',
      'integrations.manage',
      'connectors.manage',
    ],
  }),
  tab({
    id: 'integrations',
    label: 'Integrations',
    hint: 'Email, calls, push, AI and connected apps',
    icon: Plug,
    group: 'workspace',
    ownerOnly: true,
    needs: ['integrations.manage'],
  }),
  // My Applications admin (docs/applications.md): register apps, single sign-on, access.
  tab({
    id: 'apps-admin',
    label: 'My Applications',
    hint: 'Apps, single sign-on, who can open them',
    icon: AppWindow,
    group: 'workspace',
    ownerOnly: true,
    needs: ['integrations.manage'],
  }),
  tab({
    id: 'billing',
    label: 'Billing and plans',
    hint: 'Plan, seats, payments',
    icon: CreditCard,
    group: 'workspace',
    ownerOnly: true,
    needs: ['tenant.manage'],
  }),
  tab({
    id: 'branding',
    label: 'Branding',
    hint: 'Name, logo, colours',
    icon: Palette,
    group: 'workspace',
    ownerOnly: true,
    needs: ['tenant.manage'],
  }),
  // Who gets the Business side (docs/business.md). Hidden unless SampConnect turned it on.
  tab({
    id: 'business-access',
    label: 'Business access',
    hint: 'Who gets Business and its modules',
    icon: BriefcaseBusiness,
    group: 'workspace',
    ownerOnly: true,
    needs: ['business.manage'],
  }),
  tab({
    id: 'settings-recording',
    label: 'Call recording',
    hint: 'Consent, transcripts, who can record',
    icon: Mic,
    group: 'workspace',
    ownerOnly: true,
    needs: ['recordings.manage', 'tenant.manage'],
  }),
  tab({
    id: 'compliance',
    label: 'Security and compliance',
    hint: 'Archive, legal holds, exports',
    icon: ShieldEllipsis,
    group: 'workspace',
    complianceOnly: true,
  }),
];

/**
 * Work space navigation (docs/navigation.md). Everyday places only; the rest is one tap away:
 * your profile, Scan Profile, status, Saved, Settings and Help sit in the account menu at the
 * bottom of the side bar; Notifications and Search are the header's bell and search bar;
 * related screens are tabs of one entry (`parent`). Admin areas are the workspace owner's.
 */
export const MODULES: ModuleDef[] = [
  { id: 'home', label: 'MySpace', icon: House, built: true },
  { id: 'messages', label: 'Messages', icon: MessagesSquare, built: true },
  { id: 'calls', label: 'Calls', tabLabel: 'Call log', icon: Phone, built: true, highlight: true },
  // Recordings, transcripts and notes of calls (docs/call-records.md): a tab of Calls.
  {
    id: 'call-records',
    label: 'Recordings & transcripts',
    icon: Clapperboard,
    built: true,
    hidden: true,
    parent: 'calls',
  },
  { id: 'contacts', label: 'Contacts', icon: BookUser, built: true, highlight: true },
  // My Calendar (docs/my-calendy.md): a person's own calendar, on the Connect side. With two
  // accounts it always opens in the work one (accountOf), so its events never seem to vanish.
  { id: 'my-calendy', label: 'My Calendar', icon: CalendarHeart, built: true },
  // My Journey (docs/my-journey.md): private habits, goals and growth, one for the person.
  { id: 'journey', label: 'My Journey', icon: Sprout, built: true },
  { id: 'team-status', label: 'Team status', icon: Radar, built: true },
  { id: 'feed', label: 'Feed', icon: Newspaper, built: true },
  // Social publishing to your own accounts (docs/social-publishing.md).
  {
    id: 'publishing',
    label: 'Social Studio',
    tabLabel: 'Publish everywhere',
    icon: Send,
    built: true,
  },
  { id: 'channels', label: 'Community Hub', icon: Hash, built: true },
  { id: 'meetings', label: 'Calendar & Meetings', icon: CalendarClock, built: true },
  { id: 'projects', label: 'Projects', icon: FolderKanban, built: true },
  { id: 'tasks', label: 'Tasks', icon: CheckSquare, built: true },
  { id: 'approvals', label: 'Approvals', icon: Stamp, built: true },
  // Knowledge Hub (docs/knowledge-hub.md): private notebooks, notes and documents.
  { id: 'knowledge', label: 'Knowledge Hub', icon: LibraryBig, built: true },
  // Vault (docs/vault.md): your documents and every file received in chats.
  { id: 'vault', label: 'Vault', tabLabel: 'Files', icon: Vault, built: true },
  // My Applications (docs/applications.md): one-click access to the workspace's other apps.
  { id: 'apps', label: 'My Applications', icon: AppWindow, built: true },
  // Brain & Skills Arena (docs/brain-arena.md): practice and intelligence games, on the Connect side.
  { id: 'brain', label: 'Brain Arena', tabLabel: 'Brain & Skills Arena', icon: Brain, built: true },
  // Business (docs/business.md): the third side, only for people the owner gave it to.
  {
    id: 'business-inbox',
    label: 'Business Inbox',
    icon: Inbox,
    built: true,
    business: 'inbox',
  },
  { id: 'crm', label: 'CRM & Leads', icon: Handshake, built: true, business: 'crm' },
  { id: 'broadcasts', label: 'Broadcasts', icon: Megaphone, built: true, business: 'broadcasts' },
  { id: 'automation', label: 'Automation', icon: Workflow, built: true, business: 'automation' },
  { id: 'campaigns', label: 'Campaigns', icon: Target, built: true, business: 'campaigns' },
  { id: 'chatbot', label: 'Chatbot', icon: Bot, built: true, business: 'chatbot' },
  { id: 'webchat', label: 'Website Chat', icon: Globe, built: true, business: 'webchat' },
  {
    id: 'catalog',
    label: 'Catalogue & Shop',
    icon: ShoppingBag,
    built: true,
    business: 'catalog',
  },
  { id: 'orders', label: 'Orders', icon: PackageCheck, built: true, business: 'orders' },
  {
    id: 'business-reports',
    label: 'Analytics & Reports',
    icon: ChartColumn,
    built: true,
    business: 'analytics',
  },
  { id: 'loyalty', label: 'Loyalty & Feedback', icon: Gift, built: true, business: 'loyalty' },
  {
    id: 'business-integrations',
    label: 'Integrations',
    icon: Plug,
    built: true,
    business: 'integrations',
  },
  { id: 'support-desk', label: 'Tickets & Help', icon: LifeBuoy, built: true, business: 'support' },
  { id: 'bookings', label: 'Bookings', icon: CalendarCheck, built: true, business: 'bookings' },
  {
    id: 'business-profile',
    label: 'Business profile',
    icon: Store,
    built: true,
    business: 'profile',
  },
  // Client Inbox left the menu (Kunal 2026-12-16). Its data stays; old links go Home.
  { id: 'client-inbox', label: 'Client Inbox', icon: Inbox, built: true, hidden: true },
  { id: 'celebrations', label: 'Celebrations', icon: CakeSlice, built: true },
  // Games hub (docs/games-hub.md): on the Social side of the menu.
  { id: 'games', label: 'Games', icon: Gamepad2, built: true },
  // Streaks, XP and rewards (docs/streaks.md): on the Social side.
  { id: 'streaks', label: 'Streaks & Rewards', icon: Flame, built: true },
  // Rankings of every section (docs/rankings.md): on the Social side.
  { id: 'rankings', label: 'Rankings', icon: Trophy, built: true },
  // Avatar Studio (docs/avatar-studio.md): on the Social side.
  { id: 'avatar', label: '3D Avatar Studio', icon: Smile, built: true },
  { id: 'insights', label: 'Insights', icon: TrendingUp, built: true },
  // My Library (docs/learning-hub.md).
  { id: 'reading', label: 'Knowledge Hub', icon: BookOpenText, built: true, group: 'My Library' },
  { id: 'my-notes', label: 'My Notes', icon: NotebookPen, built: true, group: 'My Library' },
  { id: 'learning', label: 'Discovery Hub', icon: Earth, built: true, group: 'My Library' },
  {
    id: 'languages',
    label: 'Language Universe',
    icon: Languages,
    built: true,
    group: 'My Library',
  },
  // Your Voice (docs/your-voice.md): feedback, questions, ideas and their answers.
  { id: 'voice', label: 'Your Voice', icon: MessageSquareHeart, built: true },
  // Work's own figures (docs/analytics.md): on the Work side only, never in Connect's Insights.
  {
    id: 'analytics',
    label: 'Work Analytics',
    icon: ChartNoAxesCombined,
    built: true,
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
    parent: 'vault',
  },
  // Reached from the account menu or the header, not listed.
  // The SampConnect console (Console Admin) is its own app at its own address, never part of a
  // workspace menu (Kunal 2026-12-10); this id only keeps old links working until it moves.
  {
    id: 'platform',
    label: 'Console Admin',
    icon: Crown,
    built: true,
    platformOnly: true,
    hidden: true,
  },
  { id: 'profile', label: 'My profile', icon: CircleUserRound, built: true, hidden: true },
  { id: 'scan-profile', label: 'Scan Profile', icon: QrCode, built: true, hidden: true },
  { id: 'notifications', label: 'Alert', icon: Bell, built: true, hidden: true },
  { id: 'search', label: 'Find', icon: Search, built: true, hidden: true },
  { id: 'saved', label: 'Saved', icon: Bookmark, built: true, hidden: true },
  ...PERSONAL_SETTINGS,
  ...WORKSPACE_SETTINGS,
];

/**
 * Network space: the same everyday places plus People and Communities. No organization modules.
 * There is no separate "SampConnect Network" entry: the Work ⇄ Network switch does that.
 */
export const NETWORK_MODULES: ModuleDef[] = [
  { id: 'network-home', label: 'MySpace', icon: House, built: true },
  { id: 'messages', label: 'Messages', icon: MessagesSquare, built: true },
  { id: 'calls', label: 'Calls', tabLabel: 'Call log', icon: Phone, built: true, highlight: true },
  // Recordings, transcripts and notes of calls (docs/call-records.md): a tab of Calls.
  {
    id: 'call-records',
    label: 'Recordings & transcripts',
    icon: Clapperboard,
    built: true,
    hidden: true,
    parent: 'calls',
  },
  { id: 'contacts', label: 'Contacts', icon: BookUser, built: true, highlight: true },
  // My Calendar (docs/my-calendy.md): a person's own calendar, on the Connect side. With two
  // accounts it always opens in the work one (accountOf), so its events never seem to vanish.
  { id: 'my-calendy', label: 'My Calendar', icon: CalendarHeart, built: true },
  // My Journey (docs/my-journey.md): private habits, goals and growth, one for the person.
  { id: 'journey', label: 'My Journey', icon: Sprout, built: true },
  { id: 'team-status', label: 'Team status', icon: Radar, built: true },
  { id: 'feed', label: 'Feed', icon: Newspaper, built: true },
  // Social publishing to your own accounts (docs/social-publishing.md).
  {
    id: 'publishing',
    label: 'Social Studio',
    tabLabel: 'Publish everywhere',
    icon: Send,
    built: true,
  },
  // Knowledge Hub works in personal accounts too (docs/knowledge-hub.md).
  { id: 'knowledge', label: 'Knowledge Hub', icon: LibraryBig, built: true },
  // Each account has its own Vault (docs/vault.md).
  { id: 'vault', label: 'Vault', icon: Vault, built: true },
  { id: 'people', label: NETWORK_LABEL, icon: UserRoundPlus, built: true },
  // Who is online at this moment (docs/live-now.md).
  { id: 'live-now', label: LIVE_NOW_LABEL, icon: Podcast, built: true },
  // News from MADP, which members read and answer (docs/community-posts.md).
  { id: 'community-posts', label: 'Community Posts', icon: Megaphone, built: true },
  // Post a job, find one, apply (docs/jobs.md).
  { id: 'jobs', label: 'Jobs', icon: BriefcaseBusiness, built: true },
  { id: 'communities', label: 'Communities', icon: UsersRound, built: true },
  { id: 'celebrations', label: 'Celebrations', icon: CakeSlice, built: true },
  { id: 'games', label: 'Games', icon: Gamepad2, built: true },
  { id: 'brain', label: 'Brain Arena', tabLabel: 'Brain & Skills Arena', icon: Brain, built: true },
  { id: 'streaks', label: 'Streaks & Rewards', icon: Flame, built: true },
  // Rankings of every section (docs/rankings.md): on the Social side.
  { id: 'rankings', label: 'Rankings', icon: Trophy, built: true },
  // What points can be used for (docs/rewards-benefits.md), run from MADP.
  { id: 'benefits', label: 'Rewards & Benefits', icon: Gift, built: true },
  // Avatar Studio (docs/avatar-studio.md): on the Social side.
  { id: 'avatar', label: '3D Avatar Studio', icon: Smile, built: true },
  { id: 'insights', label: 'Insights', icon: TrendingUp, built: true },
  { id: 'reading', label: 'Knowledge Hub', icon: BookOpenText, built: true, group: 'My Library' },
  { id: 'my-notes', label: 'My Notes', icon: NotebookPen, built: true, group: 'My Library' },
  { id: 'learning', label: 'Discovery Hub', icon: Earth, built: true, group: 'My Library' },
  {
    id: 'languages',
    label: 'Language Universe',
    icon: Languages,
    built: true,
    group: 'My Library',
  },
  { id: 'voice', label: 'Your Voice', icon: MessageSquareHeart, built: true },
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
  { id: 'notifications', label: 'Alert', icon: Bell, built: true, hidden: true },
  { id: 'saved', label: 'Saved', icon: Bookmark, built: true, hidden: true },
  ...PERSONAL_SETTINGS,
];

/** The menu entry a screen belongs to (a tab's parent, else itself). */
export function navEntryOf(id: ModuleId, list: ModuleDef[] = MODULES): ModuleId {
  const m = list.find((x) => x.id === id);
  return m?.parent ?? m?.inside ?? id;
}

/**
 * One entry for both halves of the Gaming Center (docs/gaming-center.md): Your Games opens from
 * the menu, Brain Arena from inside. Someone with one of them has that one under the same name. A
 * name the workspace gave Games itself stays.
 */
export function withGamingCenter(list: ModuleDef[]): ModuleDef[] {
  const both = ['games', 'brain'].every((id) => list.some((m) => m.id === id && !m.locked));
  return list.map((m) =>
    m.id === 'brain' && both
      ? { ...m, hidden: true, inside: 'games' as const, tabLabel: undefined }
      : (m.id === 'games' && m.label === 'Games') || (m.id === 'brain' && m.label === 'Brain Arena')
        ? { ...m, label: GAMING_CENTER, tabLabel: undefined }
        : m,
  );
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
const NETWORK_ENTRIES: ModuleId[] = [
  'people',
  'live-now',
  'community-posts',
  'jobs',
  'benefits',
  'communities',
];
/**
 * The Network section as the Console set it (docs/network.md → Console settings): its name, and
 * out of the menu when it is switched off. A name the workspace chose itself stays.
 */
export function withNetworkSection(
  list: ModuleDef[],
  section: {
    enabled: boolean;
    name: string;
    benefits?: boolean;
    parts?: Partial<Record<NetworkPart, boolean>>;
  },
): ModuleDef[] {
  return (
    list
      .filter(
        (m) =>
          !['people', 'live-now', 'community-posts', 'jobs', 'benefits'].includes(m.id) ||
          section.enabled,
      )
      // The Console switches it on and off by itself (docs/live-now.md).
      .filter((m) => m.id !== 'live-now' || section.parts?.liveNow !== false)
      // Switched on in MADP (docs/rewards-benefits.md); until then nobody sees it.
      .filter((m) => m.id !== 'benefits' || !!section.benefits)
      .map((m) =>
        m.id === 'people' && m.label === NETWORK_LABEL ? { ...m, label: section.name } : m,
      )
  );
}

export function unifiedMenu(org: ModuleDef[], networkAllowed: boolean): ModuleDef[] {
  const out: ModuleDef[] = [];
  for (const m of org) {
    if (m.id === 'client-inbox') continue;
    if (m.id === 'settings-profile-privacy' && !networkAllowed) continue;
    out.push(m);
    if (m.id === 'contacts' && networkAllowed)
      for (const id of NETWORK_ENTRIES) out.push(NETWORK_MODULES.find((n) => n.id === id)!);
  }
  return out;
}

/**
 * Which account renders a menu entry when both are loaded: People and Communities live in
 * SampConnect Network; Messages, Calls, Contacts and your own pages show in whichever account
 * is on screen (they merge both); everything else is your organization's. Recordings &
 * transcripts are kept by the organization (the API refuses network accounts), so that tab
 * always opens in the work account, and so does Search (the API searches organization data
 * only; the network account was refused with a 403).
 */
export function accountOf(id: ModuleId): 'work' | 'network' | 'current' {
  if (
    [
      'people',
      'live-now',
      'community-posts',
      'jobs',
      'benefits',
      'communities',
      'network-home',
      'settings-profile-privacy',
    ].includes(id)
  )
    return 'network';
  if (
    [
      'messages',
      'calls',
      'contacts',
      'notifications',
      'saved',
      'help',
      'settings',
      'settings-appearance',
      'settings-icons',
      'settings-notifications',
      'settings-calls',
      'settings-privacy',
      'settings-security',
      'settings-safety',
      'settings-threats',
      'settings-apps',
      'settings-shortcuts',
      'settings-translation',
      'chat-management',
      'storage',
      'profile',
      'scan-profile',
      'games',
      'brain',
      'reading',
      'my-notes',
      'learning',
      'languages',
      'streaks',
      'rankings',
      'journey',
      'avatar',
      'publishing',
      'knowledge',
      'vault',
    ].includes(id)
  )
    return 'current';
  return 'work';
}

// ── Work | Social (docs/navigation.md → "Work and Social") ──
// Two groupings of the one menu. Navigation only: one inbox, one notification centre and one
// People model keep running whichever side is open.

export type MenuSide = 'work' | 'social' | 'business';

/** Work: communication and productivity, like Teams. Messages is where Work opens. */
export const WORK_ENTRIES: ModuleId[] = [
  'messages',
  'calls',
  'contacts',
  // Who is reachable right now (docs/team-status.md; Kunal 2026-12-23: in Work, not Connect).
  'team-status',
  'channels',
  'meetings',
  'projects',
  'tasks',
  'approvals',
  // Work's one analytics section (docs/analytics.md; Kunal 2026-12-26).
  'analytics',
  'knowledge',
  'vault',
  'apps',
];
/** Workspace tools for the owner and delegated admins: listed after Work's entries. */
const WORK_ADMIN: ModuleId[] = ['platform'];
/** Social: engagement, recognition and community. Home is where Social opens. */
export const SOCIAL_ENTRIES: ModuleId[] = [
  'home',
  'network-home',
  'my-calendy',
  'journey',
  'feed',
  // Streaks, XP and rewards (docs/streaks.md).
  'streaks',
  // Rankings of every section (docs/rankings.md).
  'rankings',
  // Rewards & Benefits (docs/rewards-benefits.md).
  'benefits',
  // Avatar Studio (docs/avatar-studio.md).
  'avatar',
  // Social publishing (docs/social-publishing.md).
  'publishing',
  'celebrations',
  'insights',
  'communities',
  // The Games hub (docs/games-hub.md).
  'games',
  // Brain & Skills Arena (docs/brain-arena.md; Kunal 2026-12-18: on the Connect side).
  'brain',
  'people',
  'live-now',
  'community-posts',
  'jobs',
  // Your Voice (docs/your-voice.md).
  'voice',
  // My Library (docs/learning-hub.md → Two hubs): last, under its own heading.
  'reading',
  'my-notes',
  'learning',
  'languages',
];

/**
 * Business (docs/business.md): customer-facing work, only for people given a Business seat.
 * Business Inbox is where it opens. Later modules join this list once they are built.
 */
export const BUSINESS_ENTRIES: ModuleId[] = [
  'business-inbox',
  'crm',
  'bookings',
  'orders',
  'catalog',
  'campaigns',
  'broadcasts',
  'automation',
  'chatbot',
  'webchat',
  'business-reports',
  'loyalty',
  'business-integrations',
  'support-desk',
  'business-profile',
];
export const SIDE_HOME: Record<MenuSide, ModuleId> = {
  work: 'messages',
  social: 'home',
  business: 'business-inbox',
};

/**
 * The menu for one side. Same module definitions, only grouped.
 * `mine` is the person's own order (docs/navigation.md → "Your menu order"): it only sorts what
 * this list already lets them open.
 */
export function menuForSide(
  list: ModuleDef[],
  side: MenuSide,
  mine?: MenuOrder | null,
): ModuleDef[] {
  const order =
    side === 'work'
      ? [...WORK_ENTRIES, ...WORK_ADMIN]
      : side === 'business'
        ? BUSINESS_ENTRIES
        : SOCIAL_ENTRIES;
  let entries = order
    .map((id) => list.find((m) => m.id === id && !m.hidden))
    .filter((m): m is ModuleDef => !!m);
  // The console's order (Sections & menus) wins; unordered entries keep their place after it.
  if (entries.some((m) => m.order != null)) {
    const key = (m: ModuleDef, i: number) => m.order ?? 1000 + i;
    const ranked = entries.map((m, i) => [key(m, i), m] as const);
    ranked.sort((a, b) => a[0] - b[0]);
    entries = ranked.map(([, m]) => m);
  }
  entries = applyMenuOrder(entries, menuOrderId, mine?.[side]);
  const tabs = list.filter((m) => m.hidden || (!order.includes(m.id) && m.parent));
  return [...entries, ...tabs.filter((m) => !entries.includes(m))];
}

/** The id a section is saved under: MySpace is one place in both accounts. */
export const menuOrderId = (m: { id: ModuleId }): string =>
  m.id === 'network-home' ? 'home' : m.id;

/** The tabs of the one Settings area a person may open, in their groups (docs/settings.md). */
export function settingsTabs(
  list: ModuleDef[],
): { group: (typeof SETTINGS_GROUPS)[number]; tabs: ModuleDef[] }[] {
  return SETTINGS_GROUPS.map((group) => ({
    group,
    tabs: list.filter((m) => m.settingsGroup === group.id),
  })).filter((g) => g.tabs.length > 0);
}

/** Where a screen lives: one side, or both (your own pages, Settings, Search...). */
export function sideOf(id: ModuleId, list: ModuleDef[] = MODULES): MenuSide | 'both' {
  // Feedback is given from either side; opening it never flips the menu.
  if (id === 'voice') return 'both';
  const entry = navEntryOf(id, list);
  if (WORK_ENTRIES.includes(entry) || WORK_ADMIN.includes(entry)) return 'work';
  if (SOCIAL_ENTRIES.includes(entry)) return 'social';
  if (BUSINESS_ENTRIES.includes(entry)) return 'business';
  return 'both';
}

/**
 * Sections & menus (docs/feature-allocation.md): the console's names, order and hidden sections,
 * and each section follows the features it needs: hidden when SampConnect turned all of them
 * off for this person, listed with a lock when they are locked. The API refuses their actions
 * whatever the menu shows.
 */
export function applySections(
  list: ModuleDef[],
  mine: Pick<MyEntitlements, 'features' | 'sections'> | null,
): ModuleDef[] {
  if (!mine) return list;
  const out: ModuleDef[] = [];
  for (const m of list) {
    const setting = mine.sections[m.id];
    const state = sectionState(m.id, mine.features, setting);
    if (state === 'hidden') continue;
    out.push({
      ...m,
      label: setting?.label || m.label,
      order: setting?.order ?? null,
      locked: state === 'locked',
    });
  }
  return out;
}
