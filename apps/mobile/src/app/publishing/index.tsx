import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { useSocialOverview } from '../../lib/socialPublishing';
import { radius, space } from '../../theme/themes';
import { withSection } from '../../ui/section';

import { Accounts, Analytics, Posts } from '../../components/publishing/SocialTabs';

type Tab = 'posts' | 'accounts' | 'analytics';

/** Publishing (docs/social-publishing.md): publish one post to many social accounts. */
function PublishingHome() {
  const params = useLocalSearchParams<{ tab?: Tab }>();
  const [tab, setTab] = useState<Tab>(params.tab ?? 'posts');
  const { data: ov, error, reload } = useSocialOverview();
  const [refreshing, setRefreshing] = useState(false);
  const needs = ov ? ov.counts.failed + ov.counts.needsAction : 0;
  useEffect(() => {
    if (params.tab) setTab(params.tab);
  }, [params.tab]);

  return (
    <Screen edges={[]}>
      <Stack.Screen options={{ title: 'Publishing' }} />
      <ScrollView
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
        <LinearGradient
          colors={['#F43F5E', '#C026D3', '#6366F1']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.hero}
        >
          <Text variant="overline" style={{ color: '#fff', opacity: 0.9 }}>
            PUBLISHING
          </Text>
          <Text variant="display" style={{ color: '#fff' }}>
            Create once, publish everywhere
          </Text>
          <View style={styles.heroStats}>
            <HeroStat label="Accounts" value={ov ? String(ov.accounts.length) : '–'} />
            <HeroStat label="Scheduled" value={ov ? String(ov.counts.scheduled) : '–'} />
            <HeroStat label="Need you" value={ov ? String(needs) : '–'} />
          </View>
          <Pressable
            onPress={() => router.push('/publishing/compose')}
            style={styles.createBtn}
            accessibilityRole="button"
            testID="publishing-create"
          >
            <Ionicons name="create-outline" size={18} color="#C026D3" />
            <Text variant="bodyStrong" style={{ color: '#C026D3' }}>
              Create a post
            </Text>
          </Pressable>
          <View style={styles.tabs}>
            {(
              [
                ['posts', 'Posts'],
                ['accounts', `Accounts${ov ? ` (${ov.accounts.length})` : ''}`],
                ['analytics', 'Analytics'],
              ] as [Tab, string][]
            ).map(([id, label]) => (
              <Pressable
                key={id}
                onPress={() => setTab(id)}
                style={[
                  styles.tab,
                  { backgroundColor: tab === id ? '#fff' : 'rgba(255,255,255,0.18)' },
                ]}
              >
                <Text variant="label" style={{ color: tab === id ? '#C026D3' : '#fff' }}>
                  {label}
                </Text>
              </Pressable>
            ))}
          </View>
        </LinearGradient>
        {error && !ov ? <Text tone="danger">{error}</Text> : null}
        {tab === 'posts' ? <Posts /> : null}
        {tab === 'accounts' && ov ? (
          <Accounts accounts={ov.accounts} overview={ov} reload={reload} />
        ) : null}
        {tab === 'analytics' ? <Analytics /> : null}
      </ScrollView>
    </Screen>
  );
}
export default withSection('publishing', PublishingHome);

function HeroStat({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.heroStat}>
      <Text variant="meta" style={{ color: '#fff', opacity: 0.85 }}>
        {label}
      </Text>
      <Text variant="title" style={{ color: '#fff' }}>
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  hero: { borderRadius: radius.xl, padding: space.lg, gap: space.sm },
  heroStats: { flexDirection: 'row', gap: space.sm, marginTop: 4 },
  heroStat: {
    flex: 1,
    backgroundColor: 'rgba(255,255,255,0.18)',
    borderRadius: radius.lg,
    paddingVertical: 8,
    paddingHorizontal: 10,
  },
  createBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#fff',
    borderRadius: 999,
    paddingVertical: 12,
    marginTop: 4,
  },
  tabs: { flexDirection: 'row', gap: 6, marginTop: 4 },
  tab: { borderRadius: 999, paddingHorizontal: 12, paddingVertical: 7 },
});
