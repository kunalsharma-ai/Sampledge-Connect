import { router, usePathname, type Href } from 'expo-router';
import { Tabs } from 'expo-router/tabs';
import { useEffect } from 'react';
import { Alert, BackHandler, View } from 'react-native';
import { isTabPath, rememberTab, tabAbove } from '../../lib/tabs';
import { setInsightSender } from '../../lib/insights';
import { useDailyCheckin } from '../../lib/streaks';
import { reportSafety } from '../../lib/safetyLock';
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
import { ProtectionNotices } from '../../components/safety/ProtectionNotice';
import { SideTransition } from '../../components/SideTransition';
import { BusinessSideGuard } from '../../state/useBusiness';
import type { LinkOpening } from '@sampledge/contracts';
import { securityGate } from '../../lib/securityGate';

/**
 * Mobile-first navigation (docs/navigation.md → "Phone"): five destinations on a custom bar that
 * never changes. Messages, Calls, People and the Business tabs are opened from Connect and light
 * it up. The bar draws only BAR_TABS, so the others need no `href: null`, which on the web made
 * links to them fall back to Home.
 *
 * Back goes to the tab you came from (`history`). The router's default was the first tab, so
 * Back in Messages on Android threw you out to Home.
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
    void loadMenuSide(person);
  }, [person]);
  // The two accounts swap back to this tab (lib/accountSwitch.ts).
  useEffect(() => rememberTab(path), [path]);
  // Nothing left to go back to (opened from a notification or link): up one level, then out.
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!isTabPath(path) || router.canGoBack()) return false;
      const up = tabAbove(path);
      if (!up) return false;
      router.navigate(up as Href);
      return true;
    });
    return () => sub.remove();
  }, [path]);
  // Platform safety (docs/safety.md): someone who wrote that they are struggling sees support,
  // never a punishment.
  useEffect(
    () =>
      engine.events.on('safety', (e) => {
        if (e.kind === 'support' && e.message) Alert.alert('You’re not alone', e.message);
        // A file's check ended after it was sent.
        if (e.kind === 'blocked') reportSafety(e.details, true);
        if (e.kind === 'released' && e.message) Alert.alert('Checked', e.message);
      }),
    [engine],
  );
  // Links (docs/security.md → Links): what MADP trusts, and a link of yours that was taken out.
  useEffect(() => {
    const load = () =>
      void engine.security<LinkOpening>('GET', '/v1/security/links/settings').then(
        (o) => securityGate.settings(o),
        () => undefined,
      );
    load();
    const timer = setInterval(load, 5 * 60_000);
    const off = engine.events.on('security', (e) => {
      if (e.kind === 'link_removed' && e.details) securityGate.show(e.details.security);
    });
    return () => {
      clearInterval(timer);
      off();
    };
  }, [engine]);
  useEffect(() => {
    if (!network) return;
    setInsightSender((events) => engine.sendInsightEvents(events));
    return () => setInsightSender(null);
  }, [engine, network]);
  return (
    <View style={{ flex: 1 }}>
      <ProtectionNotices />
      <WithSystemNotices>
        <Tabs
          tabBar={(props) => <TabBar {...props} />}
          screenOptions={{ headerShown: false }}
          screenLayout={zoneTabLayout}
          backBehavior="history"
        >
          <Tabs.Screen name="index" options={{ title: t('Home') }} />
          <Tabs.Screen
            name="connect"
            options={{ title: t('Connect'), tabBarBadge: badge(unread + missed) }}
          />
          <Tabs.Screen name="create" options={{ title: t('Create') }} />
          <Tabs.Screen
            name="activity"
            options={{
              title: t('Notifications'),
              tabBarBadge: badge(activity + (requests.data?.incoming.length ?? 0)),
            }}
          />
          <Tabs.Screen name="profile" options={{ title: t('My Space') }} />
          <Tabs.Screen name="messages" options={{ title: t('Messages') }} />
          <Tabs.Screen name="calls" options={{ title: t('Calls') }} />
          <Tabs.Screen name="inbox" options={{ title: 'Business Inbox' }} />
          <Tabs.Screen name="people" options={{ title: t('Network') }} />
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
