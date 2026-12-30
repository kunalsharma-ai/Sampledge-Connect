import { Ionicons } from '@expo/vector-icons';
import type { LiveView, NetworkPerson } from '@sampledge/contracts';
import { LinearGradient } from 'expo-linear-gradient';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CallVideo } from '../../calls/CallVideo';
import type { LivePeople, LivePerson } from '../../calls/useLiveMedia';
import { useLeft } from '../../state/useLive';
import { weights, radius } from '../../theme/themes';
import { Avatar } from '../Avatar';
import { CameraOffAvatar } from '../avatar/CameraOffAvatar';
import { Text } from '../Text';

/** Your own part, when you are on screen from this phone. */
export interface LiveOwn {
  userId: string;
  media: LivePerson;
  mirror: boolean;
  sharing: boolean;
}
interface Tile {
  person: NetworkPerson;
  role: string | null;
  until: string | null;
  media: LivePerson;
  self: boolean;
}

/** Everyone on screen: one alone fills it, several share it, a shared screen is large on top. */
export function LiveGrid({
  live,
  people,
  me,
}: {
  live: LiveView;
  people: LivePeople;
  me?: LiveOwn;
}) {
  const insets = useSafeAreaInsets();
  const tile = (person: NetworkPerson, role: string | null, until: string | null): Tile => {
    const self = me?.userId === person.userId;
    return { person, role, until, self, media: self ? me.media : (people[person.userId] ?? {}) };
  };
  const tiles = [
    tile(live.host, 'Host', null),
    ...live.stage.map((s) => tile(s.person, s.cohost ? 'Co-host' : null, s.until)),
  ];
  const face = (t: Tile, alone = false, whole = alone && live.orientation !== 'portrait') => (
    <Face
      key={t.person.userId}
      tile={t}
      alone={alone}
      whole={whole}
      mirror={t.self && !!me?.mirror}
    />
  );
  const shared = tiles.find((t) => t.media.screen);
  const sharing = shared ?? (me?.sharing ? tiles.find((t) => t.self) : undefined);
  const focus =
    live.layout === 'focus' && tiles.length > 1
      ? (tiles.find((t) => t.person.userId === (live.focusUserId ?? live.host.userId)) ?? tiles[0]!)
      : null;
  if (!sharing && tiles.length === 1)
    return (
      <View
        style={
          live.orientation === 'portrait'
            ? StyleSheet.absoluteFill
            : [styles.wide, { top: insets.top + 92 }]
        }
      >
        {face(tiles[0]!, true)}
      </View>
    );
  // Under the names at the top, and above the comments.
  const area = [styles.area, { paddingTop: insets.top + 96 }];
  if (sharing || focus)
    return (
      <View style={area}>
        <View style={{ flex: 3 }}>
          {shared ? (
            <View style={styles.tile}>
              <CallVideo video={shared.media.screen!} fit="contain" />
              <Text variant="meta" style={styles.shares}>
                {shared.person.displayName} shares their screen
              </Text>
            </View>
          ) : sharing ? (
            <View style={[styles.tile, styles.middle]}>
              <Ionicons name="phone-portrait-outline" size={34} color="#fff" />
              <Text style={{ color: '#fff' }}>Everyone sees your screen</Text>
            </View>
          ) : (
            face(focus!, false, true)
          )}
        </View>
        <View style={styles.row}>
          {tiles.filter((t) => sharing || t !== focus).map((t) => face(t))}
        </View>
      </View>
    );
  const rows =
    tiles.length === 2
      ? tiles.map((t) => [t])
      : tiles.length === 3
        ? [[tiles[0]!], tiles.slice(1)]
        : Array.from({ length: Math.ceil(tiles.length / 2) }, (_, i) =>
            tiles.slice(i * 2, i * 2 + 2),
          );
  return (
    <View style={area}>
      {rows.map((r) => (
        <View key={r[0]!.person.userId} style={styles.row}>
          {r.map((t) => face(t))}
        </View>
      ))}
    </View>
  );
}

function Face({
  tile: { person, role, until, media, self },
  alone,
  whole,
  mirror,
}: {
  tile: Tile;
  alone: boolean;
  whole: boolean;
  mirror: boolean;
}) {
  const left = useLeft(until);
  return (
    <View style={alone ? { flex: 1 } : styles.tile}>
      {media.camera ? (
        <CallVideo video={media.camera} mirror={mirror} fit={whole ? 'contain' : 'cover'} />
      ) : (
        <LinearGradient
          colors={['#2a0f3d', '#0b1020']}
          style={[StyleSheet.absoluteFill, styles.middle]}
        >
          <CameraOffAvatar
            userId={person.userId}
            name={person.displayName}
            size={alone ? 320 : 150}
          >
            <Avatar name={person.displayName} uri={person.avatarUrl} size={alone ? 96 : 56} />
          </CameraOffAvatar>
        </LinearGradient>
      )}
      {alone ? null : (
        <View style={styles.name}>
          {media.mic ? null : (
            <Ionicons name="mic-off" size={13} color="#fff" accessibilityLabel="Microphone off" />
          )}
          <Text variant="meta" numberOfLines={1} style={styles.nameText}>
            {self ? 'You' : person.displayName}
            {role ? `, ${role}` : ''}
          </Text>
          {until ? <Text variant="meta" style={styles.left}>{`${left} s`}</Text> : null}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  /** A wide picture stands above the comments instead of behind them. */
  wide: { position: 'absolute', left: 0, right: 0, aspectRatio: 16 / 9, maxHeight: '60%' },
  area: { ...StyleSheet.absoluteFill, gap: 6, paddingHorizontal: 6, paddingBottom: 300 },
  row: { flex: 1, flexDirection: 'row', gap: 6 },
  tile: { flex: 1, borderRadius: radius.md, overflow: 'hidden', backgroundColor: '#0b1020' },
  middle: { alignItems: 'center', justifyContent: 'center', gap: 8 },
  name: {
    position: 'absolute',
    left: 6,
    right: 6,
    bottom: 6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  nameText: {
    flexShrink: 1,
    color: '#fff',
    fontWeight: weights.semibold,
    backgroundColor: 'rgba(0,0,0,0.6)',
    borderRadius: 6,
    overflow: 'hidden',
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  left: {
    color: '#1b1200',
    backgroundColor: '#F9A825',
    borderRadius: 6,
    overflow: 'hidden',
    paddingHorizontal: 5,
    paddingVertical: 2,
  },
  shares: {
    position: 'absolute',
    top: 6,
    left: 6,
    color: '#fff',
    backgroundColor: 'rgba(0,0,0,0.65)',
    borderRadius: 6,
    overflow: 'hidden',
    paddingHorizontal: 7,
    paddingVertical: 3,
  },
});
