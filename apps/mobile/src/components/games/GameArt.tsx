import { Ionicons } from '@expo/vector-icons';
import {
  CATEGORY_LOOKS,
  DIFFICULTIES,
  DIFFICULTY_COLORS,
  DIFFICULTY_EMOJI,
  levelName,
  brainGame,
  categoryTitle,
  gameTimeLabel,
  gameArt3d,
  type ArtShape,
  type Difficulty,
  type HubGame,
} from '@sampledge/contracts';
import { LinearGradient } from 'expo-linear-gradient';
import { memo, useMemo } from 'react';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Svg, {
  Circle,
  Defs,
  G,
  LinearGradient as SvgGradient,
  Path,
  Rect,
  Stop,
  Text as SvgText,
} from 'react-native-svg';
import { Text } from '../Text';
import { Block } from './Prize';
import { radius } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';

/** A game's card picture: its category look plus a small picture of how it plays (same as web). */
export const GameArt = memo(function GameArt({
  game,
  style,
}: {
  game: HubGame;
  style?: StyleProp<ViewStyle>;
}) {
  const look = CATEGORY_LOOKS[game.category];
  const art = useMemo(() => gameArt3d(game), [game]);
  const id = `ga-${game.id}`;
  const brain = brainGame(game.id);
  // Brain Arena's games: their own colours and sign, as on their screens.
  if (brain)
    return (
      <View style={[{ overflow: 'hidden' }, style]}>
        <LinearGradient
          colors={brain.colors}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={[StyleSheet.absoluteFill, styles.sign]}
        >
          <Block emoji={game.emoji} colors={brain.colors} size={50} />
        </LinearGradient>
      </View>
    );
  return (
    <View style={[{ overflow: 'hidden' }, style]}>
      <Svg width="100%" height="100%" viewBox="0 0 160 100" preserveAspectRatio="xMidYMid slice">
        <Defs>
          <SvgGradient id={id} x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor={look.from} />
            <Stop offset="1" stopColor={look.to} />
          </SvgGradient>
        </Defs>
        <Rect width="160" height="100" fill={`url(#${id})`} />
        <G>{art.back.map(draw)}</G>
        <Sides shapes={art.side} depth={art.depth} />
        <G>{art.front.map(draw)}</G>
      </Svg>
    </View>
  );
});

/** The shadow and the thickness of a picture: its own shapes, darker and a little lower. */
export function Sides({ shapes, depth }: { shapes: ArtShape[]; depth: readonly number[] }) {
  return (
    <>
      <G opacity={0.22} x={depth[0]! * 0.9} y={depth[0]! * 2}>
        {shapes.map(draw)}
      </G>
      {depth.map((d) => (
        <G key={d} y={d}>
          {shapes.map(draw)}
        </G>
      ))}
    </>
  );
}

export function draw(s: ArtShape, key: number) {
  switch (s.k) {
    case 'rect':
      return (
        <Rect
          key={key}
          x={s.x}
          y={s.y}
          width={s.w}
          height={s.h}
          rx={s.r}
          fill={s.fill}
          opacity={s.o}
          rotation={s.rot}
          originX={s.x + s.w / 2}
          originY={s.y + s.h / 2}
        />
      );
    case 'circle':
      return (
        <Circle
          key={key}
          cx={s.x}
          cy={s.y}
          r={s.r}
          fill={s.fill}
          opacity={s.o}
          stroke={s.stroke}
          strokeWidth={s.sw}
        />
      );
    case 'path':
      return (
        <Path
          key={key}
          d={s.d}
          fill={s.fill ?? 'none'}
          stroke={s.stroke}
          strokeWidth={s.sw}
          strokeLinecap="round"
          strokeLinejoin="round"
          opacity={s.o}
        />
      );
    case 'text':
      return (
        <SvgText
          key={key}
          x={s.x}
          y={s.y}
          fontSize={s.size}
          fill={s.fill}
          opacity={s.o}
          fontWeight={s.bold ? '800' : '500'}
          textAnchor="middle"
        >
          {s.t}
        </SvgText>
      );
  }
}

