import {
  MYSPACE_TAGLINE,
  mySpaceLayout,
  type MyNetworkProfile,
  type MySpaceFeedTab,
  type MySpacePrefs,
  type MySpaceSlot,
  type MySpaceSummary,
} from '@sampledge/contracts';
import { router, type Href } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { FlatList, RefreshControl, StyleSheet, View } from 'react-native';
import { ConnectivityBanner } from '../../components/Connectivity';
import { useFeatureShown } from '../../lib/features';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { Rise } from '../../components/home/Dashboard';
import { usePhoneAttention } from '../../components/home/HomeDashboard';
import {
  JoinNetworkCard,
  MoodHero,
  useHomeLook,
  useHomeSummary,
} from '../../components/home/MoodHome';
import { MYSPACE_PHONE_WIDGETS, type MySpaceEnv } from '../../components/myspace/widgets';
import { isUnjoinedChannel } from '../../lib/access';
import type { LocalNotification } from '../../db/store';
import { useApp, useWorkspace } from '../../state/AppProvider';
import { useConversations, useNotifications, usePeople } from '../../state/hooks';
import { useNet } from '../../state/useNetwork';
import { space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { AppHeader, HeaderButton } from '../../ui/AppHeader';
import { HeaderMuteButton } from '../../ui/HeaderMute';

/** Work items never show on MySpace (Kunal: no work/CRM look on the Connect side). */
const WORK_KINDS = /^(task|approval|meeting|project|calendar|booking|prospect)/;

/**
 * MySpace: the Connect side's social dashboard (docs/home.md → MySpace). Stories, quick
 * actions, what waits for you, today's mission, the feed with its tabs, the activity radar,
 * friends, messages, games, streaks, avatar, communities, discover, achievements, private
 * insights, circles, memories and the social calendar, in the order the person saved in
 * Customise MySpace (synced with the web). Widgets mount as they scroll into view.
 */
export default function MySpace() {
  const { theme } = useTheme();
  const c = theme.colors;
  const { session, sessionState } = useApp();
  const { engine } = useWorkspace();
  const demo = sessionState === 'demo';
  const { conversations } = useConversations();
  const notes = useNotifications();
  const nameOf = usePeople();
  const me = useNet<MyNetworkProfile>(demo ? null : '/v1/network/me');
  const look = useHomeLook();
  const summary = useHomeSummary(!demo);
  const linked = summary.data?.linked ?? false;
  const extras = useNet<MySpaceSummary>(linked ? '/v1/network/myspace' : null);
  const [extrasFailed, setExtrasFailed] = useState(false);
  const reloadExtras = useCallback(() => {
    setExtrasFailed(false);
    extras.reload().catch(() => setExtrasFailed(true));
  }, [extras]);
  const [refreshing, setRefreshing] = useState(false);

  const prefs: MySpacePrefs = look.prefs.myspace ?? {};
  const journey = useFeatureShown('journey.hub');
  const slots = useMemo(
    () => mySpaceLayout(prefs).filter((s) => journey || s.id !== 'journey'),
    [prefs, journey],
  );
  const [feedTab, setFeedTab] = useState<MySpaceFeedTab | null>(null);

  const unread = conversations
    .filter((x) => !isUnjoinedChannel(x))
    .reduce((n, x) => n + x.unread, 0);
  const social = useMemo(() => notes.items.filter((n) => !WORK_KINDS.test(n.kind)), [notes.items]);
  const openNotification = (n: LocalNotification) => {
    if (!n.readAt) void engine.markNotificationsRead({ notificationIds: [n.notificationId] });
    if (n.conversationId)
      return router.push({ pathname: '/conversation/[id]', params: { id: n.conversationId } });
    router.push('/activity');
  };
  const attention = usePhoneAttention({
    look,
    notifications: social,
    tasks: null,
    approvals: null,
    summary: summary.data,
    nameOf: (id) => nameOf(id),
    onOpenNotification: openNotification,
    onOpenRequests: () => router.push({ pathname: '/people', params: { tab: 'requests' } }),
  });

  const env: MySpaceEnv = {
    linked,
    compact: prefs.density === 'compact',
    me: me.data,
    look,
    summary: summary.data,
    extras: extras.data,
    extrasFailed,
    reloadExtras,
    attention: attention.items,
    soonBirthdays: attention.soonBirthdays,
    feedTab: feedTab ?? prefs.feedTab ?? 'for-you',
    setFeedTab,
    animate: prefs.animations !== false,
  };

  const name = demo ? 'Demo user' : (me.data?.displayName ?? session?.user.displayName ?? 'You');
  const u = summary.data?.updates;
  const chips: { label: string; href: Href }[] = [
    ...(u?.statuses.unseen
      ? [
          {
            label: `⭕ ${u.statuses.unseen} new stories`,
            href: `/network/status/${u.statuses.people[0]?.userId ?? ''}` as Href,
          },
        ]
      : []),
    ...(u?.requests.count
      ? [{ label: `🤝 ${u.requests.count} requests`, href: '/people?tab=requests' as Href }]
      : []),
    ...(unread ? [{ label: `💬 ${unread} unread`, href: '/messages' as Href }] : []),
  ];
  if (!chips.length) chips.push({ label: '✨ All caught up', href: '/activity' as Href });

  const refresh = async () => {
    setRefreshing(true);
    try {
      await Promise.all([
        engine.refreshNotifications(),
        me.reload(),
        summary.reload(),
        extras.reload(),
      ]);
    } catch {
      // Offline: the cached copies stay.
    } finally {
      setRefreshing(false);
    }
  };

  const animate = prefs.animations !== false;
  const header = (
    <View style={{ gap: space.md }}>
      <ConnectivityBanner />
      <MoodHero
        look={look}
        name={look.profile?.displayName ?? name}
        context={me.data ? `MySpace · @${me.data.handle}` : 'MySpace'}
        chips={chips}
      />
      <Text variant="meta" tone="subtle" style={{ textAlign: 'center' }} testID="myspace-tagline">
        {MYSPACE_TAGLINE}
      </Text>
      {!demo && !linked && summary.data ? <JoinNetworkCard theme={look.theme} /> : null}
    </View>
  );

  const renderSlot = ({ item, index }: { item: MySpaceSlot; index: number }) => {
    const Widget = MYSPACE_PHONE_WIDGETS[item.id];
    const body = <Widget env={env} />;
    return animate ? <Rise index={Math.min(index, 6) + 1}>{body}</Rise> : body;
  };

  return (
    <Screen>
      <AppHeader
        brand
        right={
          <>
            <HeaderButton icon="search" label="Search" onPress={() => router.push('/search')} />
            <HeaderMuteButton />
            <HeaderButton
              icon="paper-plane-outline"
              label="Chats"
              count={unread}
              onPress={() => router.push('/messages')}
            />
            <HeaderButton
              icon="options-outline"
              label="Customise MySpace"
              onPress={() => router.push('/myspace/customise')}
            />
          </>
        }
      />
      <FlatList
        testID="myspace"
        data={slots}
        keyExtractor={(s) => s.id}
        ListHeaderComponent={header}
        renderItem={renderSlot}
        contentContainerStyle={[
          styles.list,
          { gap: prefs.density === 'compact' ? space.sm : space.md },
        ]}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={c.accent} />
        }
        // Widgets load their own data: only the first few mount up front (light on the server).
        initialNumToRender={4}
        windowSize={9}
        maxToRenderPerBatch={3}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  list: { paddingHorizontal: space.lg, paddingTop: space.sm, paddingBottom: 120 },
});
