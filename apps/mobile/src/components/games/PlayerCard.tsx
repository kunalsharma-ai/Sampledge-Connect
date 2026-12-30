import { Ionicons } from '@expo/vector-icons';
import {
  RANK_SYSTEM_TITLE,
  cardLook,
  type PlayerCardView,
  type RankSystem,
} from '@sampledge/contracts';
import * as Clipboard from 'expo-clipboard';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Animated, Easing, Platform, Pressable, StyleSheet, View } from 'react-native';
import { space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { SampCoin } from '../coin/SampCoin';
import { Emblem } from '../ranks/Emblem';
import { Text } from '../Text';
import { PlayerFace } from './match/PlayerFace';

/** An emblem that turns a little to both sides; it stands still with reduced motion. */
export function Emblem3D(p: { system: RankSystem | 'streak'; art: number; size: number }) {
  const { reducedMotion } = useTheme();
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (reducedMotion) return;
    const half = (toValue: number) =>
      Animated.timing(v, {
        toValue,
        duration: 3000,
        easing: Easing.inOut(Easing.ease),
        useNativeDriver: Platform.OS !== 'web',
      });
    const loop = Animated.loop(Animated.sequence([half(1), half(0)]));
    loop.start();
    return () => loop.stop();
  }, [v, reducedMotion]);
  const rotateY = v.interpolate({ inputRange: [0, 1], outputRange: ['-22deg', '22deg'] });
  return (
    <Animated.View
      style={reducedMotion ? undefined : { transform: [{ perspective: 600 }, { rotateY }] }}
    >
      <Emblem {...p} />
    </Animated.View>
  );
}

/** The player card (docs/gaming-profile.md → The card): yours, or what others see of theirs. */
export function PlayerCard({
  card,
  status,
  children,
}: {
  card: PlayerCardView;
  /** Under the name. */
  status?: string | null;
  /** Buttons at the bottom. */
  children?: ReactNode;
}) {
  const [copied, setCopied] = useState(false);
  const rank = (
    system: RankSystem | 'streak',
    label: string,
    x: { title: string; art: number },
    sub: string,
  ) => (
    <View style={styles.rank}>
      <Emblem3D system={system} art={x.art} size={56} />
      <View style={{ flex: 1 }}>
        <Text variant="meta" style={styles.soft}>
          {label}
        </Text>
        <Text variant="bodyStrong" style={styles.white}>
          {x.title}
        </Text>
        <Text variant="meta" style={styles.soft}>
          {sub}
        </Text>
      </View>
    </View>
  );
  return (
    <LinearGradient
      colors={cardLook(card.look).colors as unknown as [string, string]}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={styles.card}
      testID="player-card"
    >
      <View style={styles.row}>
        <PlayerFace avatar={card.avatar} name={card.name} size={76} />
        <View style={{ flex: 1, gap: 6 }}>
          <Text variant="title" style={styles.white} testID="card-name">
            {card.name}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Copy Player ID ${card.playerId}`}
            testID="player-id"
            onPress={() =>
              void Clipboard.setStringAsync(card.playerId).then(() => {
                setCopied(true);
                setTimeout(() => setCopied(false), 2000);
              })
            }
            style={styles.pill}
          >
            <Text variant="label" style={styles.white}>
              {copied ? 'Copied' : card.playerId}
            </Text>
            <Ionicons name={copied ? 'checkmark' : 'copy-outline'} size={14} color="#fff" />
          </Pressable>
          {status ? (
            <Text variant="label" style={styles.white}>
              {status}
            </Text>
          ) : null}
        </View>
      </View>
      {card.coins !== null ? (
        <View style={[styles.rank, { flexBasis: 'auto', alignSelf: 'flex-start', flexGrow: 0 }]}>
          <SampCoin size={34} />
          <Text variant="title" style={styles.white}>
            {card.coins.toLocaleString('en')} SC
          </Text>
        </View>
      ) : null}
      <View style={styles.wrap}>
        {rank('games', RANK_SYSTEM_TITLE.games, card.games, `${card.games.rank} of 10`)}
        {rank('brain', RANK_SYSTEM_TITLE.brain, card.brain, `${card.brain.rank} of 10`)}
        {card.streak
          ? rank(
              'streak',
              'Streak',
              card.streak,
              `${card.streak.days} day${card.streak.days === 1 ? '' : 's'} in a row`,
            )
          : null}
      </View>
      {card.achievements ? (
        <Text variant="label" style={styles.white}>
          {card.achievements.best.map((x) => x.emoji).join(' ')} {card.achievements.earned} of{' '}
          {card.achievements.of} achievements
        </Text>
      ) : null}
      {children ? <View style={styles.wrap}>{children}</View> : null}
    </LinearGradient>
  );
}
export function CardButton({
  title,
  icon,
  onPress,
  testID,
}: {
  title: string;
  icon: keyof typeof Ionicons.glyphMap;
  onPress: () => void;
  testID?: string;
}) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} testID={testID} style={styles.button}>
      <Ionicons name={icon} size={16} color="#0f172a" />
      <Text variant="label" style={{ color: '#0f172a', fontWeight: '700' }}>
        {title}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 24, padding: space.lg, gap: space.md, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  white: { color: '#fff' },
  soft: { color: 'rgba(255,255,255,0.86)' },
  pill: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 34,
    paddingHorizontal: 12,
    borderRadius: 99,
    backgroundColor: 'rgba(0,0,0,0.25)',
  },
  rank: {
    flexGrow: 1,
    flexBasis: 240,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: 18,
    padding: 12,
    backgroundColor: 'rgba(0,0,0,0.25)',
  },
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 44,
    paddingHorizontal: 14,
    borderRadius: 99,
    backgroundColor: '#fff',
  },
});
