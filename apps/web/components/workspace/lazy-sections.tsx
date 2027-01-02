'use client';
import dynamic from 'next/dynamic';
import { onDemand, steady, whenIdle } from '@/lib/on-demand';
import { useOnScreenEvent } from '@/lib/account-events';
import { OPEN_APPEARANCE, type OpenStudio } from '@/lib/appearance-studio';
import * as React from 'react';
import { useShortcutHelp } from '@/lib/shortcuts';
import { useCalls } from '@/lib/calls';
import { isConnect } from '@/lib/connect-mode';
import type { CallLayerProps } from './call-layer';
import { LogoLoader } from '@sampledge/ui';

/**
 * Sections that load when they are first opened, not with the app (docs/navigation.md →
 * Loading sections). Messages, Calls, Contacts, Home, MySpace and People stay in the main
 * bundle because nearly everyone opens them; the rest came to ~6.7 MB of script on every page
 * load. After an update an open tab may ask for a file that is gone: the section error
 * boundary reloads the page once to get the new version (components/error-boundary.tsx).
 */
function SectionLoading() {
  return <LogoLoader silent size="lg" className="min-h-0 flex-1" />;
}
const loading = () => <SectionLoading />;

export const GamesHubScreen = dynamic(
  () => import('../games/games-hub-screen').then((m) => m.GamesHubScreen),
  { loading },
);
export const LearningSection = dynamic(
  () => import('../learning/section').then((m) => m.LearningSection),
  { loading },
);
export const VoiceScreen = dynamic(
  () => import('../voice/voice-screen').then((m) => m.VoiceScreen),
  { loading },
);
export const HubScreen = dynamic(() => import('../community/hub-screen').then((m) => m.HubScreen), {
  loading,
});
/** Nothing shows while it loads: most of the time there is no urgent notice. */
export const HubUrgentBar = dynamic(() =>
  import('../community/hub-urgent').then((m) => m.HubUrgentBar),
);
export const LiveScreen = dynamic(() => import('../live/live-screen').then((m) => m.LiveScreen), {
  loading,
});
export const StreaksScreen = dynamic(
  () => import('../streaks/streaks-screen').then((m) => m.StreaksScreen),
  { loading },
);
export const PublishingScreen = dynamic(
  () => import('../publishing/publishing-screen').then((m) => m.PublishingScreen),
  { loading },
);
export const AvatarStudio = dynamic(
  () => import('../avatar/avatar-studio').then((m) => m.AvatarStudio),
  { loading },
);
export const CelebrationsScreen = dynamic(
  () => import('../celebrations/celebrations-screen').then((m) => m.CelebrationsScreen),
  { loading },
);
export const CommunitiesScreen = dynamic(
  () => import('../network/communities').then((m) => m.CommunitiesScreen),
  { loading },
);
export const ComplianceScreen = dynamic(
  () => import('../compliance/compliance-screen').then((m) => m.ComplianceScreen),
  { loading },
);
export const BillingScreen = dynamic(
  () => import('./billing-screen').then((m) => m.BillingScreen),
  { loading },
);
export const BrandingScreen = dynamic(
  () => import('./branding-screen').then((m) => m.BrandingScreen),
  { loading },
);
export const IntegrationHubScreen = dynamic(
  () => import('./integration-hub').then((m) => m.IntegrationHubScreen),
  { loading },
);
export const AdminScreen = dynamic(() => import('./admin-screen').then((m) => m.AdminScreen), {
  loading,
});
export const CalendarScreen = dynamic(
  () => import('./calendar/calendar-screen').then((m) => m.CalendarScreen),
  { loading },
);
export const RecordingsScreen = dynamic(
  () => import('./recordings-screen').then((m) => m.RecordingsScreen),
  { loading },
);
export const CallRecordsScreen = dynamic(
  () => import('./call-records-screen').then((m) => m.CallRecordsScreen),
  { loading },
);
export const CallRecordingSettings = dynamic(
  () => import('./call-recording-settings').then((m) => m.CallRecordingSettings),
  { loading },
);
export const ChatManagementScreen = dynamic(
  () => import('./chat-management').then((m) => m.ChatManagementScreen),
  { loading },
);
export const ProjectsScreen = dynamic(
  () => import('./projects-screen').then((m) => m.ProjectsScreen),
  { loading },
);
export const TasksScreen = dynamic(() => import('./tasks-screen').then((m) => m.TasksScreen), {
  loading,
});
export const KnowledgeScreen = dynamic(
  () => import('../knowledge/knowledge-screen').then((m) => m.KnowledgeScreen),
  { loading },
);
export const CalendyScreen = dynamic(
  () => import('../calendy/calendy-screen').then((m) => m.CalendyScreen),
  { loading },
);
export const JourneyScreen = dynamic(
  () => import('../journey/journey-screen').then((m) => m.JourneyScreen),
  { loading },
);
export const AnalyticsScreen = dynamic(
  () => import('./analytics-screen').then((m) => m.AnalyticsScreen),
  { loading },
);
export const InsightsScreen = dynamic(
  () => import('../insights/insights-screen').then((m) => m.InsightsScreen),
  { loading },
);
export const FeedScreen = dynamic(() => import('../posts/feed-screen').then((m) => m.FeedScreen), {
  loading,
});
export const ContentScreen = dynamic(
  () => import('../posts/content-screen').then((m) => m.ContentScreen),
  { loading },
);
export const CrmScreen = dynamic(
  () => import('@/components/business/crm-screen').then((m) => m.CrmScreen),
  { loading },
);
export const BusinessProfileScreen = dynamic(
  () =>
    import('@/components/business/business-profile-screen').then((m) => m.BusinessProfileScreen),
  { loading },
);
export const BroadcastsScreen = dynamic(
  () => import('@/components/business/broadcasts-screen').then((m) => m.BroadcastsScreen),
  { loading },
);
export const AutomationScreen = dynamic(
  () => import('@/components/business/automation-screen').then((m) => m.AutomationScreen),
  { loading },
);
export const ChatbotScreen = dynamic(
  () => import('@/components/business/chatbot-screen').then((m) => m.ChatbotScreen),
  { loading },
);
export const WebchatScreen = dynamic(
  () => import('@/components/business/webchat-screen').then((m) => m.WebchatScreen),
  { loading },
);
export const CatalogScreen = dynamic(
  () => import('@/components/business/catalog-screen').then((m) => m.CatalogScreen),
  { loading },
);
export const OrdersScreen = dynamic(
  () => import('@/components/business/orders-screen').then((m) => m.OrdersScreen),
  { loading },
);
export const ReportsScreen = dynamic(
  () => import('@/components/business/reports-screen').then((m) => m.ReportsScreen),
  { loading },
);
export const LoyaltyScreen = dynamic(
  () => import('@/components/business/loyalty-screen').then((m) => m.LoyaltyScreen),
  { loading },
);
export const IntegrationsScreen = dynamic(
  () => import('@/components/business/integrations-screen').then((m) => m.IntegrationsScreen),
  { loading },
);
export const SupportDeskScreen = dynamic(
  () => import('@/components/business/support-desk-screen').then((m) => m.SupportDeskScreen),
  { loading },
);
export const BookingsScreen = dynamic(
  () => import('@/components/business/bookings-screen').then((m) => m.BookingsScreen),
  { loading },
);
export const CampaignsScreen = dynamic(
  () => import('@/components/business/campaigns-screen').then((m) => m.CampaignsScreen),
  { loading },
);
export const TeamStatusScreen = dynamic(
  () => import('../team-status/team-status-screen').then((m) => m.TeamStatusScreen),
  { loading },
);
export const VaultScreen = dynamic(
  () => import('../vault/vault-screen').then((m) => m.VaultScreen),
  {
    loading,
  },
);
export const SearchScreen = dynamic(() => import('./search-screen').then((m) => m.SearchScreen), {
  loading,
});
export const MyApplicationsScreen = dynamic(
  () => import('../apps/my-applications').then((m) => m.MyApplicationsScreen),
  { loading },
);
export const MenuOrderDialog = dynamic(() =>
  import('./menu-order-dialog').then((m) => m.MenuOrderDialog),
);
export const AppsAdminScreen = dynamic(
  () => import('../apps/apps-admin').then((m) => m.AppsAdminScreen),
  { loading },
);
export const BrainArenaScreen = dynamic(
  () => import('../brain/brain-arena-screen').then((m) => m.BrainArenaScreen),
  { loading },
);
export const BenefitsScreen = dynamic(
  () => import('../benefits/benefits-screen').then((m) => m.BenefitsScreen),
  { loading },
);
export const RankingsScreen = dynamic(
  () => import('../rankings/rankings-screen').then((m) => m.RankingsScreen),
  { loading },
);
export const JobsScreen = dynamic(() => import('../jobs/jobs-screen').then((m) => m.JobsScreen), {
  loading,
});
export const LiveNowScreen = dynamic(
  () => import('../live-now/live-now-screen').then((m) => m.LiveNowScreen),
  { loading },
);
export const CommunityPostsScreen = dynamic(
  () => import('../community-posts/community-posts-screen').then((m) => m.CommunityPostsScreen),
  { loading },
);
export const ScanProfileScreen = dynamic(
  () => import('../scan-profile/scan-profile-screen').then((m) => m.ScanProfileScreen),
  { loading },
);
export const MySpaceScreen = dynamic(
  () => import('../myspace/myspace-screen').then((m) => m.MySpaceScreen),
  { loading },
);
export const PeopleScreen = dynamic(() => import('../network/people').then((m) => m.PeopleScreen), {
  loading,
});
export const ClientInboxScreen = dynamic(
  () => import('./inbox/inbox-screen').then((m) => m.ClientInboxScreen),
  { loading },
);
export const AiScreen = dynamic(() => import('./ai-screen').then((m) => m.AiScreen), { loading });
export const CallsScreen = dynamic(() => import('./calls-screen').then((m) => m.CallsScreen), {
  loading,
});
export const ContactsScreen = dynamic(
  () => import('./contacts-screen').then((m) => m.ContactsScreen),
  { loading },
);
export const SettingsPanel = dynamic(
  () => import('./settings-screen').then((m) => m.SettingsPanel),
  { loading },
);
export const StorageScreen = dynamic(
  () => import('./storage-screen').then((m) => m.StorageScreen),
  { loading },
);
export const NotificationsScreen = dynamic(
  () => import('./notifications-screen').then((m) => m.NotificationsScreen),
  { loading },
);
export const HelpCenter = dynamic(() => import('./help-center').then((m) => m.HelpCenter), {
  loading,
});
export const ConnectSettings = dynamic(
  () => import('../connect/settings').then((m) => m.ConnectSettings),
  { loading },
);
export const SavedScreen = dynamic(() => import('./threads').then((m) => m.SavedScreen), {
  loading,
});
export const ThreadPanel = dynamic(() => import('./threads').then((m) => m.ThreadPanel), {
  loading,
});
export const ContextPanel = dynamic(() => import('./context-panel').then((m) => m.ContextPanel), {
  loading,
});
export const SupportChatView = dynamic(
  () => import('../connect/support').then((m) => m.SupportChatView),
  { loading },
);
export const BusinessAccessPanel = dynamic(
  () => import('../business/business-access-panel').then((m) => m.BusinessAccessPanel),
  { loading },
);

