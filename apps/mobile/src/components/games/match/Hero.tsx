import { PointsNote } from '../../rewards/Policy';
import { Ionicons } from '@expo/vector-icons';
import {
  anyGameById,
  hubGameTitle,
  isLiveGame,
  roomGame,
  sectionOfGame,
  type Difficulty,
  type HubGame,
} from '@sampledge/contracts';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { useState } from 'react';
import { Animated, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useGamesApi } from '../../../lib/gamesHub';
import {
  MATCH_GAMES,
  openMatchRoom,
  useGamingArena,
  useMatchFinder,
  type MatchSection,
} from '../../../lib/matchFinder';
import { radius, space } from '../../../theme/themes';
import { useTheme } from '../../../theme/ThemeProvider';
import { Text } from '../../Text';
import { PlayTiles, ResumeBar } from './Battle';
import { STAGE, usePulse } from './MatchLayer';

const CTA = ['#FACC15', '#FB923C', '#F87171'] as const;

/** One tap: the game you played last, or first the choice of a game. */
function useStart(section: MatchSection, fallback?: string | null) {
  const f = useMatchFinder();
  const saved = f?.lastGame(section);
  const last = saved === undefined ? (fallback ?? undefined) : saved;
  return {
    f,
    last,
    start: () => {
      if (!f) return;
      if (last === undefined) f.choose(section);
      else void f.find({ game: last, section });
    },
  };
}

/** FIND AN OPPONENT, on top of Games and Brain Arena (docs/multiplayer.md). */
export function FindOpponentHero({
  section,
  arenaLink = true,
}: {
  section: MatchSection;
  arenaLink?: boolean;
}) {
  const { arena, refused } = useGamingArena(section);
  const { f, last, start } = useStart(section, arena?.me.lastGame);
  const glow = usePulse(1100);
  if (!f || refused) return null;
  const g = last ? anyGameById(last) : null;
  const popular = (arena?.games ?? []).filter((x) => x.playing + x.searching > 0).slice(0, 3);
  return (
    <View style={{ gap: space.md }}>
      <ResumeBar section={section} />
      <LinearGradient
        colors={STAGE}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={styles.hero}
        testID="find-opponent-hero"
      >
        <Text style={styles.swords} accessibilityElementsHidden>
          ⚔️
        </Text>
        <Text variant="heading" style={[styles.white, styles.center]}>
          Find someone online, challenge them, and see who wins!
        </Text>
        <View style={styles.ctaWrap}>
          <Animated.View
            pointerEvents="none"
            style={[
              styles.glow,
              { opacity: glow.interpolate({ inputRange: [0, 1], outputRange: [0.15, 0.5] }) },
            ]}
          />
          <Pressable
            onPress={start}
            disabled={f.looking}
            accessibilityRole="button"
            accessibilityLabel="Find an opponent"
            testID="find-opponent"
            style={({ pressed }) => ({ opacity: f.looking ? 0.7 : pressed ? 0.9 : 1 })}
          >
            <LinearGradient
              colors={CTA}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
              style={styles.cta}
            >
              <Text style={{ fontSize: 24, lineHeight: 30 }}>⚔️</Text>
              <Text style={styles.ctaText}>{f.looking ? 'LOOKING…' : 'FIND AN OPPONENT'}</Text>
            </LinearGradient>
          </Pressable>
        </View>
        <Pressable
          onPress={() => f.choose(section)}
          accessibilityRole="button"
          style={styles.choose}
          testID="find-opponent-game"
        >
          <Text variant="label" style={styles.white}>
            {last === undefined ? 'Choose a game' : g ? `${g.emoji} ${g.title}` : '🎲 Any game'}
          </Text>
          <Ionicons name="chevron-down" size={16} color="#fff" />
        </Pressable>
        {arena ? (
          <View style={styles.row} testID="arena-numbers">
            <Num dot text={`${arena.online} other player${arena.online === 1 ? '' : 's'} online`} />
            <Num text={`${arena.searching} looking for a match`} />
            <Num text={`${arena.playing} playing now`} />
          </View>
        ) : null}
        {popular.length ? (
          <View style={styles.row}>
            {popular.map((x) => (
              <Pressable
                key={x.game}
                onPress={() => void f.find({ game: x.game })}
                accessibilityRole="button"
                style={styles.num}
              >
                <Text variant="label" style={styles.white}>
                  {anyGameById(x.game)?.emoji} {hubGameTitle(x.game)} · {x.playing + x.searching}
                </Text>
              </Pressable>
            ))}
          </View>
        ) : null}
        {arenaLink ? (
          <Pressable
            onPress={() => router.push({ pathname: '/games/arena', params: { section } })}
            accessibilityRole="button"
            hitSlop={8}
            style={styles.link}
            testID="open-arena"
          >
            <Text variant="label" style={styles.white}>
              Gaming Arena: players and rooms
            </Text>
            <Ionicons name="arrow-forward" size={16} color="#fff" />
          </Pressable>
        ) : (
          <PointsNote onColour style={{ alignSelf: 'center' }} />
        )}
      </LinearGradient>
      <PlayTiles
        section={section}
        rooms={arena?.rooms ?? []}
        serverNow={arena?.serverNow}
        arenaLink={arenaLink}
      />
    </View>
  );
}
function Num({ text, dot }: { text: string; dot?: boolean }) {
  return (
    <View style={styles.num}>
      {dot ? <View style={styles.dot} /> : null}
      <Text variant="label" style={styles.white}>
        {text}
      </Text>
    </View>
  );
}

