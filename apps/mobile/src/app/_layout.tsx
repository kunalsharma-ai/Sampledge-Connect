import '../lib/region';
import { MatchLayer } from '../components/games/match/MatchLayer';
import { MatchFinderHost } from '../lib/matchFinder';
import { PresenceReporter } from '../components/PresenceReporter';
import '../lib/platformRandom';
import {
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
  useFonts,
} from '@expo-google-fonts/inter';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import * as SystemUI from 'expo-system-ui';
import { useEffect, useRef } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { CallSessionHost } from '../calls/CallSession';
import { IncomingCall } from '../calls/IncomingCall';
import { PendingCall } from '../calls/PendingCall';
import { CallOutcome } from '../calls/CallOutcome';
import { SystemNoticesSync } from '../components/SystemNotices';
import { ActionRefusedBanner } from '../components/ActionRefusedBanner';
import { PlanBlockAlert } from '../components/PlanBits';
import { HubUrgentProvider } from '../components/community/HubUrgent';
import { MeetingReminderBanner } from '../components/MeetingReminderBanner';
import { OnlineAlertBanner } from '../components/team/OnlineAlertBanner';
import { SideBurst } from '../components/SideBurst';
import { NotificationBanner } from '../components/NotificationBanner';
import { PushOpenHandler } from '../components/PushOpenHandler';
import { PendingAccountOpen } from '../lib/accountSwitch';
import { AccountSwapCover } from '../components/AccountSwapCover';
import { AppSwitchedOff } from '../components/AppSwitchedOff';
import { TwoStepGate } from '../components/TwoStepGate';
import { SecurityLayer } from '../components/security/SecurityLayer';
import { SafetyLayer } from '../components/safety/SafetyLayer';
import { SeasonLayer } from '../components/SeasonLayer';
import { SeasonsSync } from '../state/seasons';
import { WelcomeGreeting } from '../components/WelcomeGreeting';
import { BrandingSync } from '../components/BrandingSync';
import { AppearanceSync } from '../components/AppearanceSync';
import { LanguageSync } from '../components/LanguageSync';
import { MobileI18nProvider } from '../lib/i18n';
import { useT } from '@sampledge/i18n/react';
import { HeaderTitleWithHelp } from '../components/FeatureHelp';
import { ROUTE_HELP } from '../lib/featureHelpRoutes';
import { AvatarPainter } from '../components/avatar/AvatarPainter';
import { AppProvider, useApp } from '../state/AppProvider';
import { fonts } from '../theme/themes';
import { ThemeProvider, useTheme } from '../theme/ThemeProvider';
import { placeOfRoute, zonePlace } from '../lib/zones';
import { useMenuSide } from '../state/menuSide';
import { useZoneLookAt } from '../state/useZoneThemes';
import { zoneNavigatorLayout, zoneStackLayout } from '../ui/zone';
import { VoiceShortcut } from '../components/voice/VoiceShortcut';
import { AppLockProvider } from '../ui/AppLock';
import { ProfilePreviewProvider } from '../components/ProfilePreviewSheet';
import { BootSplash } from '../ui/BootSplash';
import { routeSection, SectionHeaderTitle } from '../ui/SectionHeaderTitle';
import { useSectionSpace } from '../ui/section';
import { sectionColors, type SectionKey } from '@sampledge/design-tokens';

void SplashScreen.preventAutoHideAsync();

// A screen opened straight from its address (a refresh on the web, a link or a notification)
// keeps the tabs underneath it, so Back returns to the app instead of leaving nothing behind.
export const unstable_settings = { anchor: '(tabs)' };