/** Windows: their code loads when they are opened the first time. */
export const GamesDialog = onDemand(
  () => import('./games').then((m) => m.GamesDialog),
  (p) => p.open,
);
export const StickerDialog = onDemand(
  () => import('../avatar/stickers').then((m) => m.StickerDialog),
  (p) => p.open,
);
export const GreetingComposerDialog = onDemand(
  () => import('./greetings').then((m) => m.GreetingComposerDialog),
  (p) => p.open,
);
export const CreatePollDialog = onDemand(
  () => import('./polls').then((m) => m.CreatePollDialog),
  (p) => p.open,
);
export const NewMeetingDialog = onDemand(
  () => import('./meetings').then((m) => m.NewMeetingDialog),
  (p) => p.open,
);
export const ForwardDialog = onDemand(
  () => import('./forward').then((m) => m.ForwardDialog),
  (p) => !!p.message,
);
export const ChatExportDialog = onDemand(
  () => import('./chat-export').then((m) => m.ChatExportDialog),
  (p) => p.open,
);
export const CommandPalette = onDemand(
  () => import('./command-palette').then((m) => m.CommandPalette),
  (p) => p.open,
);
export const NewConversationDialog = onDemand(
  () => import('./dialogs').then((m) => m.NewConversationDialog),
  (p) => p.open,
);
export const SyncCenterDialog = onDemand(
  () => import('./dialogs').then((m) => m.SyncCenterDialog),
  (p) => p.open,
);
export const CreateTaskDialog = onDemand(
  () => import('./work-dialogs').then((m) => m.CreateTaskDialog),
  (p) => p.open,
);
export const RequestApprovalDialog = onDemand(
  () => import('./work-dialogs').then((m) => m.RequestApprovalDialog),
  (p) => p.open,
);
export const EditMessageDialog = onDemand(
  () => import('./message-edit').then((m) => m.EditMessageDialog),
  (p) => !!p.message,
);
export const EditConversationDialog = onDemand(
  () => import('./edit-dialogs').then((m) => m.EditConversationDialog),
  (p) => !!p.conversation,
);
export const MessageInfoDialog = onDemand(
  () => import('./groups/message-info').then((m) => m.MessageInfoDialog),
  (p) => !!p.message,
);

