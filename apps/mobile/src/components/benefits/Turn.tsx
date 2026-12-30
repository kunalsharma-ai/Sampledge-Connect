import type { BenefitGame, BenefitPlay } from '@sampledge/contracts';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, Image, PanResponder, ScrollView, StyleSheet, View } from 'react-native';
import Svg, {
  Circle,
  Defs,
  G,
  LinearGradient as SvgGradient,
  Mask,
  Path,
  Rect,
  Stop,
  Text as SvgText,
} from 'react-native-svg';
import { benefitReason, useBenefitPicture, useOnce, type BenefitsApi } from '../../lib/benefits';
import { space } from '../../theme/themes';
import { Button } from '../Button';
import { Confetti } from '../Confetti';
import { useStill } from '../streaks/Flame';
import { Text } from '../Text';
import { Fold, Tick, pts } from './Parts';

/**
 * One turn at a wheel or a scratch card on the phone (docs/rewards-benefits.md → Spin and
 * scratch). The server has drawn before anything moves.
 */
type Part = BenefitGame['parts'][number];

export function TurnBody({
  game: g,
  card,
  closedPlaces,
  api,
  onClose,
  onDone,
  onOrder,
  onTitle,
  lock,
}: {
  game: BenefitGame | null;
  /** A scratch card taken before and not scratched yet. */
  card: BenefitPlay | null;
  closedPlaces: string[];
  api: BenefitsApi;
  onClose: () => void;
  onDone: () => void;
  onOrder: (orderId: string) => void;
  onTitle: (title: string) => void;
  /** The sheet stays open while a turn is being drawn. */
  lock: (on: boolean) => void;
}) {
  const [play, setPlay] = useState<BenefitPlay | null>(card);
  const [phase, setPhase] = useState<'ready' | 'asking' | 'moving' | 'over'>(
    card ? 'moving' : 'ready',
  );
  const [ok, setOk] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [rubbing, setRubbing] = useState(false);
  const still = useStill();
  const once = useOnce();
  const wheel = (g ?? card)!.kind === 'wheel';
  const title = (g ?? card)!.title;
  useEffect(() => onTitle(title), [onTitle, title]);
  // The wheel stays as it was when it was opened: the list may change while it turns.
  const [parts] = useState<Part[]>(g?.parts ?? []);
  const go = async () => {
    if (!g) return;
    setPhase('asking');
    lock(true);
    setError(null);
    try {
      const p = await api.play(g.gameId, once.id(), ok);
      once.settle();
      setPlay(p);
      const seen = !wheel || parts.some((x) => x.id === p.partId);
      setPhase(seen && !(wheel && still) ? 'moving' : 'over');
      onDone();
    } catch (e) {
      once.settle(e);
      setError((e as Error).message);
      setPhase('ready');
      if (benefitReason(e)) onDone();
    } finally {
      lock(false);
    }
  };
  const over = (p?: BenefitPlay) => {
    if (p) setPlay(p);
    setPhase('over');
    onDone();
  };
  const ask = closedPlaces.length > 0 && !card;
  return (
    <ScrollView
      scrollEnabled={!rubbing}
      contentContainerStyle={{ alignItems: 'center', gap: space.md, paddingVertical: space.sm }}
    >
      {phase === 'over' && play?.won ? <Confetti /> : null}
      {wheel ? (
        <Wheel
          parts={parts}
          to={play?.partId ?? null}
          moving={phase === 'moving'}
          stopped={phase === 'over'}
          onStop={() => over()}
        />
      ) : play ? (
        <ScratchCard
          key={play.playId}
          play={play}
          open={phase === 'over'}
          scratch={() => api.scratch(play.playId)}
          onOpen={over}
          onRub={setRubbing}
        />
      ) : (
        <Foil colors={g!.colors} emoji={g!.emoji} pictureId={g!.pictureId} />
      )}
      <View accessibilityLiveRegion="polite" style={{ alignItems: 'center', gap: 4 }}>
        {phase === 'over' && play ? (
          <View testID="benefit-result" style={{ alignItems: 'center', gap: 4 }}>
            <Text variant="title" style={{ textAlign: 'center' }}>
              {play.won ? `You got ${play.label}!` : (play.label ?? 'Nothing this time')}
            </Text>
            <Text variant="label" tone="muted" style={{ textAlign: 'center' }}>
              {play.won
                ? 'It is in My Rewards now.'
                : 'Nothing won this time. Your points are still yours.'}
            </Text>
          </View>
        ) : null}
        {error ? (
          <Text variant="label" accessibilityRole="alert" style={{ textAlign: 'center' }}>
            {error}
          </Text>
        ) : null}
      </View>
      <View style={{ alignSelf: 'stretch', gap: space.sm }}>
        {phase === 'over' ? (
          <>
            {play?.orderId ? (
              <Button title="See my reward" onPress={() => onOrder(play.orderId!)} />
            ) : null}
            <Button title="Close" kind="quiet" onPress={onClose} />
          </>
        ) : !play && g ? (
          <>
            {ask ? (
              <Tick on={ok} onChange={setOk} testID="benefit-place">
                {`I don’t live in ${closedPlaces.join(', ')}. The law there doesn’t allow this.`}
              </Tick>
            ) : null}
            <Button
              title={`${wheel ? 'Spin the wheel' : 'Get the card'}${g.turn === 'points' ? ` for ${pts(g.points)}` : ''}`}
              busy={phase === 'asking'}
              disabled={!!g.blocked || (ask && !ok)}
              onPress={() => void go()}
            />
            <Text variant="meta" tone="muted" style={{ textAlign: 'center' }}>
              {g.blocked
                ? g.blocked.text
                : g.turn === 'points'
                  ? 'The points are taken whatever comes up.'
                  : 'No points are taken for this.'}
            </Text>
          </>
        ) : null}
        {parts.length ? <Chances parts={parts} terms={g?.terms ?? ''} /> : null}
      </View>
    </ScrollView>
  );
}