/** The small button that stays while you scroll through a section. */
export function FloatingFind({ section, show }: { section: MatchSection; show: boolean }) {
  const { f, start } = useStart(section);
  const insets = useSafeAreaInsets();
  if (!f || f.looking || !show) return null;
  return (
    <Pressable
      onPress={start}
      accessibilityRole="button"
      accessibilityLabel="Find an opponent"
      style={[styles.float, { bottom: insets.bottom + 16 }]}
      testID="find-opponent-float"
    >
      <LinearGradient
        colors={[STAGE[0], STAGE[2]]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 0 }}
        style={styles.floatIn}
      >
        <Text style={{ fontSize: 20, lineHeight: 26 }}>⚔️</Text>
      </LinearGradient>
    </Pressable>
  );
}

/** Computer, a new opponent or your connections: the start of every game two can play. */
export function WaysToPlay({
  game,
  difficulty,
  onFriends,
  onComputer,
}: {
  game: HubGame;
  difficulty?: Difficulty;
  onFriends: () => void;
  onComputer: (() => void) | null;
}) {
  const f = useMatchFinder();
  const api = useGamesApi();
  const { theme } = useTheme();
  const c = theme.colors;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const strangers = !!f && MATCH_GAMES[sectionOfGame(game.id)].some((x) => x.id === game.id);
  const code = roomGame(game, false) && game.modes.includes('two');
  if (!strangers && !code) return null;
  const openRoom = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await api.match.open({ game: game.id, mode: 'two', open: false, difficulty });
      openMatchRoom(r.roomId);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const way = (
    id: string,
    icon: keyof typeof Ionicons.glyphMap,
    title: string,
    sub: string,
    onPress: () => void,
  ) => (
    <Pressable
      key={id}
      onPress={onPress}
      disabled={busy}
      accessibilityRole="button"
      testID={`way-${id}`}
      style={({ pressed }) => [
        styles.way,
        {
          backgroundColor: c.surfaceRaised,
          borderColor: pressed ? c.accent : c.border,
        },
      ]}
    >
      <Ionicons name={icon} size={22} color={c.accent} />
      <View style={{ flex: 1 }}>
        <Text variant="bodyStrong">{title}</Text>
        <Text variant="meta" tone="muted">
          {sub}
        </Text>
      </View>
      <Ionicons name="chevron-forward" size={18} color={c.textMuted} />
    </Pressable>
  );
  return (
    <View style={{ gap: 8 }} testID="ways-to-play">
      {strangers ? (
        <Pressable
          onPress={() => void f!.find({ game: game.id, difficulty })}
          accessibilityRole="button"
          testID="way-opponent"
        >
          <LinearGradient
            colors={STAGE}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.main}
          >
            <Text style={{ fontSize: 30, lineHeight: 38 }}>⚔️</Text>
            <View style={{ flex: 1 }}>
              <Text variant="heading" style={styles.white}>
                Find an opponent
              </Text>
              <Text variant="meta" style={styles.white}>
                Somebody who is online now. You don’t have to know them.
              </Text>
            </View>
            <Ionicons name="arrow-forward" size={20} color="#fff" />
          </LinearGradient>
        </Pressable>
      ) : null}
      {way('friends', 'people', 'With my connections', 'Invite someone you know', onFriends)}
      {onComputer
        ? way(
            'computer',
            'hardware-chip',
            'With the computer',
            'Six levels, no waiting',
            onComputer,
          )
        : null}
      {isLiveGame(game.id)
        ? way(
            'practice',
            'hardware-chip',
            'Practise first',
            'Against the computer, no SampCoins',
            () => router.push({ pathname: '/games/practice', params: { game: game.id } } as never),
          )
        : null}
      {code
        ? way(
            'code',
            'key',
            'Room with a code',
            'Share the code with anyone',
            () => void openRoom(),
          )
        : null}
      {error ? <Text tone="danger">{error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  white: { color: '#fff' },
  center: { textAlign: 'center' },
  hero: {
    borderRadius: 26,
    padding: space.lg,
    alignItems: 'center',
    gap: space.md,
    overflow: 'hidden',
  },
  swords: {
    position: 'absolute',
    right: -14,
    top: -8,
    fontSize: 110,
    lineHeight: 130,
    opacity: 0.14,
  },
  ctaWrap: { alignSelf: 'stretch' },
  glow: {
    position: 'absolute',
    left: -6,
    right: -6,
    top: -6,
    bottom: -6,
    borderRadius: 999,
    backgroundColor: '#fff',
  },
  cta: {
    borderRadius: 999,
    minHeight: 62,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingHorizontal: 14,
  },
  ctaText: {
    color: '#1E1B4B',
    fontSize: 20,
    lineHeight: 26,
    fontWeight: '900',
    letterSpacing: 0.4,
  },
  choose: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 38,
    borderRadius: 999,
    paddingHorizontal: 16,
    backgroundColor: 'rgba(255,255,255,0.18)',
  },
  row: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 6 },
  num: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 999,
    paddingHorizontal: 11,
    paddingVertical: 4,
    backgroundColor: 'rgba(0,0,0,0.22)',
  },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#34D399' },
  link: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  float: { position: 'absolute', right: 16, borderRadius: 999, elevation: 8 },
  floatIn: {
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 999,
    width: 52,
    height: 52,
  },
  main: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: radius.lg,
    padding: space.lg,
  },
  way: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: radius.md,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
});
