import { Ionicons } from '@expo/vector-icons';
import {
  SOCIAL_PLATFORM_BY_ID,
  socialPostTime,
  type SocialListTab,
  type SocialOverview as Overview,
  type SocialPostView,
} from '@sampledge/contracts';
import { Image, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { compact, useSocialPosts } from '../../lib/socialPublishing';
import { alpha, weights, radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { PlatformMark } from '../SocialMark';
import { Text } from '../Text';
import { Card, POST_STATUS, when } from './SocialTabs';

export type StudioTab = 'overview' | 'calendar' | 'posts' | 'library' | 'accounts' | 'analytics';

/** Where Social Studio opens: what needs me, my accounts and what is coming. */
export function SocialOverview({
  data,
  go,
  onOpen,
}: {
  data: Overview;
  go: (tab: StudioTab, list?: SocialListTab) => void;
  onOpen: (postId: string) => void;
}) {
  const c = useTheme().theme.colors;
  const next = useSocialPosts('scheduled').data?.items ?? [];
  const last = useSocialPosts('published').data?.items ?? [];
  const n = data.counts;
  if (!data.accounts.length)
    return (
      <Card>
        <Text variant="bodyStrong">Three steps to start</Text>
        {(
          [
            [
              'Connect an account',
              'You sign in on the platform’s own page. SampConnect never sees your password.',
            ],
            ['Write your first post', 'Each platform gets the version that fits it.'],
            ['Plan the week', 'Put posts on the calendar and move them around.'],
          ] as const
        ).map(([title, text], i) => (
          <Pressable
            key={title}
            onPress={() => go(i === 2 ? 'calendar' : 'accounts')}
            accessibilityRole="button"
            style={styles.step}
          >
            <View style={[styles.stepNo, { backgroundColor: alpha(c.accent, 0.16) }]}>
              <Text variant="label" tone="accent">
                {i + 1}
              </Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text variant="label">{title}</Text>
              <Text variant="meta" tone="muted">
                {text}
              </Text>
            </View>
          </Pressable>
        ))}
      </Card>
    );
  const tiles: [string, number, keyof typeof Ionicons.glyphMap, () => void, boolean?][] = [
    ['Scheduled', n.scheduled, 'calendar-outline', () => go('calendar')],
    ['Drafts', n.drafts, 'document-text-outline', () => go('posts', 'drafts')],
    [
      'Need you',
      n.failed + n.needsAction,
      'alert-circle-outline',
      () => go('posts', n.failed ? 'failed' : 'needs_action'),
      true,
    ],
    ['To approve', n.toReview, 'checkmark-done-outline', () => go('posts', 'review'), true],
  ];
  const list = (title: string, posts: SocialPostView[], tab: SocialListTab, empty: string) => (
    <Card>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <Text variant="bodyStrong">{title}</Text>
        {posts.length ? (
          <Text
            variant="label"
            tone="accent"
            accessibilityRole="button"
            onPress={() => go('posts', tab)}
          >
            See all
          </Text>
        ) : null}
      </View>
      {posts.slice(0, 4).map((p) => {
        const at = socialPostTime(p);
        const m = p.media[0];
        return (
          <Pressable
            key={p.id}
            onPress={() => onOpen(p.id)}
            accessibilityRole="button"
            style={styles.post}
          >
            {m?.url && m.mimeType.startsWith('image/') ? (
              <Image source={{ uri: m.url }} style={styles.thumb} />
            ) : (
              <View
                style={[styles.thumb, styles.center, { backgroundColor: alpha(c.accent, 0.14) }]}
              >
                <Ionicons name="document-text-outline" size={20} color={c.accent} />
              </View>
            )}
            <View style={{ flex: 1 }}>
              <Text variant="label" numberOfLines={1}>
                {p.title || p.caption || 'Post without words'}
              </Text>
              <Text variant="meta" tone="muted" numberOfLines={1}>
                {at ? when(at) : POST_STATUS[p.status].label}
                {p.totals.likes != null ? ` · ${compact(p.totals.likes)} likes` : ''}
              </Text>
            </View>
            {[...new Set(p.deliveries.map((d) => d.platform))].slice(0, 3).map((x) => (
              <PlatformMark key={x} id={x} size={20} />
            ))}
          </Pressable>
        );
      })}
      {posts.length ? null : (
        <Text variant="label" tone="muted" style={{ paddingVertical: space.sm }}>
          {empty}
        </Text>
      )}
    </Card>
  );
  return (
    <View style={{ gap: space.lg }} testID="studio-overview">
      <View style={styles.tiles}>
        {tiles.map(([label, value, icon, onPress, alarm]) => {
          const tint = alarm && value ? c.warning : c.accent;
          return (
            <Pressable
              key={label}
              onPress={onPress}
              accessibilityRole="button"
              accessibilityLabel={`${label}: ${value}`}
              style={[styles.tile, { backgroundColor: c.surfaceRaised, borderColor: c.border }]}
            >
              <View style={[styles.tileIcon, { backgroundColor: alpha(tint, 0.15) }]}>
                <Ionicons name={icon} size={20} color={tint} />
              </View>
              <View>
                <Text variant="title">{value}</Text>
                <Text variant="meta" tone="muted">
                  {label}
                </Text>
              </View>
            </Pressable>
          );
        })}
      </View>
      <View style={{ gap: space.sm }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <Text variant="bodyStrong">Your accounts</Text>
          <Text
            variant="label"
            tone="accent"
            accessibilityRole="button"
            onPress={() => go('accounts')}
          >
            Connect more
          </Text>
        </View>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={{ marginHorizontal: -space.lg }}
          contentContainerStyle={{ gap: space.sm, paddingHorizontal: space.lg }}
        >
          {data.accounts.map((a) => {
            const p = SOCIAL_PLATFORM_BY_ID[a.platform];
            const ok = a.status === 'connected';
            return (
              <Pressable
                key={a.id}
                onPress={() => go('accounts')}
                accessibilityRole="button"
                style={[
                  styles.account,
                  { backgroundColor: c.surfaceRaised, borderColor: c.border },
                ]}
              >
                <View style={[styles.edge, { backgroundColor: p.color }]} />
                <PlatformMark id={a.platform} size={36} />
                <Text variant="label" numberOfLines={1} style={{ fontWeight: weights.semibold }}>
                  {a.name}
                </Text>
                <Text variant="meta" tone="muted" numberOfLines={1}>
                  {a.handle ?? p.name}
                </Text>
                <Text variant="meta" tone={ok ? 'muted' : 'danger'} numberOfLines={1}>
                  {!ok
                    ? 'Reconnect'
                    : a.followers === null
                      ? 'Followers unavailable'
                      : `${compact(a.followers)} followers`}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>
      {list('Going out next', next, 'scheduled', 'Nothing is scheduled.')}
      {list('Published last', last, 'published', 'Your published posts show here.')}
    </View>
  );
}

const styles = StyleSheet.create({
  center: { alignItems: 'center', justifyContent: 'center' },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  tile: {
    flexGrow: 1,
    flexBasis: '46%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.lg,
    padding: space.md,
  },
  tileIcon: {
    width: 38,
    height: 38,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  account: {
    width: 158,
    gap: 3,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.lg,
    padding: space.md,
    overflow: 'hidden',
  },
  edge: { position: 'absolute', left: 0, right: 0, top: 0, height: 4 },
  post: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 56 },
  thumb: { width: 42, height: 42, borderRadius: radius.sm },
  step: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.sm },
  stepNo: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