/** A game card in a dashboard row: picture, title, blurb, favourite star and level strip. */
export function GameCard({
  game: g,
  onPress,
  favourite,
  onFavourite,
  badge,
  sub,
  width = 190,
}: {
  game: HubGame;
  onPress: () => void;
  favourite?: boolean;
  onFavourite?: (on: boolean) => void;
  badge?: string;
  sub?: string;
  width?: number | `${number}%`;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${g.title}. ${g.blurb}`}
      style={({ pressed }) => [
        styles.card,
        {
          width,
          backgroundColor: c.surfaceRaised,
          borderColor: c.border,
          // Pressed, the card tips back like a real one.
          transform: pressed
            ? [{ perspective: 700 }, { rotateX: '9deg' }, { scale: 0.96 }]
            : [{ perspective: 700 }, { rotateX: '0deg' }, { scale: 1 }],
        },
      ]}
      testID={`game-tile-${g.id}`}
    >
      <View>
        <GameArt game={g} style={styles.art} />
        <View style={[styles.pill, { left: 6, top: 6 }]}>
          <Text style={styles.pillText}>{categoryTitle(g)}</Text>
        </View>
        <View style={[styles.pill, { right: 6, bottom: 6 }]}>
          <Text style={styles.pillText}>⏱ {gameTimeLabel(g)}</Text>
        </View>
        {badge ? (
          <View style={[styles.pill, { left: 6, bottom: 6, backgroundColor: '#fff' }]}>
            <Text style={[styles.pillText, { color: '#0F172A' }]}>{badge}</Text>
          </View>
        ) : null}
        {onFavourite ? (
          <Pressable
            onPress={() => onFavourite(!favourite)}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={
              favourite ? `Remove ${g.title} from favourites` : `Add ${g.title} to favourites`
            }
            style={styles.star}
            testID={`fav-${g.id}`}
          >
            <Ionicons
              name={favourite ? 'star' : 'star-outline'}
              size={16}
              color={favourite ? '#FCD34D' : '#fff'}
            />
          </Pressable>
        ) : null}
      </View>
      <View style={{ padding: 8, gap: 2 }}>
        <Text variant="bodyStrong" numberOfLines={1}>
          {g.emoji} {g.title}
        </Text>
        <Text variant="meta" tone="muted" numberOfLines={2}>
          {sub ?? g.blurb}
        </Text>
        {g.difficulty ? (
          <View style={styles.levels}>
            {DIFFICULTIES.map((d) => (
              <View
                key={d}
                style={[styles.levelBar, { backgroundColor: DIFFICULTY_COLORS[d][0] }]}
              />
            ))}
          </View>
        ) : null}
      </View>
    </Pressable>
  );
}

/** The six-level picker; Impossible has its own look and says what changes. */
export function LevelPicker({
  game = '',
  value,
  onChange,
}: {
  game?: string;
  value: Difficulty;
  onChange: (d: Difficulty) => void;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  return (
    <View style={{ gap: 8 }}>
      <View style={styles.levelGrid} accessibilityRole="radiogroup">
        {DIFFICULTIES.map((d) => {
          const on = value === d;
          const body = (
            <>
              <Text style={{ fontSize: 20 }}>{DIFFICULTY_EMOJI[d]}</Text>
              <Text variant="meta" style={{ color: on ? '#fff' : c.text, fontWeight: '700' }}>
                {levelName(game, d)}
              </Text>
            </>
          );
          return (
            <Pressable
              key={d}
              onPress={() => onChange(d)}
              accessibilityRole="radio"
              accessibilityState={{ checked: on }}
              style={[styles.level, { borderColor: on ? DIFFICULTY_COLORS[d][0] : c.border }]}
              testID={`level-${d}`}
            >
              {on ? (
                <LinearGradient
                  colors={DIFFICULTY_COLORS[d]}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={styles.levelInner}
                >
                  {body}
                </LinearGradient>
              ) : (
                <View style={[styles.levelInner, { backgroundColor: c.surfaceRaised }]}>
                  {body}
                </View>
              )}
            </Pressable>
          );
        })}
      </View>
      {value === 'impossible' ? (
        <LinearGradient
          colors={['#450A0A', '#111827']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 0 }}
          style={styles.warn}
        >
          <Text variant="meta" style={{ color: '#FECACA' }}>
            💀 Impossible changes how the game plays, not just the clock: tougher rules, no help and
            the computer at full strength. It pays the top reward and its own badge.
          </Text>
        </LinearGradient>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: radius.lg, overflow: 'hidden', borderWidth: StyleSheet.hairlineWidth },
  art: { height: 104, width: '100%' },
  pill: {
    position: 'absolute',
    backgroundColor: 'rgba(0,0,0,0.32)',
    borderRadius: 999,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  pillText: { color: '#fff', fontSize: 10, fontWeight: '700' },
  sign: { alignItems: 'center', justifyContent: 'center' },
  star: {
    position: 'absolute',
    right: 6,
    top: 6,
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.32)',
  },
  levels: { flexDirection: 'row', gap: 2, marginTop: 4 },
  levelBar: { flex: 1, height: 4, borderRadius: 2 },
  levelGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  level: { width: '31%', borderRadius: 12, borderWidth: 2, overflow: 'hidden' },
  levelInner: { alignItems: 'center', paddingVertical: 8, gap: 2 },
  warn: { borderRadius: 12, padding: 10 },
});
