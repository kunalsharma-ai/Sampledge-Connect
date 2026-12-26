import { usePathname } from 'expo-router';
import { Tabs } from 'expo-router/tabs';
import { useEffect } from 'react';
import { Alert, View } from 'react-native';
import { setInsightSender } from '../../lib/insights';
import { useDailyCheckin } from '../../lib/streaks';
import { useApp, useWorkspace } from '../../state/AppProvider';
import { useConversations, useNotifications } from '../../state/hooks';
import { useInNetwork, useNet } from '../../state/useNetwork';
import { CreateSheet } from '../../ui/CreateSheet';
import { zoneTabLayout } from '../../ui/zone';
import { TabBar } from '../../ui/TabBar';
import { useT } from '@sampledge/i18n/react';
import { useMissedCalls } from '../../state/useCallLog';
import { loadMenuSide, SideFollowsRoute } from '../../state/menuSide';
import { StreakMomentsHost } from '../../components/streaks/Moments';
import { WithSystemNotices } from '../../components/SystemNotices';
import { SideTransition } from '../../components/SideTransition';
import { BusinessSideGuard } from '../../state/useBusiness';

/**
 * Mobile-first navigation: five destinations on a custom bar, per Work | Social side
 * (docs/navigation.md → "Work and Social"): Work = Messages, Calls, Create, Notifications, Me;
 * Social = Home, People, Create, Notifications, Me. Other tab routes (Calls, Inbox, People, More) stay reachable by link from
 * Profile, Connect and Home but are not on the bar. The bar draws only TAB_ORDER, so they need
 * no `href: null`, which on the web made links to them fall back to Home.
 */
export default function TabsLayout() {
  const t = useT();
  const { conversations } = useConversations();
  // Chats inside game rooms count on the game's chat button, not on Messages.
  const unread = conversations.reduce((n, c) => (c.group?.gameRoomId ? n : n + c.unread), 0);
  const { unread: activity } = useNotifications();
  const network = useInNetwork();
  const requests = useNet<{ incoming: unknown[] }>(network ? '/v1/network/requests' : null);
  const missed = useMissedCalls();
  const badge = (n: number) => (n > 0 ? (n > 99 ? '99+' : n) : undefined);
  // Insights events (what the screen saw) go out with the network session.
  const { engine } = useWorkspace();
  // Daily check-in streak: once a day when the app is open (docs/streaks.md).
  useDailyCheckin();
  // Work | Social: the side this person left on, on this phone.
  const { sessions, session } = useApp();
  const person = sessions.primary?.user.userId ?? session?.user.userId ?? null;
  const path = usePathname();
  useEffect(() => {
    void loadMenuSide(person, path);
    // Only when the person changes: later routes are followed by SideFollowsRoute.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [person]);
  // Platform safety (docs/safety.md): someone who wrote that they are struggling sees support,
  // never a punishment.
  useEffect(
    () =>
      engine.events.on('safety', (e) => {
        if (e.kind === 'support' && e.message) Alert.alert('You’re not alone', e.message);
      }),
    [engine],
  );
  useEffect(() => {
    if (!network) return;
    setInsightSender((events) => engine.sendInsightEvents(events));
    return () => setInsightSender(null);
  }, [engine, network]);
  return (
    <View style={{ flex: 1 }}>
      <WithSystemNotices>
        <Tabs
          tabBar={(props) => <TabBar {...props} />}
          screenOptions={{ headerShown: false }}
          screenLayout={zoneTabLayout}
        >
          <Tabs.Screen name="index" options={{ title: 'MySpace' }} />
          <Tabs.Screen
            name="messages"
            options={{ title: t('Messages'), tabBarBadge: badge(unread) }}
          />
          <Tabs.Screen name="create" options={{ title: t('Create') }} />
          <Tabs.Screen
            name="activity"
            options={{
              title: t('Alert'),
              tabBarBadge: badge(activity + (requests.data?.incoming.length ?? 0)),
            }}
          />
          <Tabs.Screen name="profile" options={{ title: t('Me') }} />
          <Tabs.Screen name="calls" options={{ title: t('Calls'), tabBarBadge: badge(missed) }} />
          <Tabs.Screen name="inbox" options={{ title: 'Business Inbox' }} />
          <Tabs.Screen
            name="people"
            options={{
              title: t('People'),
              tabBarBadge: badge(requests.data?.incoming.length ?? 0),
            }}
          />
          <Tabs.Screen name="more" options={{ title: 'More' }} />
          <Tabs.Screen name="business" options={{ title: t('CRM') }} />
        </Tabs>
      </WithSystemNotices>
      <CreateSheet />
      <SideFollowsRoute />
      <BusinessSideGuard />
      <SideTransition />
      <StreakMomentsHost />
    </View>
  );
}
