import { Ionicons } from '@expo/vector-icons';
import { rankColors, type MyGamingProfile } from '@sampledge/contracts';
import { LinearGradient } from 'expo-linear-gradient';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useGamesApi } from '../../../lib/gamesHub';
import { useWorkspace } from '../../../state/AppProvider';
import { space } from '../../../theme/themes';
import { useTheme } from '../../../theme/ThemeProvider';
import { SampCoin } from '../../coin/SampCoin';
import { Emblem } from '../../ranks/Emblem';
import { Text } from '../../Text';
import { PlayerFace } from './PlayerFace';

/** Your gaming profile, read again a moment after a match or a reward has been counted. */
function useMyGaming(): MyGamingProfile | null {
  const api = useGamesApi();
  const { engine } = useWorkspace();
  const [me, setMe] = useState<MyGamingProfile | null>(null);
  const load = useCallback(
    () =>
      void api.match
        .me()
        .then(setMe)
        .catch(() => undefined),
    [api],
  );
  useEffect(() => {
    load();
    let timer: ReturnType<typeof setTimeout> | null = null;
    const soon = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(load, 700);
    };
    const offs = [engine.events.on('games', soon), engine.events.on('streaks', soon)];
    return () => {
      if (timer) clearTimeout(timer);
      offs.forEach((off) => off());
    };
  }, [engine, load]);
  return me;
}

/** Rolls to a new value, from the one that was there. */
function Rolling({ to, end = '' }: { to: number; end?: string }) {
  const { reducedMotion } = useTheme();
  const [v, setV] = useState(reducedMotion ? to : 0);
  const at = useRef(v);
  useEffect(() => {
    const from = at.current;
    if (reducedMotion || from === to) {
      at.current = to;
      setV(to);
      return;
    }
    let n = 0;
    const id = setInterval(() => {
      const k = Math.min(1, ++n / 18);
      at.current = Math.round(from + (to - from) * (1 - Math.pow(1 - k, 3)));
      setV(at.current);
      if (k === 1) clearInterval(id);
    }, 45);
    return () => clearInterval(id);
  }, [to, reducedMotion]);
  return (
    <Text variant="title" style={styles.value} numberOfLines={1} adjustsFontSizeToFit>
      {v.toLocaleString('en-IN')}
      {end}
    </Text>
  );
}

/** You as a player, on top of Games: the same as on the web (docs/gaming-profile.md). */
export function GamingHeader({
  section = 'games',
  onOpen,
}: {
  section?: 'games' | 'brain';
  onOpen?: () => void;
}) {
  const me = useMyGaming();
  if (!me) return null;
  const rank = me.card[section];
  const place = me[section].place;
  const near = section === 'games' && !me.ranks.games.game ? me.ranks.games.towards : null;
  const { played, wins, losses, winRate } = me.people;
  const icon = (name: 'trophy' | 'shield-half' | 'flash' | 'stats-chart', tone: string) => (
    <Ionicons name={name} size={20} color={tone} />
  );
  const stat = (
    id: string,
    label: string,
    tone: string,
    art: React.ReactNode,
    value: React.ReactNode,
    wide = false,
  ) => (
    <View
      key={id}
      style={[styles.stat, { borderColor: tone, flexBasis: wide ? '100%' : '46%' }]}
      testID={`gamer-${id}`}
    >
      {art}
      <View style={{ flex: 1 }}>
        {value}
        <Text variant="meta" style={styles.soft}>
          {label}
        </Text>
      </View>
    </View>
  );
  return (
    <LinearGradient
      colors={['#14202b', '#1f3a46', rankColors(section, rank.art)[1]]}
      locations={[0, 0.65, 1]}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 0.3 }}
      style={styles.card}
      testID="gaming-header"
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="My gaming profile"
        disabled={!onOpen}
        onPress={onOpen}
        style={styles.row}
      >
        <PlayerFace avatar={me.card.avatar} name={me.card.name} size={52} />
        <View style={{ flex: 1 }}>
          <Text variant="title" style={styles.white} numberOfLines={1}>
            {me.card.name}
          </Text>
          <Text variant="meta" style={styles.soft} numberOfLines={1}>
            {me.card.playerId}
            {place ? ` · #${place} by rating` : ''}
          </Text>
        </View>
        {onOpen ? <Ionicons name="chevron-forward" size={20} color="#fff" /> : null}
      </Pressable>
      <View style={[styles.row, styles.rank]} testID="gamer-rank">
        <Emblem system={section} art={rank.art} size={48} />
        <View style={{ flex: 1 }}>
          <Text variant="meta" style={styles.soft}>
            My rank
          </Text>
          <Text variant="title" style={styles.white} numberOfLines={1}>
            {rank.title}
          </Text>
          {near ? (
            <Text variant="meta" style={styles.soft}>
              {near.done} of {me.ranks.rules.placement} rated matches
            </Text>
          ) : null}
        </View>
      </View>
      <View style={styles.stats}>
        {stat(
          'coins',
          'SampCoins',
          '#fbbf24',
          <SampCoin size={26} />,
          <Rolling to={me.card.coins ?? 0} />,
          true,
        )}
        {stat('wins', 'Battles won', '#34d399', icon('trophy', '#34d399'), <Rolling to={wins} />)}
        {stat(
          'losses',
          'Battles lost',
          '#fb7185',
          icon('shield-half', '#fb7185'),
          <Rolling to={losses} />,
        )}
        {stat(
          'played',
          'Matches played',
          '#60a5fa',
          icon('flash', '#60a5fa'),
          <Rolling to={played} />,
        )}
        {stat(
          'rate',
          'Win rate',
          '#c084fc',
          icon('stats-chart', '#c084fc'),
          winRate === null ? (
            <Text variant="title" style={styles.value}>
              –
            </Text>
          ) : (
            <Rolling to={winRate} end="%" />
          ),
        )}
      </View>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 24, padding: space.md, gap: space.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  rank: { backgroundColor: 'rgba(255,255,255,0.1)', borderRadius: 18, padding: 10 },
  white: { color: '#fff', fontWeight: '700' },
  soft: { color: 'rgba(255,255,255,0.82)' },
  value: { color: '#fff', fontWeight: '800' },
  stats: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  stat: {
    flexGrow: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderRadius: 16,
    padding: 10,
    backgroundColor: 'rgba(255,255,255,0.06)',
  },
});
