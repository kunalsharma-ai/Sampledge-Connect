import { Ionicons } from '@expo/vector-icons';
import {
  ACHIEVEMENT_COMMENT_MAX,
  ACHIEVEMENT_REACTIONS,
  AUDIENCE_INFO,
  CONGRATS,
  SPHERE_FILTERS,
  SPHERE_FILTER_LABELS,
  reactionInfo,
  type AchievementComment,
  type AchievementPost,
  type SimilarPerson,
  type SphereFilter,
  type SphereHighlights,
  type StreaksOverview,
} from '@sampledge/contracts';
import { LinearGradient } from 'expo-linear-gradient';
import { router, type Href } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useStreaksApi, type AchievementReportReason } from '../../lib/streaks';
import { mix, radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { Button } from '../Button';
import { Text } from '../Text';
import { Panel, PillRow, RingPhoto, ago, openAchiever } from './SphereBits';

const NIGHT = '#1e1b4b';
const cardColors = (color: string): [string, string] => [mix(NIGHT, color, 0.45), NIGHT];

/** StreakSphere on the phone: the same feed, rules and reactions as on the web. */
export function SphereTab({
  data,
  focus,
  refresh,
  onSettings,
  onVisible,
}: {
  data: StreaksOverview;
  /** One achievement to show on top (a notification, a card in a chat). */
  focus: string | null;
  /** Changes when the screen is pulled down. */
  refresh: number;
  onSettings: () => void;
  onVisible: () => void;
}) {
  const api = useStreaksApi();
  const [filter, setFilter] = useState<SphereFilter>('all');
  const [category, setCategory] = useState('');
  const [items, setItems] = useState<AchievementPost[] | null>(null);
  const [next, setNext] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [top, setTop] = useState<SphereHighlights | null>(null);
  const [similar, setSimilar] = useState<SimilarPerson[]>([]);
  const [one, setOne] = useState<AchievementPost | null>(null);
  const on = data.social.visible && data.social.feed;
  useEffect(() => {
    if (!on) return;
    let live = true;
    setItems(null);
    api.feed({ filter, category: category || undefined }).then(
      (p) => {
        if (!live) return;
        setItems(p.items);
        setNext(p.next);
        setError(null);
      },
      (e: Error) => live && setError(e.message),
    );
    return () => {
      live = false;
    };
  }, [api, filter, category, refresh, on]);
  useEffect(() => {
    if (!on) return;
    api.highlights().then(setTop, () => undefined);
    api.similar().then(setSimilar, () => undefined);
  }, [api, refresh, on]);
  useEffect(() => {
    if (focus) api.post(focus).then(setOne, () => setOne(null));
  }, [api, focus]);
  const more = async () => {
    setBusy(true);
    try {
      const p = await api.feed({ filter, category: category || undefined, before: next! });
      setItems((old) => {
        const have = new Set(old?.map((x) => x.id));
        return [...(old ?? []), ...p.items.filter((x) => !have.has(x.id))];
      });
      setNext(p.next);
    } catch (e) {
      Alert.alert((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const change = (p: AchievementPost) => {
    setItems((l) => l?.map((x) => (x.id === p.id ? p : x)) ?? null);
    setOne((o) => (o?.id === p.id ? p : o));
  };
  const drop = (id: string) => {
    setItems((l) => l?.filter((x) => x.id !== id) ?? null);
    setOne((o) => (o?.id === id ? null : o));
  };
  if (!on)
    return (
      <Text tone="muted">StreakSphere is off right now. Your own streaks go on as usual.</Text>
    );
  return (
    <View style={{ gap: space.md }} testID="sphere">
      {!data.visibilityChosen ? (
        <Panel testID="visibility-note">
          <Text>
            Your streaks, badges and level are visible to{' '}
            <Text variant="bodyStrong">
              {AUDIENCE_INFO[data.prefs.visibility].hint.toLowerCase()}
            </Text>
            . What you did stays private: only the counts are shown.
          </Text>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Button title="Fine with me" onPress={onVisible} style={{ flex: 1 }} />
            <Button title="Change" kind="quiet" onPress={onSettings} style={{ flex: 1 }} />
          </View>
        </Panel>
      ) : null}
      {top?.highlights.length ? <Highlights data={top} /> : null}
      <PillRow
        label="Show"
        value={filter}
        onChange={setFilter}
        options={SPHERE_FILTERS.map((f) => [f, SPHERE_FILTER_LABELS[f]])}
      />
      <PillRow
        label="Category"
        value={category}
        onChange={setCategory}
        options={[
          ['', 'Every category'],
          ...data.categories.map(
            (c) => [c.id.replace(/^cat-/, ''), `${c.emoji} ${c.title}`] as [string, string],
          ),
        ]}
      />
      {one ? <PostCard post={one} onChange={change} onGone={drop} open /> : null}
      {error ? <Text tone="danger">{error}</Text> : null}
      {!items && !error ? <Text tone="muted">Loading…</Text> : null}
      {items && !items.length ? (
        <Text tone="muted">
          {filter === 'network' ? 'Quiet in your network.' : 'Nothing here yet.'} Seven days in a
          row put you on StreakSphere.
        </Text>
      ) : null}
      {items
        ?.filter((p) => p.id !== one?.id)
        .map((p) => (
          <PostCard key={p.id} post={p} onChange={change} onGone={drop} />
        ))}
      {next ? (
        <Button title="Show more" kind="quiet" busy={busy} onPress={() => void more()} />
      ) : null}
      {similar.length ? (
        <View style={{ gap: space.sm }}>
          <Text variant="heading">Same interests as you</Text>
          {similar.slice(0, 5).map((s) => (
            <Pressable
              key={s.person.userId}
              accessibilityRole="button"
              onPress={() => openAchiever(s.person.userId)}
              style={styles.row}
            >
              <RingPhoto person={s.person} days={s.current} size={36} press={false} />
              <View style={{ flex: 1 }}>
                <Text variant="label" numberOfLines={1}>
                  {s.person.name}
                </Text>
                <Text variant="meta" tone="muted" numberOfLines={1}>
                  {s.shared.map((c) => `${c.emoji} ${c.label}`).join(' · ')}
                </Text>
              </View>
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
  );
}

const TINT: Record<SphereHighlights['highlights'][number]['id'], [string, string]> = {
  streak: ['#c2410c', '#be123c'],
  consistent: ['#047857', '#0f766e'],
  badges: ['#6d28d9', '#a21caf'],
  trending: ['#1d4ed8', '#6d28d9'],
};

function Highlights({ data }: { data: SphereHighlights }) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={{ gap: 10 }}
      testID="highlights"
    >
      {data.highlights.map((h) => (
        <Pressable
          key={h.id}
          accessibilityRole="button"
          onPress={() => openAchiever(h.person.userId)}
        >
          <LinearGradient colors={TINT[h.id]} style={styles.highlight}>
            <RingPhoto
              person={h.person}
              days={h.id === 'streak' ? h.value : 0}
              size={40}
              press={false}
            />
            <View style={{ flex: 1 }}>
              <Text variant="meta" style={styles.white} numberOfLines={1}>
                {h.emoji} {h.title}
              </Text>
              <Text variant="bodyStrong" style={styles.white} numberOfLines={1}>
                {h.person.me ? 'You' : h.person.name}
              </Text>
              <Text variant="label" style={styles.white}>
                {h.value.toLocaleString()} {h.unit}
              </Text>
            </View>
          </LinearGradient>
        </Pressable>
      ))}
    </ScrollView>
  );
}

const REASONS: [AchievementReportReason, string][] = [
  ['fake', 'It looks fake'],
  ['spam', 'Spam'],
  ['offensive', 'Offensive'],
  ['other', 'Something else'],
];

/** One achievement: who, the streak card, reactions, comments and sharing. */
export function PostCard({
  post: p,
  onChange,
  onGone,
  open = false,
}: {
  post: AchievementPost;
  onChange: (p: AchievementPost) => void;
  onGone: (id: string) => void;
  open?: boolean;
}) {
  const c = useTheme().theme.colors;
  const api = useStreaksApi();
  const [picking, setPicking] = useState(false);
  const [talking, setTalking] = useState(open);
  const [reporting, setReporting] = useState(false);
  const act = async (fn: () => Promise<unknown>, done?: string) => {
    try {
      await fn();
      if (done) Alert.alert(done);
    } catch (e) {
      Alert.alert((e as Error).message);
    }
  };
  const mine = p.myReaction ? reactionInfo(p.myReaction) : null;
  return (
    <Panel testID="achievement-post">
      <View style={styles.row}>
        <RingPhoto person={p.person} days={p.streakNow} size={40} />
        <Pressable
          style={{ flex: 1 }}
          accessibilityRole="button"
          onPress={() => openAchiever(p.person.userId)}
        >
          <Text variant="bodyStrong" numberOfLines={1}>
            {p.person.name}
            {p.person.me ? ' (you)' : ''}
          </Text>
          <Text variant="meta" tone="muted" numberOfLines={1}>
            {p.category ? `${p.category.emoji} ${p.category.label} · ` : ''}
            {ago(p.at)}
          </Text>
        </Pressable>
        {p.can.remove ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Take off StreakSphere"
            hitSlop={10}
            onPress={() =>
              void act(async () => {
                await api.removePost(p.id);
                onGone(p.id);
              }, 'Taken off StreakSphere. The achievement stays yours.')
            }
          >
            <Ionicons name="trash-outline" size={18} color={c.textSubtle} />
          </Pressable>
        ) : p.can.report ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Report"
            hitSlop={10}
            onPress={() => setReporting(!reporting)}
          >
            <Ionicons name="flag-outline" size={18} color={c.textSubtle} />
          </Pressable>
        ) : null}
      </View>
      {reporting ? (
        <View style={styles.wrap}>
          {REASONS.map(([r, label]) => (
            <Chip
              key={r}
              text={label}
              onPress={() => {
                setReporting(false);
                void act(() => api.report('post', p.id, r), 'Reported. Thank you.');
              }}
            />
          ))}
        </View>
      ) : null}
      <LinearGradient
        colors={cardColors(p.color)}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={styles.card}
      >
        <View style={styles.medal}>
          <Text style={{ fontSize: 34, lineHeight: 44 }}>{p.badge?.emoji ?? p.emoji}</Text>
        </View>
        <View style={{ flex: 1, gap: 3 }}>
          {p.team ? (
            <Text variant="meta" style={styles.white}>
              Team {p.team}
            </Text>
          ) : null}
          <Text variant="heading" style={styles.white}>
            {p.title}
          </Text>
          <Text variant="meta" style={styles.white}>
            {p.body}
          </Text>
          <View style={[styles.wrap, { gap: 5 }]}>
            {[
              p.days ? `🔥 ${p.days} days` : null,
              p.points ? `+${p.points.toLocaleString()} points` : null,
              p.badge ? `🏅 ${p.badge.title}` : null,
            ].map((t) =>
              t ? (
                <View key={t} style={styles.fact}>
                  <Text variant="meta" style={styles.white}>
                    {t}
                  </Text>
                </View>
              ) : null,
            )}
          </View>
        </View>
      </LinearGradient>
      {picking ? (
        <View style={[styles.picker, { backgroundColor: c.surfaceRaised }]}>
          {ACHIEVEMENT_REACTIONS.map((r) => (
            <Pressable
              key={r.id}
              accessibilityRole="button"
              accessibilityLabel={r.label}
              accessibilityState={{ selected: p.myReaction === r.id }}
              hitSlop={4}
              onPress={() => {
                setPicking(false);
                void act(async () =>
                  onChange(await api.react(p.id, p.myReaction === r.id ? null : r.id)),
                );
              }}
              style={{ padding: 6 }}
            >
              <Text style={{ fontSize: 25, lineHeight: 32 }}>{r.emoji}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
      <View style={[styles.wrap, { alignItems: 'center' }]}>
        {p.can.react ? (
          <Chip
            text={mine ? `${mine.emoji} ${mine.label}` : '☺ React'}
            on={!!mine}
            onPress={() => setPicking(!picking)}
          />
        ) : null}
        {p.can.comment || p.commentCount ? (
          <Chip
            text={`${p.person.me ? 'Comments' : 'Congratulate'}${p.commentCount ? ` (${p.commentCount})` : ''}`}
            onPress={() => setTalking(!talking)}
          />
        ) : null}
        <Chip
          text="Share"
          onPress={() =>
            router.push({ pathname: '/streaks/share', params: { id: p.id } } as unknown as Href)
          }
        />
        {p.reactionCount ? (
          <Text variant="meta" tone="muted" style={{ marginLeft: 'auto' }}>
            {p.reactions
              .slice(0, 3)
              .map((r) => reactionInfo(r.id).emoji)
              .join('')}{' '}
            {p.reactionCount}
          </Text>
        ) : null}
      </View>
      {talking ? (
        <Comments post={p} onCount={(n) => onChange({ ...p, commentCount: p.commentCount + n })} />
      ) : null}
    </Panel>
  );
}

function Chip({ text, onPress, on = false }: { text: string; onPress: () => void; on?: boolean }) {
  const c = useTheme().theme.colors;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={[styles.chip, { backgroundColor: on ? c.accent : c.surfaceRaised }]}
    >
      <Text variant="label" style={{ color: on ? c.onAccent : c.text }}>
        {text}
      </Text>
    </Pressable>
  );
}

function Comments({ post: p, onCount }: { post: AchievementPost; onCount: (n: number) => void }) {
  const c = useTheme().theme.colors;
  const api = useStreaksApi();
  const [list, setList] = useState<AchievementComment[] | null>(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const load = useCallback(
    () => void api.comments(p.id).then(setList, () => setList([])),
    [api, p.id],
  );
  useEffect(load, [load]);
  const send = async (body: string) => {
    if (!body.trim() || busy) return;
    setBusy(true);
    try {
      const x = await api.comment(p.id, body.trim());
      setList((l) => [...(l ?? []), x]);
      setText('');
      onCount(1);
    } catch (e) {
      Alert.alert((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <View style={{ gap: 10 }}>
      {list?.map((x) => (
        <View key={x.id} style={[styles.row, { alignItems: 'flex-start' }]}>
          <RingPhoto person={x.person} size={26} />
          <View style={{ flex: 1 }}>
            <Text variant="label">{x.person.me ? 'You' : x.person.name}</Text>
            <Text>{x.text}</Text>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={x.canDelete ? 'Delete comment' : 'Report comment'}
            hitSlop={8}
            onPress={() =>
              void (
                x.canDelete
                  ? api.removeComment(x.id).then(() => {
                      setList((l) => l?.filter((y) => y.id !== x.id) ?? null);
                      onCount(-1);
                    })
                  : api
                      .report('comment', x.id, 'offensive')
                      .then(() => Alert.alert('Reported. Thank you.'))
              ).catch((e: Error) => Alert.alert(e.message))
            }
          >
            <Ionicons
              name={x.canDelete ? 'trash-outline' : 'flag-outline'}
              size={16}
              color={c.textSubtle}
            />
          </Pressable>
        </View>
      ))}
      {p.can.comment ? (
        <>
          {!p.person.me ? (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ gap: 6 }}
            >
              {CONGRATS.map((t) => (
                <Chip key={t} text={t} onPress={() => void send(t)} />
              ))}
            </ScrollView>
          ) : null}
          <View style={styles.row}>
            <TextInput
              value={text}
              onChangeText={setText}
              maxLength={ACHIEVEMENT_COMMENT_MAX}
              accessibilityLabel="Write a comment"
              placeholder="Say something kind"
              placeholderTextColor={c.textSubtle}
              onSubmitEditing={() => void send(text)}
              returnKeyType="send"
              style={[
                styles.input,
                { color: c.text, backgroundColor: c.surfaceSunken, borderColor: c.border },
              ]}
            />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Send"
              accessibilityState={{ disabled: busy || !text.trim() }}
              disabled={busy || !text.trim()}
              hitSlop={8}
              onPress={() => void send(text)}
            >
              <Ionicons name="send" size={20} color={text.trim() ? c.accent : c.textSubtle} />
            </Pressable>
          </View>
        </>
      ) : null}
    </View>
  );
}

/**
 * An achievement shared in a chat: read live for each reader, so somebody who may not see it
 * sees nothing of it (docs/streaks.md → StreakSphere).
 */
export function AchievementLinkCard({ postId }: { postId: string }) {
  const c = useTheme().theme.colors;
  const api = useStreaksApi();
  const [p, setP] = useState<AchievementPost | null>(null);
  const [gone, setGone] = useState(false);
  useEffect(() => {
    let live = true;
    api.post(postId).then(
      (d) => live && setP(d),
      () => live && setGone(true),
    );
    return () => {
      live = false;
    };
  }, [api, postId]);
  if (gone)
    return (
      <View style={[styles.link, { backgroundColor: c.surface, padding: space.md }]}>
        <Text variant="meta" tone="muted">
          This achievement isn’t shared with you, or it was taken down.
        </Text>
      </View>
    );
  if (!p) return null;
  return (
    <Pressable
      testID="achievement-link-card"
      accessibilityRole="button"
      accessibilityLabel={`${p.person.name}: ${p.title}`}
      onPress={() =>
        router.push({
          pathname: '/streaks',
          params: { focus: `post:${p.id}` },
        } as unknown as Href)
      }
    >
      <LinearGradient colors={cardColors(p.color)} style={[styles.card, styles.link]}>
        <View style={[styles.medal, { width: 48, height: 48 }]}>
          <Text style={{ fontSize: 26, lineHeight: 34 }}>{p.badge?.emoji ?? p.emoji}</Text>
        </View>
        <View style={{ flex: 1 }}>
          <Text variant="meta" style={styles.white} numberOfLines={1}>
            {p.person.name}
          </Text>
          <Text variant="bodyStrong" style={styles.white}>
            {p.title}
          </Text>
          {p.reactionCount ? (
            <Text variant="meta" style={styles.white}>
              {p.reactionCount} cheering
            </Text>
          ) : null}
        </View>
      </LinearGradient>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  white: { color: '#fff' },
  highlight: {
    width: 230,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    borderRadius: 18,
  },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderRadius: 18,
  },
  medal: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,.15)',
  },
  fact: {
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 1,
    backgroundColor: 'rgba(255,255,255,.2)',
  },
  picker: {
    flexDirection: 'row',
    alignSelf: 'flex-start',
    borderRadius: 999,
    paddingHorizontal: 6,
  },
  chip: { borderRadius: 999, paddingHorizontal: 12, paddingVertical: 8 },
  input: {
    flex: 1,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 14,
    paddingVertical: 9,
  },
  link: { width: 270, borderRadius: radius.lg, marginTop: 4 },
});