/** The real chances, before anybody plays. */
function Chances({ parts, terms }: { parts: Part[]; terms: string }) {
  return (
    <Fold title="What can come up, and how likely" testID="benefit-chances">
      {parts.map((p) => (
        <View key={p.id} style={styles.chance}>
          <View style={[styles.dot, { backgroundColor: p.color }]} />
          <Text variant="label" style={{ flex: 1 }}>
            {p.emoji} {p.label}
            {p.prize ? '' : ' (nothing won)'}
          </Text>
          <Text variant="label" style={{ fontWeight: '800' }}>
            {p.percent}%
          </Text>
        </View>
      ))}
      <Text variant="meta" tone="muted">
        Our server draws the result. A result that has run out can’t come up, and the chances here
        change with it.
      </Text>
      {terms ? (
        <Text variant="meta" tone="muted">
          {terms}
        </Text>
      ) : null}
    </Fold>
  );
}

const at = (deg: number, r: number) => {
  const a = ((deg - 90) * Math.PI) / 180;
  return [100 + r * Math.cos(a), 100 + r * Math.sin(a)] as const;
};
export function Wheel({
  parts,
  to,
  moving,
  stopped,
  onStop,
  size = 270,
}: {
  parts: Part[];
  to: string | null;
  moving: boolean;
  stopped: boolean;
  onStop?: () => void;
  size?: number;
}) {
  const n = Math.max(1, parts.length);
  const each = 360 / n;
  const i = Math.max(
    0,
    parts.findIndex((p) => p.id === to),
  );
  const turn = useRef(new Animated.Value(0)).current;
  const stop = useRef(onStop);
  stop.current = onStop;
  useEffect(() => {
    const end = 360 - (i + 0.5) * each;
    if (stopped) return turn.setValue(end);
    if (!moving) return;
    const a = Animated.timing(turn, {
      // The middle of its slice under the pointer, after six rounds.
      toValue: 6 * 360 + end,
      duration: 4500,
      easing: Easing.bezier(0.12, 0.8, 0.12, 1),
      useNativeDriver: true,
    });
    a.start();
    // The end may never be told (the app in the background): the clock says it.
    const t = setTimeout(() => stop.current?.(), 4700);
    return () => {
      clearTimeout(t);
      a.stop();
    };
  }, [moving, stopped, i, each, turn]);
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={`Wheel with ${n} results`}
      style={{ width: size, height: size }}
    >
      <View style={[StyleSheet.absoluteFill, styles.rim, { borderRadius: size / 2 }]} />
      <Animated.View
        style={[
          StyleSheet.absoluteFill,
          {
            transform: [
              {
                rotate: turn.interpolate({
                  inputRange: [0, 360],
                  outputRange: ['0deg', '360deg'],
                }),
              },
            ],
          },
        ]}
      >
        <Svg viewBox="0 0 200 200" width={size} height={size}>
          {parts.map((p, k) => {
            const [x1, y1] = at(k * each, 92);
            const [x2, y2] = at((k + 1) * each, 92);
            const [tx, ty] = at((k + 0.5) * each, 62);
            return (
              <G key={p.id}>
                {n === 1 ? (
                  <Circle cx={100} cy={100} r={92} fill={p.color} />
                ) : (
                  <Path
                    d={`M100 100L${x1} ${y1}A92 92 0 ${each > 180 ? 1 : 0} 1 ${x2} ${y2}Z`}
                    fill={p.color}
                    stroke="#fff"
                    strokeWidth={1.5}
                  />
                )}
                <SvgText x={tx} y={ty + 7} fontSize={n > 10 ? 14 : 20} textAnchor="middle">
                  {p.emoji}
                </SvgText>
              </G>
            );
          })}
        </Svg>
      </Animated.View>
      <Svg viewBox="0 0 200 200" width={size} height={size} style={StyleSheet.absoluteFill}>
        <Circle cx={100} cy={100} r={17} fill="#fff" />
        <Circle cx={100} cy={100} r={12} fill="#F59E0B" />
        <Path d="M90 0h20l-10 22z" fill="#fff" stroke="#1E1B4B" strokeWidth={1.5} />
      </Svg>
    </View>
  );
}

