import { useMatchRing } from './useMatchRing';
import { Ionicons } from '@expo/vector-icons';
import {
  anyGameById,
  hubGameTitle,
  type GameChallenge,
  type OnlinePlayer,
  type OnlinePlayers,
  type PlayerState,
} from '@sampledge/contracts';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useState } from 'react';
import {
  AppState,
  Platform,
  Pressable,
  StyleSheet,
  TextInput,
  Vibration,
  View,
} from 'react-native';
import { useGamesApi } from '../../../lib/gamesHub';
import { useMatchFinder, useServerClock, type MatchSection } from '../../../lib/matchFinder';
import { useWorkspace } from '../../../state/AppProvider';
import { radius, space } from '../../../theme/themes';
import { useTheme } from '../../../theme/ThemeProvider';
import { Button } from '../../Button';
import { Text } from '../../Text';
import { PlayerFace, recordLine } from './PlayerFace';

const EVERY_MS = 8_000;
const SHOW = 5;
export const DOT: Record<PlayerState, string> = {
  available: '#10B981',
  searching: '#10B981',
  playing: '#FBBF24',
  busy: '#0EA5E9',
  offline: '#94A3B8',
};
export const LABEL: Record<PlayerState, string> = {
  available: 'Free to play',
  searching: 'Looking for a match',
  playing: 'In a match',
  busy: 'Online, busy',
  offline: 'Offline',
};
export const doing = (p: OnlinePlayer) =>
  p.state === 'searching'
    ? `Looking for ${p.game ? hubGameTitle(p.game) : 'any game'}`
    : p.state === 'playing' && p.game
      ? `Playing ${hubGameTitle(p.game)}`
      : LABEL[p.state];

/** Who is online now, search by player name, and challenges (docs/multiplayer.md). */
export function OnlinePlayersCard({ section }: { section: MatchSection }) {
  const api = useGamesApi();
  const f = useMatchFinder();
  const { engine } = useWorkspace();
  const { theme } = useTheme();
  const c = theme.colors;
  const [q, setQ] = useState('');
  const [all, setAll] = useState(false);
  const [list, setList] = useState<OnlinePlayers | null>(null);
  const word = q.trim();
  useEffect(() => {
    let live = true;
    const load = () =>
      void api.match
        .players(section, word)
        .then((l) => live && setList(l))
        .catch(() => undefined);
    // Typing: only the last word is asked for.
    const first = setTimeout(load, word ? 300 : 0);
    const id = setInterval(() => {
      if (AppState.currentState === 'active') load();
    }, EVERY_MS);
    // Somebody came, went or started looking: at once, not with the next look.
    const off = engine.events.on('gameLobby', () => {
      if (AppState.currentState === 'active') load();
    });
    return () => {
      live = false;
      off();
      clearTimeout(first);
      clearInterval(id);
    };
  }, [api, engine, section, word]);
  if (!list || !f) return null;
  const show = all || word ? list.players : list.players.slice(0, SHOW);
  const counts = [
    [list.available, 'free'],
    [list.searching, 'looking'],
    [list.playing, 'in a match'],
    [list.busy, 'busy'],
  ].filter(([n]) => n);
  return (
    <View
      style={[styles.card, { backgroundColor: c.surface, borderColor: c.border }]}
      testID="online-players"
    >
      <View style={styles.head}>
        <View
          style={[styles.dot, { backgroundColor: list.online ? DOT.available : DOT.offline }]}
        />
        <Text variant="heading">Online now ({list.online})</Text>
      </View>
      {counts.length ? (
        <Text variant="meta" tone="muted">
          {counts.map(([n, l]) => `${n} ${l}`).join(' · ')}
        </Text>
      ) : null}
      <TextInput
        value={q}
        onChangeText={(t) => setQ(t.slice(0, 40))}
        placeholder="Name or Player ID"
        placeholderTextColor={c.textSubtle}
        accessibilityLabel="Find a player by name"
        autoCorrect={false}
        style={[
          styles.search,
          { color: c.text, borderColor: c.border, backgroundColor: c.background },
        ]}
        testID="player-search"
      />
      {show.map((p) => (
        <View
          key={p.key}
          style={[styles.row, { borderColor: c.border, backgroundColor: c.background }]}
          testID="online-player"
        >
          <Pressable
            onPress={() => f.setProfile({ key: p.key, section })}
            accessibilityRole="button"
            accessibilityLabel={`Gaming profile of ${p.name}`}
            testID="player-profile"
          >
            <PlayerFace avatar={p.avatar} name={p.name} size={42} />
            <View
              style={[styles.state, { backgroundColor: DOT[p.state], borderColor: c.background }]}
            />
          </Pressable>
          <View style={{ flex: 1 }}>
            <Text
              variant="bodyStrong"
              numberOfLines={1}
              onPress={() => f.setProfile({ key: p.key, section })}
            >
              {p.name}
            </Text>
            <Text variant="meta" tone="muted" numberOfLines={1}>
              {p.friend ? `${p.friend} · ` : ''}
              {doing(p)}
              {p.likes.length ? `  ${p.likes.map((g) => anyGameById(g)?.emoji).join(' ')}` : ''}
            </Text>
          </View>
          {f.asked === p.key ? (
            <Text variant="label" tone="accent">
              Asked…
            </Text>
          ) : p.open ? (
            <Pressable
              onPress={() => f.setAsking({ player: p, section })}
              accessibilityRole="button"
              accessibilityLabel={`Challenge ${p.name}`}
              hitSlop={6}
              style={[styles.small, { backgroundColor: c.accent }]}
              testID="challenge-player"
            >
              <Text variant="label" style={{ color: c.onAccent }}>
                Challenge
              </Text>
            </Pressable>
          ) : null}
        </View>
      ))}
      {!show.length ? (
        <Text tone="muted">
          {word
            ? 'No player with this name or Player ID.'
            : 'No other player is online at this moment. Press Find an opponent: the next one gets you.'}
        </Text>
      ) : null}
      {!word && list.players.length > SHOW ? (
        <Button
          title={all ? 'Show less' : `Show all ${list.players.length}`}
          kind="quiet"
          onPress={() => setAll((x) => !x)}
        />
      ) : null}
    </View>
  );
}

