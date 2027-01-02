import { Ionicons } from '@expo/vector-icons';
import type { SocialListTab } from '@sampledge/contracts';
import { LinearGradient } from 'expo-linear-gradient';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { PillTabs } from '../../components/community/HubBits';
import { SocialCalendar, OnePost } from '../../components/publishing/SocialCalendar';
import { SocialLibraryList } from '../../components/publishing/SocialLibrary';
import { SocialOverview, type StudioTab } from '../../components/publishing/SocialOverview';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { useSocialOverview } from '../../lib/socialPublishing';
import { radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { withSection } from '../../ui/section';

import { Accounts, Analytics, Posts } from '../../components/publishing/SocialTabs';

const TABS: { key: StudioTab; label: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { key: 'overview', label: 'Overview', icon: 'grid-outline' },
  { key: 'calendar', label: 'Calendar', icon: 'calendar-outline' },
  { key: 'posts', label: 'Posts', icon: 'albums-outline' },
  { key: 'library', label: 'Library', icon: 'library-outline' },
  { key: 'accounts', label: 'Accounts', icon: 'key-outline' },
  { key: 'analytics', label: 'Analytics', icon: 'bar-chart-outline' },
];

/** Social Studio (docs/social-publishing.md): one post for many social accounts. */
function SocialStudio() {
  const c = useTheme().theme.colors;
  const params = useLocalSearchParams<{ tab?: StudioTab; list?: SocialListTab }>();
  const [tab, setTab] = useState<StudioTab>(params.tab ?? 'overview');
  const [list, setList] = useState<SocialListTab>(params.list ?? 'all');
  const [open, setOpen] = useState<string | null>(null);
  const { data: ov, error, reload } = useSocialOverview();
  const [refreshing, setRefreshing] = useState(false);
  useEffect(() => {
    if (params.tab) setTab(params.tab);
    if (params.list) setList(params.list);
  }, [params.tab, params.list]);
  const go = (to: StudioTab, which: SocialListTab = 'all') => {
    setList(which);
    setTab(to);
  };
  const need = ov ? ov.counts.failed + ov.counts.needsAction + ov.counts.toReview : 0;

  return (
    <Screen edges={[]}>
      <Stack.Screen options={{ title: 'Social Studio' }} />
      <View style={{ borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.border }}>
        <PillTabs<StudioTab>
          label="Social Studio"
          value={tab}
          onChange={(t) => go(t)}
          tabs={TABS.map((t) => (t.key === 'posts' ? { ...t, count: need } : t))}
        />
      </View>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: space.lg, gap: space.lg, paddingBottom: 120 }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              void reload().finally(() => setRefreshing(false));
            }}
          />
        }
        testID="publishing-home"
      >
        {tab === 'overview' || tab === 'posts' ? (
          <Pressable
            onPress={() => router.push('/publishing/compose')}
            accessibilityRole="button"
            testID="publishing-create"
          >
            <LinearGradient
              colors={['#BE123C', '#A04819', '#97400D']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0.4 }}
              style={styles.create}
            >
              <View style={styles.createIcon}>
                <Ionicons name="create-outline" size={24} color="#fff" />
              </View>
              <View style={{ flex: 1 }}>
                <Text variant="heading" style={{ color: '#fff' }}>
                  Create a post
                </Text>
                <Text variant="label" style={{ color: 'rgba(255,255,255,0.92)' }}>
                  Write it once. Each platform gets the version that fits it.
                </Text>
              </View>
            </LinearGradient>
          </Pressable>
        ) : null}
        {error && !ov ? <Text tone="danger">{error}</Text> : null}
        {!ov && !error ? <ActivityIndicator color={c.accent} /> : null}
        {tab === 'overview' && ov ? <SocialOverview data={ov} go={go} onOpen={setOpen} /> : null}
        {tab === 'calendar' ? <SocialCalendar onOpen={setOpen} /> : null}
        {tab === 'posts' ? (
          <Posts key={list} start={list} waiting={ov ? ov.counts.review + ov.counts.toReview : 0} />
        ) : null}
        {tab === 'library' ? (
          <SocialLibraryList
            onUse={(i) => router.push({ pathname: '/publishing/compose', params: { item: i.id } })}
          />
        ) : null}
        {tab === 'accounts' && ov ? (
          <Accounts accounts={ov.accounts} overview={ov} reload={reload} />
        ) : null}
        {tab === 'analytics' ? <Analytics /> : null}
      </ScrollView>
      {open ? <OnePost id={open} onClose={() => setOpen(null)} /> : null}
    </Screen>
  );
}
export default withSection('publishing', SocialStudio);

const styles = StyleSheet.create({
  create: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    borderRadius: radius.xl,
    padding: space.lg,
  },
  createIcon: {
    width: 46,
    height: 46,
    borderRadius: radius.lg,
    backgroundColor: 'rgba(255,255,255,0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
