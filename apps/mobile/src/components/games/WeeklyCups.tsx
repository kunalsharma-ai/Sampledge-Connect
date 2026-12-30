import {
  anyGameById,
  hubGameTitle,
  type CupSection,
  type TournamentView,
} from '@sampledge/contracts';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useCompetitionLive } from '../../lib/gameCompetition';
import { useTournamentsApi } from '../../lib/gameTournaments';
import { radius, space } from '../../theme/themes';
import { Text } from '../Text';

const MEDALS = ['🥇', '🥈', '🥉'];

export const prizeLine = (t: TournamentView) =>
  t.prizes.some(Boolean)
    ? `${t.prizes.map((p, i) => `${MEDALS[i]} ${p}`).join('  ')} points${
        t.minPlayed ? ` when ${t.minPlayed} or more people play` : ''
      }`
    : 'For fun, without points';

/** The game of a cup: its own page, to pick a level. */
export const playForCup = (t: TournamentView) =>
  t.section === 'brain'
    ? router.push({ pathname: '/brain/game', params: { id: t.game } })
    : router.push({ pathname: '/games/game/[id]', params: { id: t.game } });

/** The weekly cups of a section, with one button that does the next thing. */
export function CupBanner({ t, onChanged }: { t: TournamentView; onChanged: () => unknown }) {
  const api = useTournamentsApi();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const best = t.format === 'score';
  const day = new Date(t.status === 'running' ? t.endsAt : t.startsAt).toLocaleString(undefined, {
    weekday: 'short',
    hour: 'numeric',
    minute: '2-digit',
  });
  const open = () =>
    router.push({ pathname: '/games/tournaments', params: { id: t.id, section: t.section } });
  const join = async () => {
    setBusy(true);
    try {
      await api.act(t.id, 'join');
      setError(null);
      await onChanged();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const go = (title: string, onPress: () => void) => (
    <Pressable
      onPress={onPress}
      disabled={busy}
      accessibilityRole="button"
      style={[styles.button, { backgroundColor: '#fff', opacity: busy ? 0.6 : 1 }]}
    >
      <Text variant="label" style={{ color: '#1E1B4B' }}>
        {title}
      </Text>
    </Pressable>
  );
  return (
    <LinearGradient
      colors={best ? ['#9A3412', '#B45309', '#BE123C'] : ['#1E3A8A', '#4338CA', '#7C3AED']}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={styles.card}
      testID={`cup-${t.format}`}
    >
      <View style={styles.row}>
        <View style={styles.icon}>
          <Text style={{ fontSize: 28, lineHeight: 36 }}>{anyGameById(t.game)?.emoji ?? '🏆'}</Text>
        </View>
        <View style={{ flex: 1 }}>
          <Text variant="overline" style={styles.white}>
            {best ? 'WEEKLY CUP' : 'FRIDAY KNOCKOUT'}
          </Text>
          <Text variant="title" numberOfLines={1} style={styles.white}>
            {hubGameTitle(t.game)}
          </Text>
        </View>
      </View>
      <Text style={styles.white}>
        {best ? 'Your best result this week counts.' : 'One against one, a new round every day.'}{' '}
        {t.playerCount} {t.playerCount === 1 ? 'player' : 'players'} ·{' '}
        {t.status === 'running' ? `until ${day}` : `starts ${day}`}
      </Text>
      <Text variant="meta" style={styles.white}>
        {prizeLine(t)}
      </Text>
      {error ? <Text style={styles.white}>{error}</Text> : null}
      <View style={[styles.row, { flexWrap: 'wrap' }]}>
        {t.canJoin ? (
          go('Sign up', () => void join())
        ) : t.joined && t.status === 'running' ? (
          go('Play now', () => playForCup(t))
        ) : t.joined ? (
          <Text variant="label" style={styles.white}>
            ✓ You’re in
          </Text>
        ) : null}
        <Pressable
          onPress={open}
          accessibilityRole="button"
          style={[styles.button, { backgroundColor: 'rgba(255,255,255,0.2)' }]}
        >
          <Text variant="label" style={styles.white}>
            {best ? 'Standings' : t.status === 'running' ? 'Bracket' : 'Details'}
          </Text>
        </Pressable>
      </View>
    </LinearGradient>
  );
}

/** This week's cups of a section on its first page and in the Gaming Arena. */
export function WeeklyCups({ section }: { section: CupSection }) {
  const api = useTournamentsApi();
  const { data, reload } = useCompetitionLive(useCallback(() => api.list(), [api]));
  const cups = data
    ? [...data.running, ...data.open].filter((t) => t.official && t.section === section)
    : [];
  if (!data?.settings.enabled || !cups.length) return null;
  return (
    <View style={{ gap: space.sm }}>
      <Text variant="title">🏆 Cups of this week</Text>
      {cups.map((t) => (
        <CupBanner key={t.id} t={t} onChanged={reload} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: radius.lg, padding: space.md, gap: space.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  icon: {
    width: 52,
    height: 52,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.2)',
  },
  white: { color: '#fff' },
  button: {
    minHeight: 44,
    justifyContent: 'center',
    borderRadius: 999,
    paddingHorizontal: 18,
  },
});
