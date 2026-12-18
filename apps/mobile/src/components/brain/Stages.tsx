import { Ionicons } from '@expo/vector-icons';
import {
  BRAIN_GAME_BY_ID,
  anyGameById,
  type DailyPractice,
  type RoomView,
} from '@sampledge/contracts';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useBrainApi } from '../../lib/brain';
import { useGamesApi } from '../../lib/gamesHub';
import { alpha, radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { Text } from '../Text';
import { LevelBadge } from './BrainBits';

/** Today's practice on the phone (docs/brain-arena.md → Daily Practice). */
export function DailyCard({ full }: { full?: boolean }) {
  const api = useBrainApi();
  const { theme } = useTheme();
  const c = theme.colors;
  const [data, setData] = useState<DailyPractice | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let live = true;
    api
      .daily()
      .then((d) => live && setData(d))
      .catch((e) => live && setError((e as Error).message));
    return () => {
      live = false;
    };
  }, [api]);
  if (!data)
    return error && full ? (
      <Text tone="danger">{error}</Text>
    ) : (
      <View style={[styles.box, { backgroundColor: c.surfaceRaised, height: 120 }]} />
    );
  const claim = async () => {
    setBusy(true);
    try {
      setData(await api.claimDaily());
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <View
      style={[styles.box, { backgroundColor: c.surface, borderColor: c.border }]}
      testID="brain-daily"
    >
      <LinearGradient
        colors={['#059669', '#14B8A6']}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={styles.head}
      >
        <Ionicons name="calendar" size={26} color="#fff" />
        <View style={{ flex: 1 }}>
          <Text variant="bodyStrong" style={{ color: '#fff' }}>
            Today’s practice
          </Text>
          <Text variant="meta" style={{ color: 'rgba(255,255,255,0.9)' }}>
            {data.done} of {data.items.length} done · {data.streak} day
            {data.streak === 1 ? '' : 's'} in a row
          </Text>
        </View>
        {data.bonus.claimed ? (
          <Text variant="label" style={{ color: '#fff' }}>
            ✓ +{data.bonus.points}
          </Text>
        ) : (
          <Pressable
            disabled={!data.bonus.claimable || busy}
            onPress={() => void claim()}
            style={[styles.claim, { opacity: data.bonus.claimable ? 1 : 0.6 }]}
            accessibilityRole="button"
            testID="brain-daily-claim"
          >
            <Text variant="label" style={{ color: '#047857' }}>
              {data.bonus.claimable ? `Claim +${data.bonus.points}` : `+${data.bonus.points}`}
            </Text>
          </Pressable>
        )}
      </LinearGradient>
      {data.items.map((it) => {
        const g = BRAIN_GAME_BY_ID[it.game];
        if (!g) return null;
        return (
          <Pressable
            key={it.game}
            onPress={() =>
              router.push({
                pathname: '/brain/play',
                params: {
                  id: it.game,
                  level: it.difficulty,
                  ...(it.variant ? { variant: it.variant } : {}),
                },
              })
            }
            style={[
              styles.item,
              { backgroundColor: it.done ? alpha('#10B981', 0.1) : c.surfaceRaised },
            ]}
            testID={`brain-daily-${it.game}`}
          >
            <LinearGradient colors={g.colors} style={styles.icon}>
              <Text style={{ fontSize: 22, color: '#fff' }}>{it.done ? '✓' : g.emoji}</Text>
            </LinearGradient>
            <View style={{ flex: 1, gap: 2 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Text variant="label" numberOfLines={1} style={{ flexShrink: 1 }}>
                  {g.title}
                </Text>
                <LevelBadge d={it.difficulty} />
              </View>
              <Text variant="meta" tone="muted" numberOfLines={1}>
                {it.done && it.summary ? `Today: ${it.summary}` : it.reason}
              </Text>
            </View>
          </Pressable>
        );
      })}
      <Text variant="meta" tone="muted" style={{ paddingHorizontal: space.md }}>
        Levels follow a simple rule (not AI): pass two in a row and it goes up, miss two in a row
        and it comes down.
      </Text>
      {error ? (
        <Text variant="meta" tone="danger" style={{ paddingHorizontal: space.md }}>
          {error}
        </Text>
      ) : null}
    </View>
  );
}

/** Your brain battles (rooms), newest first. */
export function BattleList() {
  const api = useGamesApi();
  const { theme } = useTheme();
  const c = theme.colors;
  const [rooms, setRooms] = useState<RoomView[] | null>(null);
  useEffect(() => {
    let live = true;
    api
      .hub()
      .then((h) => live && setRooms(h.rooms.filter((r) => r.kind === 'brainbattle')))
      .catch(() => live && setRooms([]));
    return () => {
      live = false;
    };
  }, [api]);
  if (!rooms) return <Text tone="muted">Loading your battles…</Text>;
  if (!rooms.length)
    return <Text tone="muted">No battles yet. Open any arena game and tap Challenge people.</Text>;
  return (
    <View style={{ gap: space.sm }}>
      {rooms.map((r) => {
        const g = anyGameById(r.game);
        const joined = r.members.filter((m) => m.status === 'joined').length;
        return (
          <Pressable
            key={r.roomId}
            onPress={() => router.push({ pathname: '/games/room/[id]', params: { id: r.roomId } })}
            style={[styles.item, { backgroundColor: c.surface, borderColor: c.border }]}
            testID="battle-row"
          >
            <LinearGradient colors={g?.colors ?? ['#444', '#666']} style={styles.icon}>
              <Text style={{ fontSize: 22 }}>{g?.emoji}</Text>
            </LinearGradient>
            <View style={{ flex: 1 }}>
              <Text variant="label">{g?.title ?? r.game}</Text>
              <Text variant="meta" tone="muted">
                {r.status === 'finished'
                  ? 'Finished'
                  : r.status === 'lobby'
                    ? `Waiting · ${joined}/${r.max} joined`
                    : 'Live now'}
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={c.textSubtle} />
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
    gap: space.sm,
    paddingBottom: space.md,
  },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md },
  claim: {
    backgroundColor: '#fff',
    borderRadius: radius.pill,
    paddingHorizontal: space.md,
    paddingVertical: 6,
  },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    marginHorizontal: space.md,
    padding: space.sm,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'transparent',
  },
  icon: {
    width: 44,
    height: 44,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
