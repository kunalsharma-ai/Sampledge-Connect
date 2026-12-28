'use client';
import dynamic from 'next/dynamic';
import { Loader2 } from 'lucide-react';

/**
 * Sections that load when they are first opened, not with the app (docs/navigation.md →
 * Loading sections). Messages, Calls, Contacts, Home, MySpace and People stay in the main
 * bundle because nearly everyone opens them; the rest came to ~6.7 MB of script on every page
 * load. After an update an open tab may ask for a file that is gone: the section error
 * boundary reloads the page once to get the new version (components/error-boundary.tsx).
 */
function SectionLoading() {
  return (
    <div
      role="status"
      aria-label="Loading"
      className="flex min-h-0 flex-1 items-center justify-center text-text-muted"
    >
      <Loader2 className="size-6 animate-spin" aria-hidden />
    </div>
  );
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
