import { Ionicons } from '@expo/vector-icons';
import {
  HUB_BADGES_MAX,
  HUB_BOARD_PERIODS,
  HUB_POINTS,
  hubDid,
  uuidv7,
  type HubBadgeDef,
  type HubBoard,
  type HubBoardPeriod,
  type HubBoardRow,
  type HubEarnedBadge,
  type HubHighlights,
  type HubHome,
  type HubPointId,
} from '@sampledge/contracts';
import { router, type Href } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { confirmThen } from '../../lib/confirm';
import { useHubActions, useHubRead } from '../../state/useCommunityHub';
import { weights, radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { EmptyState } from '../../ui/EmptyState';
import { Button } from '../Button';
import { Field } from '../ChannelBits';
import { PersonLink } from '../PersonLink';
import { Text } from '../Text';
import { Choice } from '../voice/VoiceBits';
import { ChannelIcon, HubCard, PersonFace, PillTabs, count, openChannel, tryTo } from './HubBits';
import { HubPostCard } from './HubPostCard';
import { Row } from './Moment';
import { LogoLoader } from '../AnimatedLogo';

const PAD = { padding: space.lg, gap: space.md, paddingBottom: 110 };
const TABS = [
  { key: 'board', label: 'Leaderboard' },
  { key: 'week', label: 'This week' },
  { key: 'rules', label: 'Points and badges' },
] as const;

/** Who takes part, the week in short, and how points and badges work here. */
export function HubLeaderboard({ home, onSaved }: { home: HubHome; onSaved: () => void }) {
  const [tab, setTab] = useState<(typeof TABS)[number]['key']>('board');
  return (
    <View style={{ flex: 1 }} testID="hub-leaderboard">
      <View style={{ flexShrink: 0 }}>
        <PillTabs label="Leaderboard" value={tab} onChange={setTab} tabs={[...TABS]} />
      </View>
      {tab === 'board' ? (
        <Board home={home} />
      ) : tab === 'week' ? (
        <Week />
      ) : home.manager ? (
        <Editor home={home} onSaved={onSaved} />
      ) : (
        <HowItWorks home={home} />
      )}
    </View>
  );
}

const didText = (row: HubBoardRow) =>
  HUB_POINTS.filter((p) => row.did[p.id])
    .map((p) => hubDid(p.id, row.did[p.id]))
    .join(' · ');

function Badges({
  list,
  onHold,
}: {
  list: HubEarnedBadge[];
  onHold?: (b: HubEarnedBadge) => void;
}) {
  const c = useTheme().theme.colors;
  if (!list.length) return null;
  return (
    <View style={styles.badges}>
      {list.map((b) => {
        const can = !!onHold && !!b.byName;
        return (
          <Pressable
            key={b.badgeId}
            disabled={!can}
            onPress={() => onHold?.(b)}
            accessibilityRole={can ? 'button' : undefined}
            accessibilityLabel={[b.name, b.note || b.about, b.byName && `from ${b.byName}`]
              .filter(Boolean)
              .join(', ')}
            accessibilityHint={can ? 'Take it back' : undefined}
            style={[styles.badge, { backgroundColor: c.surfaceSunken }]}
          >
            <Text variant="meta">
              {b.emoji} {b.name}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const PLACE = [
  ['#FACC15', '#422006'],
  ['#CBD5E1', '#0F172A'],
  ['#FDBA74', '#431407'],
];

function Board({ home }: { home: HubHome }) {
  const c = useTheme().theme.colors;
  const act = useHubActions();
  const [period, setPeriod] = useState<HubBoardPeriod>('month');
  const [channelId, setChannelId] = useState('');
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const {
    data: b,
    missing,
    reload,
  } = useHubRead<HubBoard>(
    `/board?${new URLSearchParams({ period, tz, ...(channelId ? { channelId } : {}) }).toString()}`,
  );
  const takeBack = (r: HubBoardRow, badge: HubEarnedBadge) =>
    confirmThen(
      `Take back “${badge.name}”?`,
      `${r.person.name} loses this badge. Only who gave it and people who manage the hub can do this.`,
      'Take it back',
      () =>
        void tryTo(
          act.takeBadge(r.person.userId, badge.badgeId).then(reload),
          'Couldn’t take it back',
        ),
    );
  return (
    <ScrollView contentContainerStyle={PAD}>
      <Choice
        label="Period"
        value={period}
        options={HUB_BOARD_PERIODS.map((p) => ({ id: p.id, label: p.label }))}
        onChange={setPeriod}
      />
      <Choice
        label="Channel"
        value={channelId}
        options={[
          { id: '', label: 'Whole company' },
          ...home.channels
            .filter((x) => !x.archived)
            .map((x) => ({ id: x.channelId, label: x.name })),
        ]}
        onChange={setChannelId}
      />
      {!b ? (
        missing ? (
          <EmptyState icon="cloud-offline" title="Couldn’t count the points" />
        ) : (
          <ActivityIndicator color={c.accent} />
        )
      ) : (
        <>
          <HubCard style={{ gap: space.sm }}>
            <View style={styles.row}>
              <PersonFace person={b.me.person} />
              <View style={{ flex: 1 }}>
                <Text variant="heading">
                  You have {count(b.me.points, 'point')}
                  {b.me.rank ? `, place ${b.me.rank} of ${b.people}` : ''}
                </Text>
                <Text variant="meta" tone="muted">
                  {didText(b.me) ||
                    'Post, comment or react in an open channel to get your first points.'}
                </Text>
              </View>
            </View>
            <Badges list={b.me.badges} />
            <Row
              label="Show me to others"
              value={!b.hidden}
              onChange={(on) => void tryTo(act.boardMe(!on).then(reload), 'Couldn’t change that')}
            />
          </HubCard>
          {b.canGive && b.badges.some((x) => !x.metric) ? (
            <Button
              title="Give a badge"
              icon="ribbon-outline"
              kind="quiet"
              onPress={() => router.push('/channels/badge' as Href)}
            />
          ) : null}
          {b.rows.length ? (
            <HubCard style={{ paddingVertical: 0 }}>
              {b.rows.map((r, i) => (
                <View
                  key={r.person.userId}
                  style={[
                    styles.line,
                    { borderTopColor: c.border, borderTopWidth: i ? StyleSheet.hairlineWidth : 0 },
                  ]}
                >
                  <View
                    style={[
                      styles.place,
                      { backgroundColor: PLACE[r.rank - 1]?.[0] ?? c.surfaceSunken },
                    ]}
                  >
                    <Text variant="label" style={{ color: PLACE[r.rank - 1]?.[1] ?? c.textMuted }}>
                      {r.rank}
                    </Text>
                  </View>
                  <PersonFace person={r.person} size={36} />
                  <View style={{ flex: 1, gap: 2 }}>
                    <PersonLink
                      userId={r.person.userId}
                      name={r.person.name}
                      variant="bodyStrong"
                    />
                    <Text variant="meta" tone="muted">
                      {didText(r)}
                    </Text>
                    <Badges
                      list={r.badges}
                      onHold={
                        b.canGive && r.person.userId !== b.me.person.userId
                          ? (badge) => takeBack(r, badge)
                          : undefined
                      }
                    />
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    <Text variant="heading">{r.points.toLocaleString()}</Text>
                    <Text variant="meta" tone="muted">
                      points
                    </Text>
                  </View>
                </View>
              ))}
            </HubCard>
          ) : (
            <EmptyState
              icon="trophy"
              title="No points in this period yet"
              body="Posts, comments, reactions, ideas and votes in open channels give points."
            />
          )}
        </>
      )}
    </ScrollView>
  );
}

const nothing = () => undefined;

function Week() {
  const c = useTheme().theme.colors;
  const { data: h, missing } = useHubRead<HubHighlights>('/highlights');
  if (!h)
    return missing ? (
      <EmptyState icon="cloud-offline" title="Couldn’t load the week" />
    ) : (
      <LogoLoader color={c.accent} style={{ marginTop: space.xl }} />
    );
  if (!h.people)
    return (
      <EmptyState
        icon="sparkles"
        title="A quiet week"
        body="The best posts and the liveliest channels of the last seven days show here."
      />
    );
  return (
    <ScrollView contentContainerStyle={PAD}>
      <Figures
        list={[
          ['People took part', h.people],
          ['Posts', h.posts],
          ['Comments', h.comments],
          ['Reactions', h.reactions],
        ]}
      />
      {h.channels.length ? (
        <HubCard style={{ gap: space.sm }}>
          <Text variant="heading">Liveliest channels</Text>
          {h.channels.map((x) => (
            <Pressable
              key={x.channel.channelId}
              onPress={() => openChannel(x.channel.channelId)}
              accessibilityRole="button"
              style={[styles.row, { minHeight: 44 }]}
            >
              <ChannelIcon channel={x.channel} size={34} />
              <View style={{ flex: 1 }}>
                <Text variant="bodyStrong" numberOfLines={1}>
                  {x.channel.name}
                </Text>
                <Text variant="meta" tone="muted">
                  {count(x.posts, 'post')} ·{' '}
                  {count(x.engagement, 'comment or reaction', 'comments and reactions')}
                </Text>
              </View>
            </Pressable>
          ))}
        </HubCard>
      ) : null}
      {h.topPosts.length ? <Text variant="heading">Posts of the week</Text> : null}
      {h.topPosts.map((p) => (
        <HubPostCard key={p.postId} post={p} onChange={nothing} />
      ))}
    </ScrollView>
  );
}

/** Numbers in two columns. */
export function Figures({ list }: { list: [string, number][] }) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
      {list.map(([label, n]) => (
        <View key={label} style={{ flexBasis: '47%', flexGrow: 1 }}>
          <HubCard style={{ gap: 2 }}>
            <Text variant="meta" tone="muted">
              {label}
            </Text>
            <Text variant="title">{n.toLocaleString()}</Text>
          </HubCard>
        </View>
      ))}
    </View>
  );
}

function HowItWorks({ home }: { home: HubHome }) {
  const r = home.settings.recognition;
  return (
    <ScrollView contentContainerStyle={PAD}>
      <HubCard style={{ gap: space.sm }}>
        <Text variant="heading">Points</Text>
        {HUB_POINTS.filter((p) => r.points[p.id]).map((p) => (
          <View key={p.id} style={styles.row}>
            <Text style={{ flex: 1 }}>{p.label}</Text>
            <Text tone="muted">{r.points[p.id]}</Text>
          </View>
        ))}
        <Text variant="meta" tone="muted">
          {r.dailyMax ? `Up to ${r.dailyMax.toLocaleString()} points a day. ` : ''}What you do on
          your own posts doesn’t count, and neither does anything in private channels.
        </Text>
      </HubCard>
      <HubCard style={{ gap: space.md }}>
        <Text variant="heading">Badges</Text>
        {r.badges.map((b) => (
          <View key={b.id} style={styles.row}>
            <Text style={styles.emoji}>{b.emoji}</Text>
            <View style={{ flex: 1 }}>
              <Text variant="bodyStrong">{b.name}</Text>
              <Text variant="meta" tone="muted">
                {b.metric
                  ? `Comes by itself after ${hubDid(b.metric, b.count)}`
                  : 'Given by people who run a channel'}
              </Text>
            </View>
          </View>
        ))}
      </HubCard>
    </ScrollView>
  );
}

const whole = (v: string, max: number) =>
  Math.min(max, Math.floor(Number(v.replace(/\D/g, '')) || 0));

/** People who manage the hub choose the points and badges. */
function Editor({ home, onSaved }: { home: HubHome; onSaved: () => void }) {
  const act = useHubActions();
  const [r, setR] = useState(home.settings.recognition);
  const [state, setState] = useState<'idle' | 'busy' | 'saved'>('idle');
  const edit = (p: Partial<typeof r>) => {
    setR({ ...r, ...p });
    setState('idle');
  };
  const badge = (i: number, p: Partial<HubBadgeDef>) =>
    edit({ badges: r.badges.map((b, k) => (k === i ? { ...b, ...p } : b)) });
  return (
    <ScrollView contentContainerStyle={PAD} keyboardShouldPersistTaps="handled">
      <HubCard style={{ gap: space.md }}>
        <Text variant="heading">Points</Text>
        <Text tone="muted">
          0 means it gives no points. Changes count for every period, also past ones.
        </Text>
        {HUB_POINTS.map((p) => (
          <Field
            key={p.id}
            label={p.label}
            keyboardType="number-pad"
            value={String(r.points[p.id])}
            onChangeText={(v) => edit({ points: { ...r.points, [p.id]: whole(v, 1000) } })}
          />
        ))}
        <Field
          label="Most points in one day"
          help="Keeps it fair. 0 means no limit."
          keyboardType="number-pad"
          value={String(r.dailyMax)}
          onChangeText={(v) => edit({ dailyMax: whole(v, 100_000) })}
        />
      </HubCard>
      {r.badges.map((b, i) => (
        <HubCard key={b.id} style={{ gap: space.md }}>
          <View style={[styles.row, { alignItems: 'flex-end' }]}>
            <View style={{ width: 64 }}>
              <Field
                label="Emoji"
                value={b.emoji}
                maxLength={16}
                onChangeText={(emoji) => badge(i, { emoji })}
              />
            </View>
            <View style={{ flex: 1 }}>
              <Field
                label="Badge"
                value={b.name}
                maxLength={40}
                onChangeText={(name) => badge(i, { name })}
              />
            </View>
            <Pressable
              onPress={() => edit({ badges: r.badges.filter((_, k) => k !== i) })}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={`Delete badge ${b.name || i + 1}`}
              style={{ paddingBottom: 12 }}
            >
              <TrashIcon />
            </Pressable>
          </View>
          <Field
            label="What it is for"
            value={b.about}
            maxLength={160}
            onChangeText={(about) => badge(i, { about })}
          />
          <Choice
            label="How people get it"
            value={b.metric ?? ''}
            options={[
              { id: '', label: 'Given by people who run a channel' },
              ...HUB_POINTS.map((p) => ({
                id: p.id as string,
                label: `By itself, after this many ${p.did}`,
              })),
            ]}
            onChange={(id) => badge(i, { metric: (id as HubPointId) || null })}
          />
          {b.metric ? (
            <Field
              label="How many"
              keyboardType="number-pad"
              value={b.count ? String(b.count) : ''}
              onChangeText={(v) => badge(i, { count: whole(v, 100_000) })}
            />
          ) : null}
        </HubCard>
      ))}
      {r.badges.length < HUB_BADGES_MAX ? (
        <Button
          title="Add a badge"
          icon="add"
          kind="quiet"
          onPress={() =>
            edit({
              badges: [
                ...r.badges,
                { id: uuidv7(), name: '', emoji: '🏅', about: '', metric: null, count: 1 },
              ],
            })
          }
        />
      ) : null}
      <Button
        title={state === 'saved' ? 'Saved' : 'Save'}
        busy={state === 'busy'}
        onPress={async () => {
          setState('busy');
          const recognition = {
            ...r,
            badges: r.badges.map((b) => ({ ...b, count: Math.max(1, b.count) })),
          };
          const ok = await tryTo(
            act.saveSettings({ ...home.settings, recognition }),
            'Couldn’t save the points and badges',
          );
          setState(ok ? 'saved' : 'idle');
          if (ok) onSaved();
        }}
      />
    </ScrollView>
  );
}

function TrashIcon() {
  const c = useTheme().theme.colors;
  return <Ionicons name="trash-outline" size={20} color={c.textMuted} />;
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  line: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: space.sm,
    paddingVertical: space.md,
  },
  place: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  badge: {
    minHeight: 26,
    justifyContent: 'center',
    borderRadius: radius.pill,
    paddingHorizontal: 9,
  },
  emoji: { fontSize: 24, lineHeight: 32, fontWeight: weights.regular },
});