/** Watchers that show something later (a streak, a reminder): they come once the app is usable. */
function later<P extends object>(load: () => Promise<React.ComponentType<P>>): React.FC<P> {
  const Part = dynamic<P>(steady(load), { ssr: false });
  return function Later(props: P) {
    const [on, setOn] = React.useState(false);
    React.useEffect(() => whenIdle(() => setOn(true)), []);
    return on ? <Part {...props} /> : null;
  };
}
export const StreakMomentsHost = later(() =>
  import('../streaks/moment').then((m) => m.StreakMomentsHost),
);
export const KhDraftSync = later(() =>
  import('../knowledge/kh-draft-sync').then((m) => m.KhDraftSync),
);
export const MeetingReminderToast = later(() =>
  import('./meetings').then((m) => m.MeetingReminderToast),
);

type StudioHostProps = Omit<React.ComponentProps<typeof AppearanceStudio>, 'first'>;
const AppearanceStudio = dynamic(
  steady(() => import('./appearance-studio').then((m) => m.AppearanceStudioHost)),
  { ssr: false },
);
/** Waits for the first `openAppearanceStudio()`, then loads the studio and hands it over. */
export function AppearanceStudioHost(props: StudioHostProps) {
  const [first, setFirst] = React.useState<OpenStudio | null>(null);
  useOnScreenEvent<OpenStudio | undefined>(OPEN_APPEARANCE, (o) => setFirst((f) => f ?? o ?? {}));
  return first ? <AppearanceStudio {...props} first={first} /> : null;
}