const W = 300;
const H = 170;
function Foil({
  colors,
  emoji,
  pictureId,
}: {
  colors: [string, string];
  emoji: string;
  pictureId: string | null;
}) {
  const picture = useBenefitPicture()(pictureId);
  return (
    <LinearGradient colors={colors} style={styles.foil}>
      {picture ? (
        <Image source={{ uri: picture }} style={StyleSheet.absoluteFill} resizeMode="cover" />
      ) : (
        <Text style={{ fontSize: 60, lineHeight: 76 }}>{emoji}</Text>
      )}
    </LinearGradient>
  );
}

const COLS = 12;
const ROWS = 7;
/** The result under a foil. It is asked for at the first touch, so nobody can read it before. */
function ScratchCard({
  play,
  open,
  scratch,
  onOpen,
  onRub,
}: {
  play: BenefitPlay;
  open: boolean;
  scratch: () => Promise<BenefitPlay>;
  onOpen: (p: BenefitPlay) => void;
  /** The page must not scroll under the finger. */
  onRub: (on: boolean) => void;
}) {
  const [shown, setShown] = useState<BenefitPlay | null>(play.sealed ? null : play);
  const [error, setError] = useState<string | null>(null);
  const [path, setPath] = useState('');
  const asked = useRef<Promise<BenefitPlay | null> | null>(null);
  const cells = useRef(new Set<number>());
  const ended = useRef(false);
  const ask = () =>
    (asked.current ??= scratch().then(
      (p) => {
        setShown(p);
        setError(null);
        return p;
      },
      (e) => {
        // Nothing is lost: the card waits, and the next touch asks again.
        asked.current = null;
        setError((e as Error).message);
        return null;
      },
    ));
  const finish = async () => {
    if (ended.current) return;
    ended.current = true;
    const p = await ask();
    if (p) onOpen(p);
    else ended.current = false;
  };
  const rub = (x: number, y: number, start: boolean) => {
    setPath(
      (d) => `${d}${start ? 'M' : 'L'}${x.toFixed(0)} ${y.toFixed(0)}${start ? 'l0.1 0' : ''}`,
    );
    for (let r = 0; r < ROWS; r++)
      for (let k = 0; k < COLS; k++)
        if (Math.hypot(((k + 0.5) * W) / COLS - x, ((r + 0.5) * H) / ROWS - y) < 26)
          cells.current.add(r * COLS + k);
  };
  const now = useRef({ ask, finish, rub, onRub });
  now.current = { ask, finish, rub, onRub };
  const pan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onStartShouldSetPanResponderCapture: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: (e) => {
          now.current.onRub(true);
          void now.current.ask();
          now.current.rub(e.nativeEvent.locationX, e.nativeEvent.locationY, true);
        },
        onPanResponderMove: (e) =>
          now.current.rub(e.nativeEvent.locationX, e.nativeEvent.locationY, false),
        onPanResponderRelease: () => {
          now.current.onRub(false);
          if (cells.current.size > COLS * ROWS * 0.5) void now.current.finish();
        },
        onPanResponderTerminate: () => now.current.onRub(false),
      }),
    [],
  );
  return (
    <>
      <View style={[styles.foil, { backgroundColor: '#FFFBEB' }]}>
        {shown ? (
          <>
            <Text style={{ fontSize: 44, lineHeight: 56 }}>{shown.won ? '🎁' : '🍀'}</Text>
            <Text variant="heading" style={{ color: '#451A03', textAlign: 'center' }}>
              {shown.label}
            </Text>
          </>
        ) : (
          <Text style={{ color: '#451A03' }}>One moment…</Text>
        )}
        {open ? null : (
          <View style={StyleSheet.absoluteFill} testID="benefit-foil" {...pan.panHandlers}>
            <Svg width={W} height={H} pointerEvents="none">
              <Defs>
                <SvgGradient id="foil" x1="0" y1="0" x2="1" y2="1">
                  <Stop offset="0" stopColor={play.colors[0]} />
                  <Stop offset="1" stopColor={play.colors[1]} />
                </SvgGradient>
                <Mask id="rubbed" maskUnits="userSpaceOnUse" x={0} y={0} width={W} height={H}>
                  <Rect width={W} height={H} fill="#fff" />
                  <Path
                    d={path || 'M-50 -50'}
                    stroke="#000"
                    strokeWidth={42}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    fill="none"
                  />
                </Mask>
              </Defs>
              <G mask="url(#rubbed)">
                <Rect width={W} height={H} fill="url(#foil)" />
                <Rect x={W / 2 - 78} y={H / 2 - 18} width={156} height={36} rx={10} fill="#0006" />
                <SvgText
                  x={W / 2}
                  y={H / 2 + 6}
                  fill="#fff"
                  fontSize={16}
                  fontWeight="700"
                  textAnchor="middle"
                >
                  ✨ Scratch here
                </SvgText>
              </G>
            </Svg>
          </View>
        )}
      </View>
      {open ? null : (
        <Button title="Show it without scratching" kind="quiet" onPress={() => void finish()} />
      )}
      {error && !shown ? (
        <Text variant="label" accessibilityRole="alert">
          {error}
        </Text>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  rim: { backgroundColor: '#1E1B4B', borderWidth: 2, borderColor: '#FDE047' },
  foil: {
    userSelect: 'none',
    width: W,
    height: H,
    borderRadius: 20,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  chance: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  dot: { width: 12, height: 12, borderRadius: 6 },
});
