import { Tabs } from 'expo-router/tabs';
import { useEffect } from 'react';
import { View } from 'react-native';
import { setInsightSender } from '../../lib/insights';
import { useWorkspace } from '../../state/AppProvider';
import { useConversations, useNotifications } from '../../state/hooks';
import { useInNetwork, useNet } from '../../state/useNetwork';
import { CreateSheet } from '../../ui/CreateSheet';
import { TabBar } from '../../ui/TabBar';
import { useT } from '@sampledge/i18n/react';

/**
 * Mobile-first navigation: five destinations (Home, Connect, Create, Notifications, Me)
 * on a custom bar. Other tab routes (Calls, Inbox, People, More) stay reachable by link from
 * Profile, Connect and Home but are not on the bar. The bar draws only TAB_ORDER, so they need
 * no `href: null`, which on the web made links to them fall back to Home.
 */
export default function TabsLayout() {
  const t = useT();
  const { conversations } = useConversations();
  const unread = conversations.reduce((n, c) => n + c.unread, 0);
  const { unread: activity } = useNotifications();
  const network = useInNetwork();
  const requests = useNet<{ incoming: unknown[] }>(network ? '/v1/network/requests' : null);
  const badge = (n: number) => (n > 0 ? (n > 99 ? '99+' : n) : undefined);
  // Insights events (what the screen saw) go out with the network session.
  const { engine } = useWorkspace();
  useEffect(() => {
    if (!network) return;
    setInsightSender((events) => engine.sendInsightEvents(events));
    return () => setInsightSender(null);
  }, [engine, network]);
  return (
    <View style={{ flex: 1 }}>
      <Tabs tabBar={(props) => <TabBar {...props} />} screenOptions={{ headerShown: false }}>
        <Tabs.Screen name="index" options={{ title: t('Home') }} />
        <Tabs.Screen
          name="messages"
          options={{ title: t('Connect'), tabBarBadge: badge(unread) }}
        />
        <Tabs.Screen name="create" options={{ title: t('Create') }} />
        <Tabs.Screen
          name="activity"
          options={{
            title: t('Notifications'),
            tabBarBadge: badge(activity + (requests.data?.incoming.length ?? 0)),
          }}
        />
        <Tabs.Screen name="profile" options={{ title: t('Me') }} />
        <Tabs.Screen name="calls" options={{ title: 'Calls', href: null }} />
        <Tabs.Screen name="inbox" options={{ title: 'Client Inbox', href: null }} />
        <Tabs.Screen name="people" options={{ title: 'People', href: null }} />
        <Tabs.Screen name="more" options={{ title: 'More', href: null }} />
      </Tabs>
      <CreateSheet />
    </View>
  );
}