const CallScreens = dynamic(
  steady(() => import('./call-layer').then((m) => m.CallLayer)),
  { ssr: false },
);
/**
 * The call screens come at the first sign of a call. In the full app they are fetched once the
 * app is usable, so ringing never waits for them; a panel has no calls and never fetches them.
 */
export function CallLayer(props: CallLayerProps) {
  const c = useCalls();
  const now = !!(c.pending || c.incoming || c.inCall || c.missed || c.outcome || c.error);
  const [on, setOn] = React.useState(now);
  if (now && !on) setOn(true);
  React.useEffect(() => (isConnect() ? undefined : whenIdle(() => setOn(true))), []);
  return on ? <CallScreens {...props} /> : null;
}

/** An open chat. Fetched once the app is usable, or at once when a chat opens before that. */
const loadTimeline = () => import('./timeline').then((m) => m.Timeline);
const loadComposer = () => import('./composer').then((m) => m.Composer);
export const Timeline = dynamic(loadTimeline, { ssr: false, loading });
export const Composer = dynamic(loadComposer, {
  ssr: false,
  loading: () => <div className="h-20 shrink-0" aria-hidden />,
});

/**
 * The screens nearly everybody opens next, fetched quietly once the app is usable, so opening
 * a chat or People is instant. Not on a metered or very slow connection.
 */
export function useWarmSections() {
  React.useEffect(() => {
    const net = (navigator as { connection?: { saveData?: boolean; effectiveType?: string } })
      .connection;
    if (net?.saveData || /2g/.test(net?.effectiveType ?? '')) return;
    const quiet = () => undefined; // offline: the section itself says so when it is opened
    return whenIdle(() => {
      loadTimeline()
        .then(loadComposer)
        .then(() => import('../network/people'))
        .catch(quiet);
    }, 3000);
  }, []);
}

const HelpDialog = dynamic(
  steady(() => import('../shortcuts/shortcut-help').then((m) => m.ShortcutHelpDialog)),
  { ssr: false },
);
export function ShortcutHelpDialog(props: { onOpenSettings: () => void }) {
  const [open] = useShortcutHelp();
  const [used, setUsed] = React.useState(false);
  if (open && !used) setUsed(true);
  return used ? <HelpDialog {...props} /> : null;
}