function RootStack() {
  const { theme, motion, appearance } = useTheme();
  const t = useT();
  const { sessionState, workspace } = useApp();
  const hasSession =
    sessionState === 'active' || sessionState === 'expired' || sessionState === 'demo';
  // Protected screens need the local database, so they open only once it is ready.
  const signedIn = hasSession && workspace !== null;
  // Hold the splash screen only for the first load; after that the navigator stays mounted
  // (unmounting it while a newly signed-in account's database opens would lose the route).
  const booted = useRef(false);
  if (sessionState !== 'loading' && (!hasSession || workspace !== null)) booted.current = true;
  const ready = booted.current;
  const space = useSectionSpace();
  const sectionsOn = appearance.sectionColors !== false;
  // Each screen's header takes its panel's look (docs/trinity-themes.md).
  const zoneAt = useZoneLookAt();
  const side = useMenuSide();
  const themeOf = (route: string) => {
    const place = placeOfRoute(route);
    return (place && zoneAt(place.zone, zonePlace(place.module, side))?.theme) || null;
  };
  const headerTint = (section: SectionKey | null) =>
    section && sectionsOn
      ? sectionColors(section, space, {
          dark: theme.dark,
          surface: theme.colors.background,
          surfaceRaised: theme.colors.surface,
        }).ink
      : theme.colors.accent;

  useEffect(() => {
    void SystemUI.setBackgroundColorAsync(theme.colors.background);
  }, [theme]);
  useEffect(() => {
    if (ready) void SplashScreen.hideAsync();
  }, [ready]);
  if (!ready) return null;

  return (
    <PresenceReporter>
      <AppLockProvider active={signedIn}>
        <StatusBar style={theme.dark ? 'light' : 'dark'} />
        <BrandingSync />
        <PendingAccountOpen />
        <AppearanceSync />
        <LanguageSync />
        <HubUrgentProvider>
          <ProfilePreviewProvider>
            <Stack
              layout={zoneNavigatorLayout}
              screenLayout={zoneStackLayout}
              screenOptions={({ route }) => ({
                // Screens with a feature guide show the gold help mark beside their title.
                ...(ROUTE_HELP[route.name]
                  ? {
                      headerTitle: ({ children }: { children: string }) => (
                        <HeaderTitleWithHelp title={children} id={ROUTE_HELP[route.name]!} />
                      ),
                    }
                  : null),
                // Section screens show the section's 3D tile and colour (docs/section-looks.md).
                ...(routeSection(route.name)
                  ? {
                      headerTitle: ({ children }: { children: string }) =>
                        children ? (
                          <SectionHeaderTitle
                            title={children}
                            section={routeSection(route.name)!}
                            help={ROUTE_HELP[route.name]}
                          />
                        ) : null,
                    }
                  : null),
                // The feedback shortcut in every header (docs/your-voice.md); a screen with its own
                // buttons there adds it with withVoiceShortcut.
                headerRight: signedIn ? () => <VoiceShortcut /> : undefined,
                headerShadowVisible: false,
                headerStyle: { backgroundColor: (themeOf(route.name) ?? theme).colors.background },
                headerTintColor:
                  themeOf(route.name)?.colors.accent ?? headerTint(routeSection(route.name)),
                headerTitleStyle: {
                  fontFamily: fonts.semibold,
                  color: (themeOf(route.name) ?? theme).colors.text,
                },
                contentStyle: { backgroundColor: (themeOf(route.name) ?? theme).colors.background },
                animation: motion.base ? 'default' : 'none',
                headerBackButtonDisplayMode: 'minimal',
              })}
            >
              <Stack.Protected guard={signedIn}>
                <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
                <Stack.Screen name="conversation/[id]" options={{ title: '' }} />
                <Stack.Screen name="search" options={{ title: 'Find', presentation: 'modal' }} />
                <Stack.Screen name="your-day" options={{ title: 'Your day' }} />
                <Stack.Screen name="settings/index" options={{ title: 'Settings' }} />
                <Stack.Screen
                  name="settings/security"
                  options={{ title: 'Privacy and security' }}
                />
                <Stack.Screen
                  name="settings/two-step"
                  options={{ title: 'Two-step verification' }}
                />
                <Stack.Screen
                  name="settings/sign-in-methods"
                  options={{ title: 'Sign-in methods' }}
                />
                <Stack.Screen name="social" options={{ headerShown: false }} />
                <Stack.Screen
                  name="settings/appearance"
                  options={{ title: 'Appearance & Personalisation' }}
                />
                <Stack.Screen name="settings/trinity" options={{ title: 'Trinity Theme Studio' }} />
                <Stack.Screen name="settings/icons" options={{ title: t('Iconverse Studio') }} />
                <Stack.Screen name="settings/app-icon" options={{ title: 'App icon' }} />
                <Stack.Screen name="settings/language" options={{ title: t('Language') }} />
                <Stack.Screen name="settings/translation" options={{ title: 'Translation' }} />
                <Stack.Screen name="settings/storage" options={{ title: 'Offline & storage' }} />
                <Stack.Screen name="manage-storage" options={{ title: 'Manage storage' }} />
                <Stack.Screen name="settings/plan" options={{ title: 'Plan & usage' }} />
                <Stack.Screen name="settings/notifications" options={{ title: 'Notifications' }} />
                <Stack.Screen name="settings/devices" options={{ title: 'Devices' }} />
                <Stack.Screen name="settings/password" options={{ title: 'Password' }} />
                <Stack.Screen name="settings/profile" options={{ title: 'Profile' }} />
                <Stack.Screen name="person/[id]" options={{ title: '' }} />
                <Stack.Screen name="arrange-menu" options={{ title: t('Arrange menu') }} />
                <Stack.Screen name="team-status" options={{ title: 'Team status' }} />
                <Stack.Screen name="contacts" options={{ title: 'Contacts' }} />
                <Stack.Screen name="profile/edit" options={{ title: 'Edit profile' }} />
                <Stack.Screen name="profile/cover" options={{ title: 'Frame your cover' }} />
                <Stack.Screen name="people-list/[kind]" options={{ title: 'People' }} />
                <Stack.Screen name="network/person/[id]" options={{ title: '' }} />
                <Stack.Screen name="network/invite" options={{ title: 'Invite to SampConnect' }} />
                <Stack.Screen name="network/blocked" options={{ title: 'Blocked people' }} />
                <Stack.Screen
                  name="settings/safety"
                  options={{ title: t('My Safety & Privacy') }}
                />
                <Stack.Screen name="network/to-invite" options={{ title: 'To invite' }} />
                <Stack.Screen
                  name="network/privacy"
                  options={{ title: 'Profile privacy & visibility' }}
                />
                <Stack.Screen name="network/profile" options={{ title: 'Network profile' }} />
                <Stack.Screen name="network/communities/index" options={{ title: 'Communities' }} />
                <Stack.Screen name="network/communities/[id]" options={{ title: '' }} />
                <Stack.Screen
                  name="network/communities/new"
                  options={{ title: 'New community', presentation: 'modal' }}
                />
                <Stack.Screen
                  name="network/communities/group"
                  options={{ title: 'New group', presentation: 'modal' }}
                />
                <Stack.Screen
                  name="network/status/new"
                  options={{ title: 'New status', presentation: 'modal' }}
                />
                <Stack.Screen name="network/status/studio" options={{ title: 'Studio' }} />
                <Stack.Screen
                  name="network/status/[userId]"
                  options={{ headerShown: false, presentation: 'fullScreenModal' }}
                />
                <Stack.Screen name="sso" options={{ headerShown: false }} />
                <Stack.Screen
                  name="new-conversation"
                  options={{ title: 'New conversation', presentation: 'modal' }}
                />
                {/* Community Hub (docs/community-hub.md). */}
                <Stack.Screen name="channels/index" options={{ title: 'Community Hub' }} />
                <Stack.Screen name="channels/[id]" options={{ title: 'Channel' }} />
                <Stack.Screen name="channels/readers" options={{ title: 'Who has read it' }} />
                <Stack.Screen name="channels/search" options={{ title: 'Search' }} />
                <Stack.Screen name="channels/moderate" options={{ title: 'Moderation' }} />
                <Stack.Screen name="channels/tag" options={{ title: 'Topic' }} />
                <Stack.Screen name="channels/post/[id]" options={{ title: 'Post' }} />
                <Stack.Screen name="channels/edit/[id]" options={{ title: 'Channel settings' }} />
                <Stack.Screen name="channels/social" options={{ title: 'Social media' }} />
                <Stack.Screen name="channels/social-write" options={{ title: 'Company post' }} />
                <Stack.Screen name="channels/brand-edit" options={{ title: 'Edit company page' }} />
                <Stack.Screen name="channels/campaign/[id]" options={{ title: 'Campaign' }} />
                <Stack.Screen name="channels/campaign-edit" options={{ title: 'New campaign' }} />
                <Stack.Screen name="channels/idea" options={{ title: 'Share an idea' }} />
                <Stack.Screen name="channels/badge" options={{ title: 'Give a badge' }} />
                <Stack.Screen
                  name="channels/library-add"
                  options={{ title: 'Add to the library' }}
                />
                <Stack.Screen name="channels/new" options={{ title: 'Create a channel' }} />
                <Stack.Screen
                  name="channels/write"
                  options={{ title: 'New post', presentation: 'modal' }}
                />
                <Stack.Screen name="meetings/index" options={{ title: 'Meetings' }} />
                {/* My Journey (docs/my-journey.md), Connect side. */}
                <Stack.Screen name="journey/index" options={{ title: 'My Journey' }} />
                {/* My Calendar (docs/my-calendy.md), Connect side. */}
                <Stack.Screen name="my-calendy/index" options={{ title: 'My Calendar' }} />
                <Stack.Screen
                  name="my-calendy/edit"
                  options={{ title: 'New event', presentation: 'modal' }}
                />
                <Stack.Screen name="my-calendy/event" options={{ title: 'Event' }} />
                <Stack.Screen
                  name="my-calendy/publish"
                  options={{ title: 'Publish an event', presentation: 'modal' }}
                />
                <Stack.Screen
                  name="my-calendy/share"
                  options={{ title: 'Share this event', presentation: 'modal' }}
                />
                <Stack.Screen
                  name="my-calendy/settings"
                  options={{ title: 'My Calendar settings' }}
                />
                <Stack.Screen
                  name="settings/occasions"
                  options={{ title: 'Occasion themes & greeting' }}
                />
                <Stack.Screen name="calendar/index" options={{ title: 'Calendar & Meetings' }} />
                <Stack.Screen name="calendar/block" options={{ title: 'Block time' }} />
                <Stack.Screen
                  name="meetings/new"
                  options={{ title: 'Schedule a meeting', presentation: 'modal' }}
                />
                <Stack.Screen name="meeting/[id]" options={{ title: 'Meeting' }} />
                <Stack.Screen name="booking-pages/index" options={{ title: 'Share my calendar' }} />
                <Stack.Screen name="booking-pages/[id]" options={{ title: 'Booking page' }} />
                <Stack.Screen name="settings/working-hours" options={{ title: 'Working hours' }} />
                <Stack.Screen name="settings/status" options={{ title: 'Status' }} />
                <Stack.Screen name="settings/chat-theme" options={{ title: 'Chat themes' }} />
                <Stack.Screen
                  name="settings/call-background"
                  options={{ title: 'Call background' }}
                />
                <Stack.Screen name="settings/call-appearance" options={{ title: 'How you look' }} />
                <Stack.Screen
                  name="settings/call-sounds"
                  options={{ title: 'Ringtones and calls' }}
                />
                <Stack.Screen name="settings/call-test" options={{ title: 'Test calls' }} />
                <Stack.Screen
                  name="settings/notification-studio"
                  options={{ title: 'Notification studio' }}
                />
                <Stack.Screen name="minutes/index" options={{ title: 'Minutes of meetings' }} />
                <Stack.Screen name="minutes/[callId]" options={{ title: 'Minutes' }} />
                <Stack.Screen name="export-chat" options={{ title: 'Export chat' }} />
                <Stack.Screen name="transcript/[attachmentId]" options={{ title: 'Transcript' }} />
                <Stack.Screen name="chat-background" options={{ title: 'Chat background' }} />
                <Stack.Screen name="recordings" options={{ title: 'Recordings' }} />
                <Stack.Screen name="vault" options={{ title: 'Vault' }} />
                <Stack.Screen name="files" options={{ title: 'Files' }} />
                <Stack.Screen name="posts/index" options={{ title: 'Feed' }} />
                <Stack.Screen name="posts/calendar" options={{ title: 'Calendar' }} />
                <Stack.Screen name="posts/reels" options={{ headerShown: false }} />
                <Stack.Screen name="posts/[id]" options={{ title: 'Post' }} />
                <Stack.Screen
                  name="posts/new"
                  options={{ title: 'Create', presentation: 'modal' }}
                />
                <Stack.Screen name="content" options={{ title: 'My content' }} />
                <Stack.Screen
                  name="forward"
                  options={{ title: 'Forward', presentation: 'modal' }}
                />
                <Stack.Screen name="admin/integrations" options={{ title: 'Integrations' }} />
                <Stack.Screen name="admin/branding" options={{ title: 'Branding' }} />
                <Stack.Screen name="admin/greetings" options={{ title: 'Greeting cards' }} />
                <Stack.Screen name="admin/index" options={{ title: 'Administration' }} />
                <Stack.Screen name="admin/members" options={{ title: 'Users' }} />
                <Stack.Screen name="admin/person-activity" options={{ title: 'Activity' }} />
                <Stack.Screen
                  name="admin/role-rules"
                  options={{ title: 'What each role can do' }}
                />
                <Stack.Screen
                  name="admin/add-member"
                  options={{ title: 'Add user', presentation: 'modal' }}
                />
                <Stack.Screen name="admin/audit" options={{ title: 'Audit log' }} />
                <Stack.Screen name="admin/moderation" options={{ title: 'Reported content' }} />
                <Stack.Screen name="admin/devices" options={{ title: 'Devices' }} />
                <Stack.Screen name="admin/storage" options={{ title: 'Storage' }} />
                <Stack.Screen name="platform/index" options={{ title: 'Console Admin' }} />
                <Stack.Screen name="platform/orgs" options={{ title: 'Organizations' }} />
                <Stack.Screen name="platform/org/[id]" options={{ title: 'Organization' }} />
                <Stack.Screen name="platform/admins" options={{ title: 'Console Admins' }} />
                <Stack.Screen name="platform/audit" options={{ title: 'Audit log' }} />
                <Stack.Screen name="platform/activity" options={{ title: 'Activity' }} />
                <Stack.Screen name="pinned/[id]" options={{ title: 'Pinned' }} />
                <Stack.Screen name="saved" options={{ title: 'Saved messages' }} />
                <Stack.Screen name="recently-deleted" options={{ title: 'Recently Deleted' }} />
                <Stack.Screen
                  name="deleted-groups"
                  options={{ title: 'Deleted groups and channels' }}
                />
                <Stack.Screen name="removed-contacts" options={{ title: 'Removed contacts' }} />
                <Stack.Screen name="chat-management" options={{ title: 'Chat management' }} />
                <Stack.Screen name="help/index" options={{ title: 'Help' }} />
                <Stack.Screen name="learning/index" options={{ title: 'My Learning Hub' }} />
                <Stack.Screen name="live/index" options={{ title: 'Vibe Live' }} />
                <Stack.Screen name="live/new" options={{ title: 'Go live' }} />
                <Stack.Screen name="live/plan" options={{ title: 'Plan a broadcast' }} />
                <Stack.Screen name="live/event/[id]" options={{ title: 'Planned broadcast' }} />
                <Stack.Screen name="live/room/[id]" options={{ title: 'Community room' }} />
                <Stack.Screen name="live/replay/[id]" options={{ title: 'Replay' }} />
                <Stack.Screen name="live/creator/[id]" options={{ title: 'Creator' }} />
                <Stack.Screen
                  name="live/[id]"
                  options={{ headerShown: false, presentation: 'fullScreenModal' }}
                />
                <Stack.Screen name="voice/index" options={{ title: 'Your Voice' }} />
                <Stack.Screen
                  name="voice/new"
                  options={{ title: 'Send feedback', presentation: 'modal' }}
                />
                <Stack.Screen name="voice/[id]" options={{ title: 'Submission' }} />
                <Stack.Screen name="voice/idea/[id]" options={{ title: 'Idea' }} />
                <Stack.Screen name="scheduled" options={{ title: 'Scheduled messages' }} />
                <Stack.Screen
                  name="poll/new"
                  options={{ title: 'New poll', presentation: 'modal' }}
                />
                <Stack.Screen
                  name="games/new"
                  options={{ title: 'Games', presentation: 'modal' }}
                />
                <Stack.Screen
                  name="loop/new"
                  options={{ title: 'Loop component', presentation: 'modal' }}
                />
                {/* Social publishing (docs/social-publishing.md). */}
                <Stack.Screen name="publishing/index" options={{ title: 'Social Studio' }} />
                <Stack.Screen name="publishing/compose" options={{ title: 'Create a post' }} />
                {/* Games hub (docs/games-hub.md). */}
                <Stack.Screen name="games/index" options={{ title: 'Games' }} />
                <Stack.Screen name="games/game/[id]" options={{ title: 'Game' }} />
                <Stack.Screen name="games/arena" options={{ title: 'Gaming Arena' }} />
                <Stack.Screen name="games/play" options={{ title: 'Play' }} />
                <Stack.Screen name="games/room/[id]" options={{ title: 'Game room' }} />
                {/* Brain & Skills Arena (docs/brain-arena.md), Connect side next to Games. */}
                <Stack.Screen name="brain/index" options={{ title: 'Brain & Skills Arena' }} />
                <Stack.Screen name="brain/game" options={{ title: 'Brain Arena' }} />
                <Stack.Screen name="brain/play" options={{ headerShown: false }} />
                <Stack.Screen name="brain/battle" options={{ title: 'Brain battle' }} />
                <Stack.Screen name="brain/content" options={{ title: 'Arena content' }} />
                <Stack.Screen
                  name="creative/index"
                  options={{ title: 'Creative Studio', presentation: 'modal' }}
                />
                <Stack.Screen
                  name="creative/card"
                  options={{ title: 'Your card', presentation: 'modal' }}
                />
                <Stack.Screen
                  name="creative/send"
                  options={{ title: 'Send this card', presentation: 'modal' }}
                />
                <Stack.Screen
                  name="creative/design"
                  options={{ title: 'Create a card', presentation: 'modal' }}
                />
                <Stack.Screen
                  name="creative/html"
                  options={{ title: 'HTML card', presentation: 'modal' }}
                />
                <Stack.Screen
                  name="creative/sticker"
                  options={{ title: 'Make a sticker', presentation: 'modal' }}
                />
                <Stack.Screen
                  name="greeting/new"
                  options={{ title: 'Greeting card', presentation: 'modal' }}
                />
                <Stack.Screen name="tasks" options={{ title: 'Tasks & Approvals' }} />
                <Stack.Screen name="knowledge/index" options={{ title: 'Knowledge Hub' }} />
                <Stack.Screen name="knowledge/[id]" options={{ title: '' }} />
                <Stack.Screen
                  name="knowledge/new"
                  options={{ title: 'New note', presentation: 'modal' }}
                />
                <Stack.Screen
                  name="knowledge/voice"
                  options={{ title: 'Voice note', presentation: 'modal' }}
                />
                <Stack.Screen name="inbox/[id]" options={{ title: '' }} />
                <Stack.Screen name="inbox/details/[id]" options={{ title: 'Details' }} />
                <Stack.Screen
                  name="inbox/new"
                  options={{ title: 'Log a conversation', presentation: 'modal' }}
                />
                <Stack.Screen name="inbox/dashboard" options={{ title: 'Inbox dashboard' }} />
                <Stack.Screen name="business/contact/[id]" options={{ title: 'Contact' }} />
                <Stack.Screen name="business/contact/new" options={{ title: 'New contact' }} />
                <Stack.Screen name="business/deal/[id]" options={{ title: 'Deal' }} />
                <Stack.Screen name="business/deal/new" options={{ title: 'New deal' }} />
                <Stack.Screen name="business/profile" options={{ title: 'Business profile' }} />
                <Stack.Screen
                  name="settings/business-access"
                  options={{ title: 'Business access' }}
                />
                <Stack.Screen name="inbox/settings" options={{ title: 'Inbox settings' }} />
                <Stack.Screen name="inbox/channels/index" options={{ title: 'Channels' }} />
                <Stack.Screen name="inbox/channels/add" options={{ title: 'Add channel' }} />
                <Stack.Screen name="inbox/channels/[id]" options={{ title: 'Channel' }} />
                <Stack.Screen name="assistant" options={{ title: 'AI Assistant' }} />
                <Stack.Screen name="summary/[id]" options={{ title: 'Summary' }} />
                <Stack.Screen name="task/[id]" options={{ title: 'Task' }} />
                <Stack.Screen
                  name="task/new"
                  options={{ title: 'New task', presentation: 'modal' }}
                />
                <Stack.Screen name="approval/[id]" options={{ title: 'Approval' }} />
                <Stack.Screen name="projects" options={{ title: 'Projects' }} />
                <Stack.Screen name="project/[id]" options={{ title: 'Project' }} />
                <Stack.Screen
                  name="project/edit"
                  options={{ title: 'New project', presentation: 'modal' }}
                />
                <Stack.Screen
                  name="project/add"
                  options={{ title: 'Add people', presentation: 'modal' }}
                />
                <Stack.Screen name="board/[id]" options={{ title: 'Board' }} />
                <Stack.Screen
                  name="approval/new"
                  options={{ title: 'Request approval', presentation: 'modal' }}
                />
                <Stack.Screen name="conversation-info/[id]" options={{ title: 'Details' }} />
                <Stack.Screen name="conversation-shared/[id]" options={{ title: 'Shared' }} />
                <Stack.Screen name="message-info/[id]" options={{ title: 'Message info' }} />
                <Stack.Screen name="message-reactions/[id]" options={{ title: 'Reactions' }} />
                <Stack.Screen name="join-group/[code]" options={{ title: 'Join group' }} />
                <Stack.Screen
                  name="add-members/[id]"
                  options={{ title: 'Add people', presentation: 'modal' }}
                />
                <Stack.Screen
                  name="call/[id]"
                  options={{
                    headerShown: false,
                    presentation: 'fullScreenModal',
                    gestureEnabled: false,
                  }}
                />
              </Stack.Protected>
              <Stack.Screen
                name="sign-in"
                options={{ headerShown: false, presentation: signedIn ? 'modal' : 'card' }}
              />
              <Stack.Screen name="forgot-password" options={{ headerShown: false }} />
            </Stack>
          </ProfilePreviewProvider>
        </HubUrgentProvider>
        {signedIn ? (
          <>
            <SeasonsSync />
            <SeasonLayer />
            <SystemNoticesSync />
            <SideBurst />
            <MatchFinderHost />
            <MatchLayer />
            <NotificationBanner />
            <OnlineAlertBanner />
            <MeetingReminderBanner />
            <ActionRefusedBanner />
            <PlanBlockAlert />
            <PushOpenHandler />
            <AvatarPainter />
            <CallSessionHost />
            <PendingCall />
            <IncomingCall />
            <CallOutcome />
            <WelcomeGreeting />
            <TwoStepGate />
            <AppSwitchedOff />
          </>
        ) : null}
        <AccountSwapCover />
        <SecurityLayer />
        <SafetyLayer />
        <BootSplash />
      </AppLockProvider>
    </PresenceReporter>
  );
}

export default function RootLayout() {
  const [loaded] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
  });
  if (!loaded) return null;
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <MobileI18nProvider>
          <ThemeProvider>
            <AppProvider>
              <RootStack />
            </AppProvider>
          </ThemeProvider>
        </MobileI18nProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
