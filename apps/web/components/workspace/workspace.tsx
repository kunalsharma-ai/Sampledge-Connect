'use client';
import { KeepSections } from '../keep-sections';
import { useTranslationSync } from '@/lib/translation';
import { MatchProvider } from '../games/match/match-provider';
import { benefitFocusOf, type BenefitFocus } from '@/lib/benefits';
import { RankingsNavContext, type RankingsNav, type RankingsTarget } from '@/lib/rankings';
import { SectionErrorBoundary } from '@/components/error-boundary';
import { BusinessChatBar } from './business-chat';
import {
  GamesHubScreen,
  StreaksScreen,
  LearningSection,
  VoiceScreen,
  HubScreen,
  HubUrgentBar,
  PublishingScreen,
  AvatarStudio,
  CelebrationsScreen,
  CommunitiesScreen,
  ComplianceScreen,
  BillingScreen,
  BrandingScreen,
  IntegrationHubScreen,
  MyApplicationsScreen,
  AppsAdminScreen,
  AdminScreen,
  CalendarScreen,
  RecordingsScreen,
  CallRecordsScreen,
  CallRecordingSettings,
  ChatManagementScreen,
  ProjectsScreen,
  TasksScreen,
  CalendyScreen,
  JourneyScreen,
  KnowledgeScreen,
  AnalyticsScreen,
  InsightsScreen,
  FeedScreen,
  ContentScreen,
  CrmScreen,
  BusinessProfileScreen,
  BroadcastsScreen,
  AutomationScreen,
  ChatbotScreen,
  WebchatScreen,
  CatalogScreen,
  BookingsScreen,
  ReportsScreen,
  LoyaltyScreen,
  SupportDeskScreen,
  IntegrationsScreen,
  OrdersScreen,
  CampaignsScreen,
  TeamStatusScreen,
  VaultScreen,
  SearchScreen,
  MenuOrderDialog,
  BrainArenaScreen,
  BenefitsScreen,
  RankingsScreen,
  JobsScreen,
  LiveNowScreen,
  CommunityPostsScreen,
  ScanProfileScreen,
  MySpaceScreen,
  PeopleScreen,
  ClientInboxScreen,
  AiScreen,
  CallsScreen,
  ContactsScreen,
  SettingsPanel,
  StorageScreen,
  NotificationsScreen,
  HelpCenter,
  ConnectSettings,
  SavedScreen,
  ThreadPanel,
  ContextPanel,
  SupportChatView,
  BusinessAccessPanel,
  GamesDialog,
  StickerDialog,
  GreetingComposerDialog,
  CreatePollDialog,
  NewMeetingDialog,
  ForwardDialog,
  ChatExportDialog,
  CommandPalette,
  NewConversationDialog,
  SyncCenterDialog,
  CreateTaskDialog,
  RequestApprovalDialog,
  EditMessageDialog,
  EditConversationDialog,
  MessageInfoDialog,
  StreakMomentsHost,
  CallLayer,
  ShortcutHelpDialog,
  useWarmSections,
  Timeline,
  Composer,
  KhDraftSync,
  MeetingReminderToast,
  AppearanceStudioHost,
} from './lazy-sections';
import type { JourneyFocus } from '../journey/journey-screen';
import { ARRANGE_MENU_EVENT } from '@/lib/menu-order';
import * as React from 'react';
import { useT } from '@sampledge/i18n/react';
import { AnimatePresence } from 'motion/react';
import {
  ArrowLeft,
  Bot,
  CheckSquare,
  FolderKanban,
  Menu,
  MessageSquarePlus,
  Paintbrush,
  Search,
  Palette,
  PanelRightClose,
  PanelLeftClose,
  PanelLeftOpen,
  Maximize2,
  Minimize2,
  PanelRightOpen,
  RefreshCw,
  Plug,
  ShieldCheck,
  UserRound,
  BookOpen,
  Plus,
  QrCode,
  Bookmark,
  Settings,
  LifeBuoy,
  MessageSquareHeart,
  Keyboard,
  ListOrdered,
} from 'lucide-react';
import {
  Avatar,
  useAccountStatus,
  Badge,
  ConnectivityIndicator,
  StateView,
  Tooltip,
  TypingBubble,
  TypingIndicator,
  cn,
  useTheme,
  useToast,
  ZoneScope,
  useZoneProps,
} from '@sampledge/ui';
import { isNetworkSession, useAccountView, useAuth } from '@/lib/auth';
import {
  otherSpaceOf,
  publishAccount,
  queueOpen,
  takePendingOpen,
  peekPendingOpen,
  clearPendingOpen,
  hasPendingOpen,
  PENDING_OPEN_EVENT,
  useAccountEntry,
} from '@/lib/accounts';
import { channelToShow, defaultChatOf, homeHandover, preOpenOf } from '@/lib/chat-switch';
import { useTypingPeople } from '@/lib/typing';
import { lastSideOf, sideName, sideVars, useAppDock } from '@/lib/app-chats';
import { useViaApp } from '@/lib/company-apps';
import { useChatTheme } from '@/lib/chat-theme';
import {
  ChatDock,
  DockPrivacyNote,
  SharedAppMarks,
  SideBackdrop,
  SideBurst,
  SideEmptyState,
  SideStatus,
  SideTile,
  useDockSwitch,
} from './chat-dock';
import { isConnect } from '@/lib/connect-mode';
import {
  isPlanBlock,
  type BusinessModuleKey,
  managesBusiness,
  pickSideChat,
  type PartnerProduct,
  reportableOf,
} from '@sampledge/contracts';
import { forgetSocialStatuses, useChatSides } from '@/lib/social-side';
import {
  ChatModeToggle,
  SocialEmptyState,
  SocialOnlyChip,
  SocialPrivacyNote,
} from './chat-mode-toggle';
import { LINK_NOTE, claimPendingSocial, pendingClaim } from '@/lib/social';
import { claimSampledge, LINK_CHANGED } from '@/lib/sampledge';
import { NetworkProvider, useNet } from '@/lib/network';
import { setNetworkSection, useNetworkSection } from '@/lib/network-section';
import { useMyBlockedIds } from '@/lib/my-safety';
import { BlueTick } from '../profile/blue-tick';
import { MyProfileScreen, ProfileButton, ProfileViewerProvider } from '../profile/profile-viewer';
import { ChatPersonAvatar } from './chat-person-avatar';
import { ChatSearchBar } from './chat-search';
import type { MySpaceProps } from '../myspace/myspace-screen';
import { openStatus } from '../network/status';
import { ConfirmDialog } from '../games/confirm-dialog';
import { khAccount, setKhAccount } from '@/lib/knowledge-account';
import type { PeopleTab } from '../network/people';
import { cpFocusOf } from '@/lib/community-posts';
import { jobFocusOf, useOpenJobs, type JobFocus } from '@/lib/jobs';
import { ReportDialog } from '../network/report-dialog';
import { AccountStatusBar } from '../safety/account-status';
import { ProtectionNotices } from '../safety/protection-notice';
import { SafetyReportDialog, SafetySupportListener } from './safety-parts';
import { useDailyCheckin } from '@/lib/streaks';
import { useWelcomePlaying } from '@/lib/welcome';
import { threadSummaries, useBookmarks } from '@/lib/bookmarks';
import {
  UnsentNotesError,
  useConversations,
  useEngine,
  type DirectoryEntry,
  useEngineChange,
  useMessages,
  usePendingMessageActions,
  usePendingReactions,
  useReceipts,
  useUnreadCounts,
} from '@/lib/engine';
import { SystemNotices } from '@/components/system-notices';
import { IconCustomizer } from '@/components/iconverse/customize-icon';
import { overlayMessage, type LocalMessage } from '@sampledge/offline';
import { EditHistoryDialog } from './message-edit';
import {
  ChatMoreMenu,
  DeleteMessageDialog,
  DisappearingBadge,
  MessageLifecycleDialogs,
} from './message-lifecycle';
import { useDeleteMessages } from '@/lib/message-lifecycle';
import { useMessageEditing } from '@/lib/message-editing';
import {
  editBlockedReason,
  gameOf,
  loopOf,
  chatSideSound,
  type NotificationPrefs,
  sideSwitchSound,
  switchSound,
  stripFormatting,
  temporaryOf,
  type NetworkColleague,
} from '@sampledge/contracts';
import type { ComposerHandle } from './composer';
import { NO_FILES } from '@/lib/no-files';
import { ChatDropOverlay, useChatDrop, type DropPayload } from './chat-drop';
import { ChatTabPanel, ChatTabsBar, type ChatTab } from './chat-tabs';
import { useFileSharing } from '@/lib/file-sharing';
import { GroupIconView } from './groups/group-icon';
import { ResizeHandle, useStoredWidth } from './resize-handle';
import { GroupInfoHost, openGroupInfo } from './groups/group-info';
import { JoinGroupHost } from './groups/join-group';
import { ZoneShell } from './zone-shell';
import { ConversationList } from './conversation-list';
import { SideSwitcher } from './side-switcher';
import { playSideTransition } from '../../lib/side-transition';
import { playUiSound } from '../../lib/notification-sounds';
import { useNotificationPrefs } from '../../lib/notification-prefs';
import {
  type MenuSide,
  getMenuSide,
  initMenuSide,
  setMenuSide,
  useMenuSide,
} from '@/lib/menu-side';
import { missingSections, useLoadBusinessMe } from '@/lib/business';
import { MoreSectionsDialog } from '@/components/business/more-sections-dialog';
import { SettingsFrame, isPersonalPanel } from './settings-frame';
import { ShortcutHint } from '../shortcuts/keys';
import {
  ShortcutConfirm,
  ShortcutTips,
  ShortcutToast,
  ShortcutTour,
} from '../shortcuts/shortcut-tips';
import {
  closeTopLayer,
  canSaveHere,
  canSubmitHere,
  getShortcutPrefs,
  openShortcutHelp,
  saveHere,
  stepChat,
  submitHere,
  toggleFullscreen,
  useButtonShortcuts,
  useShortcut,
  useShortcutMap,
  useShortcutSync,
} from '@/lib/shortcuts';
import { CHAT_GUTTER, avatarOf, conversationTitle, nameOf, senderNameOf } from './helpers';
import {
  MODULES,
  NETWORK_MODULES,
  SIDE_HOME,
  accountOf,
  menuForSide,
  sideOf,
  unifiedMenu,
  withNetworkSection,
  navEntryOf,
  tabsOf,
  withGamingCenter,
  type ModuleDef,
  type ModuleId,
  applySections,
} from './modules';
import { SectionTabs } from './section-tabs';
import {
  SectionFrame,
  SectionIcon,
  SectionSpaceProvider,
  useSectionEnter,
  useSectionStyles,
} from '../section/section-identity';
import {
  isWorkspaceOwner,
  journeyTarget,
  type ShortcutActionId,
  type TenantPermission,
} from '@sampledge/contracts';
import {
  WorkspaceAccessProvider,
  canAny,
  managesPeople,
  useLoadWorkspaceAccess,
} from '@/lib/workspace-access';
import { TopBar } from './top-bar';
import { VoiceShortcut } from '../voice/voice-shortcut';
import type { VoiceFocus } from '../voice/voice-screen';
import { openVoiceShortcut } from '@/lib/voice';
import { usePlatformRole } from '../platform/api';
import { ConsoleMoved } from '../platform/console-moved';
import { UpgradePrompt, useMyEntitlements } from '../plans/usage';
import { useComplianceMe } from '@/lib/compliance';
import { NotifyLevelMenu } from './notify-level-menu';
import { StorageFullDialog } from './storage-screen';
import { OPEN_ACHIEVEMENT_EVENT, OPEN_CALENDAR_EVENT, OPEN_MODULE_EVENT } from '@/lib/api';
import { openAppearanceStudio } from '@/lib/appearance-studio';
import { useAppIconFavicon } from './appearance/icon-section';
import { useAppBadge, useDesktopShell } from './appearance/desktop-app';
import { useMoveDevicePicturesToAccount } from '@/lib/chat-background';
import { RemindDialog } from './chat-spaces';
import { chatActionsFor, useReminders } from '@/lib/chat-spaces';
import { useUnreadDivider } from '@/lib/unread';
import { CompanyAppBadges } from '@/components/company-app-badges';
import { partnerAppsChanged } from '@/lib/partner-apps';
import {
  embedCounts,
  embedded,
  useEmbedCircle,
  useEmbedConversation,
  useEmbedUnread,
} from '@/lib/embed';
import {
  COMMUNICATION_MODULES,
  isCommunicationOnly,
  isWorkplace,
  PERSONAL_MODULES,
} from '@/lib/workplace';
import { useAppLayout } from '@/lib/app-layout';
import { useAppLayoutSync } from '@/lib/app-layout-sync';
import { messageReadAction, personalReadCursor, unreadFromAfterRead } from '@sampledge/contracts';
import { useNotifications } from '@/lib/notifications';
import { ConnectMobileNav, ConnectNav } from '../connect/nav';
import { ConnectHome } from '../connect/home';
import { SupportRows, supportLookId, useSupportChats } from '../connect/support';
import { CONNECT_SETTINGS, connectModules } from '../connect/menu';
import { hearDashboard, isOpenLink, tellDashboard, useConnect } from '@/lib/connect';
import { NavRail } from './nav-rail';
import { ScheduledBar } from './polls';
import { useGifConfig, useGifPrefs } from '@/lib/gifs';
import {
  featureShown,
  featureUsable,
  MENU_ORDER_FEATURE,
  gifMessageFor,
  gifOf,
  inMainChat,
  threadReplyOf,
} from '@sampledge/contracts';
import { pollsApi, scheduledApi, useScheduled } from '@/lib/polls';
import { useMissedCalls } from '@/lib/call-log';
import { useCalls } from '@/lib/calls';
import { AiSummaryCard } from './ai-summary-card';
import {
  AiContext,
  AiTaskContext,
  suggestionKey,
  useAi,
  useAiDismissals,
  type AiTaskActions,
} from '@/lib/ai';
import { aiSuggestionId, resolveDueHint } from '@sampledge/contracts';
import type {
  NetworkLinkStatus,
  CallMedia,
  Conversation,
  Meeting,
  ForwardedSnapshot,
  MeetingSystemMetadata,
  Message,
  Notification,
} from '@sampledge/contracts';
import { forwardPreview } from './forward';
import { CardActionsProvider } from '../creative/send-card';
import { usePresenceLine } from '@/lib/presence';
import { CallButtons, LiveCallBanner } from './call-buttons';
import { NotificationCenter, targetFromQuery, type PushTarget } from './notification-center';
import { isNotificationLink, notificationTargetOf, targetUrl } from '@/lib/notification-links';
import { PushPrompt } from './push-prompt';
import { OPEN_TARGET_EVENT, openWorkItem } from '@/lib/work';
import type { PeopleListKind } from '../home/social-overview';
import { OnlineAlerts } from '../team-status/online-alerts';
import { InsightsBeacon } from '@/lib/insights';
import { ApiFailure, apiRequest } from '@/lib/api';
import { ConversationWorkProvider } from './work-cards';
import type { WorkSource } from './work-dialogs';
import { FeatureGuideHost, openFeatureGuide } from '../feature-help';
import { DownloadTray } from './download-tray';
import { dropQueryKeys, pinnedSection, readPlace, showPlace } from '@/lib/section-url';
import { useOnScreenEvent } from '@/lib/account-events';
import { holdAppUpdate } from '@/lib/app-update';
import { useHubFocus, type HubFocus } from '@/lib/community-hub';
import { FeaturesProvider } from '@/lib/features';
import { AppSwitchedOff } from './app-switched-off';
import { PreviewPrivate, shownInPreview } from './preview-private';
import { PinsMenu } from './pins-menu';

// v2: the Details panel starts hidden so the chat gets the room (Kunal, 16 Dec 2026).
const LS_PANEL = 'sampledge.panel.v2';
const LS_LIST_HIDDEN = 'sampledge.chatlist.hidden';
const LIST_W = { initial: 320, min: 240, max: 560 };
const PANEL_W = { initial: 320, min: 280, max: 520 };

const sumUnread = (m: Map<string, number>) => [...m.values()].reduce((a, b) => a + b, 0);

/** Business alerts name their part of Business: "reports:<id>" (notifyBusiness on the server). */
const BUSINESS_TARGETS: Record<string, ModuleId> = {
  reports: 'business-reports',
  feedback: 'loyalty',
  integrations: 'business-integrations',
  support: 'support-desk',
};

function useStoredBool(key: string, initial: boolean) {
  const [v, setV] = React.useState(initial);
  React.useEffect(() => {
    try {
      const s = localStorage.getItem(key);
      if (s !== null) setV(s === '1');
    } catch {
      /* storage unavailable */
    }
  }, [key]);
  const set = React.useCallback(
    (next: boolean) => {
      setV(next);
      try {
        localStorage.setItem(key, next ? '1' : '0');
      } catch {
        /* ignore */
      }
    },
    [key],
  );
  return [v, set] as const;
}

export function Workspace() {
  const { session } = useAuth();
  const view = useAccountView();
  if (isNetworkSession(session))
    return (
      <NetworkProvider>
        {/* One app: with both accounts loaded, both wear the same colours. */}
        <SectionSpaceProvider space={view.dual ? 'work' : 'network'}>
          <WorkspaceInner network />
        </SectionSpaceProvider>
      </NetworkProvider>
    );
  return (
    <SectionSpaceProvider space="work">
      <WorkspaceInner network={false} />
    </SectionSpaceProvider>
  );
}

/** Connection requests waiting in the network, for the badge (network space only). */
function NetworkRequestCount({ onCount }: { onCount: (n: number) => void }) {
  const { data } = useNet<{ incoming: unknown[] }>('/v1/network/requests', ['requests']);
  const n = data?.incoming.length ?? 0;
  React.useEffect(() => onCount(n), [n, onCount]);
  return null;
}

/** When Back/Forward last moved between places: the account it brings on screen adds no step. */
/** A section id from a link or Back: work sections and SampConnect Network ones (People,
 * Communities...) both count, so /app?s=people opens People instead of Home. */
const SECTION_IDS = new Set<string>([...[...MODULES, ...NETWORK_MODULES].map((m) => m.id)]);
const isSectionId = (id: string | null | undefined): id is ModuleId => !!id && SECTION_IDS.has(id);

let lastPopAt = 0;
/** "Search everything for …" picked in the account that can't search, for the one that can. */
let searchHandoff: string | null = null;

