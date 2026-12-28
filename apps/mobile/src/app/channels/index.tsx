import { Ionicons } from '@expo/vector-icons';
import {
  HUB_FEEDS,
  type CommunitySectionId,
  type HubFeedView,
  type HubHome,
} from '@sampledge/contracts';
import { LinearGradient } from 'expo-linear-gradient';
import { router, Stack, useLocalSearchParams, type Href } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { Avatar } from '../../components/Avatar';
import { Button } from '../../components/Button';
import { HubAnnouncements, WaitingBanner } from '../../components/community/HubAnnouncements';
import { CompanySocial } from '../../components/community/CompanySocial';
import { HubBrandPage } from '../../components/community/HubBrand';
import { HubEvents } from '../../components/community/HubEvents';
import { BrowseChannels } from '../../components/community/BrowseChannels';
import { HubCard, PillTabs, type IconName } from '../../components/community/HubBits';
import { HubCampaigns } from '../../components/community/HubCampaigns';
import { HubChannels } from '../../components/community/HubChannels';
import { HubFeed } from '../../components/community/HubFeed';
import { HubInsightsPage } from '../../components/community/HubInsights';
import { HubLeaderboard } from '../../components/community/HubLeaderboard';
import { HubLibrary } from '../../components/community/HubLibrary';
import { HubModeration, HubSettingsForm, LimitNotice } from '../../components/community/HubManage';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { withVoiceShortcut } from '../../components/voice/VoiceShortcut';
import { useFeatureShown } from '../../lib/features';
import { useWorkspace } from '../../state/AppProvider';
import { useHubRead } from '../../state/useCommunityHub';
import { fonts, radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { EmptyState } from '../../ui/EmptyState';
import { withSection } from '../../ui/section';

const ICONS: Record<CommunitySectionId, IconName> = {
  home: 'home-outline',
  channels: 'chatbubbles-outline',
  discover: 'compass-outline',
  announcements: 'megaphone-outline',
  events: 'calendar-outline',
  company: 'business-outline',
  department: 'people-outline',
  project: 'folder-open-outline',
  saved: 'bookmark-outline',
  mine: 'create-outline',
  scheduled: 'time-outline',
  drafts: 'document-text-outline',
  moderation: 'flag-outline',
  insights: 'bar-chart-outline',
  settings: 'settings-outline',
  brand: 'ribbon-outline',
  social: 'share-social-outline',
  campaigns: 'flash-outline',
  leaderboard: 'trophy-outline',
  library: 'library-outline',
};
const TEXT: Partial<Record<CommunitySectionId, string>> = {
  channels: 'The channels you are in or follow.',
  discover: 'Find channels to follow or join.',
  company: 'News and updates for everyone.',
  department: 'Each team’s own place.',
  project: 'Updates and files, project by project.',
};

/** Teams & Channels (docs/community-hub.md): the same places as on the web, one under each pill. */
function Channels() {
  return useFeatureShown('community.hub') ? <Hub /> : <BrowseChannels />;
}
export default withSection('channels', Channels);

const write = (kind?: string) =>
  router.push({ pathname: '/channels/write', params: kind ? { kind } : {} });

function Hub() {
  const c = useTheme().theme.colors;
  const params = useLocalSearchParams<{ view?: string }>();
  const { data: home, missing, reload } = useHubRead<HubHome>('');
  const [chosen, setView] = useState<string>(params.view ?? 'home');
  const canPublish = useFeatureShown('calendar.publish');
  const { engine } = useWorkspace();
  // A company post was sent for approval, or a manager answered one.
  useEffect(
    () =>
      engine.events.on('social', (e) => {
        if (e.company && e.scope === 'posts') void reload();
      }),
    [engine, reload],
  );
  const [sort, setSort] = useState<HubFeedView>('foryou');
  useEffect(() => {
    if (params.view) setView(params.view);
  }, [params.view]);
  if (!home)
    return (
      <Screen edges={['bottom']}>
        <Stack.Screen options={{ title: 'Teams & Channels' }} />
        {missing ? (
          <EmptyState
            icon="cloud-offline"
            title="Couldn’t open Teams & Channels"
            body="Check your connection. After the first time it also opens offline."
          >
            <Button title="Try again" onPress={() => void reload()} />
          </EmptyState>
        ) : (
          <ActivityIndicator color={c.accent} style={{ marginTop: space.xxl }} />
        )}
      </Screen>
    );
  const view = (home.menu.find((m) => m.id === chosen)?.id ?? 'home') as CommunitySectionId;
  // Limited everywhere, not just in one channel.
  const limited = home.channels.every((x) => x.me.limited || x.archived)
    ? home.channels.find((x) => !x.archived)?.me.limited
    : null;
  const canPost = home.channels.some((x) => x.can.post);
  return (
    <Screen edges={[]}>
      <Stack.Screen
        options={{
          title: 'Teams & Channels',
          headerRight: withVoiceShortcut(() => (
            <View style={{ flexDirection: 'row' }}>
              <Pressable
                onPress={() => router.push('/channels/search' as Href)}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel="Search Teams & Channels"
                style={{ paddingHorizontal: space.sm }}
              >
                <Ionicons name="search" size={22} color={c.accent} />
              </Pressable>
              {home.create.types.length ? (
                <Pressable
                  onPress={() => router.push('/channels/new' as Href)}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel="Create channel"
                  style={{ paddingHorizontal: space.sm }}
                >
                  <Ionicons name="add-circle-outline" size={24} color={c.accent} />
                </Pressable>
              ) : null}
            </View>
          )),
        }}
      />
      <View style={{ borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.border }}>
        <PillTabs
          label="Teams & Channels"
          value={view}
          onChange={setView}
          tabs={home.menu.map((m) => ({
            key: m.id,
            label: m.label,
            icon: ICONS[m.id],
            count:
              m.id === 'moderation'
                ? home.reported
                : m.id === 'announcements'
                  ? home.waiting
                  : m.id === 'social'
                    ? home.toApprove
                    : undefined,
          }))}
        />
      </View>
      <View style={{ flex: 1 }}>
        {view === 'home' ? (
          <HubFeed
            key={sort}
            query={{ view: sort }}
            empty={{
              icon: 'newspaper',
              title: sort === 'important' ? 'Nothing important right now' : 'It’s quiet here',
              body:
                sort === 'important'
                  ? 'Announcements and pinned posts show here.'
                  : 'Follow a few channels in Discover, or share the first post yourself.',
            }}
            header={
              <View style={{ gap: space.md, paddingTop: space.md }}>
                <LinearGradient
                  colors={['#312E81', '#4F46E5', '#7C3AED']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={styles.hero}
                >
                  <View style={styles.glow} pointerEvents="none" />
                  <Text variant="title" style={{ color: '#fff' }} accessibilityRole="header">
                    {home.company.name}
                  </Text>
                  <Text variant="label" style={{ color: 'rgba(255,255,255,0.88)' }}>
                    News, ideas and people from every channel you follow.
                  </Text>
                </LinearGradient>
                {limited ? (
                  <View style={{ marginHorizontal: space.lg }}>
                    <LimitNotice limited={limited} where="in every channel" />
                  </View>
                ) : null}
                {home.menu.some((m) => m.id === 'announcements') ? (
                  <WaitingBanner n={home.waiting} onOpen={() => setView('announcements')} />
                ) : null}
                {canPost ? (
                  <HubCard style={{ marginHorizontal: space.lg, gap: space.sm }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
                      <Avatar name={home.me.name} uri={home.me.avatarUrl} size={38} />
                      <Pressable
                        onPress={() => write()}
                        accessibilityRole="button"
                        style={[
                          styles.start,
                          { borderColor: c.border, backgroundColor: c.surfaceSunken },
                        ]}
                      >
                        <Text tone="muted" numberOfLines={1}>
                          Share something with your colleagues
                        </Text>
                      </Pressable>
                    </View>
                    <View style={{ flexDirection: 'row' }}>
                      {(
                        [
                          ['image', 'Photo', 'photo', c.success],
                          ['stats-chart', 'Poll', 'poll', c.warning],
                          ['heart', 'Thank', 'appreciation', c.danger],
                          ['calendar', 'Event', 'event', c.accent],
                        ] as const
                      ).map(([icon, label, kind, color]) => (
                        <Pressable
                          key={kind}
                          onPress={() => write(kind)}
                          accessibilityRole="button"
                          style={styles.quick}
                        >
                          <Ionicons name={icon} size={17} color={color} />
                          <Text variant="label" tone="muted" style={{ fontFamily: fonts.semibold }}>
                            {label}
                          </Text>
                        </Pressable>
                      ))}
                    </View>
                  </HubCard>
                ) : null}
                <PillTabs
                  label="Sort"
                  value={sort}
                  onChange={setSort}
                  tabs={HUB_FEEDS.map((f) => ({ key: f.id, label: f.label }))}
                />
              </View>
            }
          />
        ) : view === 'announcements' ? (
          <HubAnnouncements home={home} />
        ) : view === 'campaigns' ? (
          <HubCampaigns />
        ) : view === 'leaderboard' ? (
          <HubLeaderboard home={home} onSaved={() => void reload()} />
        ) : view === 'library' ? (
          <HubLibrary home={home} />
        ) : view === 'brand' ? (
          <HubBrandPage home={home} />
        ) : view === 'social' ? (
          <CompanySocial departments={home.departments} />
        ) : view === 'events' ? (
          <HubEvents canCreate={canPublish} />
        ) : view === 'saved' || view === 'mine' || view === 'drafts' || view === 'scheduled' ? (
          <HubFeed
            key={view}
            query={{ view }}
            header={<View style={{ height: space.md }} />}
            empty={
              view === 'saved'
                ? {
                    icon: 'bookmark',
                    title: 'Nothing saved',
                    body: 'Save a post to find it again here. Only you see it.',
                  }
                : view === 'mine'
                  ? {
                      icon: 'create',
                      title: 'You haven’t posted yet',
                      body: 'What you share in channels shows here.',
                    }
                  : view === 'scheduled'
                    ? {
                        icon: 'time',
                        title: 'Nothing scheduled',
                        body: 'Choose a day and time when you write a post, and it goes out by itself.',
                      }
                    : {
                        icon: 'document-text',
                        title: 'No drafts',
                        body: 'Save a post for later, and it waits here for you.',
                      }
            }
          />
        ) : view === 'moderation' ? (
          <HubModeration home={home} onSaved={() => void reload()} />
        ) : view === 'insights' ? (
          <HubInsightsPage home={home} />
        ) : view === 'settings' ? (
          <HubSettingsForm now={home.settings} onSaved={() => void reload()} />
        ) : (
          <HubChannels
            key={view}
            channels={home.channels}
            mine={view === 'channels'}
            type={
              view === 'company' || view === 'department' || view === 'project' ? view : undefined
            }
            text={TEXT[view] ?? ''}
          />
        )}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  hero: {
    marginHorizontal: space.lg,
    borderRadius: radius.lg,
    padding: space.lg,
    gap: 4,
    overflow: 'hidden',
  },
  glow: {
    position: 'absolute',
    right: -40,
    top: -70,
    width: 190,
    height: 190,
    borderRadius: 95,
    backgroundColor: 'rgba(255,255,255,0.12)',
  },
  start: {
    flex: 1,
    minHeight: 42,
    justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.pill,
    paddingHorizontal: space.lg,
  },
  quick: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 40,
  },
});
