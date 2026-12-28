import { Ionicons } from '@expo/vector-icons';
import {
  LIVE_ALERTS,
  liveCategoryLabel,
  liveCount,
  liveDuration,
  type LiveAlerts,
  type LiveBell,
  type LiveDoor,
  type LiveDoorQueue,
  type LiveMilestone,
  type LivePrefs,
  type LivePulse,
  type LiveView,
} from '@sampledge/contracts';
import { router, type Href } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useAttempt, useLiveData, useLiveSend } from '../../state/useLive';
import { radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { Avatar } from '../Avatar';
import { Button } from '../Button';
import { LineChartM } from '../InsightCharts';
import { SmallButton } from '../NetworkBits';
import { Text } from '../Text';
import { LiveSheet, ReactionChips, type IconName } from './LiveBits';
import { LivePeoplePick, PersonLine } from './LivePeoplePick';

/** Who is told, who may come in, and how it goes (docs/vibelive.md → Alerts, Asking to watch). */

function Choices<T extends string>({
  items,
  value,
  onPick,
}: {
  items: readonly { id: T; label: string; hint: string }[];
  value: T | undefined;
  onPick: (v: T) => void;
}) {
  const c = useTheme().theme.colors;
  return (
    <View style={{ gap: space.sm }} accessibilityRole="radiogroup">
      {items.map((x) => {
        const on = x.id === value;
        return (
          <Pressable
            key={x.id}
            onPress={() => onPick(x.id)}
            accessibilityRole="radio"
            accessibilityState={{ checked: on }}
            aria-checked={on}
            style={[
              styles.choice,
              { borderColor: on ? c.accent : c.border, backgroundColor: c.surfaceRaised },
            ]}
          >
            <Ionicons
              name={on ? 'radio-button-on' : 'radio-button-off'}
              size={20}
              color={on ? c.accent : c.textMuted}
            />
            <View style={{ flex: 1 }}>
              <Text variant="label">{x.label}</Text>
              <Text variant="meta" tone="muted">
                {x.hint}
              </Text>
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

/** "Tell me when somebody goes live". */
export function AlertsSheet({ onClose }: { onClose: () => void }) {
  const send = useLiveSend();
  const { data, reload } = useLiveData<LivePrefs>('/prefs');
  const { error, run } = useAttempt();
  const [now, setNow] = useState<LiveAlerts | null>(null);
  return (
    <LiveSheet title="Tell me when somebody goes live" onClose={onClose}>
      <Text variant="meta" tone="muted">
        Invitations always reach you. The bell on one broadcaster comes before this.
      </Text>
      <Choices
        items={LIVE_ALERTS}
        value={now ?? data?.alerts}
        onPick={(alerts) => {
          setNow(alerts);
          void run(async () => {
            await send('PUT', '/prefs', { alerts });
            await reload();
          }).then(() => setNow(null));
        }}
      />
      {error ? <Text tone="danger">{error}</Text> : null}
      <Button
        kind="quiet"
        icon="notifications-outline"
        title="Sound, pop-up and quiet hours"
        onPress={() => {
          onClose();
          router.push('/settings/notification-studio' as Href);
        }}
      />
    </LiveSheet>
  );
}

const BELLS = [
  { id: 'on', label: 'Always tell me', hint: 'Every time they go live' },
  { id: 'default', label: 'My usual choice', hint: 'As set for everybody in Vibe Live' },
  { id: 'off', label: 'Never', hint: 'Only when they invite you themselves' },
] as const satisfies readonly { id: LiveBell; label: string; hint: string }[];
export const BELL_ICON: Record<LiveBell, IconName> = {
  on: 'notifications',
  default: 'notifications-outline',
  off: 'notifications-off-outline',
};

/** The bell of one broadcaster. */
export function BellSheet({
  host,
  bell,
  onChange,
  onClose,
}: {
  host: { userId: string; displayName: string };
  bell: LiveBell;
  onChange: (b: LiveBell) => void;
  onClose: () => void;
}) {
  const send = useLiveSend();
  const { error, run } = useAttempt();
  return (
    <LiveSheet title={`When ${host.displayName} goes live`} onClose={onClose}>
      <Choices
        items={BELLS}
        value={bell}
        onPick={(b) => {
          onChange(b);
          void run(() => send('PUT', `/creators/${host.userId}/bell`, { bell: b })).then((ok) =>
            ok ? onClose() : onChange(bell),
          );
        }}
      />
      {error ? <Text tone="danger">{error}</Text> : null}
    </LiveSheet>
  );
}

/** More people for a broadcast that is on. */
export function InviteWatchSheet({
  live,
  setLive,
  onClose,
}: {
  live: LiveView;
  setLive: (v: LiveView) => void;
  onClose: () => void;
}) {
  const send = useLiveSend();
  const { error, busy, run } = useAttempt();
  const [ids, setIds] = useState<string[]>([]);
  return (
    <LiveSheet title="Invite people to watch" onClose={onClose}>
      <Text variant="meta" tone="muted">
        They get a notification now and may watch, whoever this broadcast is for.
      </Text>
      <LivePeoplePick label="People" max={50} value={ids} onChange={setIds} />
      {error ? <Text tone="danger">{error}</Text> : null}
      <Button
        title={ids.length > 1 ? `Invite ${ids.length}` : 'Invite'}
        disabled={!ids.length}
        busy={busy}
        onPress={() =>
          void run(async () =>
            setLive(await send<LiveView>('POST', `/${live.liveId}/invite`, { userIds: ids })),
          ).then((ok) => ok && onClose())
        }
      />
    </LiveSheet>
  );
}

/** A broadcast that isn't for you, whose host lets you ask. */
export function DoorCard({ door }: { door: LiveDoor }) {
  const c = useTheme().theme.colors;
  const send = useLiveSend();
  const { error, busy, run } = useAttempt();
  const [state, setState] = useState(door.state);
  const asked = state === 'asked';
  return (
    <View
      style={[styles.door, { backgroundColor: c.surface, borderColor: c.border }]}
      testID="live-door-card"
    >
      <Avatar name={door.host.displayName} uri={door.host.avatarUrl} size={44} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="bodyStrong" numberOfLines={2}>
          {door.title}
        </Text>
        <Text variant="meta" tone="muted">
          {door.host.displayName}, {liveCategoryLabel(door.category)}
        </Text>
        {error ? (
          <Text variant="meta" tone="danger">
            {error}
          </Text>
        ) : null}
      </View>
      {state === 'declined' ? (
        <Text variant="label" tone="muted">
          Not this time
        </Text>
      ) : (
        <SmallButton
          kind={asked ? 'quiet' : 'primary'}
          title={asked ? 'Asked' : 'Ask to watch'}
          icon={asked ? 'checkmark' : undefined}
          accessibilityLabel={
            asked ? `Take back your request to watch ${door.title}` : `Ask to watch ${door.title}`
          }
          onPress={() =>
            !busy &&
            void run(async () => {
              const d = await send<LiveDoor>(asked ? 'DELETE' : 'PUT', `/${door.liveId}/door`);
              setState(d.state);
            })
          }
        />
      )}
    </View>
  );
}

/** The same on the broadcast's own screen, over the dark stage. Opens by itself once let in. */
export function AskAtDoor({ liveId }: { liveId: string }) {
  const { data } = useLiveData<LiveDoor>(`/${liveId}/door`, 15_000);
  return data ? (
    <View style={{ alignSelf: 'stretch', gap: 10 }}>
      <Text style={{ color: '#fff', textAlign: 'center' }}>
        This broadcast is for other people, but {data.host.displayName} lets you ask.
      </Text>
      <DoorCard key={data.state} door={data} />
    </View>
  ) : null;
}

/** Who waits outside; for the host and moderators who look after the audience. */
export function useDoor(live: LiveView | null) {
  const on = !!live && live.allow.watchRequests && live.me.rights.includes('viewers');
  return useLiveData<LiveDoorQueue>(on ? `/${live.liveId}/door/asked` : null, 0, {
    liveId: live?.liveId ?? '',
    of: 'door',
  });
}
export function DoorQueue({ live, door }: { live: LiveView; door: ReturnType<typeof useDoor> }) {
  const send = useLiveSend();
  const { error, busy, run } = useAttempt();
  const asked = door.data?.asked ?? [];
  if (!asked.length) return null;
  return (
    <View style={styles.queue}>
      <Text variant="label">Asking to watch</Text>
      {asked.map(({ person: p }) => (
        <PersonLine
          key={p.userId}
          person={p}
          note={p.headline || p.organizationName || `@${p.handle}`}
        >
          {([true, false] as const).map((accept) => (
            <SmallButton
              key={String(accept)}
              kind={accept ? 'primary' : 'quiet'}
              title={accept ? 'Let in' : 'Decline'}
              accessibilityLabel={`${accept ? 'Let in' : 'Decline'} ${p.displayName}`}
              onPress={() =>
                !busy &&
                void run(async () => {
                  await send('POST', `/${live.liveId}/door/${p.userId}`, { accept });
                  await door.reload();
                })
              }
            />
          ))}
        </PersonLine>
      ))}
      {error ? <Text tone="danger">{error}</Text> : null}
    </View>
  );
}

/** The host's numbers while on air, counted by the server. */
export function PulseSheet({
  live,
  milestones,
  onShare,
  onClose,
}: {
  live: LiveView;
  milestones: (p: LivePulse) => LiveMilestone[];
  onShare: (p: LivePulse, m?: LiveMilestone) => void;
  onClose: () => void;
}) {
  const c = useTheme().theme.colors;
  const { data: p, error } = useLiveData<LivePulse>(`/${live.liveId}/pulse`, 5_000);
  const seconds = live.startedAt ? (Date.now() - Date.parse(live.startedAt)) / 1000 : 0;
  const tiles: [string, string][] = p
    ? [
        ['Watching', liveCount(p.viewers)],
        ['Most at once', liveCount(p.peakViewers)],
        ['Came by', liveCount(p.uniqueViewers)],
        ['Comments', liveCount(p.comments)],
        ['Reactions', liveCount(p.reactionTotal)],
        ['New followers', liveCount(p.newFollowers)],
        ['Stay on average', liveDuration(p.averageWatchSeconds)],
        ['Questions', liveCount(p.questions)],
        ['Time live', liveDuration(seconds)],
      ]
    : [];
  return (
    <LiveSheet title="Your numbers" onClose={onClose}>
      {!p ? <Text tone="muted">{error ?? 'Loading'}</Text> : null}
      <View style={styles.tiles}>
        {tiles.map(([label, value]) => (
          <View key={label} accessible style={[styles.tile, { backgroundColor: c.surfaceRaised }]}>
            <Text variant="heading">{value}</Text>
            <Text variant="meta" tone="muted">
              {label}
            </Text>
          </View>
        ))}
      </View>
      {p ? <ReactionChips counts={p.reactions} /> : null}
      {p && p.timeline.length > 1 ? (
        <LineChartM
          labels={p.timeline.map((_, i) => String(i))}
          series={[{ label: 'Watching', values: p.timeline, area: true }]}
          formatLabel={(m) => `${m} min`}
        />
      ) : null}
      {p?.fans.length ? (
        <View>
          <Text variant="label">Most active</Text>
          {p.fans.map((f) => (
            <PersonLine
              key={f.person.userId}
              person={f.person}
              note={`${f.comments} ${f.comments === 1 ? 'comment' : 'comments'}, ${f.taps} reactions`}
            />
          ))}
        </View>
      ) : null}
      {p
        ? milestones(p).map((m) => (
            <View key={m.id} style={[styles.reached, { backgroundColor: c.surfaceRaised }]}>
              <Text style={{ fontSize: 24, lineHeight: 30 }}>{m.emoji}</Text>
              <View style={{ flex: 1 }}>
                <Text variant="label">{m.title}</Text>
                <Text variant="meta" tone="muted">
                  {m.line}
                </Text>
              </View>
              <SmallButton title="Share" onPress={() => onShare(p, m)} />
            </View>
          ))
        : null}
    </LiveSheet>
  );
}

const styles = StyleSheet.create({
  choice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    borderWidth: 1,
    borderRadius: radius.lg,
    padding: space.md,
  },
  door: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.lg,
    padding: space.md,
  },
  queue: { borderWidth: 1, borderColor: '#F9A825', borderRadius: radius.lg, padding: space.md },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  tile: { flexGrow: 1, flexBasis: '30%', borderRadius: radius.md, padding: space.md, gap: 2 },
  reached: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    borderRadius: radius.lg,
    padding: space.md,
  },
});
