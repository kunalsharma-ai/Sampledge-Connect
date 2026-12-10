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
  Globe,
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
  ShieldCheck,
  Crown,
  TrendingUp,
  LifeBuoy,
  Newspaper,
  LayoutGrid,
  CircleUserRound,
  QrCode,
  SlidersHorizontal,
  Radar,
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
  | 'notifications'
  | 'saved'
  | 'chat-management'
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
  | 'celebrations'
  | 'help'
  | 'profile'
  | 'scan-profile'
  | 'insights'
  | 'feed'
  | 'content';

export interface ModuleDef {
  id: ModuleId;
  label: string;
  icon: LucideIcon;
  /** false = shown as Planned, not presented as functional. */
  built: boolean;
  phase?: string;
  adminOnly?: boolean;
  /** Only platform admins (the super admin console). */
  platformOnly?: boolean;
  /** Drawn as a coloured, eye-catching entry (Calls, Contacts). */
  highlight?: boolean;
  /**
   * Not listed in the navigation: reached another way (your profile opens from your photo or
   * name in the side bar, like WhatsApp, Instagram, Facebook and X).
   */
  hidden?: boolean;
}

/** The navigation modules from the product spec, honestly flagged. */
export const MODULES: ModuleDef[] = [
  { id: 'home', label: 'Home', icon: House, built: true },
  { id: 'messages', label: 'Messages', icon: MessagesSquare, built: true },
  { id: 'profile', label: 'My profile', icon: CircleUserRound, built: true, hidden: true },
  { id: 'scan-profile', label: 'Scan Profile', icon: QrCode, built: true, hidden: true },
  { id: 'calls', label: 'Calls', icon: Phone, built: true, highlight: true },
  { id: 'contacts', label: 'Contacts', icon: BookUser, built: true, highlight: true },
  { id: 'team-status', label: 'Team status', icon: Radar, built: true },
  { id: 'network', label: 'SampConnect Network', icon: Globe, built: true },
  { id: 'feed', label: 'Feed', icon: Newspaper, built: true },
  { id: 'content', label: 'My content', icon: LayoutGrid, built: true },
  { id: 'channels', label: 'Teams & Channels', icon: Hash, built: true },
  { id: 'projects', label: 'Projects', icon: FolderKanban, built: true },
  { id: 'client-inbox', label: 'Client Inbox', icon: Inbox, built: true },
  { id: 'meetings', label: 'Calendar & Meetings', icon: CalendarClock, built: true },
  { id: 'recordings', label: 'Recordings', icon: Clapperboard, built: true },
  { id: 'files', label: 'Files', icon: FolderOpen, built: true },
  { id: 'tasks', label: 'Tasks & Approvals', icon: CheckSquare, built: true },
  { id: 'notifications', label: 'Notifications', icon: Bell, built: true },
  { id: 'celebrations', label: 'Celebrations', icon: CakeSlice, built: true },
  { id: 'saved', label: 'Saved', icon: Bookmark, built: true },
  { id: 'chat-management', label: 'Chat management', icon: SlidersHorizontal, built: true },
  { id: 'search', label: 'Universal Search', icon: Search, built: true },
  { id: 'ai', label: 'AI Assistant', icon: Bot, built: true },
  { id: 'analytics', label: 'Analytics', icon: ChartNoAxesCombined, built: true },
  { id: 'insights', label: 'Analytics & Insights', icon: TrendingUp, built: true },
  { id: 'integrations', label: 'Integrations', icon: Plug, built: true, adminOnly: true },
  { id: 'branding', label: 'Branding', icon: Palette, built: true, adminOnly: true },
  { id: 'billing', label: 'Billing', icon: CreditCard, built: true, adminOnly: true },
  { id: 'admin', label: 'Administration', icon: ShieldCheck, built: true, adminOnly: true },
  { id: 'platform', label: 'Super admin', icon: Crown, built: true, platformOnly: true },
  { id: 'help', label: 'Help', icon: LifeBuoy, built: true },
  { id: 'settings', label: 'Settings', icon: Settings, built: true },
];

/** SampConnect Network space: no organization modules, only what crosses organizations. */
export const NETWORK_MODULES: ModuleDef[] = [
  { id: 'network-home', label: 'Home', icon: House, built: true },
  { id: 'messages', label: 'Messages', icon: MessagesSquare, built: true },
  { id: 'profile', label: 'My profile', icon: CircleUserRound, built: true, hidden: true },
  { id: 'scan-profile', label: 'Scan Profile', icon: QrCode, built: true, hidden: true },
  { id: 'calls', label: 'Calls', icon: Phone, built: true, highlight: true },
  { id: 'contacts', label: 'Contacts', icon: BookUser, built: true, highlight: true },
  { id: 'team-status', label: 'Team status', icon: Radar, built: true },
  { id: 'feed', label: 'Feed', icon: Newspaper, built: true },
  { id: 'content', label: 'My content', icon: LayoutGrid, built: true },
  { id: 'people', label: 'People', icon: UserRoundPlus, built: true },
  { id: 'communities', label: 'Communities', icon: UsersRound, built: true },
  { id: 'insights', label: 'Analytics & Insights', icon: TrendingUp, built: true },
  { id: 'notifications', label: 'Notifications', icon: Bell, built: true },
  { id: 'celebrations', label: 'Celebrations', icon: CakeSlice, built: true },
  { id: 'saved', label: 'Saved', icon: Bookmark, built: true },
  { id: 'chat-management', label: 'Chat management', icon: SlidersHorizontal, built: true },
  { id: 'help', label: 'Help', icon: LifeBuoy, built: true },
  { id: 'settings', label: 'Settings', icon: Settings, built: true },
];
