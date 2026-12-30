import { Ionicons } from '@expo/vector-icons';
import {
  SOCIAL_PLATFORM_BY_ID,
  canMoveSocialPost,
  socialPostTime,
  type SocialPlatformId,
  type SocialPostView,
} from '@sampledge/contracts';
import { router } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSocialApi, useSocialLive, useSocialSpace } from '../../lib/socialPublishing';
import { alpha, weights, radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { EmptyState } from '../../ui/EmptyState';
import { Button } from '../Button';
import { Chips } from '../Chips';
import { PlatformMark } from '../SocialMark';
import { Text } from '../Text';
import { MovePage, Page } from './SocialBits';
import { Card, POST_STATUS, PostCard } from './SocialTabs';

const key = (d: Date) => d.toDateString();
const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

/** A month with a dot for every post, and under it the posts of the chosen day. */
export function SocialCalendar({ onOpen }: { onOpen: (id: string) => void }) {
  const c = useTheme().theme.colors;
  const api = useSocialApi();
  const { compose } = useSocialSpace();
  const [day, setDay] = useState(() => addDays(new Date(), 0));
  const [platform, setPlatform] = useState<SocialPlatformId | 'all'>('all');
  const [moving, setMoving] = useState<SocialPostView | null>(null);
  const [year, month] = [day.getFullYear(), day.getMonth()];
  // Whole weeks, Monday first.
  const days = useMemo(() => {
    const first = new Date(year, month, 1);
    const next = new Date(year, month + 1, 1);
    const list: Date[] = [];
    for (
      let d = addDays(first, -((first.getDay() + 6) % 7));
      d < next || list.length % 7;
      d = addDays(d, 1)
    )
      list.push(d);
    return list;
  }, [year, month]);
  const load = useCallback(async () => {
    const [r, drafts] = await Promise.all([
      api.calendar(days[0]!, addDays(days.at(-1)!, 1)),
      api.list('drafts'),
    ]);
    return {
      items: r.items,
      loose: drafts.items.filter((p) => !p.scheduledAt && (p.company?.can.edit ?? true)),
    };
  }, [api, days]);
  const { data, error } = useSocialLive(load, ['posts']);
  const used = [
    ...new Set((data?.items ?? []).flatMap((p) => p.deliveries.map((d) => d.platform))),
  ];
  const byDay = useMemo(() => {
    const m = new Map<string, SocialPostView[]>();
    for (const p of data?.items ?? []) {
      const at = socialPostTime(p);
      if (!at || (platform !== 'all' && !p.deliveries.some((d) => d.platform === platform)))
        continue;
      const k = key(new Date(at));
      m.set(k, [...(m.get(k) ?? []), p]);
    }
    return m;
  }, [data, platform]);
  const today = key(new Date());
  const past = key(day) !== today && day < new Date();
  const arrow = (by: 1 | -1) => (
    <Pressable
      onPress={() => setDay(new Date(year, month + by, 1))}
      hitSlop={10}
      accessibilityRole="button"
      accessibilityLabel={by < 0 ? 'Previous month' : 'Next month'}
    >
      <Ionicons name={by < 0 ? 'chevron-back' : 'chevron-forward'} size={22} color={c.text} />
    </Pressable>
  );
  const row = (p: SocialPostView) => {
    const at = socialPostTime(p);
    const can = canMoveSocialPost(p.status) && (p.company?.can.edit ?? true);
    return (
      <Card key={p.id}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
          <View style={[styles.edge, { backgroundColor: POST_STATUS[p.status].tone }]} />
          <Pressable
            onPress={() => onOpen(p.id)}
            accessibilityRole="button"
            style={{ flex: 1, gap: 2 }}
          >
            <Text numberOfLines={2}>{p.title || p.caption || 'Post without words'}</Text>
            <Text variant="meta" tone="muted">
              {[
                at &&
                  new Date(at).toLocaleTimeString(undefined, {
                    hour: 'numeric',
                    minute: '2-digit',
                  }),
                POST_STATUS[p.status].label,
                p.company?.author.name,
              ]
                .filter(Boolean)
                .join(' · ')}
            </Text>
          </Pressable>
          {[...new Set(p.deliveries.map((d) => d.platform))].slice(0, 3).map((x) => (
            <PlatformMark key={x} id={x} size={20} />
          ))}
          {can ? (
            <Pressable
              onPress={() => setMoving(p)}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={p.scheduledAt ? 'Move to another day' : 'Plan a day'}
              style={styles.move}
            >
              <Ionicons name="calendar-outline" size={20} color={c.accent} />
            </Pressable>
          ) : null}
        </View>
      </Card>
    );
  };
  return (
    <View style={{ gap: space.md }} testID="social-calendar">
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        {arrow(-1)}
        <Text variant="heading">
          {day.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}
        </Text>
        {arrow(1)}
      </View>
      {used.length > 1 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          <Chips<SocialPlatformId | 'all'>
            options={[
              { key: 'all', label: 'Every platform' },
              ...used.map((p) => ({ key: p, label: SOCIAL_PLATFORM_BY_ID[p].name })),
            ]}
            selected={[platform]}
            onToggle={setPlatform}
            label="Platform"
          />
        </ScrollView>
      ) : null}
      {error && !data ? <Text tone="danger">{error}</Text> : null}
      <Card>
        <View style={styles.grid}>
          {days.slice(0, 7).map((d) => (
            <Text key={key(d)} variant="meta" tone="subtle" style={styles.weekday}>
              {d.toLocaleDateString(undefined, { weekday: 'narrow' })}
            </Text>
          ))}
          {days.map((d) => {
            const k = key(d);
            const on = k === key(day);
            const posts = byDay.get(k) ?? [];
            return (
              <Pressable
                key={k}
                onPress={() => setDay(d)}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                accessibilityLabel={`${d.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}, ${posts.length} ${posts.length === 1 ? 'post' : 'posts'}`}
                style={styles.day}
              >
                <View
                  style={[
                    styles.number,
                    on && { backgroundColor: c.accent },
                    !on && k === today && { backgroundColor: alpha(c.accent, 0.18) },
                  ]}
                >
                  <Text
                    variant="label"
                    style={{
                      color: on ? c.onAccent : c.text,
                      opacity: d.getMonth() === month ? 1 : 0.45,
                      fontWeight: posts.length ? weights.semibold : undefined,
                    }}
                  >
                    {d.getDate()}
                  </Text>
                </View>
                <View style={styles.dots}>
                  {posts.slice(0, 4).map((p) => (
                    <View
                      key={p.id}
                      style={[styles.dot, { backgroundColor: POST_STATUS[p.status].tone }]}
                    />
                  ))}
                </View>
              </Pressable>
            );
          })}
        </View>
      </Card>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
        <Text variant="bodyStrong" style={{ flex: 1 }}>
          {day.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}
        </Text>
        {past ? null : (
          <Button
            kind="quiet"
            icon="add"
            title="New post"
            onPress={() => {
              const at = new Date(day);
              at.setHours(10, 0, 0, 0);
              router.push({
                pathname: compose,
                params: {
                  at: new Date(Math.max(at.getTime(), Date.now() + 3_600_000)).toISOString(),
                },
              });
            }}
          />
        )}
      </View>
      {!data && !error ? <ActivityIndicator color={c.accent} /> : null}
      {(byDay.get(key(day)) ?? []).map(row)}
      {data && !byDay.get(key(day)) ? <Text tone="muted">Nothing on this day.</Text> : null}
      {data?.loose.length ? (
        <>
          <Text variant="bodyStrong">Drafts without a day</Text>
          {data.loose.map(row)}
        </>
      ) : null}
      {moving ? <MovePage post={moving} onClose={() => setMoving(null)} /> : null}
    </View>
  );
}

