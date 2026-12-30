import { Ionicons } from '@expo/vector-icons';
import {
  liveAudienceLabel,
  liveCategoryLabel,
  liveCount,
  liveDuration,
  type LiveCategory,
  type LiveCommunityRoom,
  type LiveCreatorCard,
  type LiveEvent,
  type LivePast,
  type LiveReplay,
  type LiveView,
  type NetworkPerson,
} from '@sampledge/contracts';
import { router, type Href } from 'expo-router';
import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { weights, radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { Avatar } from '../Avatar';
import { Button } from '../Button';
import { Empty, SmallButton } from '../NetworkBits';
import { Text } from '../Text';
import {
  AUDIENCE_ICON,
  LiveBadge,
  LiveCover,
  Since,
  Viewers,
  styles as bits,
  type IconName,
} from './LiveBits';

/** The cards of VibeLive's lists, and where each of them opens. */
export const liveTo = {
  watch: (id: string) => router.push({ pathname: '/live/[id]', params: { id } } as Href),
  event: (id: string) => router.push(`/live/event/${id}` as Href),
  room: (id: string) => router.push(`/live/room/${id}` as Href),
  replay: (id: string) => router.push(`/live/replay/${id}` as Href),
  creator: (id: string) => router.push(`/live/creator/${id}` as Href),
  go: (from: { event?: string; room?: string } = {}) =>
    router.push({ pathname: '/live/new', params: from } as Href),
  plan: (event?: string) =>
    router.push({ pathname: '/live/plan', params: event ? { event } : {} } as Href),
};

/** Today, tomorrow or the day, with the time, in the phone's own time zone. */
export function liveWhen(iso: string): string {
  const d = new Date(iso);
  const time = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  const days = Math.round(
    (new Date(d).setHours(0, 0, 0, 0) - new Date().setHours(0, 0, 0, 0)) / 86_400_000,
  );
  const day =
    days === 0
      ? 'Today'
      : days === 1
        ? 'Tomorrow'
        : d.toLocaleDateString([], {
            weekday: 'short',
            day: 'numeric',
            month: 'short',
            ...(d.getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }),
          });
  return `${day}, ${time}`;
}
export const liveDay = (iso: string) =>
  new Date(iso).toLocaleDateString([], { dateStyle: 'medium' });

/** What a list shows before it has something: loading, an error with a retry, or nothing. */
export function ListState({
  of: { data, error, reload },
  what,
  empty,
  icon = 'radio-outline',
}: {
  of: { data: unknown; error: string | null; reload: () => Promise<void> };
  /** "Couldn’t load …" */
  what: string;
  empty?: { title: string; body?: string } | null | false;
  icon?: IconName;
}) {
  if (!data && error)
    return (
      <>
        <Empty icon="cloud-offline-outline" title={`Couldn’t load ${what}`} body={error} />
        <Button title="Try again" kind="quiet" onPress={() => void reload()} />
      </>
    );
  if (!data) return <ActivityIndicator accessibilityLabel="Loading" />;
  return empty ? <Empty icon={icon} title={empty.title} body={empty.body} /> : null;
}

export function LiveSection({
  title,
  hint,
  children,
}: {
  title: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <View style={{ gap: space.md }}>
      <View>
        <Text variant="heading" accessibilityRole="header">
          {title}
        </Text>
        {hint ? (
          <Text variant="meta" tone="muted">
            {hint}
          </Text>
        ) : null}
      </View>
      {children}
    </View>
  );
}

export function LiveBox({ children }: { children: ReactNode }) {
  const c = useTheme().theme.colors;
  return (
    <View
      style={[
        styles.card,
        { backgroundColor: c.surface, borderColor: c.border, padding: space.md, gap: space.sm },
      ]}
    >
      {children}
    </View>
  );
}

function Card({
  onPress,
  label,
  cover,
  badges,
  person,
  title,
  lines,
  icon,
}: {
  onPress: () => void;
  label: string;
  cover: {
    category: LiveCategory;
    liveId?: string;
    path?: string;
    thumbAt?: string | null;
    hasCover: boolean;
  };
  badges: ReactNode;
  person: NetworkPerson;
  title: string;
  lines: (string | null)[];
  icon?: IconName;
}) {
  const c = useTheme().theme.colors;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={[styles.card, { backgroundColor: c.surface, borderColor: c.border }]}
    >
      <View style={styles.picture}>
        <LiveCover live={cover} />
        <View style={styles.badges}>{badges}</View>
      </View>
      <View style={styles.info}>
        <Avatar name={person.displayName} uri={person.avatarUrl} size={40} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="bodyStrong" numberOfLines={2}>
            {title}
          </Text>
          {lines.map((l, i) =>
            l ? (
              <View key={i} style={styles.line}>
                {icon && i === lines.length - 1 ? (
                  <Ionicons name={icon} size={13} color={c.textMuted} />
                ) : null}
                <Text variant="meta" tone="muted" style={{ flexShrink: 1 }}>
                  {l}
                </Text>
              </View>
            ) : null,
          )}
        </View>
      </View>
    </Pressable>
  );
}
function Tag({ children }: { children: string }) {
  return (
    <View style={bits.pill}>
      <Text style={bits.pillText}>{children}</Text>
    </View>
  );
}

export function LiveCard({ live }: { live: LiveView }) {
  const host = live.isHost ? 'You' : live.host.displayName;
  return (
    <Card
      onPress={() => liveTo.watch(live.liveId)}
      label={`${live.title}, ${host}, ${live.viewers} watching`}
      cover={live}
      badges={
        <>
          <LiveBadge />
          <Viewers n={live.viewers} />
          <View style={{ flex: 1 }} />
          <Since at={live.startedAt} />
        </>
      }
      person={live.host}
      title={live.title}
      lines={[
        live.stage.length ? `${host} and ${live.stage.length} on screen` : host,
        `${liveAudienceLabel(live.audience)}, ${liveCategoryLabel(live.category)}`,
      ]}
      icon={AUDIENCE_ICON[live.audience]}
    />
  );
}

