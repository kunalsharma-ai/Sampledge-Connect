import { Ionicons } from '@expo/vector-icons';
import {
  HUB_ANNOUNCEMENTS,
  hubAnnouncement,
  type HubAnnouncementCategory,
  type HubHome,
  type HubPost,
} from '@sampledge/contracts';
import { router, type Href } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { alpha, weights, radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { ChoiceButton } from '../calendar/Fields';
import { Text } from '../Text';
import { PillButton, PillTabs, count } from './HubBits';
import { HubFeed } from './HubFeed';

export const dayTime = (iso: string) =>
  new Date(iso).toLocaleString(undefined, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  });

type State = 'current' | 'waiting' | 'past';
const EMPTY: Record<State, [string, string]> = {
  current: ['No announcements right now', 'News from the people who run your channels shows here.'],
  waiting: ['Nothing to confirm', 'You have confirmed everything that asked for it.'],
  past: ['Nothing here yet', 'Announcements move here when they end.'],
};

/** The announcement centre: by kind, what waits for me, and what is over. */
export function HubAnnouncements({ home }: { home: HubHome }) {
  const [state, setState] = useState<State>('current');
  const [category, setCategory] = useState<HubAnnouncementCategory | ''>('');
  const canWrite = home.channels.some(
    (x) => (x.can.announce || x.can.urgent) && x.can.post && !x.archived,
  );
  return (
    <HubFeed
      key={`${state}|${category}`}
      query={{ view: 'announcements', state, ...(category ? { category } : {}) }}
      empty={{ icon: 'megaphone', title: EMPTY[state][0], body: EMPTY[state][1] }}
      header={
        <View style={{ gap: space.sm, paddingTop: space.sm }}>
          <PillTabs<State>
            label="Announcements"
            value={state}
            onChange={setState}
            tabs={[
              { key: 'current', label: 'Current' },
              { key: 'waiting', label: 'To confirm', count: home.waiting },
              { key: 'past', label: 'Past' },
            ]}
          />
          <View style={[styles.row, { paddingHorizontal: space.lg }]}>
            <ChoiceButton
              title="All kinds"
              value={category}
              active={!!category}
              options={[
                { id: '', label: 'All kinds' },
                ...HUB_ANNOUNCEMENTS.map((a) => ({ id: a.id, label: `${a.emoji} ${a.label}` })),
              ]}
              onPick={(id) => setCategory(id as HubAnnouncementCategory | '')}
            />
            {canWrite ? (
              <PillButton
                solid
                icon="megaphone-outline"
                title="New"
                label="New announcement"
                onPress={() =>
                  router.push({ pathname: '/channels/write', params: { kind: 'notice' } })
                }
              />
            ) : null}
          </View>
        </View>
      }
    />
  );
}

/** On the home feed: a quiet line while something waits to be confirmed. */
export function WaitingBanner({ n, onOpen }: { n: number; onOpen: () => void }) {
  const c = useTheme().theme.colors;
  if (!n) return null;
  return (
    <Pressable
      onPress={onOpen}
      accessibilityRole="button"
      testID="hub-waiting"
      style={[styles.banner, { backgroundColor: c.surface, borderColor: c.border }]}
    >
      <Ionicons name="megaphone" size={18} color={c.warning} />
      <Text variant="label" style={{ flex: 1 }}>
        {n === 1
          ? 'One announcement asks you to confirm that you read it'
          : `${n} announcements ask you to confirm that you read them`}
      </Text>
      <Ionicons name="chevron-forward" size={16} color={c.textMuted} />
    </Pressable>
  );
}

/** What kind of announcement it is, who it is for and until when. */
export function AnnouncementLine({ post }: { post: HubPost }) {
  const c = useTheme().theme.colors;
  const a = post.announcement;
  if (!a) return null;
  const k = hubAnnouncement(a.category);
  const urgent = k.tone === 'urgent';
  const color = k.tone === 'strong' ? c.warning : c.accent;
  const about = [
    a.target &&
      `Only for ${[...a.target.names, a.target.people ? count(a.target.people, 'person', 'people') : ''].filter(Boolean).join(', ')}`,
    a.expiresAt && `${a.expired ? 'Ended' : 'Until'} ${dayTime(a.expiresAt)}`,
  ].filter(Boolean);
  return (
    <View style={{ gap: 5 }}>
      <View style={[styles.kind, { backgroundColor: urgent ? '#B91C1C' : alpha(color, 0.15) }]}>
        <Text
          variant="meta"
          style={{ color: urgent ? '#fff' : color, fontWeight: weights.semibold }}
        >
          {k.emoji} {k.label}
        </Text>
      </View>
      {about.length ? (
        <Text variant="meta" tone="muted">
          {about.join(' · ')}
        </Text>
      ) : null}
    </View>
  );
}

/** "I have read this", and for its author who did. */
export function AnnouncementFoot({ post, onAck }: { post: HubPost; onAck: () => Promise<void> }) {
  const c = useTheme().theme.colors;
  const [busy, setBusy] = useState(false);
  const a = post.announcement;
  if (!a || post.status !== 'published') return null;
  const ask = a.ack === 'waiting' && !a.expired;
  if (!ask && a.ack !== 'done' && !post.can.readers) return null;
  return (
    <View style={[styles.foot, { backgroundColor: c.surfaceSunken }]}>
      <Text
        variant="label"
        style={[
          { flexGrow: 1, flexShrink: 1, flexBasis: 150 },
          a.ack === 'done' && { color: c.success },
        ]}
      >
        {ask
          ? 'Please confirm that you have read this.'
          : a.ack === 'done'
            ? '✓ You confirmed it'
            : a.mustAck
              ? 'People are asked to confirm this.'
              : 'See who has read it so far.'}
      </Text>
      {ask ? (
        <PillButton
          solid
          icon="checkmark-done"
          title="I have read this"
          disabled={busy}
          onPress={() => {
            setBusy(true);
            void onAck().finally(() => setBusy(false));
          }}
        />
      ) : null}
      {post.can.readers ? (
        <PillButton
          icon="people-outline"
          title="Who has read it"
          onPress={() =>
            router.push({ pathname: '/channels/readers', params: { id: post.postId } } as Href)
          }
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    marginHorizontal: space.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.lg,
    padding: space.md,
  },
  kind: {
    alignSelf: 'flex-start',
    borderRadius: radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 3,
  },
  foot: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: space.sm,
    borderRadius: radius.md,
    padding: space.md,
  },
});