function WorkspaceInner({ network }: { network: boolean }) {
  const { session, primary, getAccessToken, enterNetwork, enterWork, linkNetwork, scope } =
    useAuth();
  const previewing = scope === 'preview';
  const { engine, db, state, directory, refreshDirectory, signOut } = useEngine();
  const { toast } = useToast();
  // Daily check-in streak: counted once a day while the app is open (docs/streaks.md).
  useDailyCheckin();
  const bookmarks = useBookmarks();
  const callsApi = useCalls();
  const callsRef = React.useRef(callsApi);
  callsRef.current = callsApi;
  const answerFromNotification = (callId: string) => {
    // Wait for the connection, then answer (the call may still be ringing).
    setTimeout(() => void callsRef.current.join(callId, { answer: true }), 800);
  };
  const me = session!.user.userId;
  // Admin areas (AI, Integrations, Billing, Branding, Administration, org rules) are the
  // workspace owner's only; the API refuses everyone else too (docs/navigation.md).
  const isOwner = !network && isWorkspaceOwner(session!.user.role);
  // Super Admins and admins see the admin areas they have powers for.
  const loadedAccess = useLoadWorkspaceAccess(!network);
  const access = loadedAccess ?? null;
  const canSee = React.useCallback(
    (m: { id?: ModuleId; ownerOnly?: boolean; needs?: TenantPermission[] }) =>
      !m.ownerOnly ||
      (!network &&
        (canAny(access, session!.user.role, m.needs) ||
          // Admins of chosen teams have the user directory, for those teams.
          (m.id === 'admin' && managesPeople(access, session!.user.role)))),
    [access, network, session],
  );
  const isAdmin = isOwner || (!!access?.superAdmin && !network);
  useAppIconFavicon();
  useMoveDevicePicturesToAccount();
  const conversations = useConversations();
  const unread = useUnreadCounts(me);
  // The section and conversation come from the address bar, so a refresh stays where you were.
  const [startPlace] = React.useState(() => readPlace());
  // Work | Social (docs/navigation.md): a link or refresh on a section opens its side; otherwise
  // the side this person chose last on this device. One value for both mounted accounts.
  const sidePerson = primary?.user.userId ?? session!.user.userId;
  React.useState(() => {
    const s = startPlace.section as ModuleId | null;
    const fromLink = s ? sideOf(s) : null;
    initMenuSide(
      sidePerson,
      fromLink && fromLink !== 'both' ? fromLink : startPlace.chat ? 'work' : null,
    );
    return null;
  });
  const side = useMenuSide();
  // SampConnect inside MADP's panels (docs/panel-network.md): its own 16 sections and menu.
  const connect = useConnect();
  useWarmSections();
  const [module, setModule] = React.useState<ModuleId>(() => {
    const s = startPlace.section;
    // A section of the other account opens there (see the start effect below), not here.
    const theirs = s && isSectionId(s) ? accountOf(s as ModuleId) : null;
    if (s && theirs && (theirs === 'current' || theirs === (network ? 'network' : 'work')))
      return s as ModuleId;
    if (startPlace.chat && !s) return 'messages';
    if (connect) return 'network-home';
    if (isCommunicationOnly()) return 'messages';
    // Work opens on Messages, Social on Home.
    if (getMenuSide() === 'work') return 'messages';
    if (getMenuSide() === 'business') return 'business-inbox';
    return network ? 'network-home' : 'home';
  });
  const sectionBodyRef = React.useRef<HTMLDivElement>(null);
  useSectionEnter(sectionBodyRef, module);
  // Settings and the storage-full prompt open Manage storage (docs/storage-quotas.md).
  useOnScreenEvent<ModuleId>(OPEN_MODULE_EVENT, setModule);
  const [requestCount, setRequestCount] = React.useState(0);
  const missedCalls = useMissedCalls();
  const callsCtx = useCalls();
  const callLive = !!callsCtx.inCall;
  const { prefs: notifyPrefs } = useNotificationPrefs();
  // A new web build never reloads the app in the middle of a call (lib/app-update.ts).
  const updateHoldKey = React.useId();
  React.useEffect(() => {
    holdAppUpdate(updateHoldKey, callLive);
    return () => holdAppUpdate(updateHoldKey, false);
  }, [updateHoldKey, callLive]);
  // A call in this account (answered from its pop-up, or started here) brings it on screen.
  React.useEffect(() => {
    if (!callLive || visibleRef.current) return;
    if (network) void enterNetwork().catch(() => undefined);
    else enterWork();
  }, [callLive, network, enterNetwork, enterWork]);
  const [openPostId, setOpenPostId] = React.useState<string | null>(null);
  const platformRole = usePlatformRole(!network);
  const complianceMe = useComplianceMe(!network);
  // Business (docs/business.md): only people the owner gave a seat see its entries.
  const business = useLoadBusinessMe(!network);
  // CRM contact to open after "Open in CRM" in the Business Inbox.
  const [inboxFocus, setInboxFocus] = React.useState<string | null>(null);
  const [crmFocus, setCrmFocus] = React.useState<string | null>(null);
  const [orderFocus, setOrderFocus] = React.useState<string | null>(null);
  const [bookingFocus, setBookingFocus] = React.useState<string | null>(null);
  const [businessFocus, setBusinessFocus] = React.useState<{ section: ModuleId; id: string }>();
  const clearBusinessFocus = React.useCallback(() => setBusinessFocus(undefined), []);
  const businessFocusOf = (id: ModuleId) =>
    businessFocus?.section === id ? businessFocus.id : null;
  const clearOrderFocus = React.useCallback(() => setOrderFocus(null), []);
  const clearBookingFocus = React.useCallback(() => setBookingFocus(null), []);
  // Business → Campaigns opens a broadcast or workflow in its own screen.
  const [broadcastFocus, setBroadcastFocus] = React.useState<string | null>(null);
  const [workflowFocus, setWorkflowFocus] = React.useState<string | null>(null);
  const clearBroadcastFocus = React.useCallback(() => setBroadcastFocus(null), []);
  const clearWorkflowFocus = React.useCallback(() => setWorkflowFocus(null), []);
  // Sections & menus: the console's names/order/hidden + each section follows its features.
  const myEntitlements = useMyEntitlements({ skipUsage: true });
  // SampCrew's workplace view leaves the personal sections out (the server refuses their routes too).
  // So does a full app opened from an app the Console hid the Connect side for (docs/app-layout.md).
  useAppLayoutSync(!network);
  const noConnect = useAppLayout()?.connect === false;
  const workplace = isWorkplace() || noConnect;
  // SampForce's communication-only view: chat, groups, calls, contacts, meetings and their settings.
  const communicationOnly = isCommunicationOnly();
  // Admin switch: with threads off, existing threads stay readable but take no new replies.
  const threadsOn = featureUsable(myEntitlements, 'messaging.threads');
  const orgModules = React.useMemo(
    () =>
      withGamingCenter(
        applySections(
          MODULES.filter(
            (m) =>
              (!m.platformOnly || !!platformRole) &&
              canSee(m) &&
              !(workplace && (PERSONAL_MODULES.has(m.id) || sideOf(m.id) === 'social')) &&
              (!communicationOnly || COMMUNICATION_MODULES.has(m.id)) &&
              (!m.complianceOnly || !!complianceMe) &&
              (!m.business || business.modules.includes(m.business)) &&
              (m.id !== 'business-access' || business.enabled),
          ),
          myEntitlements,
        ),
      ),
    [platformRole, canSee, complianceMe, business, myEntitlements, workplace, communicationOnly],
  );
  const connectSections = connect?.sections;
  const section = useNetworkSection();
  const networkModules = React.useMemo(
    () =>
      withGamingCenter(
        withNetworkSection(
          connectSections
            ? connectModules(connectSections)
            : applySections(NETWORK_MODULES, myEntitlements),
          section,
        ),
      ),
    [myEntitlements, connectSections, section],
  );
  const navModules = network ? networkModules : orgModules;
  // ── One app, both accounts (docs/unified-app.md) ──
  const view = useAccountView();
  const here = network ? 'network' : 'work';
  const there = otherSpaceOf(here);
  const otherAccount = useAccountEntry(view.dual ? there : null);
  const workAccount = useAccountEntry(view.dual ? 'work' : null);
  const selfEntry = useAccountEntry(view.dual ? here : null);
  const visibleRef = React.useRef(view.visible);
  visibleRef.current = view.visible;
  // Can this organization's people use SampConnect Network (People, external chats)?
  const [networkAllowed, setNetworkAllowed] = React.useState<boolean>(view.dual);
  React.useEffect(() => {
    if (network || view.dual) return setNetworkAllowed(network || view.dual);
    // SampCrew's workplace view: the personal Network stays out (lib/workplace.ts).
    if (isWorkplace()) return setNetworkAllowed(false);
    let gone = false;
    void getAccessToken()
      .then((token) => apiRequest<NetworkLinkStatus>('GET', '/v1/network/link', { token }))
      .then((r) => {
        if (gone) return;
        setNetworkAllowed(r.allowed || r.linked);
        setNetworkSection(r.section);
        // Already in SampConnect Network: load it next to work (one inbox, one bell).
        if (r.linked) void linkNetwork().catch(() => undefined);
      })
      .catch(() => undefined);
    return () => {
      gone = true;
    };
  }, [network, view.dual, getAccessToken, linkNetwork]);
  /** The menu: the same in both accounts. The network account shows the work account's menu. */
  const plainMenu = React.useMemo<ModuleDef[]>(() => {
    if (network && !view.dual) return networkModules;
    if (!network) return withNetworkSection(unifiedMenu(orgModules, networkAllowed), section);
    const ids = workAccount?.menu;
    if (!ids)
      return withNetworkSection(
        unifiedMenu(
          MODULES.filter((m) => !m.ownerOnly && !m.platformOnly && !m.complianceOnly),
          true,
        ),
        section,
      );
    return withNetworkSection(
      applySections(
        ids
          .map((id) => MODULES.find((m) => m.id === id) ?? NETWORK_MODULES.find((m) => m.id === id))
          .filter((m): m is ModuleDef => !!m),
        myEntitlements,
      ),
      section,
    );
  }, [
    section,
    network,
    view.dual,
    orgModules,
    networkModules,
    networkAllowed,
    workAccount?.menu,
    myEntitlements,
  ]);
  const menuModules = React.useMemo(() => withGamingCenter(plainMenu), [plainMenu]);
  // A link or event can still ask for an owner-only screen: send everyone else Home.
  const replaceNextPlace = React.useRef(false);
  const mountedAt = React.useRef(Date.now());
  // After a refresh, wait for the answers about console and compliance access first.
  React.useEffect(() => {
    // Old Client Inbox links open the Business Inbox (or Home, if this person has no Business).
    if (module === 'client-inbox' && !network) {
      replaceNextPlace.current = true;
      return setModule('business-inbox');
    }
    if (navModules.some((m) => m.id === module)) return;
    // A link to Rewards & Benefits, before it is known whether it is open.
    if (module === 'benefits' && network && section.benefits === undefined) return;
    const def = MODULES.find((m) => m.id === module);
    if (!network && def?.platformOnly && platformRole === undefined) return;
    if (!network && def?.complianceOnly && complianceMe === undefined) return;
    if (!network && def?.ownerOnly && loadedAccess === undefined) return;
    if (!network && (def?.business || def?.id === 'business-access') && !business.loaded) return;
    replaceNextPlace.current = true;
    if (connectSections) {
      const first = connectModules(connectSections).find((m) => !m.hidden)?.id ?? 'profile';
      return void (first !== module && setModule(first));
    }
    // The communication-only view has no MySpace: anything else falls back to Messages.
    setModule(network ? 'network-home' : isCommunicationOnly() ? 'messages' : 'home');
  }, [
    module,
    navModules,
    network,
    section,
    platformRole,
    complianceMe,
    business.loaded,
    loadedAccess,
  ]);
  // The menu of the open side; tabs and the highlighted entry follow it (Files is a tab of
  // Community Hub in Work, its own entry in Social).
  // Your own order of the sections (docs/navigation.md → "Your menu order").
  const canArrangeMenu = featureUsable(myEntitlements, MENU_ORDER_FEATURE);
  const { appearance: look } = useTheme();
  const menuOrder = canArrangeMenu ? look.menuOrder : null;
  const sideNav = React.useMemo(
    () => menuForSide(navModules, side, menuOrder),
    [navModules, side, menuOrder],
  );
  const sideMenu = React.useMemo(
    () => menuForSide(menuModules, side, menuOrder),
    [menuModules, side, menuOrder],
  );
  const [arranging, setArranging] = React.useState(false);
  // Business sections that exist but aren't in this menu, with why (docs/business.md).
  const missing = React.useMemo(
    () => missingSections(business, (key) => orgModules.some((m) => m.business === key)),
    [business, orgModules],
  );
  const [missingOpen, setMissingOpen] = React.useState(false);
  const moreSections =
    side === 'business' && missing.count
      ? { count: missing.count, onOpen: () => setMissingOpen(true) }
      : undefined;
  useOnScreenEvent<null>(ARRANGE_MENU_EVENT, () => setArranging(true));
  const allowedTab = React.useCallback(
    (m: ModuleDef) => navModules.some((x) => x.id === m.id),
    [navModules],
  );
  const sectionTabs = connect ? [] : tabsOf(module, sideNav, allowedTab);
  // The one Settings area (docs/settings.md) draws its own grouped tab list.
  // In a panel, Settings has its own pages and menu (connect/settings.tsx).
  const inSettings = !connect && navEntryOf(module, sideNav) === 'settings';
  const [activeId, setActiveId] = React.useState<string | null>(startPlace.chat);
  // The side menu always starts minimized (icons only) when the app opens; the » button
  // expands it for as long as the app stays open (Kunal, 18 Dec 2026). Not saved.
  const [railExpanded, setRailExpanded] = React.useState(false);
  const [panelOpen, setPanelOpen] = useStoredBool(LS_PANEL, false);
  // More room for the chat: resize or hide the chat list, resize the details panel, or go full
  // screen (menu, list and details hidden). Remembered on this device.
  const [listHidden, setListHidden] = useStoredBool(LS_LIST_HIDDEN, false);
  const [listW, setListW] = useStoredWidth(
    'sampledge.chatlist.w',
    LIST_W.initial,
    LIST_W.min,
    LIST_W.max,
  );
  const [panelW, setPanelW] = useStoredWidth(
    'sampledge.panel.w',
    PANEL_W.initial,
    PANEL_W.min,
    PANEL_W.max,
  );
  const [chatFocus, setChatFocus] = React.useState(false);
  const [dialog, setDialog] = React.useState<null | 'new' | 'sync'>(null);
  const [palette, setPalette] = React.useState(false);
  const [searchSeed, setSearchSeed] = React.useState<{ q: string; nonce: number } | null>(null);
  // Search runs in the work account (the API searches organization data only): a query typed
  // in the network account's palette arrives here.
  React.useEffect(() => {
    if (module !== 'search' || searchHandoff === null) return;
    setSearchSeed({ q: searchHandoff, nonce: Date.now() });
    searchHandoff = null;
  }, [module]);
  const [scheduleIn, setScheduleIn] = React.useState<string | null>(null);
  // Community Hub (docs/community-hub.md): the hub, or the chat behind a channel.
  const hubShown = featureShown(myEntitlements, 'community.hub') && !network;
  const [hubFocus, setHubFocus] = useHubFocus();
  const [hubChat, setHubChat] = React.useState(() => {
    const p = readPlace();
    return p.section === 'channels' && !!p.chat;
  });
  const onHub = module === 'channels' && hubShown && !hubChat;
  const [voiceFocus, setVoiceFocus] = React.useState<VoiceFocus>({ view: 'home' });
  const [noteFocus, setNoteFocus] = React.useState<string | null>(null);
  const clearNoteFocus = React.useCallback(() => setNoteFocus(null), []);
  /** A project or an app opened from a notification. */
  const [workFocus, setWorkFocus] = React.useState<string | null>(null);
  const clearWorkFocus = React.useCallback(() => setWorkFocus(null), []);
  const [unsentNotes, setUnsentNotes] = React.useState(0);
  const [focusMeeting, setFocusMeeting] = React.useState<{
    meetingId: string;
    startsAt: string;
  } | null>(null);
  const [workDialog, setWorkDialog] = React.useState<{
    kind: 'task' | 'approval';
    source: WorkSource | null;
  } | null>(null);
  const [aiTaskKey, setAiTaskKey] = React.useState<string | null>(null);
  const [aiTasksCreated, setAiTasksCreated] = React.useState<Set<string>>(() => new Set());
  const { isDismissed: isAiDismissed, setDismissed: setAiDismissed } = useAiDismissals();
  const aiTasks = React.useMemo<AiTaskActions>(
    () => ({
      isDismissed: (item, conversationId) =>
        isAiDismissed(aiSuggestionId(conversationId, item.messageId, item.text)),
      setDismissed: (item, conversationId, dismissed) =>
        setAiDismissed(aiSuggestionId(conversationId, item.messageId, item.text), dismissed),
      isCreated: (item, conversationId) => aiTasksCreated.has(suggestionKey(item, conversationId)),
      createTask: (item, conversationId) => {
        const conversation = conversations?.find((c) => c.conversationId === conversationId);
        if (!conversation) return;
        // Only people who can be assigned there: members, or anyone in a public channel.
        const assignable =
          item.assigneeId &&
          (conversation.kind === 'channel_public' ||
            conversation.memberIds.includes(item.assigneeId));
        setAiTaskKey(suggestionKey(item, conversationId));
        setWorkDialog({
          kind: 'task',
          source: {
            conversation,
            messageId: item.messageId,
            text: item.text,
            prefill: {
              assigneeIds: assignable ? [item.assigneeId!] : undefined,
              dueDate: resolveDueHint(item.due),
              description: 'Suggested by the AI assistant from this conversation.',
            },
          },
        });
      },
    }),
    [conversations, aiTasksCreated, isAiDismissed, setAiDismissed],
  );
  const openConversation = React.useCallback((id: string) => {
    setSupportPanel(null);
    setModule('messages');
    setActiveId(id);
  }, []);

  // The chat with the panel's team (docs/panel-network.md → Support chat), and the tour.
  const support = useSupportChats(!!connect);
  /** Their look is the member's own, like the look of any chat. */
  const supportLooks = support.chats.map((c) => ({ id: supportLookId(c.panel), title: c.name }));
  const supportMember = {
    name: nameOf(me, directory).split(' ')[0]!,
    onCreateAvatar: () => setModule('avatar'),
  };
  const [supportPanel, setSupportPanel] = React.useState<string | null>(null);
  const supportChat =
    module === 'messages' || module === 'network-home'
      ? support.chats.find((c) => c.panel === supportPanel)
      : undefined;
  const active = supportChat
    ? null
    : (conversations?.find((c) => c.conversationId === activeId) ?? null);
  // Somebody you connected with a moment ago: their name and picture, once per person.
  const stranger =
    network && active?.kind === 'dm' && directory.size
      ? (active.memberIds.find((id) => id !== me && !directory.has(id)) ?? null)
      : null;
  React.useEffect(() => {
    if (stranger) void refreshDirectory().catch(() => undefined);
  }, [stranger, refreshDirectory]);
  // The Work and Social side of the open chat (docs/messaging.md → Work and Social mode).
  // SampConnect in a panel has one kind of chat, so nothing is said about Work and Social sides.
  const foundSides = useChatSides(active, here, me, view.dual);
  const sides = connect ? null : foundSides;
  const t = useT();
  // The app switch of a direct chat: a separate chat in each Samp app you both have an account in (docs/app-chats.md).
  const dock = useAppDock(active, sides, here, me, conversations, unread);
  // Opened inside a Samp app (SampForce's panel), every chat is that app's: it takes the app's colours, the same as its
  // side of the switch in the full SampConnect (docs/app-chats.md), so the two look like one chat.
  const insideApp = useViaApp();
  const dockSwitch = useDockSwitch(
    dock,
    sides,
    async (peer, app) => {
      const body = { kind: 'dm', memberIds: [peer], app };
      if (network) {
        if (!workAccount)
          throw new Error(t('Your work account isn’t open. Try again in a moment.'));
        const c = await workAccount.call<Conversation>('POST', '/v1/conversations', body);
        await workAccount.db.conversations.put(c);
        return c;
      }
      const c = await apiRequest<Conversation>('POST', '/v1/conversations', {
        token: await getAccessToken(),
        body,
      });
      await db.conversations.put(c);
      return c;
    },
    (target) =>
      target.space === here ? openConversation(String(target.conversationId)) : openTarget(target),
    (to) => playSwitch((main, also) => switchSound(chatSideSound(to), main, also)),
  );
  const chatThemes = useChatTheme();
  const personName = active ? conversationTitle(active, me, directory) : '';
  const focusOn =
    chatFocus &&
    !!active &&
    (module === 'messages' || module === 'channels') &&
    !onHub &&
    view.visible;
  // One section pinned by SampForce's page (its Meetings section shows Calendar & Meetings): no menu or top bar, and
  // a way back to it after Join or Open chat moved elsewhere (docs/sampforce-partner.md → One section inside SampForce).
  const [pinned] = React.useState(() => pinnedSection() as ModuleId | null);
  const chromeOff = focusOn || !!pinned;
  React.useEffect(() => {
    if (!focusOn) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !document.querySelector('[role="dialog"]')) setChatFocus(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [focusOn]);
  const rawMessages = useMessages(activeId);
  const pendingMessageActions = usePendingMessageActions(activeId);
  // This device's queued edits, deletes and pins show right away, also offline.
  const messages = React.useMemo(() => {
    if (!rawMessages || pendingMessageActions.length === 0) return rawMessages;
    const byMessage = new Map<string, typeof pendingMessageActions>();
    for (const a of pendingMessageActions)
      if (a.messageId) byMessage.set(a.messageId, [...(byMessage.get(a.messageId) ?? []), a]);
    return rawMessages
      .map((m) =>
        m.messageId && byMessage.has(m.messageId)
          ? overlayMessage(m, byMessage.get(m.messageId)!, me)
          : m,
      )
      .filter((m) => !m.hiddenForMe); // deleted for me, still on its way
  }, [rawMessages, pendingMessageActions, me]);
  const [editing, setEditing] = React.useState<LocalMessage | null>(null);
  const [historyOf, setHistoryOf] = React.useState<string | null>(null);
  const [infoOf, setInfoOf] = React.useState<LocalMessage | null>(null);
  const [editingConversation, setEditingConversation] = React.useState<Conversation | null>(null);
  const editRules = useMessageEditing();
  const [deleting, setDeleting] = React.useState<LocalMessage[] | null>(null);
  const [forwarding, setForwarding] = React.useState<LocalMessage | null>(null);
  /** A file or link that got through but looks dangerous (docs/security.md). */
  const reportThreat = async (m: LocalMessage) => {
    try {
      const token = await getAccessToken();
      for (const body of reportableOf({ text: m.content.text, attachments: m.attachments }))
        await apiRequest('POST', '/v1/security/reports', {
          token,
          body: { ...body, ...(m.messageId ? { messageId: m.messageId } : {}) },
        });
      toast({
        title: 'Reported. Thank you.',
        description: 'A security admin will check it. Don’t open it until then.',
        tone: 'success',
      });
    } catch (e) {
      toast({
        title: 'Couldn’t send the report',
        description: (e as Error).message,
        tone: 'danger',
      });
    }
  };
  const [reporting, setReporting] = React.useState<LocalMessage | null>(null);
  // Reminders (docs/chat-spaces.md).
  const [remindOf, setRemindOf] = React.useState<LocalMessage | null>(null);
  const reminders = useReminders();
  const receiptsLive = useReceipts(activeId);
  const receipts = receiptsLive ?? [];
  const pendingReactions = usePendingReactions(activeId);
  const [replyTo, setReplyTo] = React.useState<LocalMessage | null>(null);
  const [pollOpen, setPollOpen] = React.useState(false);
  const [gamesOpen, setGamesOpen] = React.useState(false);
  const [greetingOpen, setGreetingOpen] = React.useState(false);
  /** Which picker side is open: Stickers or Avatar reactions (the same picker). */
  const [stickerOpen, setStickerOpen] = React.useState<false | 'library' | 'avatar'>(false);
  const gifConfig = useGifConfig();
  const { change: changeGifs } = useGifPrefs();
  // Scheduled messages are an organization feature; not in SampConnect Network.
  const scheduled = useScheduled(network ? null : activeId);
  const [threadRootId, setThreadRootId] = React.useState<string | null>(null);
  const [highlightId, setHighlightId] = React.useState<string | null>(null);
  React.useEffect(() => {
    setReplyTo(null);
    setThreadRootId(null);
  }, [activeId]);
  React.useEffect(() => {
    if (!highlightId) return;
    const t = setTimeout(() => setHighlightId(null), 2200);
    return () => clearTimeout(t);
  }, [highlightId]);
  /**
   * Scroll to and highlight a message once its chat shows it (a notification, a pin, a saved
   * item). Opening from a notification may need the chat to load or sync first, which takes
   * longer than any fixed delay on a cold start, so this waits for the message to be on screen
   * (up to 20 s) instead of firing once and missing it (docs/notifications.md).
   */
  const [focusId, setFocusId] = React.useState<{ id: string; at: number } | null>(null);
  const focusMessage = React.useCallback(
    (messageId: string | null | undefined) =>
      messageId && setFocusId({ id: messageId, at: Date.now() }),
    [],
  );
  React.useEffect(() => {
    if (!focusId) return;
    const sel = `[data-message-id="${CSS.escape(focusId.id)}"]`;
    const find = () => {
      if (!document.querySelector(sel)) return false;
      setHighlightId(focusId.id);
      setFocusId(null);
      return true;
    };
    if (find()) return;
    const timer = setInterval(() => {
      if (!find() && Date.now() - focusId.at > 20_000) setFocusId(null);
    }, 200);
    return () => clearInterval(timer);
  }, [focusId]);
  const replyCounts = React.useMemo(() => threadSummaries(messages ?? []), [messages]);
  // Teams-style threads: replies made in a thread stay there unless sent "also to chat".
  const chatMessages = React.useMemo(() => messages?.filter(inMainChat), [messages]);
  // Read / unread for you only (docs/read-unread.md): the "N unread messages" line, and
  // Mark as unread / Mark as read on a message. Nothing here moves your read receipt back.
  const myChatActions = React.useMemo(() => chatActionsFor({ db, engine }), [db, engine]);
  const unreadLine = useUnreadDivider({
    conversationId: activeId,
    messages,
    receipts: receiptsLive,
    unreadFrom: active?.myUnreadFrom,
    me,
  });
  const myReadUpTo = receipts.find((r) => r.userId === me)?.readUpTo ?? 0;
  const readActionsOf = (m: LocalMessage) => {
    if (!active || !m.messageId) return {};
    const cursor = personalReadCursor(myReadUpTo, active.myUnreadFrom);
    const action = messageReadAction(m, me, cursor);
    const id = active.conversationId;
    if (action === 'unread')
      return {
        onMarkUnread: () => {
          unreadLine.setCursor(m.serverSequence! - 1);
          void myChatActions.view(id, { unreadFrom: m.serverSequence! });
          toast({
            title: 'Marked as unread',
            description: 'Only you see this. The sender still sees it as read.',
            tone: 'success',
          });
        },
      };
    if (action === 'read')
      return {
        onMarkRead: () => {
          const next = unreadFromAfterRead(messages ?? [], me, m.serverSequence!);
          unreadLine.setCursor(next ? next - 1 : m.serverSequence!);
          void myChatActions.view(id, next ? { unreadFrom: next } : { unreadFrom: null });
        },
      };
    return {};
  };
  const threadRoot = threadRootId
    ? (messages?.find((m) => m.messageId === threadRootId) ?? null)
    : null;
  // Pins, edits and deletes go through the device's action queue: they work offline,
  // survive a reload, and reach every device when the server confirms them.
  const pin = (m: LocalMessage, on: boolean) => {
    void engine.queueAction({
      key: `pin|${m.messageId}`,
      method: on ? 'PUT' : 'DELETE',
      path: `/v1/messages/${m.messageId}/pin`,
      label: on ? 'Pin message' : 'Unpin message',
      conversationId: m.conversationId,
      messageId: m.messageId!,
      intent: { kind: 'pin', pinned: on },
    });
    toast({ title: on ? 'Pinned for everyone' : 'Unpinned', tone: 'success' });
  };
  const editMessage = (m: LocalMessage, text: string) =>
    void engine.queueAction({
      key: `edit|${m.messageId}`,
      method: 'PATCH',
      path: `/v1/messages/${m.messageId}`,
      body: { content: { text, mentions: m.content.mentions ?? [] } },
      label: 'Edit message',
      conversationId: m.conversationId,
      messageId: m.messageId!,
      intent: { kind: 'edit', text },
    });
  const deleteMessages = useDeleteMessages();
  // A queued change the server refused: say so, and point at the Sync Center.
  useEngineChange(['action'], (e) => {
    if (e.type === 'action' && !e.ok && e.error)
      toast({
        title: 'A change wasn’t saved',
        // A panel has no plans and no Sync Center to point at.
        description: !isConnect()
          ? `${e.error.message} Open the Sync Center to retry or discard it.`
          : isPlanBlock(e.error.details)
            ? 'This isn’t available here.'
            : e.error.message,
        tone: 'danger',
      });
  });
  const bookmark = async (m: LocalMessage, on: boolean) => {
    try {
      await bookmarks.toggle(m as unknown as Message, on);
      toast({ title: on ? 'Saved for later' : 'Removed from saved', tone: 'success' });
    } catch (e) {
      toast({
        title: 'Couldn’t update saved items',
        description: (e as Error).message,
        tone: 'danger',
      });
    }
  };
  const ai = useAi();
  const [prefill, setPrefill] = React.useState<{ text: string; nonce: number } | null>(null);
  React.useEffect(() => setPrefill(null), [activeId]);
  // Chats inside game rooms count on the game's own chat button, not on Messages.
  const gameRoomChats = React.useMemo(
    () => new Set((conversations ?? []).filter((c) => c.gameRoomId).map((c) => c.conversationId)),
    [conversations],
  );
  // A chat you marked unread with nothing new counts as one, like WhatsApp (docs/read-unread.md).
  const markedOnly = (conversations ?? []).filter(
    (c) =>
      c.myMarkedUnreadAt && !unread.get(c.conversationId) && !gameRoomChats.has(c.conversationId),
  ).length;
  const unreadTotal =
    [...unread].reduce((a, [id, n]) => (gameRoomChats.has(id) ? a : a + n), 0) + markedOnly;
  // The unread count on the desktop app's taskbar or dock icon.
  useAppBadge(unreadTotal);
  // …and on SampForce's SampConnect icon when shown inside SampForce: only chats with SampForce people (lib/embed.ts).
  const circleIds = useEmbedCircle();
  // The Console added or restyled a Samp app (docs/app-chats.md → Adding an app).
  useEngineChange(['sampApps'], () => {
    if (!network) partnerAppsChanged();
  });
  const embedUnread = React.useMemo(() => {
    if (!embedded()) return unreadTotal;
    if (!circleIds || !me) return 0;
    return (conversations ?? []).reduce((a, c) => {
      if (gameRoomChats.has(c.conversationId) || !embedCounts(c.memberIds, me)) return a;
      const n = unread.get(c.conversationId) ?? 0;
      return a + (n || (c.myMarkedUnreadAt ? 1 : 0));
    }, 0);
  }, [circleIds, me, conversations, unread, unreadTotal, gameRoomChats]);
  useEmbedUnread(embedUnread);
  useEmbedConversation(activeId);
  const notifications = useNotifications();
  const unreadNotifIn = React.useMemo(
    () =>
      new Set((notifications.items ?? []).filter((n) => !n.readAt).map((n) => n.conversationId)),
    [notifications.items],
  );
  const { markRead: markNotificationsRead } = notifications;

  // Network: people from your own organization (their chats count as internal and fold into
  // their work chat). Kept here and republished with the rest, so re-registering the account
  // (a new session, a reconnect) never drops it until the next 10-minute reload: that left a
  // colleague's Network chat showing as a second, External chat with the same person.
  const [colleagueMap, setColleagueMap] = React.useState<Map<string, string> | null>(null);
  // Those you are connected with: Social mode is open with them (docs/messaging.md).
  const [connectedIds, setConnectedIds] = React.useState<Set<string> | null>(null);
  const callHere = React.useCallback(
    async <T,>(method: string, path: string, body?: unknown) =>
      apiRequest<T>(method, path, { token: await getAccessToken(), body }),
    [getAccessToken],
  );
  // Share this account with the other one (one inbox, one bell, one menu; lib/accounts.ts).
  React.useEffect(() => {
    if (!view.dual) return;
    publishAccount(here, {
      db,
      engine,
      me,
      call: callHere,
      ...(colleagueMap ? { colleagues: colleagueMap } : {}),
      ...(connectedIds ? { connected: connectedIds } : {}),
    });
    return () => publishAccount(here, null);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- colleagues republish below
  }, [view.dual, here, db, engine, me, callHere]);
  React.useEffect(() => {
    if (view.dual && colleagueMap)
      publishAccount(here, {
        db,
        colleagues: colleagueMap,
        ...(connectedIds ? { connected: connectedIds } : {}),
      });
  }, [view.dual, here, db, colleagueMap, connectedIds]);
  React.useEffect(() => {
    if (view.dual) publishAccount(here, { db, notificationPrefs: notifyPrefs, inCall: callLive });
  }, [view.dual, here, db, notifyPrefs, callLive]);
  React.useEffect(() => {
    if (!view.dual) return;
    publishAccount(here, {
      db,
      engine,
      me,
      directory,
      conversations: conversations ?? [],
      unread,
      notifications: notifications.items ?? [],
      notificationUnread: notifications.unreadCount,
      missedCalls: missedCalls.count,
      menu: network ? null : menuModules.map((m) => m.id),
    });
  }, [
    view.dual,
    here,
    db,
    engine,
    me,
    directory,
    conversations,
    unread,
    notifications.items,
    notifications.unreadCount,
    missedCalls.count,
    network,
    menuModules,
  ]);
  // Network: people from your own organization (their chats count as internal).
  React.useEffect(() => {
    if (!network || !view.dual) return;
    let gone = false;
    const load = () =>
      void getAccessToken()
        .then((token) =>
          apiRequest<{ colleagues: NetworkColleague[] }>('GET', '/v1/network/colleagues', {
            token,
          }),
        )
        .then((r) => {
          if (gone) return;
          setColleagueMap(new Map(r.colleagues.map((c) => [c.userId, c.workUserId])));
          setConnectedIds(
            new Set(r.colleagues.filter((c) => c.connected).map((c) => c.workUserId)),
          );
        })
        .catch(() => undefined);
    load();
    const t = setInterval(load, 10 * 60_000);
    // Connecting, disconnecting or blocking shows or hides Social mode right away.
    const off = engine.onNetwork((e) => {
      if (!['connections', 'requests', 'blocks'].includes(e.scope)) return;
      forgetSocialStatuses();
      load();
    });
    return () => {
      gone = true;
      off();
      clearInterval(t);
    };
  }, [network, view.dual, getAccessToken, engine]);
  // Network notifications without a conversation open the matching People tab (issue #143).
  const [peopleTab, setPeopleTab] = React.useState<PeopleTab>('everyone');
  /** What the Jobs section opens with; `n` makes the same place open twice. */
  const [jobFocus, setJobFocus] = React.useState<{ at: JobFocus | null; n: number }>({
    at: null,
    n: 0,
  });
  const openJobsAt = (at: JobFocus) => {
    setJobFocus((f) => ({ at, n: f.n + 1 }));
    setModule('jobs');
  };
  useOpenJobs((at) => network && openJobsAt(at));
  /** The post Community Posts opens with. */
  const [postFocus, setPostFocus] = React.useState<{ at: string | null; n: number }>({
    at: null,
    n: 0,
  });
  const openPostAt = (at: string | null) => {
    setPostFocus((f) => ({ at, n: f.n + 1 }));
    setModule('community-posts');
  };
  /** Rewards & Benefits, opened at one of My Rewards by a notice. */
  const [benefitFocus, setBenefitFocus] = React.useState<BenefitFocus>(null);
  const clearBenefitFocus = React.useCallback(() => setBenefitFocus(null), []);
  const openBenefitsAt = (messageId: string | null | undefined) => {
    setBenefitFocus(benefitFocusOf(messageId));
    setModule('benefits');
  };
  // Celebrations: birthday reminders open that person's birthday page, wishes open yours.
  const [celebrationFocus, setCelebrationFocus] = React.useState<string | null>(null);
  const [celebrationTab, setCelebrationTab] = React.useState<'overview' | 'achievements'>(
    'overview',
  );
  const clearCelebrationFocus = React.useCallback(() => setCelebrationFocus(null), []);
  const [gameRoomId, setGameRoomId] = React.useState<string | null>(null);
  const [brainRoomId, setBrainRoomId] = React.useState<string | null>(null);
  const clearBrainRoom = React.useCallback(() => setBrainRoomId(null), []);
  // A call recording to open in Recordings & transcripts (a note reminder, a link).
  const [callRecordId, setCallRecordId] = React.useState<string | null>(null);
  const openCallRecord = (id: string) => {
    setCallRecordId(id);
    setModule('call-records');
  };
  const clearGameRoom = React.useCallback(() => setGameRoomId(null), []);
  // A streak/reward notification's subject to open in Streaks & Rewards; a saved game to resume.
  const [streaksFocus, setStreaksFocus] = React.useState<string | null>(null);
  const clearStreaksFocus = React.useCallback(() => setStreaksFocus(null), []);
  const [gameSessionId, setGameSessionId] = React.useState<string | null>(null);
  const clearGameSession = React.useCallback(() => setGameSessionId(null), []);
  // MySpace's shortcuts into a game (or today's daily challenge) and a trending hashtag.
  /** Rankings: the board a card or a notification asked for (docs/rankings.md). */
  const [rankTarget, setRankTarget] = React.useState<RankingsTarget | null>(null);
  const clearRankTarget = React.useCallback(() => setRankTarget(null), []);
  const [gameOpen, setGameOpen] = React.useState<{ gameId: string | null; daily: boolean } | null>(
    null,
  );
  const clearGameOpen = React.useCallback(() => setGameOpen(null), []);
  const [feedTag, setFeedTag] = React.useState<string | null>(null);
  const clearFeedTag = React.useCallback(() => setFeedTag(null), []);
  const [socialPostId, setSocialPostId] = React.useState<string | null>(null);
  const clearSocialPost = React.useCallback(() => setSocialPostId(null), []);
  const [calendyFocus, setCalendyFocus] = React.useState<{
    eventId: string | null;
    date: string | null;
  } | null>(null);
  const clearCalendyFocus = React.useCallback(() => setCalendyFocus(null), []);
  // My Journey (docs/my-journey.md): the section and thing a notification or date leads to.
  const [journeyFocus, setJourneyFocus] = React.useState<JourneyFocus | null>(null);
  const clearJourneyFocus = React.useCallback(() => setJourneyFocus(null), []);
  const openJourney = (at: JourneyFocus) => {
    setJourneyFocus(at);
    setModule('journey');
  };
  useOnScreenEvent<string>(OPEN_ACHIEVEMENT_EVENT, (postId) => {
    setStreaksFocus(`post:${postId}`);
    setModule('streaks');
  });
  useOnScreenEvent<string>(OPEN_CALENDAR_EVENT, (eventId) => {
    setCalendyFocus({ eventId, date: null });
    setModule('my-calendy');
  });
  const openBirthday = (userId: string) => {
    setCelebrationTab('overview');
    setCelebrationFocus(userId);
    setModule('celebrations');
  };
  // Vault (docs/vault.md): a file or the storage page a notification is about.
  const [vaultOpen, setVaultOpen] = React.useState<{ fileId?: string; pane?: 'storage' } | null>(
    null,
  );
  const clearVaultOpen = React.useCallback(() => setVaultOpen(null), []);
  const openVault = (kind: string, fileId: string | null) => {
    setVaultOpen(kind === 'vault_expiry' && fileId ? { fileId } : { pane: 'storage' });
    setModule('vault');
  };
  /** The chat with the team: the one with something new. */
  const openSupport = () => {
    if (!support.chats.length) return setModule('notifications');
    setModule('messages');
    setSupportPanel((support.chats.find((c) => c.unread) ?? support.chats[0]!).panel);
  };
  React.useEffect(
    () =>
      engine.onNotification((e) => {
        if (e.type === 'new' && e.notification.kind === 'support_message') support.reload();
      }),
    [engine, support.reload],
  );
  const openNetworkNotification = (n: Notification) => {
    if (n.kind === 'support_message') return openSupport();
    // Taken off a project or a board: nothing left to open, the news itself is on Alert.
    if (n.kind === 'work_update' || n.kind === 'work_shared') return setModule('notifications');
    // A sign-in on a new device: your devices and sign-in history.
    if (n.kind === 'security_sign_in') return setModule('settings-security');
    // Your Safety Matters: what was hidden, and what you can do about it.
    if (n.kind === 'safety_notice') return setModule('settings-safety');
    // An account SampConnect restricted or gave back: its profile says what applies.
    if (n.kind === 'account_status') return void (n.actorId && previewFromHeader(n.actorId));
    // Held files and links: what became of yours, or the ones you decide on (docs/security.md).
    if (n.kind === 'security_result' || n.kind === 'security_incident')
      return setModule('settings-threats');
    // My Calendar: the event, or the special day (docs/my-calendy.md).
    if (n.kind.startsWith('calendar_') || n.kind === 'special_day') {
      setCalendyFocus({ eventId: n.calendarEventId ?? null, date: n.calendarDate ?? null });
      return setModule('my-calendy');
    }
    if (n.kind.startsWith('journey_')) return openJourney(journeyTarget(n.messageId));
    if (n.kind === 'storage_alert' || n.kind === 'vault_backup' || n.kind === 'vault_expiry')
      return openVault(n.kind, n.messageId);
    // Business → Automation "Notify the team" (docs/automation.md): opens the CRM contact.
    if (n.kind === 'business_alert') {
      // Live support: somebody waits for an executive, or a chat was given to this person.
      if (n.inboxConversationId) {
        setInboxFocus(n.inboxConversationId);
        return setModule('business-inbox');
      }
      if (n.shopOrderId) {
        setOrderFocus(n.shopOrderId);
        return setModule('orders');
      }
      if (n.serviceBookingId) {
        setBookingFocus(n.serviceBookingId);
        return setModule('bookings');
      }
      if (n.businessTarget) {
        // "reports:<id>": the part of Business, and what to open there.
        const [part, id] = n.businessTarget.split(':');
        const section = BUSINESS_TARGETS[part ?? ''];
        if (part === 'broadcasts') {
          setBroadcastFocus(id || null);
          return setModule('broadcasts');
        }
        if (section) {
          setBusinessFocus({ section, id: id ?? '' });
          return setModule(section);
        }
      }
      if (n.crmContactId) setCrmFocus(n.crmContactId);
      return setModule('crm');
    }
    // Social publishing: published, failed or finish-in-app (docs/social-publishing.md).
    if (n.kind.startsWith('social_')) {
      setSocialPostId(n.messageId);
      return setModule('publishing');
    }
    if (n.kind.startsWith('cpost_')) return openPostAt(cpFocusOf(n.messageId));
    if (n.kind.startsWith('benefit_')) return openBenefitsAt(n.messageId);
    if (n.kind.startsWith('job_')) return openJobsAt(jobFocusOf(n.kind, n.messageId));
    // Streaks and rewards (docs/streaks.md): a friend streak opens its chat, the rest Streaks.
    if (/^(streak_|reward_|level_)/.test(n.kind)) {
      if (/^streak_(at_risk|broken)$/.test(n.kind) && n.messageId.startsWith('fs:'))
        return openConversation(n.messageId.slice(3));
      setStreaksFocus(n.messageId);
      return setModule('streaks');
    }
    // Games hub: invites, turns and results open the room (docs/games-hub.md).
    if (n.messageId.startsWith('rankcheer:') && rankings) return rankings.open({});
    if (n.kind.startsWith('game_') && !n.conversationId) {
      // Points and rank changes open the company leaderboard.
      if (n.kind === 'game_points' || n.kind === 'game_rank' || n.kind === 'game_overtaken')
        setGameRoomId('leaderboard');
      else if (n.kind === 'game_waiting') {
        // Players are waiting: look for one in that game (docs/multiplayer.md).
        // A challenge shows by itself wherever you are; here it stands with the online players.
        // A match that is on by now opens.
        if (/^(match|challenge|party):/.test(n.messageId)) {
          setGameRoomId('back:');
          return setModule('games');
        }
        const id = n.messageId.replace(/^find:/, '');
        // Which section a game is in comes with the games' rules.
        void import('@/lib/game-section').then(({ sectionOfGame }) => {
          const brain = !!id && sectionOfGame(id) === 'brain';
          (brain ? setBrainRoomId : setGameRoomId)(`find:${id}`);
          setModule(brain ? 'brain' : 'games');
        });
        return;
      } else if (/^tournament:.+:brain$/.test(n.messageId)) {
        setBrainRoomId(n.messageId);
        return setModule('brain');
      } else if (
        n.kind !== 'game_daily' &&
        (n.kind !== 'game_achievement' || /^(season|cheer):/.test(n.messageId))
      )
        setGameRoomId(n.messageId);
      return setModule('games');
    }
    if (n.postId) {
      setOpenPostId(n.postId);
      return setModule(n.kind === 'post_failed' ? 'content' : 'feed');
    }
    if (
      n.kind === 'status_expiring' ||
      n.kind === 'status_expired' ||
      n.kind === 'status_duration' ||
      n.kind === 'status_removed'
    ) {
      // Your own status: open My status (an ended one is gone; My status shows what's left).
      setModule('network-home');
      openStatus({ authorId: me, statusId: n.statusId ?? null, manage: true });
      return;
    }
    if (n.kind === 'status' || n.kind === 'status_like' || n.kind === 'status_comment') {
      setModule('network-home');
      // New status: theirs. A like: yours. A comment: whoever posted that status.
      openStatus({
        authorId: n.kind === 'status' ? n.actorId : me,
        statusId: n.statusId ?? null,
      });
      return;
    }
    if (n.kind === 'achievement') {
      setCelebrationFocus(null);
      setCelebrationTab('achievements');
      return setModule('celebrations');
    }
    if (n.kind.startsWith('birthday_'))
      return openBirthday(n.kind === 'birthday_wish' ? me : n.actorId);
    setPeopleTab(
      n.kind === 'request' || n.kind === 'follow_request' || n.kind === 'request_cancelled'
        ? 'requests'
        : n.kind === 'follow' || n.kind === 'follow_accepted'
          ? 'follows'
          : n.kind === 'prospect_reminder'
            ? 'toinvite'
            : n.kind === 'invite_joined'
              ? 'invite'
              : 'connections',
    );
    setModule('people');
  };
  /**
   * Open what a notification is about: a banner, a system notification click, or a link
   * (docs/notifications.md). One from the other account signed in here switches to it first.
   */
  const openVoice = (f: VoiceFocus) => {
    setVoiceFocus(f);
    selectModuleRef.current('voice');
  };
  const openHub = (f: HubFocus) => {
    setHubFocus(f);
    setHubChat(false);
    selectModuleRef.current('channels');
  };
  const openTarget = (t: PushTarget) => {
    const str = (k: string) => (typeof t[k] === 'string' && t[k] ? (t[k] as string) : null);
    if ((t.space === 'network' || t.space === 'work') && t.space !== here) {
      queueOpen(t.space, { ...t, space: undefined });
      if (t.space === 'network') void openNetwork();
      else enterWork();
      return;
    }
    if (!view.visible) {
      // Opening something here brings this account on screen.
      if (network) void enterNetwork().catch(() => undefined);
      else enterWork();
    }
    // A menu entry chosen while the other account was on screen.
    if (t.type === 'module' && typeof t.module === 'string') {
      const id = t.module as ModuleId;
      if (id === 'people' && typeof t.tab === 'string') setPeopleTab(t.tab as PeopleTab);
      if (id === 'channels') setHubChat(false);
      return setModule(id);
    }
    const notificationId = str('notificationId');
    if (notificationId) void markNotificationsRead({ notificationIds: [notificationId] });
    const recordId = str('callRecordId');
    if (recordId) return openCallRecord(recordId);
    const callId = str('callId');
    if (t.type === 'call' && callId) {
      // A ringing call: its chat behind the ringing screen (which shows while it still rings);
      // Answer on the notification joins it.
      const cid = str('conversationId');
      if (cid) {
        setModule('messages');
        setActiveId(cid);
      }
      if (t.answer === '1') answerFromNotification(callId);
      return;
    }
    // A missed call: the call log, where it is the newest entry, to call back from there.
    if (t.type === 'call.missed') return setModule('calls');
    if (t.type === 'social' && str('postId')) {
      setSocialPostId(str('postId'));
      return setModule('publishing');
    }
    if (str('kind') === 'support_message') return openSupport();
    if (str('kind')?.startsWith('cpost_')) return openPostAt(cpFocusOf(str('messageId')));
    if (str('kind')?.startsWith('benefit_')) return openBenefitsAt(str('messageId'));
    if (str('kind')?.startsWith('job_'))
      return openJobsAt(jobFocusOf(str('kind')!, str('messageId')));
    if (t.type === 'journey') return openJourney(journeyTarget(str('messageId')));
    if (t.type === 'vault') return openVault(str('kind') ?? '', str('messageId'));
    // Games hub (a chat game has its chat instead): the room, or the hub (daily challenges).
    if (t.type === 'game' && (str('roomId') || !str('conversationId'))) {
      // A match, a challenge or a party shows its own card wherever you are.
      if (str('roomId'))
        setGameRoomId(/^(match|challenge|party):/.test(str('roomId')!) ? 'back:' : str('roomId'));
      return setModule('games');
    }
    // A People tab of the personal space (work Home's connections/followers/requests cards).
    if (t.type === 'people') {
      const tab = str('tab');
      setPeopleTab(tab === 'requests' || tab === 'follows' ? tab : 'connections');
      return setModule('people');
    }
    // A help question was answered (or a new one for admins).
    if (t.type === 'support') return openVoice({ view: 'mine', id: str('queryId') });
    if (str('kind') === 'hub_report') return openHub({ view: 'moderation' });
    if (str('kind')?.startsWith('hub_social_'))
      return openHub({ view: 'social', postId: str('hubPostId') });
    if (str('kind') === 'hub_badge') return openHub({ view: 'leaderboard' });
    if (str('kind') === 'hub_campaign')
      return openHub({ view: 'campaign', campaignId: str('hubPostId') });
    if (str('hubPostId'))
      return openHub({ view: 'post', postId: str('hubPostId'), commentId: str('hubCommentId') });
    if (str('hubChannelId')) return openHub({ view: 'channel', channelId: str('hubChannelId') });
    const voiceId = str('voiceId');
    if (voiceId)
      return openVoice({
        view:
          str('kind') === 'voice_new' ? 'team' : str('kind') === 'voice_idea' ? 'ideas' : 'mine',
        id: voiceId,
      });
    // "X is online now" push: open your chat with them.
    if (t.type === 'presence.online' && typeof t.userId === 'string')
      return void messagePersonRef.current(t.userId);
    // A person of this account chosen in the other one (shared Contacts): chat or call them.
    if (t.type === 'person' && str('userId')) {
      const uid = str('userId')!;
      if (t.action === 'audio' || t.action === 'video') return void callPerson(uid, t.action);
      return void messagePerson(uid);
    }
    // The profile of a person of this account, seen on StreakSphere in the other one.
    if (t.type === 'profile' && str('userId'))
      return void window.dispatchEvent(
        new CustomEvent('sc:preview-profile', { detail: str('userId') }),
      );
    // An achievement's link, opened in a browser tab (docs/streaks.md → StreakSphere).
    if (t.kind === 'streak_card' && str('messageId')) {
      setStreaksFocus(str('messageId'));
      return setModule('streaks');
    }
    // Call back from the shared call log (a call of this account, chosen in the other one).
    if (t.type === 'callback' && str('conversationId')) {
      const cid = str('conversationId')!;
      setModule('messages');
      setActiveId(cid);
      const media = t.media === 'video' ? 'video' : 'audio';
      const live = callsApi.live.get(cid);
      if (live) void callsApi.join(live.callId, { video: media === 'video' });
      else void callsApi.start(cid, media);
      return;
    }
    const taskId = str('taskId');
    const approvalId = str('approvalId');
    if (taskId || approvalId) {
      setModule('tasks');
      return openWorkItem({ taskId: taskId ?? undefined, approvalId: approvalId ?? undefined });
    }
    if (str('boardId')) {
      setModule('tasks');
      return openWorkItem({ boardId: str('boardId')! });
    }
    if (str('projectId')) {
      setWorkFocus(str('projectId'));
      return setModule('projects');
    }
    if (str('appId')) {
      setWorkFocus(str('appId'));
      return setModule('apps');
    }
    // Someone shared a note, or commented on one.
    const noteId = str('knowledgeId');
    if (noteId) {
      setNoteFocus(noteId);
      return setModule('knowledge');
    }
    const meetingId = str('meetingId');
    if (meetingId) {
      setModule('meetings');
      void getAccessToken()
        .then((token) => apiRequest<Meeting>('GET', `/v1/meetings/${meetingId}`, { token }))
        .then((m) => setFocusMeeting({ meetingId: m.meetingId, startsAt: m.startsAt }))
        .catch(() => undefined);
      return;
    }
    const conversationId = str('conversationId');
    const kind = str('kind');
    // Every other kind (follows, birthdays, streaks, games, publishing...): as from the bell.
    if (!conversationId && kind && (notificationId || str('roomId'))) {
      return openNetworkNotification({
        notificationId: notificationId ?? '',
        kind: kind as Notification['kind'],
        conversationId: null,
        messageId: str('messageId') ?? str('roomId') ?? notificationId ?? '',
        actorId: str('actorId') ?? me,
        postId: str('postId'),
        statusId: str('statusId'),
        crmContactId: str('crmContactId'),
        shopOrderId: str('shopOrderId'),
        serviceBookingId: str('serviceBookingId'),
        businessTarget: str('businessTarget'),
        inboxConversationId: str('inboxConversationId'),
        calendarEventId: str('calendarEventId'),
        calendarDate: str('calendarDate'),
        preview: '',
        createdAt: new Date().toISOString(),
        readAt: null,
      });
    }
    const postId = str('postId');
    if (postId) {
      setOpenPostId(postId);
      return setModule('feed');
    }
    if (conversationId) {
      setModule('messages');
      setActiveId(conversationId);
      const m = str('messageId');
      if (m) focusMessage(m);
    }
  };
  const openTargetRef = React.useRef(openTarget);
  openTargetRef.current = openTarget;
  // "Open" on a work card in a chat (work-cards.tsx).
  useOnScreenEvent<PushTarget>(OPEN_TARGET_EVENT, (t) => openTargetRef.current(t));
  // The desktop app's tray mute and notification clicks (does nothing in a browser).
  useDesktopShell({
    active: () => visibleRef.current,
    open: (url) => {
      const target = targetFromQuery(new URL(url, window.location.origin).searchParams);
      if (!target) return false;
      openTargetRef.current(target);
      return true;
    },
  });
  // Something the other account sent here (a chat, a notification, a menu entry): open it as
  // this account comes on screen. It stays queued until this account is the one showing.
  React.useEffect(() => {
    if (!view.visible) return;
    const timer = setTimeout(() => {
      if (!visibleRef.current) return;
      const pending = takePendingOpen(here);
      if (pending) openTargetRef.current(pending as PushTarget);
    }, 60);
    return () => clearTimeout(timer);
  }, [view.visible, here]);
  // A chat (or section) picked in the other account for this one: show it right away, while
  // still hidden, so this account comes on screen already on it, never on what it showed last
  // (MySpace, an older chat). docs/unified-app.md → Switching chats.
  React.useEffect(() => {
    const on = (e: Event) => {
      const d = (e as CustomEvent<{ space: string; target: Record<string, unknown> }>).detail;
      if (!d || d.space !== here || visibleRef.current) return;
      const open = preOpenOf(d.target);
      if (!open) return;
      setModule(open.module as ModuleId);
      if (open.conversationId) setActiveId(open.conversationId);
    };
    window.addEventListener(PENDING_OPEN_EVENT, on);
    return () => window.removeEventListener(PENDING_OPEN_EVENT, on);
  }, [here]);
  // A link or refresh with a chat of the other account (each side of a chat has its own id):
  // open it there instead of showing an empty screen.
  const strayChat =
    view.visible && !!activeId && !!conversations && !active
      ? (otherAccount?.conversations.some((c) => c.conversationId === activeId) ?? false)
      : false;
  React.useEffect(() => {
    if (!strayChat || !activeId) return;
    setActiveId(null);
    // Coming here to open something else (Join on a live alert): the chat in the address is only
    // what the other account showed last, so it must not take the screen back.
    if (hasPendingOpen(here) || (module !== 'messages' && module !== 'channels')) return;
    openTargetRef.current({ space: there, type: 'message', conversationId: activeId });
  }, [strayChat, activeId, there, here, module]);
  /** A chat picked in this account's list: the newest pick wins over anything still queued. */
  const selectChat = React.useCallback((id: string) => {
    clearPendingOpen();
    setSupportPanel(null);
    setActiveId(id);
  }, []);
  // Opening a conversation clears its notifications. The last chat stays chosen behind other
  // sections: something given to you there (a task, a note) must stay unread in the bell.
  React.useEffect(() => {
    const open = module === 'messages' || module === 'channels';
    if (view.visible && activeId && open && unreadNotifIn.has(activeId))
      void markNotificationsRead({ conversationId: activeId });
  }, [activeId, module, unreadNotifIn, markNotificationsRead, view.visible]);
  // Deep link: /app?c=<conversationId>[&m=<messageId>] (chat widget, browser notifications).
  React.useEffect(() => {
    // Links are opened by the account on screen (it hands over what belongs to the other one).
    if (!visibleRef.current) return;
    const q = new URLSearchParams(window.location.search);
    // Back from the payment page: the Billing screen reads `billing` itself.
    if (q.get('billing')) return setModule('billing');
    // Links from notifications (sw.js, push-provider.ts webUrl).
    // Every notification link names what to open (contracts notification-links.ts); open it
    // the same way as a click while the app is running, never the dashboard.
    const target = targetFromQuery(q);
    if (target && isNotificationLink(q)) {
      window.history.replaceState(null, '', window.location.pathname + window.location.hash);
      setTimeout(() => openTargetRef.current(target), 300);
      return;
    }
    // Answer pressed on a call notification while no tab was open.
    const callId = q.get('call');
    if (callId && q.get('answer') === '1') {
      dropQueryKeys('call', 'answer');
      answerFromNotification(callId);
    }
    // /app?meeting=<id>: a meeting's room link opened by someone with an account.
    const meetingId = q.get('meeting');
    if (meetingId) {
      setModule('meetings');
      dropQueryKeys('meeting');
      void getAccessToken()
        .then((token) => apiRequest<Meeting>('GET', `/v1/meetings/${meetingId}`, { token }))
        .then((m) => setFocusMeeting({ meetingId: m.meetingId, startsAt: m.startsAt }))
        .catch(() => undefined);
      return;
    }
    const post = q.get('post');
    if (post && /^[a-f0-9]{24}$/.test(post)) {
      setOpenPostId(post);
      setModule('feed');
      dropQueryKeys('post');
      return;
    }
    // /app?c=<id> is also where a refresh in a chat lands: the first render already opened it.
    const c = q.get('c');
    if (!c) return;
    if (!q.get('s')) setModule('messages');
    setActiveId(c);
    const m = q.get('m');
    if (m) {
      focusMessage(m);
      dropQueryKeys('m');
    }
  }, []);

  // Back from Settings → Sign-in methods → Connect (or a password sign-in that links a pending
  // social sign-in): link it, then show the result in Settings (docs/social-login.md).
  React.useEffect(() => {
    if (!visibleRef.current) return;
    const h = new URLSearchParams(window.location.hash.slice(1));
    const linked = h.get('social_linked');
    const failed = h.get('social_error');
    const sampledge = h.get('sampledge_claim');
    const fromSettings = new URLSearchParams(window.location.search).get('settings') === 'sign-in';
    try {
      if (linked) sessionStorage.setItem(LINK_NOTE, `${linked} is now linked to your account.`);
      else if (failed) sessionStorage.setItem(LINK_NOTE, `!${failed}`);
    } catch {
      /* storage blocked */
    }
    if (linked || failed || fromSettings || sampledge) {
      dropQueryKeys('settings');
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
      setModule('settings-security');
    }
    // The card in Settings shows the result, so it opens once the connection is made.
    if (sampledge)
      void getAccessToken()
        .then((token) => (token ? claimSampledge(token, sampledge, true) : false))
        .then(() => window.dispatchEvent(new Event(LINK_CHANGED)));
    if (pendingClaim())
      void getAccessToken()
        .then(claimPendingSocial)
        .then((l) => l && setModule('settings-security'));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Keep the address bar on the open section and chat (refresh, copy link), and let Back and
  // Forward move between sections (docs/navigation.md → "Refresh keeps your place").
  const lastSection = React.useRef<string>(module);
  const shownAt = React.useRef(0);
  React.useEffect(() => {
    // Both accounts are loaded (docs/unified-app.md); only the one on screen owns the address.
    if (!view.visible) {
      shownAt.current = 0;
      return;
    }
    const chat = module === 'messages' || (module === 'channels' && !onHub) ? activeId : null;
    const now = Date.now();
    // This account just came on screen (People from a work section): a new Back step, so Back
    // returns to the other account. What it opens right after joins that same step.
    const justShown = shownAt.current === 0;
    if (justShown) shownAt.current = now;
    // Links that open a section while the page loads, redirects and Back/Forward add no step.
    const push =
      now - mountedAt.current > 1500 &&
      now - lastPopAt > 1000 &&
      !replaceNextPlace.current &&
      (justShown || (lastSection.current !== module && now - shownAt.current > 400));
    replaceNextPlace.current = false;
    lastSection.current = module;
    showPlace({ section: module, chat }, push);
  }, [module, activeId, view.visible, onHub]);
  React.useEffect(() => {
    const onPop = () => {
      if (!visibleRef.current) return;
      lastPopAt = Date.now();
      const p = readPlace();
      // A section of the other account (Back from People to Integrations): show that account.
      if (p.section && isSectionId(p.section)) {
        const owner = accountOf(p.section as ModuleId);
        if (owner !== 'current' && owner !== here)
          return void selectModuleRef.current(p.section as ModuleId);
      }
      const next = (
        p.section && isSectionId(p.section) ? p.section : network ? 'network-home' : 'home'
      ) as ModuleId;
      lastSection.current = next;
      setModule(next);
      if (next === 'channels') setHubChat(!!p.chat);
      if (p.chat) setActiveId(p.chat);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [network, here]);

  // "Test calls" from a failed call: open Settings at the call test.
  const [callTest, setCallTest] = React.useState(false);
  React.useEffect(() => {
    if (module !== 'settings-calls') setCallTest(false);
  }, [module]);
  React.useEffect(() => {
    const open = () => {
      if (!visibleRef.current) return;
      setCallTest(true);
      setModule('settings-calls');
    };
    window.addEventListener('sampconnect:open-call-test', open);
    return () => window.removeEventListener('sampconnect:open-call-test', open);
  }, []);

  // "Upgrade" in an upgrade prompt or Plan & usage (docs/entitlements.md): open Billing.
  React.useEffect(() => {
    const open = () => {
      if (network) return;
      enterWork();
      setDialog(null);
      setModule('billing');
    };
    window.addEventListener('sampconnect:open-billing', open);
    return () => window.removeEventListener('sampconnect:open-billing', open);
  }, []);
  // A game's chat room asks to open in Messages (full chat: edit, pins, search, files).
  React.useEffect(() => {
    const open = (e: Event) => {
      const id = (e as CustomEvent<string>).detail;
      if (id) openConversation(id);
    };
    window.addEventListener('sampconnect:open-conversation', open);
    return () => window.removeEventListener('sampconnect:open-conversation', open);
  }, [openConversation]);

  // A click on a browser notification while this tab is open (see public/sw.js).
  React.useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    const onMsg = (e: MessageEvent) => {
      if (e.data?.type !== 'open' || typeof e.data.url !== 'string') return;
      if (!visibleRef.current) return;
      e.ports[0]?.postMessage({ ok: true });
      const target = targetFromQuery(new URL(e.data.url, window.location.origin).searchParams);
      if (target) openTargetRef.current(target);
    };
    navigator.serviceWorker.addEventListener('message', onMsg);
    return () => navigator.serviceWorker.removeEventListener('message', onMsg);
  }, []);

  // Open the top chat of the inbox on wide screens.
  React.useEffect(() => {
    if (activeId || !conversations?.length || window.innerWidth < 1024) return;
    if (module === 'channels') return; // Channels picks its own (below).
    const first = defaultChatOf(conversations);
    if (first) setActiveId(first);
  }, [conversations, activeId, module]);

  // Community Hub shows channels only: don't keep a direct or personal chat open there.
  React.useEffect(() => {
    if (module !== 'channels' || onHub || !conversations) return;
    const next = channelToShow(conversations, activeId, window.innerWidth >= 1024);
    if (next !== activeId) setActiveId(next);
  }, [module, onHub, conversations, activeId]);

  // Mark read when viewing.
  const maxSeq =
    messages?.reduce(
      (m, x) => (x.serverSequence != null && x.senderId !== me ? Math.max(m, x.serverSequence) : m),
      0,
    ) ?? 0;
  React.useEffect(() => {
    if (onHub || !activeId || !maxSeq || document.visibilityState !== 'visible' || !view.visible)
      return;
    void engine.markRead(activeId, maxSeq);
  }, [onHub, activeId, maxSeq, engine, view.visible]);

  // Keyboard shortcuts (docs/shortcuts.md): your own keys, synced to the account. Only the
  // account on screen answers (both are mounted when work and SampConnect Network are loaded).
  const saveShortcuts = useShortcutSync();
  // Translation preferences + whether translation is set up (docs/translation.md).
  useTranslationSync();
  useShortcut('app.palette', () => setPalette((p) => !p), { enabled: view.visible });
  useShortcut('app.search', () => selectModuleRef.current('search'), { enabled: view.visible });

  /** Your DM with someone, created if needed (the server keeps one DM per pair). */
  const dmWith = async (userId: string, quiet = false): Promise<string | null> => {
    // One of their chats (docs/app-chats.md): the unread one, else where you left them.
    const existing = pickSideChat(
      (conversations ?? [])
        .filter((c) => c.kind === 'dm' && c.memberIds.includes(userId) && c.memberIds.includes(me))
        .map((c) => ({
          id: c.conversationId,
          app: c.app,
          unread: unread.get(c.conversationId) ?? 0,
          lastMessageAt: c.lastMessageAt ?? null,
        })),
      lastSideOf(userId),
    );
    if (existing) return existing.id;
    try {
      const conv = await apiRequest<Conversation>('POST', '/v1/conversations', {
        token: await getAccessToken(),
        body: { kind: 'dm', memberIds: [userId] },
      });
      await db.conversations.put(conv);
      void engine.syncNow();
      return conv.conversationId;
    } catch (e) {
      if (quiet) return null;
      // A colleague: your one chat with them is the work chat (docs/unified-app.md).
      const d = e instanceof ApiFailure ? (e.error.details as { workUserId?: string }) : null;
      if (d?.workUserId) {
        openTarget({ space: 'work', type: 'person', userId: d.workUserId });
        return null;
      }
      toast({ title: 'Starting a chat needs a connection', tone: 'danger' });
      return null;
    }
  };
  /** Opens your DM with someone, creating it if needed. */
  const messagePerson = async (userId: string) => {
    // One chat per person: a colleague reached through Network is messaged in your work chat.
    const workId = network && view.dual ? colleagueMap?.get(userId) : undefined;
    if (workId) return openTarget({ space: 'work', type: 'person', userId: workId });
    const id = await dmWith(userId);
    if (id) openConversation(id);
  };
  /**
   * One-tap voice or video call (Contacts, profiles): opens your DM with them (created if
   * needed) and joins a call already running there, else starts one.
   */
  const callPerson = async (userId: string, media: CallMedia) => {
    const id = await dmWith(userId);
    if (!id) return;
    openConversation(id);
    if (!callsApi.config?.enabled)
      return toast({
        title: 'Calls aren’t set up on this server yet',
        description: 'An admin needs to configure the media server.',
        tone: 'danger',
      });
    const live = callsApi.live.get(id);
    if (live) return void callsApi.join(live.callId, { video: media === 'video' });
    void callsApi.start(id, media);
  };

  const messagePersonRef = React.useRef(messagePerson);
  messagePersonRef.current = messagePerson;

  const openNetwork = async () => {
    try {
      await enterNetwork();
    } catch (e) {
      toast({
        title: 'Couldn’t open SampConnect Network',
        description: (e as Error).message,
        tone: 'danger',
      });
    }
  };
  const selectModule = (to: ModuleId) => {
    // MySpace belongs to the network identity whenever there is one (docs/home.md → MySpace).
    const m: ModuleId = to === 'home' && (network || view.dual) ? 'network-home' : to;
    if (m === 'network') return void openNetwork();
    // One menu for both accounts: an entry that belongs to the other one opens there.
    const owner = m === 'knowledge' ? khAccount() : accountOf(m);
    const target = owner === 'current' ? here : owner;
    if (target !== here && (view.dual || target === 'network') && !(network && !view.dual)) {
      queueOpen(target, { type: 'module', module: m });
      if (target === 'network') return void openNetwork();
      return enterWork();
    }
    // The menu entry always opens the hub, also from one of its chats.
    if (m === 'channels') setHubChat(false);
    setSupportPanel(null);
    setModule(m);
  };
  const selectModuleRef = React.useRef(selectModule);
  selectModuleRef.current = selectModule;
  // MySpace opens in the network account when both are loaded (old ?s=home links, a remembered
  // Connect side, Back): the work account hands it over instead of showing a second copy.
  // Only while this account is on screen with nothing waiting to open here: a hidden work account
  // on 'home' (a refresh on MySpace) once jumped to MySpace when a work chat was picked, because
  // this hand-over replaced the queued chat (docs/unified-app.md → Switching chats).
  React.useEffect(() => {
    const next = homeHandover({
      module,
      dual: view.dual,
      visible: view.visible,
      pending: !!peekPendingOpen(here),
    });
    if (next === 'messages') {
      replaceNextPlace.current = true;
      setModule('messages');
    } else if (next === 'network-home') selectModuleRef.current('network-home');
  }, [module, view.dual, view.visible, here]);
  // Work | Social: a link, notification, Back or a shortcut that opens a section of the other
  // side switches the menu to it, so the open screen is always in the menu you see.
  React.useEffect(() => {
    if (!view.visible) return;
    const s = sideOf(module);
    // SampCrew's workplace view has no Connect side: a link to one of its sections opens Messages.
    if (s === 'social' && workplace) return setModule('messages');
    if (s !== 'both' && s !== getMenuSide()) setMenuSide(s);
  }, [module, view.visible, workplace]);
  const welcomePlaying = useWelcomePlaying();
  /** The switch's sound: Settings lives in the work account, so its choices count in both. */
  function playSwitch(
    pick: (
      main: NotificationPrefs,
      also: NotificationPrefs | null,
    ) => ReturnType<typeof switchSound>,
  ) {
    // Never into a call, where the microphone would pick it up.
    if (callLive || otherAccount?.inCall) return;
    const other = otherAccount?.notificationPrefs ?? null;
    const [main, also] = network && other ? [other, notifyPrefs] : [notifyPrefs, other];
    const sound = pick(main, also);
    if (sound) playUiSound(sound.id, sound.volume);
  }
  /** The toggle: Work opens on Messages, Social on Home. */
  const chooseSide = (to: typeof side, origin?: { x: number; y: number }) => {
    // Only the person's own tap animates (docs/navigation.md → "Switch animation").
    if (to !== getMenuSide()) {
      playSideTransition(to, origin);
      playSwitch((main, also) => sideSwitchSound(to, main, also));
    }
    setMenuSide(to);
    const home: ModuleId =
      to === 'social' && network && !view.dual ? 'network-home' : SIDE_HOME[to];
    selectModule(home);
  };
  // The Business switch shows only for people with a Business seat (docs/business.md).
  const hasBusiness = menuModules.some((m) => !!m.business);
  React.useEffect(() => {
    if (side !== 'business' || hasBusiness || !view.visible) return;
    if (!network && !business.loaded) return;
    // Business was taken away (or never given on this device's account): back to Work.
    setMenuSide('work');
    if (sideOf(module) === 'business') selectModuleRef.current('messages');
  }, [side, hasBusiness, view.visible, network, business.loaded, module]);
  const sideSwitcher = (expanded: boolean, className?: string) => (
    <SideSwitcher
      side={side}
      showBusiness={hasBusiness}
      showConnect={!workplace}
      onChange={chooseSide}
      expanded={expanded}
      className={className}
      workBadge={
        unreadTotal +
        (otherAccount ? sumUnread(otherAccount.unread) : 0) +
        missedCalls.count +
        (otherAccount?.missedCalls ?? 0)
      }
      socialBadge={requestCount}
    />
  );
  // App-wide shortcuts that open places (docs/shortcuts.md).
  const shortcutOn = { enabled: view.visible };
  // "Go to" keys open only sections this person's menu has (plan, role and owner rules).
  const GO_TO: Partial<Record<ShortcutActionId, ModuleId>> = {
    'app.chat': 'messages',
    'app.calls': 'calls',
    'app.contacts': 'contacts',
    'app.calendar': 'meetings',
    'app.tasks': 'tasks',
    'app.files': 'vault',
    'app.feed': 'feed',
    'app.people': 'people',
    'app.games': 'games',
    'app.apps': 'apps',
    'app.profile': 'profile',
    'app.help': 'help',
  };
  const ALWAYS: ModuleId[] = ['settings', 'help', 'profile'];
  const goToRef = React.useRef({ menuModules, selectModule });
  goToRef.current = { menuModules, selectModule };
  useShortcutMap(
    Object.keys(GO_TO) as ShortcutActionId[],
    (id) => goToRef.current.selectModule(GO_TO[id]!),
    {
      enabled: view.visible,
      available: (id) => {
        const to = GO_TO[id];
        return (
          !!to && (ALWAYS.includes(to) || goToRef.current.menuModules.some((m) => m.id === to))
        );
      },
    },
  );
  useShortcut('app.settings', () => selectModule('settings'), shortcutOn);
  // Keys that press a button the open screen shows (data-shortcut="…"): only where it is.
  useButtonShortcuts(
    [
      'app.newHere',
      'app.findHere',
      'app.markAllRead',
      'chat.write',
      'chat.search',
      'chat.voice',
      'chat.video',
      'chat.info',
      'call.accept',
      'call.decline',
      'call.mute',
      'call.camera',
      'call.hand',
      'call.share',
      'call.leave',
    ],
    view.visible,
  );
  useShortcutMap(['chat.next', 'chat.prev'], (id) => stepChat(id === 'chat.next' ? 1 : -1), {
    enabled: view.visible && module === 'messages',
  });
  useShortcut('app.save', () => saveHere(), { ...shortcutOn, available: canSaveHere });
  useShortcut('app.submit', () => submitHere(), { ...shortcutOn, available: canSubmitHere });
  useShortcut('app.shortcutsQuick', () => openShortcutHelp('app'), shortcutOn);
  useShortcut(
    'app.newMessage',
    () => {
      setModule('messages');
      setDialog('new');
    },
    shortcutOn,
  );
  useShortcut('app.switchSide', () => chooseSide(side === 'work' ? 'social' : 'work'), {
    ...shortcutOn,
    available: () => !workplace,
  });
  const stepSection = (by: 1 | -1) => {
    const list = sideMenu.filter((m) => !m.hidden && !m.parent);
    if (!list.length) return;
    const at = list.findIndex((m) => m.id === navEntryOf(module, menuModules));
    const next = list[(at + by + list.length) % list.length]!;
    selectModule(next.id);
  };
  useShortcut('app.nextSection', () => stepSection(1), shortcutOn);
  useShortcut('app.prevSection', () => stepSection(-1), shortcutOn);
  useShortcut('app.fullscreen', () => toggleFullscreen(), shortcutOn);
  useShortcut('app.close', () => closeTopLayer(), shortcutOn);
  useShortcut('app.shortcuts', () => openShortcutHelp('app'), shortcutOn);
  // A refresh or link on a section of the other account (/app?s=integrations while Network was
  // on screen): bring that account on screen with the section open, once.
  const startHandled = React.useRef(false);
  React.useEffect(() => {
    if (startHandled.current || !view.visible) return;
    startHandled.current = true;
    // Only for the page load itself, not when this account comes on screen later.
    if (Date.now() - mountedAt.current > 3000) return;
    const s = startPlace.section;
    if (!s || !isSectionId(s)) return;
    const owner = accountOf(s as ModuleId);
    if (owner !== 'current' && owner !== here) selectModuleRef.current(s as ModuleId);
  }, [view.visible, here, startPlace.section]);
  // Home's stat cards and shortcuts open your People tabs. Your followers, following and
  // connections live in your personal space (the profile list is empty in a work account), so
  // the work Home switches there and opens the tab.
  const openPeopleList = (kind: PeopleListKind) => {
    const tab =
      kind === 'requests' ? 'requests' : kind === 'connections' ? 'connections' : 'follows';
    if (!network) return openTarget({ space: 'network', type: 'module', module: 'people', tab });
    setPeopleTab(tab);
    setModule('people');
  };

  // MySpace, the Connect side's social dashboard (docs/home.md → MySpace).
  const connectNav = {
    modules: networkModules,
    active: navEntryOf(module, networkModules),
    onSelect: selectModule,
    badges: { messages: unreadTotal + support.unread, people: requestCount },
    userName: directory.get(me)?.displayName ?? session!.user.displayName,
    userAvatar: avatarOf(me, directory),
  };
  const inPanel = !!connect;
  React.useEffect(() => {
    if (!inPanel) return;
    tellDashboard({ type: 'connect:ready' });
    // A notification of the dashboard was clicked while this frame is open: go exactly there.
    return hearDashboard((m) => {
      if (m.type !== 'connect:open' || !isOpenLink(m.link)) return;
      const target = targetFromQuery(new URL(m.link, window.location.origin).searchParams);
      if (target) openTargetRef.current(target);
    });
  }, [inPanel]);
  React.useEffect(() => {
    if (connect) tellDashboard({ type: 'connect:unread', count: unreadTotal + support.unread });
  }, [connect, unreadTotal, support.unread]);
  const mySpaceProps: Omit<MySpaceProps, 'network'> = {
    me,
    conversations: conversations ?? [],
    unread,
    directory,
    notifications,
    onOpenModule: selectModule,
    onOpenList: openPeopleList,
    onMessage: (id) => void messagePerson(id),
    onOpenConversation: openConversation,
    onNewConversation: () => setDialog('new'),
    onOpenBirthday: openBirthday,
    onOpenNotification: (n) => openTarget(notificationTargetOf(n, here)),
    onOpenGame: (gameId, daily = false) => {
      setGameOpen(gameId || daily ? { gameId, daily } : null);
      selectModule('games');
    },
    onOpenPost: (postId) => {
      setOpenPostId(postId);
      selectModule('feed');
    },
    onOpenTag: (tag) => {
      setFeedTag(tag);
      selectModule('feed');
    },
    onSearch: () => setPalette(true),
    onJoinNetwork: network ? undefined : () => void openNetwork(),
  };

  const mod = navModules.find((m) => m.id === module) ?? MODULES.find((m) => m.id === module)!;
  const typingPeople = useTypingPeople(engine, activeId, me, directory);
  const typingNames = typingPeople.map((p) => p.name.split(' ')[0]!);
  const offline = state.connectivity === 'offline';
  const canModerate =
    !!active &&
    (active.myRole === 'owner' ||
      active.myRole === 'moderator' ||
      session!.user.role === 'owner' ||
      session!.user.role === 'admin');
  const announcementOnly = !!active && active.postingPolicy === 'moderators' && !canModerate;
  const blockedIds = useMyBlockedIds();
  const dmOther = active?.kind === 'dm' ? (active.memberIds.find((id) => id !== me) ?? null) : null;
  const blockedDm = !!dmOther && blockedIds.has(dmOther);
  const disabledDm = useAccountStatus(dmOther)?.status === 'disabled';
  // An app chat stays to read once one of you is not in that app (the server refuses new messages too).
  const leftApp =
    active?.app && active.sharedApps && !active.sharedApps.includes(active.app) ? active.app : null;
  const readOnly = active
    ? active.myRole === null ||
      !!active.archivedAt ||
      announcementOnly ||
      !!leftApp ||
      blockedDm ||
      disabledDm ||
      !!active.myReadOnly
    : false;
  // Drag and drop files (docs/file-sharing.md): anywhere on the open chat, or onto a chat in
  // the list (it opens with the files in its tray). The composer does the checks and uploads.
  const composerRef = React.useRef<ComposerHandle>(null);
  // A chat you have not written in yet, while it is still short: "Break the ice" opens by itself.
  const newChat =
    !!active &&
    (active.kind === 'dm' || active.kind === 'group') &&
    !!messages &&
    (messages.length > 0 || !active.lastMessageAt) &&
    messages.length < 30 &&
    !messages.some((m) => m.senderId === me && m.messageType !== 'system');
  const { policy: filePolicy } = useFileSharing();
  const [pendingDrop, setPendingDrop] = React.useState<{
    conversationId: string;
    payload: DropPayload;
  } | null>(null);
  const deliverDrop = React.useCallback((p: DropPayload) => {
    const c = composerRef.current;
    if (!c) return;
    if ('files' in p) c.addFiles(p.files);
    else if ('vault' in p) p.vault.forEach((f) => c.addShared(f));
    else c.addShared(p.shared);
  }, []);
  const dropBlocked = !active
    ? null
    : readOnly
      ? 'You can’t send messages in this chat.'
      : network
        ? NO_FILES
        : offline
          ? 'Sharing files needs a connection. Try again when you’re back online.'
          : null;
  const chatDrop = useChatDrop({ blocked: dropBlocked, policy: filePolicy, onDrop: deliverDrop });
  React.useEffect(() => {
    if (!pendingDrop || active?.conversationId !== pendingDrop.conversationId) return;
    // After the composer has switched to the new chat (and cleared the old chat's tray).
    const t = setTimeout(() => {
      deliverDrop(pendingDrop.payload);
      setPendingDrop(null);
    }, 60);
    return () => clearTimeout(t);
  }, [pendingDrop, active?.conversationId, deliverDrop]);
  const dropOnChat = React.useCallback(
    (conversationId: string, payload: DropPayload) => {
      selectChat(conversationId);
      setPendingDrop({ conversationId, payload });
    },
    [selectChat],
  );
  // Delete chat (for me): leave it once it's gone from the list.
  React.useEffect(() => {
    if (active?.myDeletedAt) setActiveId(null);
  }, [active?.myDeletedAt]);
  const [chatSearch, setChatSearch] = React.useState(false);
  const [exportOpen, setExportOpen] = React.useState(false);
  // Teams-style chat tabs (Chat, Files, Media, Links): back to Chat whenever you switch chats.
  const [chatTab, setChatTab] = React.useState<{ id: string | null; tab: ChatTab }>({
    id: null,
    tab: 'chat',
  });
  React.useEffect(() => {
    setChatSearch(false);
    setExportOpen(false);
  }, [activeId]);
  const tabHere: ChatTab = chatTab.id === activeId ? chatTab.tab : 'chat';
  const jumpToMessage = React.useCallback((id: string) => setHighlightId(id), []);
  const previewFromHeader = (id: string) =>
    window.dispatchEvent(new CustomEvent('sc:preview-profile', { detail: id }));
  const messageActions = (m: LocalMessage) => {
    const own = m.senderId === me;
    // Temporary messages (docs/temporary-messages.md): no editing; forward and save only when
    // the sender allowed them (the server checks too).
    const temp = temporaryOf(m);
    const editable =
      !temp &&
      own &&
      !readOnly &&
      featureShown(myEntitlements, 'messaging.editing') &&
      m.messageType !== 'system' &&
      !m.poll &&
      !gameOf(m) &&
      !loopOf(m) &&
      !m.deletedAt &&
      !editBlockedReason(m.createdAt, editRules);
    const moderatorOrSender = own || canModerate;
    return {
      ...readActionsOf(m),
      onThread: threadsOn
        ? () => setThreadRootId(threadReplyOf(m)?.rootId ?? m.messageId)
        : undefined,
      pinned: !!m.pinned,
      onPin: readOnly ? undefined : (on: boolean) => pin(m, on),
      saved: bookmarks.ids.has(m.messageId!),
      onSave: temp && !own && !temp.allowSave ? undefined : (on: boolean) => void bookmark(m, on),
      // Text, or a file sent without words (editing adds a caption).
      onEdit:
        editable && !m.metadata.creative && (m.content.text || m.attachments?.length)
          ? () => setEditing(m)
          : undefined,
      onHistory:
        m.editedAt &&
        m.messageId &&
        (editRules.policy.historyVisibleTo === 'everyone' || moderatorOrSender)
          ? () => setHistoryOf(m.messageId!)
          : undefined,
      onDelete:
        // Delete for me is always possible; the dialog says when "for everyone" isn't.
        m.messageId ? () => setDeleting([m]) : undefined,
      onForward:
        m.messageType === 'text' &&
        !m.poll &&
        !gameOf(m) &&
        !loopOf(m) &&
        active?.allowForwarding !== false &&
        featureShown(myEntitlements, 'messaging.forwarding') &&
        (!temp || own || temp.allowForward)
          ? () => setForwarding(m)
          : undefined,
      // Anyone can report someone else's message: network reports and work reports both reach
      // the Console's Platform safety queue (docs/safety.md).
      onReport:
        !own && !!m.messageId && m.messageType !== 'system' && !m.deletedAt
          ? () => setReporting(m)
          : undefined,
      onReportThreat:
        !own &&
        !!m.messageId &&
        !m.deletedAt &&
        reportableOf({ text: m.content.text, attachments: m.attachments }).length
          ? () => void reportThreat(m)
          : undefined,
      onRemind:
        m.messageId && !m.deletedAt && !m.metadata?.reminder ? () => setRemindOf(m) : undefined,
      reminderSet: !!m.messageId && reminders.byMessage.has(m.messageId),
      onInfo: own && m.messageId && m.messageType !== 'system' ? () => setInfoOf(m) : undefined,
      // Copy / Copy link / Share (docs/messaging.md). A temporary message only leaves the
      // chat when its sender allowed forwarding. The link only opens for chat members.
      ...(!m.messageId ||
      m.deletedAt ||
      m.messageType === 'system' ||
      (temp && !own && !temp.allowForward)
        ? {}
        : {
            onCopy: m.content.text?.trim()
              ? () => void copyText(stripFormatting(m.content.text), 'Message copied')
              : undefined,
            onCopyLink: () => void copyText(messageLink(m), 'Link copied'),
            onShare:
              typeof navigator !== 'undefined' && typeof navigator.share === 'function'
                ? () =>
                    void navigator
                      .share({
                        title: active ? conversationTitle(active, me, directory) : 'SampConnect',
                        text: stripFormatting(m.content.text ?? '').slice(0, 500) || undefined,
                        url: messageLink(m),
                      })
                      .catch(() => undefined)
                : undefined,
          }),
    };
  };
  const messageLink = (m: LocalMessage) =>
    `${window.location.origin}${targetUrl({
      space: network ? 'network' : 'work',
      conversationId: m.conversationId,
      messageId: m.messageId!,
    })}`;
  const copyText = async (value: string, done: string) => {
    try {
      await navigator.clipboard.writeText(value);
      toast({ title: done, tone: 'success' });
    } catch {
      toast({
        title: 'Couldn’t copy',
        description: 'Your browser blocked the clipboard.',
        tone: 'danger',
      });
    }
  };
  const forwardMessage = async (targets: string[], comment: string) => {
    const m = forwarding;
    if (!m?.messageId) return;
    const forwarded = forwardPreview(m, active, me, directory);
    for (const target of targets)
      await engine.compose(target, comment, { mentions: [], forwardOf: m.messageId, forwarded });
    toast({
      title:
        targets.length === 1
          ? `Forwarded to ${conversationTitle(
              conversations!.find((c) => c.conversationId === targets[0])!,
              me,
              directory,
            )}`
          : `Forwarded to ${targets.length} conversations`,
      description: offline ? 'It goes when you are back online.' : undefined,
      tone: 'success',
    });
  };
  const openForwarded = (s: ForwardedSnapshot) => {
    if (!conversations?.some((c) => c.conversationId === s.conversationId && c.myRole !== null))
      return toast({ title: 'You are not in the conversation it came from', tone: 'info' });
    setThreadRootId(null);
    openConversation(s.conversationId);
    focusMessage(s.messageId);
  };
  const mentionMembers = (active?.memberIds ?? [])
    .filter((id) => id !== me && directory.has(id))
    .map((id) => ({
      userId: id,
      displayName: directory.get(id)!.displayName,
      subtitle: directory.get(id)!.title ?? undefined,
      avatarUrl: avatarOf(id, directory),
    }));

  // Section name for the Select all pill ("All text in Calls selected"); translated there.
  const selectLabel =
    sideNav.find((m) => m.id === navEntryOf(module, sideNav))?.label ?? mod?.label ?? 'MySpace';
  /** A match was found or a room opened, from anywhere in the app (docs/multiplayer.md). */
  const openMatch = (roomId: string, _game: string, at: 'games' | 'brain') => {
    if (!view.visible) {
      // A challenge accepted while the other account was on screen.
      if (network) void enterNetwork().catch(() => undefined);
      else enterWork();
    }
    const brain = at === 'brain';
    if (brain) setBrainRoomId(roomId);
    else setGameRoomId(roomId);
    setModule(brain ? 'brain' : 'games');
  };
  /** From one half of the Gaming Center to the other (docs/gaming-center.md). */
  const divisionTo = (to: 'games' | 'brain') =>
    navModules.some((m) => m.id === to && !m.locked) ? () => selectModule(to) : undefined;
  /** Games and Brain Arena in your other account: more people to play with. */
  const gamesAccount = (at: 'games' | 'brain') =>
    network && !view.dual
      ? null
      : {
          to: network ? ('work' as const) : ('network' as const),
          go: () => openTarget({ space: network ? 'work' : 'network', type: 'module', module: at }),
        };
  const rankings: RankingsNav | null = navModules.some((m) => m.id === 'rankings' && !m.locked)
    ? {
        open: (t) => {
          setRankTarget(t);
          selectModule('rankings');
        },
        profile: (p) => openTarget({ space: here, type: 'profile', userId: p.id }),
        playDaily: (gameId) => {
          setGameOpen({ gameId, daily: true });
          selectModule('games');
        },
      }
    : null;
  const withCardActions = (page: React.ReactNode) => (
    <CardActionsProvider
      conversations={conversations ?? []}
      me={me}
      directory={directory}
      directChat={(id) => dmWith(id, true)}
      onStudio={() => {
        if (active && !readOnly) return true;
        toast({ title: 'Open the chat to send it in first', tone: 'info' });
        return false;
      }}
    >
      <MatchProvider
        section={view.visible && (module === 'games' || module === 'brain') ? module : null}
        onRoom={openMatch}
        visible={view.visible}
      >
        <RankingsNavContext.Provider value={rankings}>{page}</RankingsNavContext.Provider>
      </MatchProvider>
    </CardActionsProvider>
  );
  return withCardActions(
    <FeaturesProvider value={myEntitlements}>
      <AppSwitchedOff />
      <WorkspaceAccessProvider value={access}>
        <ProfileViewerProvider
          onMessage={(id) => void messagePerson(id)}
          onCall={(id, media) => void callPerson(id, media)}
          onOpenStatus={
            network
              ? (id) => {
                  setModule('network-home');
                  openStatus({ authorId: id });
                }
              : undefined
          }
          onShareProfile={() => setModule('scan-profile')}
          selfId={me}
          onOpenMine={() => setModule('profile')}
          onOpenAvatar={() => setModule('avatar')}
          directChat={(id) => dmWith(id, true)}
          onOpenSettings={() => setModule('settings')}
        >
          <AiContext.Provider value={ai}>
            <AiTaskContext.Provider value={aiTasks}>
              <ZoneShell
                module={module}
                side={side}
                inSettings={inSettings}
                className="flex h-[var(--app-height,100dvh)] overflow-hidden"
              >
                {chromeOff ? null : connect ? (
                  <ConnectNav {...connectNav} />
                ) : (
                  <NavRail
                    active={navEntryOf(module, sideNav)}
                    onSelect={selectModule}
                    expanded={railExpanded}
                    onToggle={() => setRailExpanded(!railExpanded)}
                    tenantName={
                      view.dual
                        ? (primary?.tenant.name ?? session!.tenant.name)
                        : session!.tenant.name
                    }
                    userName={directory.get(me)?.displayName ?? session!.user.displayName}
                    userAvatar={avatarOf(me, directory)}
                    isAdmin={isAdmin}
                    unreadTotal={unreadTotal + (otherAccount ? sumUnread(otherAccount.unread) : 0)}
                    notificationCount={
                      notifications.unreadCount + (otherAccount?.notificationUnread ?? 0)
                    }
                    onSignOut={() =>
                      void signOut().catch((e: unknown) => {
                        if (e instanceof UnsentNotesError) setUnsentNotes(e.count);
                      })
                    }
                    modules={sideMenu}
                    onArrange={canArrangeMenu ? () => setArranging(true) : undefined}
                    moreSections={moreSections}
                    spaceSwitcher={sideSwitcher(railExpanded)}
                    space={view.dual || !network ? 'work' : 'network'}
                    networkBadge={requestCount}
                    missedCalls={missedCalls.count + (otherAccount?.missedCalls ?? 0)}
                    inCall={callLive}
                  />
                )}
                {network ? <NetworkRequestCount onCount={setRequestCount} /> : null}
                {network ? <InsightsBeacon /> : null}
                <KhDraftSync />
                <StreakMomentsHost
                  quiet={callLive || welcomePlaying}
                  inStreaks={module === 'streaks'}
                  onOpen={() => setModule('streaks')}
                />
                <ConfirmDialog
                  open={unsentNotes > 0}
                  title="Some notes are not saved yet"
                  description={`${unsentNotes} ${unsentNotes === 1 ? 'note has' : 'notes have'} changes that could not reach SampConnect. Signing out clears this device, so those changes would be lost.`}
                  confirm="Sign out anyway"
                  cancel="Stay signed in"
                  tone="danger"
                  onConfirm={() => signOut({ force: true })}
                  onClose={() => setUnsentNotes(0)}
                />

                <SectionFrame
                  section={module}
                  icon={mod?.icon}
                  className="flex min-w-0 flex-1 flex-col"
                >
                  {pinned && module !== pinned ? (
                    <div className="flex items-center border-b border-border px-2 py-1.5">
                      <button
                        type="button"
                        onClick={() => setModule(pinned)}
                        data-pinned-back=""
                        className="inline-flex items-center gap-2 rounded-md px-2 py-1 text-label font-medium hover:bg-surface-raised focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                      >
                        <ArrowLeft className="size-4" aria-hidden />
                        Back to Calendar &amp; Meetings
                      </button>
                    </div>
                  ) : null}
                  {chromeOff ? null : <SystemNotices />}
                  {chromeOff || !hubShown ? null : <HubUrgentBar on={view.visible} go={openHub} />}
                  {chromeOff ? null : (
                    <TopBar
                      section={
                        sideNav.find((m) => m.id === navEntryOf(module, sideNav))?.label ??
                        mod?.label ??
                        'MySpace'
                      }
                      onSearch={() => setPalette(true)}
                      notifications={notifications}
                      conversations={conversations ?? []}
                      me={me}
                      directory={directory}
                      // One way to open a notification for the bell, pop-ups, pushes and links.
                      onOpenNotification={(n) => openTarget(notificationTargetOf(n, here))}
                      onOpenOtherNotification={(n) => openTarget(notificationTargetOf(n, there))}
                      onSeeAllNotifications={() => setModule('notifications')}
                      onOpenNotificationSettings={() => setModule('settings-notifications')}
                      sectionId={navEntryOf(module, sideNav)}
                      shortcut={(slim) =>
                        navModules.some((m) => m.id === 'voice' && !m.locked) && !previewing ? (
                          <VoiceShortcut
                            slim={slim}
                            screen={module}
                            active={view.visible}
                            onOpenSubmission={(id) => openVoice({ view: 'mine', id })}
                          />
                        ) : null
                      }
                      sectionIcon={
                        sideNav.find((m) => m.id === navEntryOf(module, sideNav))?.icon ?? mod?.icon
                      }
                    />
                  )}
                  {sectionTabs.length && !inSettings ? (
                    <SectionTabs tabs={sectionTabs} active={module} onSelect={setModule} />
                  ) : null}
                  {(() => {
                    const part = navModules.find((m) => m.id === module)
                      ?.business as BusinessModuleKey;
                    return part && business.levels[part] === 'view' ? (
                      <p
                        className="border-b border-border bg-surface-raised px-4 py-1.5 text-meta text-text-muted"
                        data-testid="view-only"
                      >
                        You can look at this section, not change it. Whoever gives out Business
                        access can change that.
                      </p>
                    ) : null;
                  })()}
                  {/* Ctrl+A outside a text field selects this pane only (docs/select-all.md). */}
                  <div
                    ref={sectionBodyRef}
                    className="relative flex min-h-0 flex-1 overflow-hidden"
                    data-select-scope="section"
                    data-select-label={selectLabel}
                  >
                    <KeepSections id={module} body={sectionBodyRef}>
                      <SettingsFrame
                        active={inSettings ? module : null}
                        menu={menuModules}
                        onSelect={selectModule}
                      >
                        {previewing && !shownInPreview(module) ? (
                          <PreviewPrivate label={mod?.label ?? 'This part'} />
                        ) : module === 'profile' || module === 'scan-profile' ? (
                          // Scan Profile lives inside your profile (its own tab), not as a section.
                          <main className="min-w-0 flex-1 overflow-hidden">
                            <MyProfileScreen
                              key={module}
                              initialTab={module === 'scan-profile' ? 'qr' : undefined}
                              scanProfile={
                                <ScanProfileScreen
                                  embedded
                                  onMessage={(id) => void messagePerson(id)}
                                />
                              }
                            />
                          </main>
                        ) : connect && supportChat && module === 'network-home' ? (
                          <SupportChatView
                            key={supportChat.panel}
                            chat={supportChat}
                            onBack={() => setSupportPanel(null)}
                            onChanged={support.reload}
                            member={supportMember}
                          />
                        ) : connect && module === 'network-home' ? (
                          <ConnectHome
                            me={me}
                            name={connectNav.userName}
                            avatar={connectNav.userAvatar}
                            unread={unreadTotal + support.unread}
                            requests={requestCount}
                            modules={networkModules}
                            directory={directory}
                            notifications={notifications}
                            onOpen={selectModule}
                            onOpenNotification={(n) => openTarget(notificationTargetOf(n, here))}
                            onMessage={connect.messaging ? (id) => void messagePerson(id) : null}
                          />
                        ) : connect && CONNECT_SETTINGS[module] !== undefined ? (
                          <ConnectSettings
                            menu={navModules.map((m) => m.id)}
                            key={module}
                            initial={CONNECT_SETTINGS[module] ?? undefined}
                            onSupport={
                              support.chats[0]
                                ? () => {
                                    if (connect.has('messages')) setModule('messages');
                                    else setModule('network-home');
                                    setSupportPanel(support.chats[0]!.panel);
                                  }
                                : undefined
                            }
                          />
                        ) : module === 'live-now' && network ? (
                          <LiveNowScreen
                            onMessage={
                              connect && !connect.messaging ? null : (id) => void messagePerson(id)
                            }
                            onCall={connect ? null : (id) => void callPerson(id, 'audio')}
                            onOpen={selectModule}
                            canOpen={(id) => menuModules.some((m) => m.id === id)}
                          />
                        ) : module === 'community-posts' && network ? (
                          <CommunityPostsScreen
                            key={postFocus.n}
                            focus={postFocus.at}
                            onFocused={() => setPostFocus((f) => (f.at ? { ...f, at: null } : f))}
                          />
                        ) : module === 'jobs' && network ? (
                          <JobsScreen
                            key={jobFocus.n}
                            focus={jobFocus.at}
                            onFocused={() => setJobFocus((f) => (f.at ? { ...f, at: null } : f))}
                          />
                        ) : module === 'benefits' && network ? (
                          <BenefitsScreen focus={benefitFocus} onFocused={clearBenefitFocus} />
                        ) : connect && module === 'people' ? (
                          <PeopleScreen
                            key={peopleTab}
                            initialTab={peopleTab}
                            onMessage={connect.messaging ? (id) => void messagePerson(id) : null}
                          />
                        ) : module === 'network-home' && network ? (
                          <MySpaceScreen {...mySpaceProps} network />
                        ) : module === 'people' && network ? (
                          <PeopleScreen
                            key={peopleTab}
                            initialTab={peopleTab}
                            onMessage={(id) => {
                              // A colleague found in People: chat in your work account (internal).
                              const workId = view.dual ? selfEntry?.colleagues.get(id) : undefined;
                              if (workId)
                                return openTarget({
                                  space: 'work',
                                  type: 'person',
                                  userId: workId,
                                });
                              void messagePerson(id);
                            }}
                          />
                        ) : module === 'celebrations' ? (
                          // flex: the screen's own scroll area needs a stretched parent, or the page is cut off.
                          <main className="flex min-w-0 flex-1 overflow-hidden">
                            <CelebrationsScreen
                              key={celebrationTab}
                              initialTab={celebrationTab}
                              focusUserId={celebrationFocus}
                              onFocusHandled={clearCelebrationFocus}
                              onMessage={(id) => void messagePerson(id)}
                            />
                          </main>
                        ) : module === 'publishing' ? (
                          <PublishingScreen
                            openPostId={socialPostId}
                            onPostOpened={clearSocialPost}
                            onOpenIntegrations={
                              navModules.some((m) => m.id === 'integrations')
                                ? () => setModule('integrations')
                                : undefined
                            }
                          />
                        ) : module === 'avatar' ? (
                          <AvatarStudio directChat={(id) => dmWith(id, true)} />
                        ) : module === 'rankings' ? (
                          <RankingsScreen target={rankTarget} onTarget={clearRankTarget} />
                        ) : module === 'streaks' ? (
                          <StreaksScreen
                            focus={streaksFocus}
                            onFocused={clearStreaksFocus}
                            onProfile={(p) =>
                              openTarget({
                                space: p.outside ? there : here,
                                type: 'profile',
                                userId: p.userId,
                              })
                            }
                            onGame={(id) => {
                              if (id) setGameSessionId(id);
                              setModule('games');
                            }}
                            onOpen={(target, id) => {
                              if (target === 'messages')
                                return id ? openConversation(id) : setModule('messages');
                              setModule(
                                target === 'status'
                                  ? 'network-home'
                                  : target === 'compose' || target === 'feed'
                                    ? 'feed'
                                    : target === 'communities' ||
                                        target === 'calls' ||
                                        target === 'people'
                                      ? target
                                      : target === 'work'
                                        ? 'tasks'
                                        : target === 'meetings'
                                          ? 'meetings'
                                          : 'games',
                              );
                            }}
                          />
                        ) : ['learning', 'reading', 'my-notes', 'languages'].includes(module) ? (
                          <div className="flex min-h-0 min-w-0 flex-1 flex-col pb-16 md:pb-0">
                            <LearningSection
                              key={module}
                              hub={
                                module === 'reading'
                                  ? 'knowledge'
                                  : module === 'my-notes'
                                    ? 'notes'
                                    : module === 'languages'
                                      ? 'languages'
                                      : 'discovery'
                              }
                              onNotes={
                                navModules.some((m) => m.id === 'my-notes' && !m.locked)
                                  ? () => selectModule('my-notes')
                                  : undefined
                              }
                              onOpenBrain={
                                navModules.some((m) => m.id === 'brain' && !m.locked)
                                  ? () => selectModule('brain')
                                  : undefined
                              }
                            />
                          </div>
                        ) : module === 'brain' ? (
                          <BrainArenaScreen
                            openRoomId={brainRoomId}
                            onRoomOpened={clearBrainRoom}
                            otherAccount={gamesAccount('brain')}
                            onDivision={divisionTo('games')}
                          />
                        ) : module === 'games' ? (
                          <GamesHubScreen
                            openRoomId={gameRoomId}
                            onRoomOpened={clearGameRoom}
                            openGame={gameOpen}
                            onGameOpened={clearGameOpen}
                            openSessionId={gameSessionId}
                            onSessionOpened={clearGameSession}
                            isOwner={isOwner}
                            onOpenChat={openConversation}
                            otherAccount={gamesAccount('games')}
                            onDivision={divisionTo('brain')}
                          />
                        ) : module === 'communities' && network ? (
                          <CommunitiesScreen onOpenConversation={openConversation} />
                        ) : module === 'feed' || module === 'content' ? (
                          network ? (
                            module === 'feed' ? (
                              <FeedScreen
                                openPostId={openPostId}
                                onPostOpened={() => setOpenPostId(null)}
                                openTag={feedTag}
                                onTagOpened={clearFeedTag}
                              />
                            ) : (
                              <ContentScreen
                                openPostId={openPostId}
                                onPostOpened={() => setOpenPostId(null)}
                              />
                            )
                          ) : (
                            // Work space: posts belong to the linked network profile (own cache, live refresh).
                            <NetworkProvider>
                              <InsightsBeacon />
                              {module === 'feed' ? (
                                <FeedScreen
                                  workSpace
                                  openPostId={openPostId}
                                  onPostOpened={() => setOpenPostId(null)}
                                />
                              ) : (
                                <ContentScreen
                                  workSpace
                                  openPostId={openPostId}
                                  onPostOpened={() => setOpenPostId(null)}
                                />
                              )}
                            </NetworkProvider>
                          )
                        ) : module === 'insights' ? (
                          network ? (
                            <InsightsScreen />
                          ) : (
                            // Work space: its own cache and live refresh for the linked network profile.
                            <NetworkProvider>
                              <InsightsScreen workSpace />
                            </NetworkProvider>
                          )
                        ) : module === 'home' ? (
                          // A work account: MySpace reads the linked network profile when there is
                          // one (in the two-account app it opens in the network account instead).
                          <NetworkProvider>
                            <MySpaceScreen {...mySpaceProps} network={false} />
                          </NetworkProvider>
                        ) : module === 'meetings' ? (
                          <CalendarScreen
                            me={me}
                            directory={directory}
                            conversations={conversations ?? []}
                            isAdmin={isAdmin}
                            onOpenConversation={openConversation}
                            focus={focusMeeting}
                          />
                        ) : module === 'contacts' ? (
                          <ContactsScreen
                            onOther={(userId, action) =>
                              openTarget({ space: there, type: 'person', userId, action })
                            }
                            onMessage={(id) => void messagePerson(id)}
                            onCall={(id, media) => void callPerson(id, media)}
                          />
                        ) : module === 'team-status' ? (
                          <TeamStatusScreen
                            onMessage={(id) => void messagePerson(id)}
                            onCall={(id) => void callPerson(id, 'audio')}
                            canCall={state.online && callsCtx.config?.enabled !== false}
                          />
                        ) : module === 'calls' ? (
                          <CallsScreen
                            onOther={(conversationId, a) =>
                              openTarget({
                                space: there,
                                type: a.call ? 'callback' : 'message',
                                conversationId,
                                media: a.call,
                              })
                            }
                            onOpenConversation={openConversation}
                            onSeen={missedCalls.markSeen}
                            missedCount={missedCalls.count}
                            onOpenRecord={openCallRecord}
                          />
                        ) : module === 'call-records' && network ? (
                          // A SampConnect Network-only account has no organization to keep recordings.
                          <main className="flex min-w-0 flex-1 items-center justify-center p-6">
                            <StateView
                              state="empty"
                              title="Recordings live in a work workspace"
                              description="Call recordings, transcripts and notes are kept by your organization. Sign in to your work account to see them."
                            />
                          </main>
                        ) : module === 'call-records' ? (
                          <CallRecordsScreen
                            me={me}
                            directory={directory}
                            online={state.online}
                            initialRecordId={callRecordId}
                            onOpenConversation={openConversation}
                          />
                        ) : module === 'settings-recording' ? (
                          <CallRecordingSettings onOpenModule={(m) => setModule(m)} />
                        ) : module === 'recordings' ? (
                          <RecordingsScreen
                            me={me}
                            directory={directory}
                            isAdmin={isAdmin}
                            online={state.online}
                            onOpenConversation={openConversation}
                          />
                        ) : module === 'business-inbox' &&
                          navModules.some((m) => m.id === module) ? (
                          <ClientInboxScreen
                            me={me}
                            directory={directory}
                            role={session!.user.role}
                            focusId={inboxFocus}
                            onFocusHandled={() => setInboxFocus(null)}
                            canShareProducts={business.modules.includes('catalog')}
                            canShareBookings={business.modules.includes('bookings')}
                            manages={managesBusiness(business, 'inbox')}
                            onOpenTicket={
                              business.modules.includes('support')
                                ? (id) => {
                                    setBusinessFocus({ section: 'support-desk', id });
                                    setModule('support-desk');
                                  }
                                : undefined
                            }
                            onOpenCrmContact={
                              business.modules.includes('crm')
                                ? (id) => {
                                    setCrmFocus(id);
                                    setModule('crm');
                                  }
                                : undefined
                            }
                          />
                        ) : module === 'crm' && navModules.some((m) => m.id === module) ? (
                          <CrmScreen
                            me={me}
                            focusContactId={crmFocus}
                            onFocusHandled={() => setCrmFocus(null)}
                            showOrders={business.modules.includes('orders')}
                            showPoints={business.modules.includes('loyalty')}
                            onOpenOrder={(id) => {
                              setOrderFocus(id);
                              setModule('orders');
                            }}
                            onOpenTicket={
                              business.modules.includes('support')
                                ? (id) => {
                                    setBusinessFocus({ section: 'support-desk', id });
                                    setModule('support-desk');
                                  }
                                : undefined
                            }
                            showBookings={business.modules.includes('bookings')}
                            onOpenBooking={(id) => {
                              setBookingFocus(id);
                              setModule('bookings');
                            }}
                          />
                        ) : module === 'business-reports' &&
                          navModules.some((m) => m.id === module) ? (
                          <ReportsScreen
                            focusId={businessFocusOf('business-reports')}
                            onFocusHandled={clearBusinessFocus}
                            onOpenSection={(id) =>
                              navModules.some((m) => m.id === id)
                                ? () => setModule(id as ModuleId)
                                : undefined
                            }
                          />
                        ) : module === 'support-desk' && navModules.some((m) => m.id === module) ? (
                          <SupportDeskScreen
                            focusId={businessFocusOf('support-desk')}
                            onFocusHandled={clearBusinessFocus}
                            onOpenCrmContact={
                              business.modules.includes('crm')
                                ? (id) => {
                                    setCrmFocus(id);
                                    setModule('crm');
                                  }
                                : undefined
                            }
                          />
                        ) : module === 'business-integrations' &&
                          navModules.some((m) => m.id === module) ? (
                          <IntegrationsScreen
                            focusId={businessFocusOf('business-integrations')}
                            onFocusHandled={clearBusinessFocus}
                            onOpenCrmContact={
                              business.modules.includes('crm')
                                ? (id) => {
                                    setCrmFocus(id);
                                    setModule('crm');
                                  }
                                : undefined
                            }
                          />
                        ) : module === 'loyalty' && navModules.some((m) => m.id === module) ? (
                          <LoyaltyScreen
                            focusId={businessFocusOf('loyalty')}
                            onFocusHandled={clearBusinessFocus}
                            onOpenCrmContact={
                              business.modules.includes('crm')
                                ? (id) => {
                                    setCrmFocus(id);
                                    setModule('crm');
                                  }
                                : undefined
                            }
                          />
                        ) : module === 'bookings' && navModules.some((m) => m.id === module) ? (
                          <BookingsScreen
                            focusId={bookingFocus}
                            onFocusHandled={clearBookingFocus}
                            onOpenOrder={
                              business.modules.includes('orders')
                                ? (id) => {
                                    setOrderFocus(id);
                                    setModule('orders');
                                  }
                                : undefined
                            }
                            onOpenCrmContact={
                              business.modules.includes('crm')
                                ? (id) => {
                                    setCrmFocus(id);
                                    setModule('crm');
                                  }
                                : undefined
                            }
                          />
                        ) : module === 'catalog' && navModules.some((m) => m.id === module) ? (
                          <CatalogScreen
                            onOpenIntegrations={
                              navModules.some((m) => m.id === 'integrations')
                                ? () => setModule('integrations')
                                : undefined
                            }
                          />
                        ) : module === 'orders' && navModules.some((m) => m.id === module) ? (
                          <OrdersScreen
                            canManage={managesBusiness(business, 'orders')}
                            focusId={orderFocus}
                            onFocusHandled={clearOrderFocus}
                            onOpenCatalogue={
                              business.modules.includes('catalog')
                                ? () => setModule('catalog')
                                : undefined
                            }
                            onOpenCrmContact={
                              business.modules.includes('crm')
                                ? (id) => {
                                    setCrmFocus(id);
                                    setModule('crm');
                                  }
                                : undefined
                            }
                          />
                        ) : module === 'broadcasts' && navModules.some((m) => m.id === module) ? (
                          <BroadcastsScreen
                            canManage={managesBusiness(business, 'broadcasts')}
                            focusId={broadcastFocus}
                            onFocusHandled={clearBroadcastFocus}
                            onOpenIntegrations={
                              navModules.some((m) => m.id === 'integrations')
                                ? () => setModule('integrations')
                                : undefined
                            }
                            onOpenCrmContact={
                              business.modules.includes('crm')
                                ? (id) => {
                                    setCrmFocus(id);
                                    setModule('crm');
                                  }
                                : undefined
                            }
                          />
                        ) : module === 'automation' && navModules.some((m) => m.id === module) ? (
                          <AutomationScreen
                            focusId={workflowFocus}
                            onFocusHandled={clearWorkflowFocus}
                            onOpenCrmContact={
                              business.modules.includes('crm')
                                ? (id) => {
                                    setCrmFocus(id);
                                    setModule('crm');
                                  }
                                : undefined
                            }
                          />
                        ) : module === 'chatbot' && navModules.some((m) => m.id === module) ? (
                          <ChatbotScreen
                            onOpenWebsites={
                              business.modules.includes('webchat')
                                ? () => setModule('webchat')
                                : undefined
                            }
                          />
                        ) : module === 'webchat' && navModules.some((m) => m.id === module) ? (
                          <WebchatScreen
                            onOpenChatbots={
                              business.modules.includes('chatbot')
                                ? () => setModule('chatbot')
                                : undefined
                            }
                          />
                        ) : module === 'campaigns' && navModules.some((m) => m.id === module) ? (
                          <CampaignsScreen
                            onOpenBroadcast={
                              business.modules.includes('broadcasts')
                                ? (id) => {
                                    setBroadcastFocus(id);
                                    setModule('broadcasts');
                                  }
                                : undefined
                            }
                            onOpenWorkflow={
                              business.modules.includes('automation')
                                ? (id) => {
                                    setWorkflowFocus(id);
                                    setModule('automation');
                                  }
                                : undefined
                            }
                          />
                        ) : module === 'business-profile' &&
                          navModules.some((m) => m.id === module) ? (
                          <BusinessProfileScreen />
                        ) : module === 'business-access' &&
                          navModules.some((m) => m.id === module) ? (
                          <BusinessAccessPanel />
                        ) : module === 'tasks' || module === 'approvals' ? (
                          <TasksScreen
                            key={module}
                            mode={module}
                            me={me}
                            directory={directory}
                            conversations={conversations ?? []}
                            onOpenConversation={openConversation}
                            onOpenApprovals={() => setModule('approvals')}
                          />
                        ) : module === 'my-calendy' ? (
                          <CalendyScreen
                            directory={directory}
                            conversations={conversations ?? []}
                            network={network}
                            focus={calendyFocus}
                            onFocusHandled={clearCalendyFocus}
                            onOpenMeeting={(meetingId, startsAt) => {
                              setFocusMeeting({ meetingId, startsAt });
                              setModule('meetings');
                            }}
                            onOpenBirthday={openBirthday}
                            onOpenJourney={(id) => openJourney({ section: 'goals', id })}
                            onScheduleMeeting={network ? undefined : () => setScheduleIn('')}
                          />
                        ) : module === 'journey' ? (
                          <JourneyScreen focus={journeyFocus} onFocusHandled={clearJourneyFocus} />
                        ) : module === 'knowledge' ? (
                          <KnowledgeScreen
                            focusId={noteFocus}
                            onFocused={clearNoteFocus}
                            account={view.dual ? here : null}
                            onAccount={(space) => {
                              setKhAccount(space);
                              openTarget({ space, type: 'module', module: 'knowledge' });
                            }}
                          />
                        ) : module === 'projects' ? (
                          <ProjectsScreen
                            me={me}
                            directory={directory}
                            onOpenConversation={openConversation}
                            focusId={workFocus}
                            onFocused={clearWorkFocus}
                          />
                        ) : module === 'ai' && navModules.some((m) => m.id === 'ai') ? (
                          <AiScreen
                            ai={ai}
                            conversations={conversations ?? []}
                            notifications={notifications.items ?? []}
                            me={me}
                            directory={directory}
                            onOpenConversation={openConversation}
                          />
                        ) : module === 'integrations' &&
                          navModules.some((m) => m.id === 'integrations') ? (
                          <IntegrationHubScreen online={state.online} />
                        ) : module === 'apps' ? (
                          <MyApplicationsScreen
                            online={state.online}
                            focusId={workFocus}
                            onFocused={clearWorkFocus}
                          />
                        ) : module === 'apps-admin' &&
                          navModules.some((m) => m.id === 'apps-admin') ? (
                          <AppsAdminScreen online={state.online} />
                        ) : module === 'billing' && navModules.some((m) => m.id === 'billing') ? (
                          <BillingScreen />
                        ) : module === 'branding' && navModules.some((m) => m.id === 'branding') ? (
                          <BrandingScreen />
                        ) : module === 'admin' && navModules.some((m) => m.id === 'admin') ? (
                          <AdminScreen onOpenModule={selectModule} />
                        ) : module === 'compliance' && complianceMe ? (
                          <ComplianceScreen
                            me={complianceMe}
                            conversations={conversations ?? []}
                            directory={directory}
                            myId={me}
                            online={state.online}
                          />
                        ) : module === 'platform' && platformRole ? (
                          <ConsoleMoved />
                        ) : module === 'search' ? (
                          <SearchScreen
                            conversations={conversations ?? []}
                            me={me}
                            directory={directory}
                            initialQuery={searchSeed}
                            onOpenConversation={openConversation}
                            onOpenMessage={(conversationId, messageId, threadRoot) => {
                              setModule('messages');
                              setActiveId(conversationId);
                              if (threadRoot) setTimeout(() => setThreadRootId(threadRoot), 200);
                              if (messageId) focusMessage(messageId);
                            }}
                            onMessagePerson={(userId) => void messagePerson(userId)}
                            onOpenTask={(taskId) => {
                              setModule('tasks');
                              openWorkItem({ taskId });
                            }}
                            onOpenNote={(itemId) => {
                              setNoteFocus(itemId);
                              setModule('knowledge');
                            }}
                            onOpenEvent={(e) => {
                              setCalendyFocus(e);
                              setModule('my-calendy');
                            }}
                            onOpenVaultFile={(fileId) => {
                              setVaultOpen({ fileId });
                              setModule('vault');
                            }}
                            onOpenGame={(gameId) => {
                              setGameOpen({ gameId, daily: false });
                              setModule('games');
                            }}
                            onOpenAchievements={() => {
                              setCelebrationFocus(null);
                              setCelebrationTab('achievements');
                              setModule('celebrations');
                            }}
                            onOpenMeeting={(m) => {
                              setFocusMeeting(m);
                              setModule('meetings');
                            }}
                          />
                        ) : isPersonalPanel(module) ? (
                          <SettingsPanel
                            tab={module}
                            callTest={module === 'settings-calls' && callTest}
                          />
                        ) : module === 'help' ? (
                          <HelpCenter
                            myName={session!.user.displayName}
                            isAdmin={isAdmin}
                            online={state.online}
                            onAsk={(featureId) =>
                              openVoice({ view: 'write', kind: 'question', featureId })
                            }
                            onMine={() => openVoice({ view: 'mine' })}
                          />
                        ) : onHub ? (
                          <HubScreen
                            focus={hubFocus}
                            onFocus={setHubFocus}
                            onOpenChat={(id) => {
                              setActiveId(id);
                              setHubChat(true);
                            }}
                            onChats={() => setHubChat(true)}
                            onOpenIntegrations={
                              navModules.some((m) => m.id === 'integrations')
                                ? () => setModule('integrations')
                                : undefined
                            }
                            onOpenRecording={openCallRecord}
                          />
                        ) : module === 'voice' ? (
                          <VoiceScreen
                            focus={voiceFocus}
                            onFocus={setVoiceFocus}
                            onHelp={() => setModule('help')}
                          />
                        ) : module === 'analytics' ? (
                          <AnalyticsScreen
                            me={me}
                            isAdmin={isAdmin}
                            directory={directory}
                            onOpenConversation={openConversation}
                            onOpenModule={selectModule}
                          />
                        ) : module === 'vault' ? (
                          <VaultScreen
                            conversations={conversations ?? []}
                            me={me}
                            directory={directory}
                            accounts={
                              view.dual
                                ? {
                                    here,
                                    onSwitch: () => {
                                      queueOpen(there, { type: 'module', module: 'vault' });
                                      if (network) enterWork();
                                      else void openNetwork();
                                    },
                                  }
                                : null
                            }
                            open={vaultOpen}
                            onOpened={clearVaultOpen}
                            onShare={(conversationId, files) => {
                              setModule('messages');
                              dropOnChat(conversationId, {
                                vault: files.map((f) => ({
                                  attachmentId: f.attachmentId,
                                  fileName: f.fileName,
                                  mimeType: f.mimeType,
                                  sizeBytes: f.sizeBytes,
                                  fromVault: true,
                                })),
                              });
                            }}
                            onOpenMessage={(conversationId, messageId) => {
                              setModule('messages');
                              setActiveId(conversationId);
                              if (messageId) focusMessage(messageId);
                            }}
                          />
                        ) : module === 'storage' ? (
                          // These two pages have no scroll area of their own: the wrapper scrolls.
                          <main className="min-w-0 flex-1 overflow-y-auto">
                            <StorageScreen
                              onOpenChat={(conversationId) => {
                                setModule('messages');
                                setActiveId(conversationId);
                              }}
                            />
                          </main>
                        ) : module === 'chat-management' ? (
                          <main className="min-w-0 flex-1 overflow-y-auto">
                            <ChatManagementScreen
                              conversations={conversations ?? []}
                              me={me}
                              directory={directory}
                              bookmarks={bookmarks}
                              onOpenChat={(conversationId) => {
                                setModule('messages');
                                setActiveId(conversationId);
                              }}
                              onOpenModule={(m) => setModule(m)}
                            />
                          </main>
                        ) : module === 'saved' ? (
                          <SavedScreen
                            api={bookmarks}
                            conversations={conversations ?? []}
                            me={me}
                            directory={directory}
                            onOpen={(b) => {
                              setModule('messages');
                              setActiveId(b.conversationId);
                              focusMessage(b.messageId);
                            }}
                          />
                        ) : module === 'notifications' ? (
                          <NotificationsScreen
                            onOpenOther={(n) => openTarget(notificationTargetOf(n, there))}
                            api={notifications}
                            conversations={conversations ?? []}
                            me={me}
                            directory={directory}
                            onOpen={(n) => openTarget(notificationTargetOf(n, here))}
                          />
                        ) : mod.built ? (
                          <ConversationWorkProvider
                            // Tasks, approvals and module records are organization-only.
                            conversationId={network ? null : (active?.conversationId ?? null)}
                            me={me}
                          >
                            <div
                              className={cn(
                                'relative h-full min-w-0 pb-16 md:pb-0 lg:block lg:w-[var(--sc-list-w)] lg:shrink-0',
                                active || supportChat ? 'hidden' : 'block w-full',
                                active && (listHidden || focusOn) && 'lg:hidden',
                              )}
                              style={{ ['--sc-list-w' as string]: `${listW}px` }}
                            >
                              <ResizeHandle
                                label="Resize chat list"
                                edge="right"
                                width={listW}
                                min={LIST_W.min}
                                onWidth={setListW}
                                onReset={() => setListW(LIST_W.initial)}
                                onCollapse={active ? () => setListHidden(true) : undefined}
                              />
                              <div className="flex h-full flex-col">
                                {module === 'channels' && hubShown ? (
                                  <button
                                    type="button"
                                    onClick={() => setHubChat(false)}
                                    className="flex h-10 shrink-0 items-center gap-2 border-b border-r border-border bg-surface px-4 text-label text-accent hover:bg-surface-raised"
                                  >
                                    <ArrowLeft className="size-4" aria-hidden /> Back to the feed
                                  </button>
                                ) : null}
                                <div className="min-h-0 flex-1">
                                  <ConversationList
                                    conversations={conversations}
                                    activeId={supportChat ? null : activeId}
                                    onSelect={selectChat}
                                    top={
                                      connect && module === 'messages' ? (
                                        <SupportRows
                                          chats={support.chats}
                                          active={supportChat?.panel ?? null}
                                          onOpen={setSupportPanel}
                                        />
                                      ) : null
                                    }
                                    onDropFiles={dropOnChat}
                                    me={me}
                                    directory={directory}
                                    unread={unread}
                                    onNew={() => setDialog('new')}
                                    onOpenPalette={() => setPalette(true)}
                                    filter={module === 'channels' ? 'channels' : 'all'}
                                    onMessagePerson={(id) => void messagePerson(id)}
                                    onOpenOther={(conversationId) =>
                                      openTarget({ space: there, type: 'message', conversationId })
                                    }
                                  />
                                </div>
                              </div>
                            </div>

                            <main
                              {...(active ? chatDrop.dropProps : {})}
                              className={cn(
                                'relative min-w-0 flex-1 flex-col md:pb-0 lg:flex',
                                // Connect hides its bottom bar while a chat is open
                                connect && (active || supportChat) ? 'pb-0' : 'pb-16',
                                active || supportChat ? 'flex' : 'hidden',
                                (dock || insideApp) && 'sc-side',
                              )}
                              style={
                                dock
                                  ? sideVars(dockSwitch.shown)
                                  : insideApp
                                    ? sideVars(insideApp)
                                    : undefined
                              }
                              data-side={dock ? dock.current : undefined}
                              data-switch={dock ? dockSwitch.phase : undefined}
                              data-late={dockSwitch.wave?.late ? '' : undefined}
                              data-own-theme={
                                active &&
                                (active.sharedTheme || chatThemes.perChat[active.conversationId])
                                  ? ''
                                  : undefined
                              }
                            >
                              {supportChat ? (
                                <SupportChatView
                                  key={supportChat.panel}
                                  chat={supportChat}
                                  onBack={() => setSupportPanel(null)}
                                  onChanged={support.reload}
                                  member={supportMember}
                                />
                              ) : active ? (
                                <>
                                  {dock ? (
                                    <>
                                      <SideBackdrop
                                        side={dockSwitch.shown}
                                        wave={dockSwitch.wave}
                                      />
                                      <SideBurst wave={dockSwitch.wave} />
                                    </>
                                  ) : null}
                                  <ChatDropOverlay
                                    dragging={chatDrop.dragging}
                                    blocked={dropBlocked}
                                    target={conversationTitle(active, me, directory)}
                                    policy={filePolicy}
                                  />
                                  <header className="@container relative z-20 flex h-[60px] shrink-0 items-center gap-1 border-b border-border bg-surface/40 px-4 backdrop-blur-xl sm:px-6">
                                    <button
                                      onClick={() => setActiveId(null)}
                                      aria-label="Back to conversations"
                                      className="-ml-1 rounded-sm p-1.5 text-text-muted hover:bg-surface-raised lg:hidden"
                                    >
                                      <ArrowLeft className="size-4" />
                                    </button>
                                    {active.business ? (
                                      <ChatPersonAvatar
                                        userId={null}
                                        name={active.business.name}
                                        src={null}
                                      />
                                    ) : active.kind === 'dm' ? (
                                      <ProfileButton
                                        userId={active.memberIds.find((id) => id !== me)}
                                      >
                                        <ChatPersonAvatar
                                          name={conversationTitle(active, me, directory)}
                                          src={avatarOf(
                                            active.memberIds.find((id) => id !== me),
                                            directory,
                                          )}
                                          userId={active.memberIds.find((id) => id !== me)}
                                        />
                                      </ProfileButton>
                                    ) : (
                                      <button
                                        type="button"
                                        onClick={() => openGroupInfo(active.conversationId)}
                                        aria-label={`${conversationTitle(active, me, directory)}, group info`}
                                        data-testid="chat-header-group-icon"
                                        className="rounded-full transition hover:scale-105 hover:ring-2 hover:ring-accent/60"
                                      >
                                        <GroupIconView
                                          icon={active.icon}
                                          kind={active.kind}
                                          size={34}
                                        />
                                      </button>
                                    )}
                                    <div
                                      className={cn(
                                        active.business && 'pointer-events-none',
                                        // Room for the name: the icons sit close together instead. On a
                                        // phone the name gives way so the ⋮ menu and bell stay on screen.
                                        'ml-2 mr-1 min-w-[6rem] flex-1 @[36rem]:min-w-[10rem]',
                                        'cursor-pointer rounded-md transition hover:opacity-85',
                                      )}
                                      role={active.business ? undefined : 'button'}
                                      tabIndex={active.business ? undefined : 0}
                                      // Groups and channels: the visible name and subtitle are the
                                      // accessible name (axe label-content-name-mismatch).
                                      aria-label={
                                        dmOther && !active.business
                                          ? `${nameOf(dmOther, directory)}, open profile`
                                          : undefined
                                      }
                                      title={!dmOther ? 'Open group info' : undefined}
                                      data-testid="chat-header-person"
                                      data-shortcut="chat.info"
                                      onClick={
                                        dmOther
                                          ? () => previewFromHeader(dmOther)
                                          : () => openGroupInfo(active.conversationId)
                                      }
                                      onKeyDown={(e) => {
                                        if (e.key === 'Enter' || e.key === ' ') {
                                          e.preventDefault();
                                          if (dmOther) previewFromHeader(dmOther);
                                          else openGroupInfo(active.conversationId);
                                        }
                                      }}
                                    >
                                      <div className="flex min-w-0 items-center gap-1.5">
                                        <h1 className="truncate font-display text-h3 text-text">
                                          {conversationTitle(active, me, directory)}
                                          {dmOther ? <BlueTick userId={dmOther} /> : null}
                                        </h1>
                                        {dock ? (
                                          <SharedAppMarks apps={dock.shared} />
                                        ) : active.kind === 'dm' ? (
                                          <CompanyAppBadges
                                            userId={active.memberIds.find((id) => id !== me)}
                                          />
                                        ) : null}
                                      </div>
                                      <div className="h-4 min-w-0 text-meta text-text-subtle">
                                        {typingNames.length ? (
                                          <TypingIndicator
                                            names={typingNames}
                                            direct={active.kind === 'dm'}
                                          />
                                        ) : (
                                          <span className="block truncate">
                                            {active.business ? (
                                              t('Business account')
                                            ) : active.kind === 'dm' ? (
                                              <DmSubtitle
                                                userId={active.memberIds.find((id) => id !== me)}
                                                directory={directory}
                                                apps={dock?.shared}
                                              />
                                            ) : active.kind === 'group' ? (
                                              // WhatsApp-style: who is in it (tap for group info).
                                              [
                                                'You',
                                                ...active.memberIds
                                                  .filter((id) => id !== me)
                                                  .map((id) => nameOf(id, directory)),
                                              ].join(', ')
                                            ) : (
                                              (active.topic ?? `${active.memberIds.length} members`)
                                            )}
                                          </span>
                                        )}
                                      </div>
                                    </div>
                                    <DisappearingBadge conversation={active} />
                                    <Tooltip
                                      content={
                                        <ShortcutHint
                                          label="Search in this chat"
                                          id="chat.search"
                                        />
                                      }
                                      side="bottom"
                                    >
                                      <button
                                        type="button"
                                        aria-label="Search in this chat"
                                        aria-pressed={chatSearch}
                                        data-testid="chat-search-button"
                                        data-shortcut="chat.search"
                                        onClick={() => setChatSearch(!chatSearch)}
                                        className={cn(
                                          'rounded-sm p-1.5 text-text-muted hover:bg-surface-raised hover:text-text',
                                          chatSearch && 'bg-accent-soft text-accent',
                                        )}
                                      >
                                        <Search className="size-4" />
                                      </button>
                                    </Tooltip>
                                    {/* A narrow chat (details panel open) keeps the name readable: the
                                sync status steps aside; Sync Center is also in Search or jump
                                to). Chat-level actions are in the ⋮ menu, once each. */}
                                    <button
                                      onClick={() => setDialog('sync')}
                                      aria-label="Open Sync Center"
                                      className="@max-[38rem]:hidden"
                                    >
                                      <ConnectivityIndicator
                                        state={state.connectivity}
                                        queued={state.queued + state.pendingActions}
                                        compact
                                      />
                                    </button>
                                    {active.business ? null : (
                                      <CallButtons
                                        conversation={active}
                                        offline={offline}
                                        readOnly={readOnly}
                                      />
                                    )}
                                    <PinsMenu
                                      messages={messages ?? []}
                                      me={me}
                                      directory={directory}
                                      onJump={(m) => setHighlightId(m.messageId)}
                                      canUnpin={!readOnly && !offline}
                                      onUnpin={(m) => void pin(m, false)}
                                    />
                                    <NotifyLevelMenu conversation={active} offline={offline} />
                                    <ChatMoreMenu
                                      conversation={active}
                                      onSchedule={
                                        network
                                          ? undefined
                                          : () => setScheduleIn(active.conversationId)
                                      }
                                      scheduleBlocked={
                                        offline
                                          ? 'Scheduling needs a connection'
                                          : readOnly
                                            ? 'This chat is read-only'
                                            : null
                                      }
                                      onTheme={() =>
                                        openAppearanceStudio({
                                          section: 'chat',
                                          conversationId: active.conversationId,
                                        })
                                      }
                                      onExport={() => setExportOpen(true)}
                                      exportBlocked={offline ? 'Export needs a connection' : null}
                                    />
                                    {exportOpen ? (
                                      <ChatExportDialog
                                        open={exportOpen}
                                        onOpenChange={setExportOpen}
                                        conversationId={active.conversationId}
                                        title={
                                          active.kind === 'dm'
                                            ? conversationTitle(active, me, directory)
                                            : `#${conversationTitle(active, me, directory)}`
                                        }
                                      />
                                    ) : null}
                                    <Tooltip
                                      content={listHidden ? 'Show chat list' : 'Hide chat list'}
                                      side="bottom"
                                    >
                                      <button
                                        onClick={() => setListHidden(!listHidden)}
                                        aria-label={
                                          listHidden ? 'Show chat list' : 'Hide chat list'
                                        }
                                        aria-pressed={!listHidden}
                                        data-testid="toggle-chat-list"
                                        className={cn(
                                          'hidden rounded-sm p-1.5 text-text-muted hover:bg-surface-raised hover:text-text',
                                          !focusOn && 'lg:block',
                                        )}
                                      >
                                        {listHidden ? (
                                          <PanelLeftOpen className="size-4" />
                                        ) : (
                                          <PanelLeftClose className="size-4" />
                                        )}
                                      </button>
                                    </Tooltip>
                                    <Tooltip
                                      content={
                                        focusOn ? 'Exit full screen (Esc)' : 'Full screen chat'
                                      }
                                      side="bottom"
                                    >
                                      <button
                                        onClick={() => setChatFocus(!focusOn)}
                                        aria-label={
                                          focusOn ? 'Exit full screen chat' : 'Full screen chat'
                                        }
                                        aria-pressed={focusOn}
                                        data-testid="chat-focus"
                                        className="hidden rounded-sm p-1.5 text-text-muted hover:bg-surface-raised hover:text-text md:block"
                                      >
                                        {focusOn ? (
                                          <Minimize2 className="size-4" />
                                        ) : (
                                          <Maximize2 className="size-4" />
                                        )}
                                      </button>
                                    </Tooltip>
                                    <Tooltip
                                      content={panelOpen ? 'Hide details' : 'Show details'}
                                      side="bottom"
                                    >
                                      <button
                                        onClick={() => setPanelOpen(!panelOpen)}
                                        aria-label={panelOpen ? 'Hide details' : 'Show details'}
                                        data-testid="toggle-details"
                                        className={cn(
                                          'hidden rounded-sm p-1.5 text-text-muted hover:bg-surface-raised hover:text-text',
                                          !focusOn && 'min-[1400px]:block',
                                        )}
                                      >
                                        {panelOpen ? (
                                          <PanelRightClose className="size-4" />
                                        ) : (
                                          <PanelRightOpen className="size-4" />
                                        )}
                                      </button>
                                    </Tooltip>
                                  </header>
                                  {active.business ? (
                                    <BusinessChatBar business={active.business} />
                                  ) : dmOther ? (
                                    <AccountStatusBar userId={dmOther} />
                                  ) : null}
                                  {chatSearch ? (
                                    <ChatSearchBar
                                      // Its own key: the Timeline below is keyed by the chat id, and two
                                      // siblings with the same key left old search bars on screen.
                                      key={`search-${active.conversationId}`}
                                      messages={messages ?? []}
                                      directory={directory}
                                      me={me}
                                      onJump={jumpToMessage}
                                      onClose={() => setChatSearch(false)}
                                    />
                                  ) : null}
                                  <LiveCallBanner
                                    conversation={active}
                                    directory={directory}
                                    offline={offline}
                                  />
                                  {state.failed > 0 ? (
                                    <button
                                      onClick={() => setDialog('sync')}
                                      className="border-b border-danger/30 bg-danger/10 px-6 py-2 text-left text-meta text-danger"
                                    >
                                      {state.failed} message{state.failed === 1 ? '' : 's'} couldn’t
                                      be sent. Open the Sync Center to retry.
                                    </button>
                                  ) : null}
                                  {dock ? (
                                    <ChatDock dock={dock} sw={dockSwitch} name={personName} />
                                  ) : null}
                                  <ChatTabsBar
                                    tab={tabHere}
                                    onTab={(tab) => setChatTab({ id: active.conversationId, tab })}
                                    social={!dock && sides?.mode === 'social'}
                                    trailing={
                                      dock ? (
                                        dock.current === 'social' ? (
                                          <DockPrivacyNote />
                                        ) : null
                                      ) : sides ? (
                                        <>
                                          {sides.mode === 'social' && sides.canSwitch ? (
                                            <SocialPrivacyNote />
                                          ) : null}
                                          {sides.canSwitch ? (
                                            <ChatModeToggle
                                              key={active.conversationId}
                                              sides={sides}
                                              onOpen={(t) => openTarget(t)}
                                            />
                                          ) : (
                                            <SocialOnlyChip />
                                          )}
                                        </>
                                      ) : null
                                    }
                                  />
                                  {tabHere !== 'chat' ? (
                                    <ChatTabPanel
                                      tab={tabHere}
                                      conversationId={active.conversationId}
                                      title={conversationTitle(active, me, directory)}
                                      directory={directory}
                                    />
                                  ) : null}
                                  {/* The conversation stays mounted under the other tabs, so the
                                scroll position and the draft are where you left them. */}
                                  <div className={tabHere === 'chat' ? 'contents' : 'hidden'}>
                                    {dock ? <SideStatus side={dock.current} /> : null}
                                    <Timeline
                                      emptyState={
                                        dock && dock.current !== 'social' ? (
                                          <SideEmptyState
                                            side={dock.current}
                                            name={personName.split(' ')[0] ?? ''}
                                          />
                                        ) : sides?.mode === 'social' && sides.canSwitch ? (
                                          <SocialEmptyState group={active.kind === 'group'} />
                                        ) : undefined
                                      }
                                      key={active.conversationId}
                                      conversation={active}
                                      messages={chatMessages}
                                      allMessages={messages}
                                      receipts={receipts}
                                      unread={unreadLine.divider}
                                      me={me}
                                      directory={directory}
                                      onRetry={(id) => void engine.retry(id)}
                                      onDiscard={(id) => void engine.discard(id)}
                                      onRewrite={(m) => {
                                        composerRef.current?.write(m.content.text);
                                        void engine.discard(m.clientMessageId);
                                      }}
                                      pendingReactions={pendingReactions}
                                      onReact={(m, emoji, add) => {
                                        if (m.messageId)
                                          void engine.react(
                                            {
                                              messageId: m.messageId,
                                              conversationId: m.conversationId,
                                            },
                                            emoji,
                                            add ? 'add' : 'remove',
                                          );
                                      }}
                                      onReply={(m) => setReplyTo(m)}
                                      actions={messageActions}
                                      onOpenForwarded={openForwarded}
                                      replyCounts={replyCounts}
                                      onOpenThread={(m) => setThreadRootId(m.messageId)}
                                      highlightId={highlightId}
                                      focusId={focusId?.id}
                                      onLoadOlder={() => engine.loadOlder(active.conversationId)}
                                      canModerate={canModerate}
                                      offline={offline}
                                      onOpenMeeting={(meta: MeetingSystemMetadata) => {
                                        setFocusMeeting({
                                          meetingId: meta.meetingId,
                                          startsAt: meta.startsAt,
                                        });
                                        setModule('meetings');
                                      }}
                                      onCreateTask={
                                        offline || readOnly || network
                                          ? undefined
                                          : (m) =>
                                              setWorkDialog({
                                                kind: 'task',
                                                source: {
                                                  conversation: active,
                                                  messageId: m.messageId,
                                                  text: m.content.text,
                                                },
                                              })
                                      }
                                      onRequestApproval={
                                        offline || readOnly || network
                                          ? undefined
                                          : (m) =>
                                              setWorkDialog({
                                                kind: 'approval',
                                                source: {
                                                  conversation: active,
                                                  messageId: m.messageId,
                                                  text: m.content.text,
                                                },
                                              })
                                      }
                                    />
                                    {/* Typing dots float over the bottom of the conversation, where the
                                    next message will land (no layout jump when they come and go). */}
                                    <div className={cn('pointer-events-none h-0', CHAT_GUTTER)}>
                                      <div className="relative h-0">
                                        <div className="absolute bottom-2 left-0">
                                          <TypingBubble
                                            people={typingPeople}
                                            direct={active.kind === 'dm'}
                                          />
                                        </div>
                                      </div>
                                    </div>
                                    <ScheduledBar items={scheduled.items} offline={offline} />
                                    <CreatePollDialog
                                      open={pollOpen}
                                      onOpenChange={setPollOpen}
                                      conversationId={active.conversationId}
                                    />
                                    <GamesDialog
                                      open={gamesOpen}
                                      onOpenChange={setGamesOpen}
                                      conversation={active}
                                      me={me}
                                      directory={directory}
                                      onOpenGame={jumpToMessage}
                                    />
                                    <GreetingComposerDialog
                                      open={greetingOpen}
                                      onOpenChange={setGreetingOpen}
                                      offline={offline}
                                      senderName={nameOf(me, directory).split(' ')[0] ?? ''}
                                      recipientName={
                                        active.kind === 'dm'
                                          ? conversationTitle(active, me, directory).split(' ')[0]
                                          : null
                                      }
                                      onSend={async (card, text) => {
                                        const reply = replyTo?.messageId ?? null;
                                        setReplyTo(null);
                                        await engine.compose(active.conversationId, text, {
                                          replyToMessageId: reply,
                                          greeting: card,
                                        });
                                      }}
                                    />
                                    <StickerDialog
                                      open={!!stickerOpen}
                                      mode={stickerOpen || 'library'}
                                      onOpenChange={(o) => setStickerOpen(o ? stickerOpen : false)}
                                      onCreateAvatar={() => setModule('avatar')}
                                      onSend={async (text, choice) => {
                                        const reply = replyTo?.messageId ?? null;
                                        setReplyTo(null);
                                        await engine.compose(active.conversationId, text, {
                                          replyToMessageId: reply,
                                          ...choice,
                                        });
                                      }}
                                    />
                                    <Composer
                                      placeholder={
                                        dock
                                          ? t('Message {name} in {app}', {
                                              name: personName.split(' ')[0] ?? '',
                                              app: sideName(dockSwitch.shown),
                                            })
                                          : `Message ${active.kind === 'dm' || active.kind === 'group' ? conversationTitle(active, me, directory) : '#' + conversationTitle(active, me, directory)}`
                                      }
                                      disabled={readOnly}
                                      disabledReason={
                                        blockedDm
                                          ? t(
                                              'You blocked {name}. Unblock them in My Safety & Privacy to message them.',
                                              { name: nameOf(dmOther!, directory) },
                                            )
                                          : disabledDm
                                            ? t(
                                                'SampConnect has permanently disabled this account.',
                                              )
                                            : active.archivedAt
                                              ? 'This conversation is archived.'
                                              : leftApp
                                                ? t(
                                                    'You and {name} are not both in {app}, so nobody can write here. You can read this chat, and write in SampConnect.',
                                                    {
                                                      name: personName.split(' ')[0] ?? '',
                                                      app: sideName(leftApp),
                                                    },
                                                  )
                                                : active.myReadOnly
                                                  ? 'You’re a guest in this project: you can read but not post.'
                                                  : announcementOnly
                                                    ? 'This is an announcement channel. Only moderators can post here.'
                                                    : 'Join this channel to send messages.'
                                      }
                                      noFiles={network}
                                      starters={
                                        active.kind === 'personal' || active.business
                                          ? undefined
                                          : {
                                              place: active.kind === 'dm' ? 'chat' : 'group',
                                              // Work talk first where people meet as colleagues.
                                              first:
                                                active.kind === 'dm' && !network
                                                  ? 'professional'
                                                  : undefined,
                                              fresh: newChat,
                                            }
                                      }
                                      onCreatePoll={() => setPollOpen(true)}
                                      onGames={() => setGamesOpen(true)}
                                      onGreeting={() => setGreetingOpen(true)}
                                      cardNames={{
                                        from: nameOf(me, directory).split(' ')[0],
                                        ...(active.kind === 'dm'
                                          ? {
                                              to: conversationTitle(active, me, directory).split(
                                                ' ',
                                              )[0],
                                            }
                                          : {}),
                                      }}
                                      onAvatarSticker={() => setStickerOpen('library')}
                                      onCreative={async (text, creative) => {
                                        const reply = replyTo?.messageId ?? null;
                                        setReplyTo(null);
                                        await engine.compose(active.conversationId, text, {
                                          replyToMessageId: reply,
                                          creative,
                                        });
                                      }}
                                      onAvatar={
                                        featureUsable(myEntitlements, 'avatar.stickers')
                                          ? () => setStickerOpen('avatar')
                                          : undefined
                                      }
                                      onSchedule={
                                        network
                                          ? undefined
                                          : async (text, mentions, sendAt) => {
                                              const reply = replyTo?.messageId ?? null;
                                              try {
                                                await scheduledApi.create(
                                                  getAccessToken,
                                                  active.conversationId,
                                                  text,
                                                  mentions,
                                                  sendAt,
                                                  reply,
                                                );
                                                setReplyTo(null);
                                                void scheduled.refresh();
                                                toast({
                                                  title: 'Message scheduled',
                                                  description: sendAt.toLocaleString(undefined, {
                                                    weekday: 'short',
                                                    hour: 'numeric',
                                                    minute: '2-digit',
                                                  }),
                                                  tone: 'success',
                                                });
                                              } catch (e) {
                                                toast({
                                                  title: 'Couldn’t schedule',
                                                  description: (e as Error).message,
                                                  tone: 'danger',
                                                });
                                                throw e;
                                              }
                                            }
                                      }
                                      offline={offline}
                                      conversationId={active.conversationId}
                                      sendMark={
                                        dock ? (
                                          <SideTile side={dockSwitch.shown} size={24} />
                                        ) : undefined
                                      }
                                      handleRef={composerRef}
                                      dropZone="parent"
                                      gifs={{
                                        config: gifConfig,
                                        onSend: (item, caption) => {
                                          const reply = replyTo?.messageId ?? null;
                                          setReplyTo(null);
                                          changeGifs({ op: 'used', item });
                                          void engine.compose(active.conversationId, caption, {
                                            replyToMessageId: reply,
                                            gif: gifMessageFor(item),
                                          });
                                        },
                                      }}
                                      onSend={async (text, mentions, attachments, opts) => {
                                        const reply = replyTo?.messageId ?? null;
                                        setReplyTo(null);
                                        await engine.compose(active.conversationId, text, {
                                          mentions,
                                          replyToMessageId: reply,
                                          attachments,
                                          ...(opts?.temporary ? { temporary: opts.temporary } : {}),
                                          ...(opts?.gif ? { gif: opts.gif } : {}),
                                        });
                                      }}
                                      onLoop={async (loop) => {
                                        const reply = replyTo?.messageId ?? null;
                                        setReplyTo(null);
                                        await engine.compose(active.conversationId, '', {
                                          replyToMessageId: reply,
                                          loop,
                                        });
                                      }}
                                      loopMe={me}
                                      temporary
                                      members={mentionMembers}
                                      mentions={active.kind !== 'dm'}
                                      replyTo={
                                        replyTo
                                          ? {
                                              name:
                                                replyTo.senderId === me
                                                  ? 'yourself'
                                                  : senderNameOf(replyTo, directory),
                                              text:
                                                replyTo.content.text ||
                                                (gifOf(replyTo)
                                                  ? `GIF${gifOf(replyTo)!.title ? ` · ${gifOf(replyTo)!.title}` : ''}`
                                                  : `${replyTo.attachments?.length ?? 0} attachment(s)`),
                                            }
                                          : null
                                      }
                                      onCancelReply={() => setReplyTo(null)}
                                      onTyping={(t, doing) =>
                                        engine.setTyping(active.conversationId, t, doing)
                                      }
                                      prefill={prefill}
                                    />
                                  </div>
                                </>
                              ) : (
                                <div className="relative isolate flex flex-1 items-center justify-center p-6">
                                  <span aria-hidden className="sc-chat-paper -z-10" />
                                  <StateView
                                    state="empty"
                                    title={
                                      connect
                                        ? conversations?.length === 0
                                          ? 'No messages yet'
                                          : 'Choose a conversation'
                                        : conversations?.length === 0
                                          ? 'Your workspace is ready. Say the first hello!'
                                          : 'Who will you connect with today?'
                                    }
                                    description={
                                      connect
                                        ? 'You can write to everybody you are connected with. Find people in Network.'
                                        : conversations?.length === 0
                                          ? 'Start a direct message, a group, or a channel for your team.'
                                          : 'Choose a conversation from the list, or press Ctrl+K to jump to one.'
                                    }
                                  />
                                </div>
                              )}
                            </main>

                            {active && threadRoot ? (
                              <ThreadPanel
                                noFiles={network}
                                key={threadRoot.messageId}
                                root={threadRoot}
                                messages={messages ?? []}
                                conversation={active}
                                receipts={receipts}
                                me={me}
                                directory={directory}
                                offline={offline}
                                readOnly={readOnly || !threadsOn}
                                members={mentionMembers}
                                pendingReactions={pendingReactions}
                                onReact={(m, emoji, add) => {
                                  if (m.messageId)
                                    void engine.react(
                                      { messageId: m.messageId, conversationId: m.conversationId },
                                      emoji,
                                      add ? 'add' : 'remove',
                                    );
                                }}
                                actions={messageActions}
                                onRetry={(id) => void engine.retry(id)}
                                onDiscard={(id) => void engine.discard(id)}
                                onSend={async (
                                  text,
                                  mentions,
                                  attachments,
                                  replyToMessageId,
                                  alsoInChat,
                                ) => {
                                  await engine.compose(active.conversationId, text, {
                                    mentions,
                                    replyToMessageId,
                                    attachments,
                                    thread: { alsoInChat },
                                  });
                                }}
                                onSticker={
                                  readOnly
                                    ? undefined
                                    : async (text, choice, replyToMessageId, alsoInChat) => {
                                        await engine.compose(active.conversationId, text, {
                                          replyToMessageId,
                                          ...choice,
                                          thread: { alsoInChat },
                                        });
                                      }
                                }
                                onCreateAvatar={() => setModule('avatar')}
                                onLoop={
                                  readOnly
                                    ? undefined
                                    : async (loop, replyToMessageId, alsoInChat) => {
                                        await engine.compose(active.conversationId, '', {
                                          replyToMessageId,
                                          loop,
                                          thread: { alsoInChat },
                                        });
                                      }
                                }
                                onTyping={(t, doing) =>
                                  engine.setTyping(active.conversationId, t, doing)
                                }
                                onClose={() => setThreadRootId(null)}
                              />
                            ) : null}
                            <AnimatePresence>
                              {active && panelOpen && !focusOn && !threadRoot ? (
                                <div
                                  key="panel"
                                  className="relative hidden min-[1400px]:block min-[1400px]:w-[var(--sc-panel-w)] min-[1400px]:shrink-0"
                                  style={{ ['--sc-panel-w' as string]: `${panelW}px` }}
                                >
                                  <ResizeHandle
                                    label="Resize details"
                                    edge="left"
                                    width={panelW}
                                    min={PANEL_W.min}
                                    onWidth={setPanelW}
                                    onReset={() => setPanelW(PANEL_W.initial)}
                                    onCollapse={() => setPanelOpen(false)}
                                  />
                                  <ContextPanel
                                    conversation={active}
                                    me={me}
                                    directory={directory}
                                    onClose={() => setPanelOpen(false)}
                                    canManage={canModerate && !offline && !active.archivedAt}
                                    onEdit={
                                      (active.myRole === 'owner' ||
                                        active.myRole === 'moderator') &&
                                      !active.archivedAt &&
                                      active.kind !== 'dm'
                                        ? () => setEditingConversation(active)
                                        : undefined
                                    }
                                    onSetPostingPolicy={(policy) =>
                                      void pollsApi
                                        .setPostingPolicy(
                                          getAccessToken,
                                          active.conversationId,
                                          policy,
                                        )
                                        .then(() =>
                                          toast({
                                            title:
                                              policy === 'moderators'
                                                ? 'Only moderators can post now'
                                                : 'Everyone can post now',
                                            tone: 'success',
                                          }),
                                        )
                                        .catch((e: Error) =>
                                          toast({
                                            title: 'Couldn’t change that',
                                            description: e.message,
                                            tone: 'danger',
                                          }),
                                        )
                                    }
                                    onSetForwarding={(allowed) =>
                                      void pollsApi
                                        .setForwarding(
                                          getAccessToken,
                                          active.conversationId,
                                          allowed,
                                        )
                                        .then(() =>
                                          toast({
                                            title: allowed
                                              ? 'Forwarding is on'
                                              : 'Forwarding is off',
                                            tone: 'success',
                                          }),
                                        )
                                        .catch((e: Error) =>
                                          toast({
                                            title: 'Couldn’t change that',
                                            description: e.message,
                                            tone: 'danger',
                                          }),
                                        )
                                    }
                                    network={network}
                                    aiCard={
                                      !network && ai.status?.enabled !== false ? (
                                        <AiSummaryCard
                                          ai={ai}
                                          conversationId={active.conversationId}
                                          where={
                                            active.kind === 'dm'
                                              ? conversationTitle(active, me, directory)
                                              : `#${conversationTitle(active, me, directory)}`
                                          }
                                          me={me}
                                          directory={directory}
                                          canPost={!readOnly}
                                          onUseReply={(text) =>
                                            setPrefill({ text, nonce: Date.now() })
                                          }
                                        />
                                      ) : null
                                    }
                                  />
                                </div>
                              ) : null}
                            </AnimatePresence>
                          </ConversationWorkProvider>
                        ) : (
                          <main className="flex flex-1 items-center justify-center p-6 pb-20 md:pb-6">
                            <div className="max-w-md text-center">
                              <span className="mx-auto flex size-14 items-center justify-center rounded-xl border border-dashed border-border-strong text-text-subtle">
                                <mod.icon className="size-6" />
                              </span>
                              <h1 className="mt-5 font-display text-h2 text-text">{mod.label}</h1>
                              <Badge tone="planned" className="mt-3">
                                Planned · {mod.phase}
                              </Badge>
                              <p className="mt-4 text-label font-normal text-text-muted">
                                This module isn’t built yet. It’s listed so the navigation matches
                                the product plan, and nothing here is simulated.
                              </p>
                            </div>
                          </main>
                        )}
                      </SettingsFrame>
                    </KeepSections>
                  </div>
                </SectionFrame>

                <FeatureGuideHost isAdmin={isAdmin} isPlatform={!!platformRole} />
                <DownloadTray />
                <UpgradePrompt />
                <NotificationCenter
                  me={me}
                  activeConversationId={view.visible ? activeId : null}
                  messagesOpen={module === 'messages' && view.visible}
                  conversations={conversations ?? []}
                  onOpen={(t) => openTargetRef.current(t)}
                />
                {connect ? null : <PushPrompt />}
                {/* On the Connect side nobody is told that a friend came online (docs/notifications.md). */}
                {network ? null : <OnlineAlerts onMessage={(id) => void messagePerson(id)} />}
                <CallLayer
                  conversations={conversations ?? []}
                  me={me}
                  directory={directory}
                  onOpenRecord={openCallRecord}
                  onOpenConversation={(id) => {
                    setModule('messages');
                    setActiveId(id);
                  }}
                />
                <MeetingReminderToast onOpenConversation={openConversation} />
                <NewMeetingDialog
                  open={scheduleIn !== null}
                  onOpenChange={(o) => !o && setScheduleIn(null)}
                  me={me}
                  directory={directory}
                  conversationId={scheduleIn || undefined}
                  onCreated={(m) => {
                    setFocusMeeting({ meetingId: m.meetingId, startsAt: m.startsAt });
                    setModule('meetings');
                  }}
                />

                <CreateTaskDialog
                  open={workDialog?.kind === 'task'}
                  onOpenChange={(o) => {
                    if (o) return;
                    setWorkDialog(null);
                    setAiTaskKey(null);
                  }}
                  source={workDialog?.source ?? null}
                  me={me}
                  directory={directory}
                  onCreated={() => {
                    if (aiTaskKey) setAiTasksCreated((prev) => new Set(prev).add(aiTaskKey));
                  }}
                />
                <RequestApprovalDialog
                  open={workDialog?.kind === 'approval'}
                  onOpenChange={(o) => !o && setWorkDialog(null)}
                  source={workDialog?.source ?? null}
                  me={me}
                  directory={directory}
                />

                <IconCustomizer onOpenStudio={() => selectModule('settings-icons')} />
                {missingOpen ? (
                  <MoreSectionsDialog
                    missing={missing}
                    canManage={business.canManage}
                    userId={me}
                    onAccess={
                      navModules.some((m) => m.id === 'business-access')
                        ? () => {
                            setMissingOpen(false);
                            selectModule('business-access');
                          }
                        : undefined
                    }
                    onClose={() => setMissingOpen(false)}
                  />
                ) : null}
                {arranging ? (
                  <MenuOrderDialog
                    modules={menuModules}
                    isAdmin={isAdmin}
                    startSide={side}
                    onClose={() => setArranging(false)}
                  />
                ) : null}
                {connect ? (
                  <ConnectMobileNav
                    {...connectNav}
                    hidden={!!supportChat || (module === 'messages' && !!active)}
                  />
                ) : (
                  <MobileNav
                    onArrange={canArrangeMenu ? () => setArranging(true) : undefined}
                    moreSections={moreSections}
                    userName={directory.get(me)?.displayName ?? session!.user.displayName}
                    userAvatar={avatarOf(me, directory) ?? undefined}
                    network={network && !view.dual}
                    modules={sideMenu}
                    side={side}
                    switcher={sideSwitcher(true, 'py-0.5')}
                    active={module}
                    onSelect={selectModule}
                    unreadTotal={unreadTotal + (otherAccount ? sumUnread(otherAccount.unread) : 0)}
                    notificationCount={
                      notifications.unreadCount + (otherAccount?.notificationUnread ?? 0)
                    }
                    missedCalls={missedCalls.count + (otherAccount?.missedCalls ?? 0)}
                    isAdmin={isAdmin}
                    canSee={canSee}
                    platform={!!platformRole}
                    compliance={!!complianceMe}
                  />
                )}

                <NewConversationDialog
                  open={dialog === 'new'}
                  onOpenChange={(o) => setDialog(o ? 'new' : null)}
                  onCreated={(id) => {
                    setModule('messages');
                    setActiveId(id);
                  }}
                />
                <EditMessageDialog
                  message={editing}
                  policy={editRules.policy}
                  onOpenChange={(o) => !o && setEditing(null)}
                  onSave={editMessage}
                />
                <EditConversationDialog
                  conversation={editingConversation}
                  onOpenChange={(o) => !o && setEditingConversation(null)}
                />
                <MessageInfoDialog
                  message={infoOf}
                  directory={directory}
                  onClose={() => setInfoOf(null)}
                />
                <GroupInfoHost
                  conversations={conversations ?? []}
                  me={me}
                  directory={directory}
                  onOpenChat={(u) => void messagePerson(u)}
                  onLeft={(id) => activeId === id && setActiveId(null)}
                />
                {view.visible ? <JoinGroupHost onJoined={(id) => openConversation(id)} /> : null}
                <EditHistoryDialog
                  messageId={historyOf}
                  load={editRules.history}
                  onOpenChange={(o) => !o && setHistoryOf(null)}
                />
                <RemindDialog
                  message={remindOf as Message | null}
                  onOpenChange={(o) => !o && setRemindOf(null)}
                />
                <ForwardDialog
                  message={forwarding}
                  source={active}
                  conversations={conversations ?? []}
                  me={me}
                  directory={directory}
                  onOpenChange={(o) => !o && setForwarding(null)}
                  onForward={(t, c) => void forwardMessage(t, c)}
                />
                {network && reporting?.messageId ? (
                  <ReportDialog
                    targetType="message"
                    targetId={reporting.messageId}
                    name="this message"
                    blockName={nameOf(reporting.senderId, directory).split(' ')[0]}
                    open
                    onOpenChange={(o) => !o && setReporting(null)}
                  />
                ) : null}
                {!network && reporting?.messageId ? (
                  <SafetyReportDialog
                    targetType="message"
                    targetId={reporting.messageId}
                    name="this message"
                    open
                    onOpenChange={(o) => !o && setReporting(null)}
                  />
                ) : null}
                <SafetySupportListener />
                <ProtectionNotices />
                <DeleteMessageDialog
                  messages={deleting}
                  me={me}
                  canModerate={canModerate && !readOnly}
                  onOpenChange={(o) => !o && setDeleting(null)}
                  onConfirm={deleteMessages}
                />
                <MessageLifecycleDialogs me={me} />
                <StorageFullDialog />
                <SyncCenterDialog
                  open={dialog === 'sync'}
                  onOpenChange={(o) => setDialog(o ? 'sync' : null)}
                />
                <AppearanceStudioHost
                  places={{
                    here: {
                      module,
                      side,
                      layout: inSettings ? 'three' : undefined,
                      label: mod?.label ?? 'this section',
                    },
                    modules: menuModules
                      .filter((m) => m.built && !m.locked)
                      .map((m) => ({ id: m.id, label: m.label })),
                  }}
                  conversations={conversations ?? []}
                  ownChats={supportLooks}
                  titleOf={(c) =>
                    c.kind === 'dm'
                      ? conversationTitle(c, me, directory)
                      : `#${conversationTitle(c, me, directory)}`
                  }
                />
                {view.visible ? (
                  <>
                    <ShortcutHelpDialog onOpenSettings={() => selectModule('settings-shortcuts')} />
                    <ShortcutTour onOpenSettings={() => selectModule('settings-shortcuts')} />
                    <ShortcutToast />
                    <ShortcutConfirm />
                    {previewing || connect ? null : (
                      <ShortcutTips
                        section={module}
                        onChangeTips={(tips) => saveShortcuts({ ...getShortcutPrefs(), tips })}
                      />
                    )}
                  </>
                ) : null}
                <CommandPalette
                  open={palette}
                  onOpenChange={setPalette}
                  conversations={conversations ?? []}
                  me={me}
                  directory={directory}
                  onSelect={(id) => {
                    setModule('messages');
                    setActiveId(id);
                  }}
                  onSearchAll={(q) => {
                    if (accountOf('search') === here || !view.dual) {
                      setSearchSeed({ q, nonce: Date.now() });
                      setModule('search');
                    } else {
                      searchHandoff = q;
                      selectModuleRef.current('search');
                    }
                  }}
                  actions={[
                    {
                      id: 'a:new',
                      shortcut: 'app.newMessage',
                      label: 'New conversation',
                      icon: MessageSquarePlus,
                      run: () => setDialog('new'),
                    },
                    {
                      id: 'a:sync',
                      label: 'Open Sync Center',
                      icon: RefreshCw,
                      run: () => setDialog('sync'),
                    },
                    {
                      id: 'a:profile',
                      shortcut: 'app.settings',
                      label: 'Edit profile and settings',
                      icon: UserRound,
                      run: () => setModule('settings'),
                    },
                    {
                      id: 'a:tasks',
                      shortcut: 'app.tasks',
                      label: 'Tasks & Approvals',
                      icon: CheckSquare,
                      run: () => setModule('tasks'),
                    },
                    {
                      id: 'a:projects',
                      label: 'Projects',
                      icon: FolderKanban,
                      run: () => setModule('projects'),
                    },
                    {
                      id: 'a:help',
                      label: 'Feature guides: how each feature works',
                      icon: BookOpen,
                      run: () => openFeatureGuide(),
                    },
                    {
                      id: 'a:help-center',
                      shortcut: 'app.help',
                      label: 'Help center: FAQs and ask a question',
                      icon: BookOpen,
                      run: () => setModule('help'),
                    },
                    {
                      id: 'a:voice',
                      label: 'Send feedback, report a problem or share an idea',
                      icon: MessageSquareHeart,
                      run: () => openVoiceShortcut(),
                    },
                    {
                      id: 'a:shortcuts',
                      label: 'Keyboard shortcuts',
                      icon: Keyboard,
                      shortcut: 'app.shortcuts',
                      run: () => openShortcutHelp('app'),
                    },
                    {
                      id: 'a:panel-themes',
                      label: 'Trinity Theme Studio: a look for each panel',
                      icon: Palette,
                      run: () => openAppearanceStudio({ section: 'zones' }),
                    },
                    {
                      id: 'a:theme',
                      label: 'Appearance: theme, colours, text size',
                      icon: Palette,
                      run: () => openAppearanceStudio({ section: 'app' }),
                    },
                    {
                      id: 'a:chat-theme',
                      label: 'Chat themes and wallpapers',
                      icon: Paintbrush,
                      run: () =>
                        openAppearanceStudio({ section: 'chat', conversationId: activeId ?? null }),
                    },
                    {
                      id: 'a:app-icon',
                      label: 'Change the app icon',
                      icon: Palette,
                      run: () => openAppearanceStudio({ section: 'icon' }),
                    },
                    ...(isOwner
                      ? [
                          {
                            id: 'a:ai',
                            label: 'Ask the AI assistant',
                            icon: Bot,
                            run: () => setModule('ai'),
                          },
                          {
                            id: 'a:admin',
                            label: 'Workspace admin',
                            icon: ShieldCheck,
                            run: () => setModule('admin'),
                          },
                          {
                            id: 'a:integrations',
                            label: 'Manage integrations',
                            icon: Plug,
                            run: () => setModule('integrations'),
                          },
                        ]
                      : []),
                  ]}
                />
              </ZoneShell>
            </AiTaskContext.Provider>
          </AiContext.Provider>
        </ProfileViewerProvider>
      </WorkspaceAccessProvider>
    </FeaturesProvider>,
  );
}

/** The phone-size bar per side (docs/navigation.md → "Work and Social"); the rest is in More. */
const MOBILE_WORK: ModuleId[] = ['messages', 'calls', 'contacts', 'notifications'];
const MOBILE_SOCIAL: ModuleId[] = ['home', 'feed', 'people', 'notifications'];
const MOBILE_SOCIAL_NETWORK: ModuleId[] = ['network-home', 'feed', 'people', 'notifications'];
const MOBILE_BUSINESS: ModuleId[] = ['business-inbox', 'crm', 'broadcasts', 'notifications'];

/**
 * Phone layout: four main tabs of the open side and a More sheet: the Work | Social switch
 * first (where the Work ⇄ Network switch was), your account, then the side's other entries.
 */
function MobileNav(props: React.ComponentProps<typeof MobileNavBody>) {
  return (
    <ZoneScope zone="nav">
      <MobileNavBody {...props} />
    </ZoneScope>
  );
}

function MobileNavBody({
  onArrange,
  moreSections,
  network,
  side,
  switcher,
  active,
  onSelect,
  unreadTotal,
  notificationCount,
  missedCalls,
  isAdmin,
  canSee,
  platform,
  userName,
  userAvatar,
  compliance = false,
  modules,
}: {
  /** Opens "Arrange your menu"; absent when the console turned it off. */
  onArrange?: () => void;
  /** Business sections missing from this menu. */
  moreSections?: { count: number; onOpen: () => void };
  userName: string;
  userAvatar?: string;
  network: boolean;
  side: MenuSide;
  /** The Work | Connect | Business switch, drawn at the top of More. */
  switcher: React.ReactNode;
  /** The unified menu (docs/unified-app.md), already filtered to the open side. */
  modules: ModuleDef[];
  active: ModuleId;
  onSelect: (m: ModuleId) => void;
  unreadTotal: number;
  notificationCount: number;
  missedCalls: number;
  isAdmin: boolean;
  /** Owner-only entries this person may open (extra super admins: what was delegated). */
  canSee?: (m: { id?: ModuleId; ownerOnly?: boolean; needs?: TenantPermission[] }) => boolean;
  platform: boolean;
  compliance?: boolean;
}) {
  const ownId = useAuth().session?.user.userId;
  const t = useT();
  const zone = useZoneProps('nav');
  const [more, setMore] = React.useState(false);
  const all = [
    ...modules,
    ...(network ? NETWORK_MODULES : MODULES).filter((m) => !modules.some((x) => x.id === m.id)),
  ];
  const ids =
    side === 'business'
      ? // Only the Business entries this person was given.
        MOBILE_BUSINESS.filter((id) => id === 'notifications' || modules.some((m) => m.id === id))
      : (side === 'work' ? MOBILE_WORK : network ? MOBILE_SOCIAL_NETWORK : MOBILE_SOCIAL).filter(
          (id) => all.some((m) => m.id === id),
        );

  const rest = modules.filter(
    (m) =>
      !ids.includes(m.id) &&
      m.built &&
      !m.hidden &&
      (canSee ? canSee(m) : !m.ownerOnly || isAdmin) &&
      (!m.platformOnly || platform) &&
      (!m.complianceOnly || compliance),
  );
  const moreActive = !ids.includes(active);
  const secStyles = useSectionStyles(
    [...ids, ...rest.map((m) => m.id)],
    network ? 'network' : 'work',
  );
  const tab = (on: boolean) =>
    cn(
      'relative flex flex-1 flex-col items-center justify-center gap-1 text-[11px]',
      on ? 'text-accent' : 'text-text-muted',
    );
  return (
    <>
      {more && (
        <div className="fixed inset-0 z-30 md:hidden" onClick={() => setMore(false)}>
          <div className="absolute inset-0 bg-black/40" aria-hidden />
          <nav
            aria-label={t('More modules')}
            {...zone}
            id="mobile-more"
            className="absolute inset-x-2 bottom-[72px] grid max-h-[70dvh] grid-cols-3 gap-1 overflow-y-auto rounded-xl border border-border bg-surface-raised p-2 shadow-lg"
            onClick={(e) => e.stopPropagation()}
          >
            <div
              className="col-span-3 mb-1"
              data-testid="mobile-side-switcher"
              onClick={() => setMore(false)}
            >
              {switcher}
            </div>
            <button
              onClick={() => {
                setMore(false);
                onSelect('profile');
              }}
              data-testid="mobile-more-profile"
              aria-current={active === 'profile' ? 'page' : undefined}
              className="col-span-3 mb-1 flex items-center gap-3 rounded-lg border border-border bg-surface p-2.5 text-left hover:bg-surface-raised"
            >
              <span aria-hidden>
                <Avatar name={userName} who={ownId} src={userAvatar} size="md" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-label font-semibold text-text">
                  {userName}
                </span>
                <span className="block text-meta text-accent">{t('View profile')}</span>
              </span>
            </button>
            {(
              [
                ['scan-profile', t('Scan Profile'), QrCode],
                ['saved', t('Saved'), Bookmark],
                ['settings', t('Settings'), Settings],
                ['voice', t('Your Voice'), MessageSquareHeart],
                ['help', t('Help'), LifeBuoy],
              ] as const
            ).map(([id, label, Icon]) => (
              <button
                key={id}
                onClick={() => {
                  setMore(false);
                  onSelect(id);
                }}
                data-testid={`mobile-account-${id}`}
                className="flex min-h-12 items-center justify-center gap-1.5 rounded-lg px-1 text-[12px] text-text hover:bg-surface"
              >
                <Icon className="size-4 text-text-muted" aria-hidden />
                {label}
              </button>
            ))}
            {rest.map((m, i) => (
              <React.Fragment key={m.id}>
                {m.group && m.group !== rest[i - 1]?.group ? (
                  <p className="col-span-3 px-1 pb-0.5 pt-2 text-meta text-text-subtle">
                    {t(m.group)}
                  </p>
                ) : null}
                <button
                  onClick={() => {
                    setMore(false);
                    onSelect(m.id);
                  }}
                  data-section-item={m.id}
                  aria-current={active === m.id ? 'page' : undefined}
                  className={cn(
                    'flex min-h-20 py-2 flex-col items-center justify-center gap-1.5 rounded-lg px-1 text-center text-[12px]',
                    active === m.id
                      ? 'bg-accent-soft font-semibold text-text ring-1 ring-accent'
                      : 'text-text hover:bg-surface',
                  )}
                >
                  <SectionIcon section={m.id} icon={m.icon} size={34} interactive />
                  <span className="line-clamp-2 leading-tight">{t(m.label)}</span>
                </button>
              </React.Fragment>
            ))}
            {moreSections?.count ? (
              <button
                onClick={() => {
                  setMore(false);
                  moreSections.onOpen();
                }}
                className="col-span-3 flex min-h-11 items-center justify-center gap-2 rounded-lg border border-dashed border-border text-label text-text-muted hover:bg-surface hover:text-text"
              >
                <Plus className="size-4" aria-hidden />
                {t('More sections')} ({moreSections.count})
              </button>
            ) : null}
            {onArrange ? (
              <button
                onClick={() => {
                  setMore(false);
                  onArrange();
                }}
                data-testid="mobile-arrange-menu"
                className="col-span-3 flex min-h-11 items-center justify-center gap-2 rounded-lg border border-border text-label text-text-muted hover:bg-surface hover:text-text"
              >
                <ListOrdered className="size-4" aria-hidden />
                {t('Arrange menu')}
              </button>
            ) : null}
          </nav>
        </div>
      )}
      <nav
        aria-label={t('Modules')}
        {...zone}
        // Over the More sheet's dimmed backdrop the glass bar turns grey; go solid so the tabs stay readable.
        className={cn(
          'fixed inset-x-0 bottom-0 z-30 flex h-16 border-t border-border backdrop-blur-xl md:hidden',
          more ? 'bg-surface' : 'bg-surface-glass',
        )}
      >
        {ids.map((id) => {
          const m = all.find((x) => x.id === id)!;
          const on = active === id;
          return (
            <button
              key={id}
              onClick={() => {
                setMore(false);
                onSelect(id);
              }}
              data-section-item={id}
              aria-current={on ? 'page' : undefined}
              // With a count, the name is what the tab shows ("Calls 2 missed"), so what people
              // see and what screen readers say match. Otherwise the full name of the section.
              aria-label={
                (id === 'notifications' && notificationCount > 0) ||
                (id === 'calls' && missedCalls > 0)
                  ? undefined
                  : t(m.label)
              }
              className={tab(on)}
              style={secStyles[id]}
            >
              <SectionIcon section={id} icon={m.icon} size={26} muted={!on} />
              <span
                className={cn('max-w-full truncate px-0.5', on && 'font-semibold')}
                style={on ? { color: 'var(--sec-ink)' } : undefined}
              >
                {t(m.label).split(' ')[0]}
              </span>
              {id === 'messages' && unreadTotal > 0 ? (
                <span className="absolute right-[calc(50%-18px)] top-2 size-2 rounded-full bg-accent" />
              ) : null}
              {id === 'calls' && missedCalls > 0 ? (
                <span className="absolute left-[calc(50%+4px)] top-1.5 min-w-4 animate-pulse rounded-full bg-danger px-1 text-center text-[10px] font-semibold leading-4 text-white">
                  {missedCalls > 99 ? '99+' : missedCalls}
                  <span className="sr-only"> {t('missed')}</span>
                </span>
              ) : null}
              {id === 'notifications' && notificationCount > 0 ? (
                <span className="absolute left-[calc(50%+4px)] top-1.5 min-w-4 rounded-full bg-badge px-1 text-center text-[10px] font-semibold leading-4 text-badge-fg">
                  {notificationCount > 99 ? '99+' : notificationCount}
                  <span className="sr-only"> {t('new')}</span>
                </span>
              ) : null}
            </button>
          );
        })}
        <button
          onClick={() => setMore((v) => !v)}
          aria-expanded={more}
          aria-controls="mobile-more"
          className={tab(more || moreActive)}
        >
          {/* As tall as the section tiles, so its label lines up with theirs. */}
          <span className="flex size-[26px] items-center justify-center">
            <Menu className="size-5" aria-hidden />
          </span>
          {t('More')}
        </button>
      </nav>
    </>
  );
}

/**
 * A DM header: their custom status (if any) and live presence, e.g.
 * "📅 In a meeting · Busy" or "Offline · Last seen today at 10:45 AM".
 */
function DmSubtitle({
  userId,
  directory,
  apps,
}: {
  userId: string | undefined;
  directory: Map<string, DirectoryEntry>;
  /** The Samp apps you both have an account in (docs/app-chats.md). */
  apps?: readonly PartnerProduct[];
}) {
  const t = useT();
  const line = usePresenceLine(userId);
  const u = userId ? directory.get(userId) : undefined;
  const custom = u?.userStatus?.text
    ? `${u.userStatus.emoji ?? ''} ${u.userStatus.text}`.trim()
    : null;
  const works = apps?.length
    ? t('with you in {apps}', { apps: apps.map(sideName).join(', ') })
    : null;
  const text =
    [custom, line || (works ? u?.title : null), works].filter(Boolean).join(' · ') ||
    u?.title ||
    '';
  return text ? <span data-testid="dm-presence">{text}</span> : null;
}