const time = (left: number) => (left > 90 ? `${Math.ceil(left / 60)} min` : `${left}s`);

/** Somebody asks you for a game, or you asked and wait: above every screen. */
export function ChallengeCard({
  challenge: ch,
  serverNow,
}: {
  challenge: GameChallenge;
  serverNow: number;
}) {
  const f = useMatchFinder()!;
  const now = useServerClock(serverNow, 500);
  const [busy, setBusy] = useState(false);
  const left = Math.max(0, Math.ceil((ch.expiresAt - now) / 1000));
  useMatchRing(`challenge:${ch.id}`, !ch.mine);
  const go = async (a: 'accept' | 'decline' | 'cancel' | 'block') => {
    setBusy(true);
    try {
      await f.answerChallenge(ch, a);
    } finally {
      setBusy(false);
    }
  };
  if (!left) return null;
  const btn = (
    title: string,
    a: 'accept' | 'decline' | 'cancel' | 'block',
    solid: boolean,
    label?: string,
  ) => (
    <Pressable
      onPress={() => void go(a)}
      disabled={busy}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={[
        styles.answer,
        solid ? { backgroundColor: '#fff' } : styles.line,
        { opacity: busy ? 0.6 : 1 },
      ]}
      testID={`challenge-${a}`}
    >
      <Text variant="bodyStrong" style={{ color: solid ? '#4F46E5' : '#fff' }}>
        {title}
      </Text>
    </Pressable>
  );
  return (
    <LinearGradient
      colors={['#4F46E5', '#7C3AED', '#DB2777']}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={styles.duel}
      testID={ch.mine ? 'challenge-asked' : 'challenge-card'}
    >
      <View style={styles.head} accessibilityLiveRegion="assertive">
        <PlayerFace avatar={ch.them.avatar} name={ch.them.name} size={48} />
        <View style={{ flex: 1 }}>
          <Text variant="bodyStrong" style={styles.white} numberOfLines={1}>
            {ch.mine ? `Challenge sent to ${ch.them.name}` : ch.them.name}
          </Text>
          <Text variant="label" style={styles.white} numberOfLines={2}>
            {ch.mine ? '' : ch.invite ? 'invites you to play ' : 'challenges you to '}
            {anyGameById(ch.game)?.emoji} {hubGameTitle(ch.game)}
          </Text>
          {ch.mine ? null : (
            <Text variant="meta" style={styles.white}>
              {recordLine(ch.them.record)}
            </Text>
          )}
        </View>
        <View style={styles.head}>
          <Ionicons name="hourglass" size={14} color="#fff" />
          <Text variant="bodyStrong" style={styles.white}>
            {time(left)}
          </Text>
        </View>
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {ch.mine ? (
          btn('Cancel', 'cancel', false)
        ) : (
          <>
            {btn(ch.invite ? 'Join' : 'Accept', 'accept', true)}
            {btn(ch.invite ? 'Not now' : 'Decline', 'decline', false)}
            {btn('Block', 'block', false, `Block ${ch.them.name}`)}
          </>
        )}
      </View>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  white: { color: '#fff' },
  card: { borderWidth: 1, borderRadius: radius.lg, padding: space.lg, gap: space.md },
  head: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  state: {
    position: 'absolute',
    right: -1,
    bottom: -1,
    width: 14,
    height: 14,
    borderRadius: 7,
    borderWidth: 2,
  },
  search: { height: 46, borderWidth: 1, borderRadius: 999, paddingHorizontal: 16, fontSize: 16 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  small: { borderRadius: 999, paddingHorizontal: 14, minHeight: 36, justifyContent: 'center' },
  duel: { borderRadius: 22, padding: space.lg, gap: 12, elevation: 10 },
  answer: {
    flexGrow: 1,
    minHeight: 44,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14,
  },
  line: { borderWidth: 1, borderColor: 'rgba(255,255,255,0.5)' },
});