/** One post, opened from a notification, the calendar or the overview. */
export function OnePost({
  id,
  onClose,
  onOpenHubPost,
}: {
  id: string;
  onClose: () => void;
  /** Company posts: opens the post in its channel. */
  onOpenHubPost?: (postId: string) => void;
}) {
  const api = useSocialApi();
  const load = useCallback(() => api.get(id), [api, id]);
  const { data, error } = useSocialLive(load, ['posts']);
  const c = useTheme().theme.colors;
  return (
    <Page title={onOpenHubPost ? 'Company post' : 'Post'} onClose={onClose}>
      <ScrollView contentContainerStyle={{ paddingHorizontal: space.lg, paddingBottom: 40 }}>
        {error ? (
          <EmptyState
            icon="document-text"
            title="This post isn’t here"
            body="It was removed, or it went back to its author as a draft."
          />
        ) : data ? (
          <PostCard
            post={data}
            onOpenHubPost={
              onOpenHubPost &&
              ((p) => {
                onClose();
                onOpenHubPost(p);
              })
            }
            onLeave={onClose}
          />
        ) : (
          <ActivityIndicator color={c.accent} />
        )}
      </ScrollView>
    </Page>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  weekday: { width: `${100 / 7}%`, textAlign: 'center', paddingBottom: 4 },
  day: { width: `${100 / 7}%`, alignItems: 'center', minHeight: 48, paddingTop: 3 },
  number: {
    width: 32,
    height: 32,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dots: { flexDirection: 'row', gap: 3, height: 8, alignItems: 'center' },
  dot: { width: 6, height: 6, borderRadius: 3 },
  edge: { width: 4, alignSelf: 'stretch', borderRadius: 2 },
  move: { width: 36, height: 40, alignItems: 'center', justifyContent: 'center' },
});