const EVENT_STATE = {
  scheduled: null,
  live: null,
  done: 'Finished',
  cancelled: 'Cancelled',
  missed: 'Did not happen',
} as const;

export function EventCard({ event: e }: { event: LiveEvent }) {
  const host = e.isHost ? 'You' : e.host.displayName;
  return (
    <Card
      onPress={() => liveTo.event(e.eventId)}
      label={`${e.title}, ${host}, ${liveWhen(e.startsAt)}`}
      cover={{ path: `/events/${e.eventId}`, hasCover: e.hasCover, category: e.category }}
      badges={
        <>
          {e.state === 'live' ? <LiveBadge /> : <Tag>{liveWhen(e.startsAt)}</Tag>}
          <View style={{ flex: 1 }} />
          {e.me.going && e.state === 'scheduled' ? <Tag>Registered</Tag> : null}
        </>
      }
      person={e.host}
      title={e.title}
      lines={[
        e.room ? `${host}, ${e.room.name}` : host,
        [
          EVENT_STATE[e.state],
          liveCategoryLabel(e.category),
          `${liveCount(e.goingCount)} registered`,
        ]
          .filter(Boolean)
          .join(', '),
      ]}
    />
  );
}

export function ReplayCard({ replay: r }: { replay: LiveReplay }) {
  return (
    <Card
      onPress={() => liveTo.replay(r.replayId)}
      label={`Replay: ${r.title}, ${r.host.displayName}`}
      cover={{ path: `/replays/${r.replayId}`, hasCover: r.hasCover, category: r.category }}
      badges={
        <>
          <Tag>Replay</Tag>
          <View style={{ flex: 1 }} />
          <Tag>{liveDuration(r.durationSeconds)}</Tag>
        </>
      }
      person={r.host}
      title={r.title}
      lines={[`${r.isHost ? 'You' : r.host.displayName}, ${liveDay(r.recordedAt)}`]}
    />
  );
}

const DAY_NAMES = [
  'Sundays',
  'Mondays',
  'Tuesdays',
  'Wednesdays',
  'Thursdays',
  'Fridays',
  'Saturdays',
];
export function roomTimes({ times }: Pick<LiveCommunityRoom, 'times'>): string {
  if (!times) return 'No fixed time';
  const days =
    times.weekdays.length === 7 ? 'Every day' : times.weekdays.map((d) => DAY_NAMES[d]).join(', ');
  return `${days} at ${times.time} (${times.timeZone.replace(/_/g, ' ')})`;
}

export function RoomCard({ room: r }: { room: LiveCommunityRoom }) {
  return (
    <Card
      onPress={() => liveTo.room(r.roomId)}
      label={`Room: ${r.name}, ${roomTimes(r)}`}
      cover={{ hasCover: false, category: r.category }}
      badges={r.liveId ? <LiveBadge /> : <Tag>{liveCategoryLabel(r.category)}</Tag>}
      person={r.owner}
      title={r.name}
      lines={[
        r.description || null,
        `${liveCount(r.followers)} following${r.following ? ', you too' : ''}`,
        roomTimes(r),
      ]}
      icon="repeat-outline"
    />
  );
}

export function CreatorCard({ creator: x }: { creator: LiveCreatorCard }) {
  const c = useTheme().theme.colors;
  return (
    <Pressable
      onPress={() => liveTo.creator(x.person.userId)}
      accessibilityRole="button"
      accessibilityLabel={`${x.person.displayName}, ${x.followers} followers${x.liveId ? ', live now' : ''}`}
      style={[styles.card, styles.creator, { backgroundColor: c.surface, borderColor: c.border }]}
    >
      <Avatar name={x.person.displayName} uri={x.person.avatarUrl} size={56} />
      <Text variant="label" numberOfLines={1}>
        {x.person.displayName}
      </Text>
      <Text variant="meta" tone="muted">
        {liveCount(x.followers)} followers
      </Text>
      {x.liveId ? <LiveBadge /> : null}
    </Pressable>
  );
}

export function PastRow({ past: p }: { past: LivePast }) {
  return (
    <View style={styles.past}>
      <View style={styles.small}>
        <LiveCover live={p} />
      </View>
      <Pressable
        style={{ flex: 1 }}
        onPress={() => liveTo.creator(p.host.userId)}
        accessibilityRole="button"
        accessibilityLabel={`${p.title}, open ${p.host.displayName}'s page`}
      >
        <Text variant="label" numberOfLines={1}>
          {p.title}
        </Text>
        <Text variant="meta" tone="muted">
          {p.host.displayName}, {liveDay(p.startedAt)}, {liveDuration(p.durationSeconds)}
        </Text>
      </Pressable>
      {p.replayId ? (
        <SmallButton icon="play" title="Replay" onPress={() => liveTo.replay(p.replayId!)} />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  picture: { aspectRatio: 16 / 8 },
  badges: { flexDirection: 'row', gap: 6, padding: 10 },
  info: { flexDirection: 'row', gap: space.md, padding: space.md },
  line: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  creator: { width: 132, alignItems: 'center', gap: 3, padding: space.md },
  past: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: 6 },
  small: { width: 84, height: 48, borderRadius: radius.sm, overflow: 'hidden' },
});
export const liveInput = StyleSheet.create({
  search: {
    minHeight: 46,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 14,
    fontWeight: weights.regular,
    fontSize: 15,
  },
});
