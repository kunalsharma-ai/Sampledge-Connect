import { partArt, type BenefitGame, type BenefitPlay } from '@sampledge/contracts';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Image,
  PanResponder,
  Pressable,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, {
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
import { Confetti } from '../Confetti';
import { useStill } from '../streaks/Flame';
import { Text } from '../Text';
import { Art, Bar, PINK, day, moment, num, pts } from './Parts';
import { Wheel, useWheelSound, type Part } from './Wheel';

/**
 * One turn at a wheel or a scratch card on the phone (docs/rewards-benefits.md → Spin and
 * scratch). The server has drawn before anything moves.
 */

/** What stands under a wheel or a card: how many turns wait, or when the next one comes. */
export function turnsText(g: BenefitGame): string {
  if (g.opensAt) return `Opens ${day(g.opensAt)}`;
  if (g.blocked) return g.nextAt ? `Next free turn: ${moment(g.nextAt)}` : g.blocked.text;
  const what = g.kind === 'wheel' ? 'spin' : 'card';
  return `${num(g.turns)} ${g.turns === 1 ? `${what} is` : `${what}s are`} ready for you`;
}
export const canTurn = (g: BenefitGame) => g.turns > 0 && !g.blocked;
/** Something to finish for the next turn; nothing when the wait has another reason. */
export const wayToTurn = (g: BenefitGame) =>
  g.blocked && ['points', 'activity'].includes(g.blocked.why) ? g.progress : null;

/** The one golden button. */
export function Gold({
  title,
  onPress,
  disabled,
  big,
  label,
}: {
  title: string;
  onPress: () => void;
  disabled?: boolean;
  big?: boolean;
  label?: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label ?? title}
      accessibilityState={{ disabled: !!disabled }}
      style={({ pressed }) => [
        styles.go,
        { opacity: disabled ? 0.6 : 1, transform: [{ translateY: pressed ? 2 : 0 }] },
      ]}
    >
      <LinearGradient
        colors={['#FFE486', '#FFB81C']}
        style={[styles.goFace, big ? null : { minHeight: 42, minWidth: 0, paddingHorizontal: 20 }]}
      >
        <Text
          style={{
            color: '#4A1D00',
            fontWeight: '900',
            fontSize: big ? 21 : 14,
            lineHeight: big ? 28 : 20,
          }}
        >
          {title}
        </Text>
      </LinearGradient>
    </Pressable>
  );
}
const Dark = ({ title, onPress }: { title: string; onPress: () => void }) => (
  <Pressable onPress={onPress} accessibilityRole="button" style={styles.dark}>
    <Text variant="label" style={[styles.white, { fontWeight: '800' }]}>
      {title}
    </Text>
  </Pressable>
);
const Wrong = ({ text }: { text: string }) => (
  <View style={styles.wrong}>
    <Text variant="label" accessibilityRole="alert" style={{ color: '#991B1B' }}>
      {text}
    </Text>
  </View>
);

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
  const [asked, setAsked] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [rubbing, setRubbing] = useState(false);
  const once = useOnce();
  const sound = useWheelSound();
  const insets = useSafeAreaInsets();
  const room = useWindowDimensions();
  const wheel = (g ?? card)!.kind === 'wheel';
  const title = (g ?? card)!.title;
  useEffect(() => onTitle(title), [onTitle, title]);
  // The wheel stays as it was when the turn began: the list may change while it moves.
  const [parts, setParts] = useState<Part[]>(g?.parts ?? []);
  const over = (p: BenefitPlay | null) => {
    if (p) setPlay(p);
    setPhase('over');
    if (p?.won) sound.win();
    onDone();
  };
  const go = async () => {
    if (!g) return;
    setAsked(true);
    setPhase('asking');
    lock(true);
    setError(null);
    try {
      const p = await api.play(g.gameId, once.id(), ok);
      once.settle();
      setPlay(p);
      if (wheel && !parts.some((x) => x.id === p.partId)) over(p);
      else setPhase('moving');
    } catch (e) {
      once.settle(e);
      setError((e as Error).message);
      setPhase('ready');
      if (benefitReason(e)) onDone();
    } finally {
      lock(false);
    }
  };
  const again = () => {
    setPlay(null);
    setError(null);
    setPhase('ready');
    if (g) setParts(g.parts);
  };
  const ask = closedPlaces.length > 0 && !card;
  const way = g ? wayToTurn(g) : null;
  return (
    <View style={{ flex: 1 }} testID="benefit-turn">
      <LinearGradient
        colors={['#2A0F63', '#7A1FA6', '#5B1AB0', '#1D0A47']}
        locations={[0, 0.38, 0.6, 1]}
        style={StyleSheet.absoluteFill}
      />
      <ScrollView
        scrollEnabled={!rubbing}
        contentContainerStyle={[
          styles.stage,
          { paddingTop: insets.top + 10, paddingBottom: insets.bottom + 24 },
        ]}
      >
        <View style={styles.top}>
          <Pressable
            onPress={onClose}
            disabled={phase === 'asking'}
            accessibilityRole="button"
            accessibilityLabel="Close"
            style={styles.round}
          >
            <Ionicons name="close" size={22} color="#fff" />
          </Pressable>
          <Pressable
            onPress={() => sound.set(!sound.on)}
            accessibilityRole="switch"
            accessibilityLabel="Sound"
            accessibilityState={{ checked: sound.on }}
            style={styles.round}
          >
            <Ionicons name={sound.on ? 'volume-high' : 'volume-mute'} size={20} color="#fff" />
          </Pressable>
        </View>
        <Text accessibilityRole="header" style={styles.title}>
          {title}
        </Text>
        {g?.description ? (
          <Text variant="label" style={styles.white}>
            {g.description}
          </Text>
        ) : null}
        {wheel ? (
          <Wheel
            parts={parts}
            to={play?.partId ?? null}
            spinning={phase === 'moving'}
            won={phase === 'over'}
            onTick={sound.tick}
            onStop={() => over(play)}
            width={Math.min(room.width - 28, 380, (room.height - insets.top) * 0.5)}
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
          <Foil colors={g!.colors} pictureId={g!.pictureId} />
        )}
        {error ? <Wrong text={error} /> : null}
        {g && (phase === 'ready' || phase === 'asking' || wheel) ? (
          <>
            {ask && !asked ? (
              <Pressable
                testID="benefit-place"
                onPress={() => setOk(!ok)}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: ok }}
                style={styles.tick}
              >
                <Ionicons name={ok ? 'checkbox' : 'square-outline'} size={26} color="#FFC83D" />
                <Text variant="label" style={{ color: '#fff', flex: 1 }}>
                  {`I don’t live in ${closedPlaces.join(', ')}. The law there doesn’t allow this.`}
                </Text>
              </Pressable>
            ) : null}
            <Gold
              big
              title={
                phase === 'moving'
                  ? 'Good luck!'
                  : `${wheel ? 'Spin now' : 'Get the card'}${g.turn === 'points' && !g.blocked ? ` for ${pts(g.points)}` : ''}`
              }
              disabled={phase !== 'ready' || !canTurn(g) || (ask && !ok)}
              onPress={() => void go()}
            />
            <View style={styles.pill}>
              <Text variant="label" style={styles.white}>
                {turnsText(g)}.
                {!canTurn(g)
                  ? ''
                  : g.turn === 'points'
                    ? ' The SampCoins are taken whatever comes up.'
                    : ' No SampCoins are taken.'}
              </Text>
            </View>
            {way ? (
              <View style={{ width: 260 }}>
                <Bar onColour done={way.done} goal={way.goal} label="Towards your next turn" />
              </View>
            ) : null}
          </>
        ) : null}
        {parts.length ? <Chances parts={parts} terms={g?.terms ?? ''} /> : null}
      </ScrollView>
      {phase === 'over' && play ? (
        <Result
          play={play}
          part={parts.find((p) => p.id === play.partId) ?? null}
          more={!!g && canTurn(g)}
          wheel={wheel}
          onAgain={again}
          onClose={onClose}
          onOrder={onOrder}
        />
      ) : null}
    </View>
  );
}

/** What came up, in front of the wheel. */
function Result({
  play: p,
  part,
  more,
  wheel,
  onAgain,
  onClose,
  onOrder,
}: {
  play: BenefitPlay;
  part: Part | null;
  more: boolean;
  wheel: boolean;
  onAgain: () => void;
  onClose: () => void;
  onOrder: (orderId: string) => void;
}) {
  const still = useStill();
  const pop = useRef(new Animated.Value(still ? 1 : 0)).current;
  useEffect(() => {
    const a = Animated.spring(pop, { toValue: 1, friction: 6, tension: 70, useNativeDriver: true });
    a.start();
    return () => a.stop();
  }, [pop]);
  const art = part ? partArt(part) : p.points ? 'coin' : p.won ? 'gift' : 'luck';
  const buttons: [string, () => void][] = [
    ...(p.orderId ? [['See my reward', () => onOrder(p.orderId!)] as [string, () => void]] : []),
    ...(more
      ? [[wheel ? 'Spin again' : 'Take another card', onAgain] as [string, () => void]]
      : []),
    [p.won ? 'Great' : 'OK', onClose],
  ];
  return (
    <Animated.View style={[styles.over, { opacity: pop }]} accessibilityViewIsModal>
      <Animated.View
        testID="benefit-result"
        accessibilityLiveRegion="polite"
        style={[
          styles.box,
          {
            transform: [{ scale: pop.interpolate({ inputRange: [0, 1], outputRange: [0.6, 1] }) }],
          },
        ]}
      >
        <Art art={art === 'again' ? 'luck' : art} size={168} style={{ marginTop: -56 }} />
        <Text
          style={{
            color: '#1c1233',
            fontSize: 27,
            lineHeight: 31,
            fontWeight: '900',
            textAlign: 'center',
          }}
        >
          {p.won
            ? p.points
              ? `You won ${pts(p.points)}!`
              : `You got ${p.label}!`
            : (p.label ?? 'Nothing this time')}
        </Text>
        <Text style={{ color: '#564c6d', textAlign: 'center', marginVertical: 8 }}>
          {p.won
            ? p.points
              ? 'They are in your wallet now.'
              : 'It is in My Rewards now.'
            : 'Nothing won this time. Your SampCoins are still yours.'}
        </Text>
        <View style={{ alignSelf: 'stretch', gap: 8, marginTop: 8 }}>
          {buttons.map(([word, press], i) => (
            <Pressable
              key={word}
              onPress={press}
              accessibilityRole="button"
              style={[styles.boxButton, { backgroundColor: i ? '#EFE9F8' : PINK }]}
            >
              <Text style={{ color: i ? '#1c1233' : '#fff', fontWeight: '800' }}>{word}</Text>
            </Pressable>
          ))}
        </View>
      </Animated.View>
      {p.won ? <Confetti count={40} top={160} /> : null}
    </Animated.View>
  );
}

/** The real chances, before anybody plays. */
function Chances({ parts, terms }: { parts: Part[]; terms: string }) {
  const [open, setOpen] = useState(false);
  return (
    <View style={styles.chances} testID="benefit-chances">
      <Pressable
        onPress={() => setOpen(!open)}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        style={{ minHeight: 46, justifyContent: 'center' }}
      >
        <Text variant="label" style={[styles.white, { fontWeight: '800' }]}>
          See all prizes and chances
        </Text>
      </Pressable>
      {open ? (
        <View style={{ paddingBottom: 14 }}>
          {parts.map((p) => (
            <View key={p.id} style={styles.chance}>
              <View style={[styles.dot, { backgroundColor: p.color }]} />
              <Art art={partArt(p)} size={24} />
              <Text variant="label" style={{ color: '#fff', flex: 1 }}>
                {p.label}
                {p.prize ? '' : ' (nothing won)'}
              </Text>
              <Text variant="label" style={{ color: '#fff', fontWeight: '800' }}>
                {p.percent}%
              </Text>
            </View>
          ))}
          <Text variant="meta" style={{ color: '#fff', marginTop: 8 }}>
            The parts look the same size; their chances are the ones written here. Our server draws
            the result. A result that has run out can’t come up, and the chances change with it.
          </Text>
          {terms ? (
            <Text variant="meta" style={{ color: '#fff', marginTop: 8 }}>
              {terms}
            </Text>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const W = 300;
const H = 170;
/** A card before anybody asked for it. */
function Foil({ colors, pictureId }: { colors: [string, string]; pictureId: string | null }) {
  const picture = useBenefitPicture()(pictureId);
  return (
    <LinearGradient colors={colors} style={styles.foil}>
      {picture ? (
        <Image source={{ uri: picture }} style={StyleSheet.absoluteFill} resizeMode="cover" />
      ) : (
        <Art art="gift" size={120} />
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
            <Art art={shown.points ? 'coin' : shown.won ? 'gift' : 'luck'} size={76} />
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
      {open ? null : <Dark title="Show it without scratching" onPress={() => void finish()} />}
      {error && !shown ? <Wrong text={error} /> : null}
    </>
  );
}

const styles = StyleSheet.create({
  stage: { flexGrow: 1, alignItems: 'center', paddingHorizontal: 16, gap: 12 },
  top: { alignSelf: 'stretch', flexDirection: 'row', justifyContent: 'space-between' },
  round: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(0,0,0,.3)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    color: '#fff',
    fontSize: 34,
    lineHeight: 40,
    fontWeight: '900',
    textAlign: 'center',
    textShadowColor: '#5a0e6e',
    textShadowOffset: { width: 0, height: 3 },
    textShadowRadius: 0,
  },
  white: { color: '#fff', textAlign: 'center' },
  go: { borderRadius: 30, backgroundColor: '#B86B00', paddingBottom: 4 },
  goFace: {
    minHeight: 56,
    minWidth: 200,
    borderRadius: 30,
    paddingHorizontal: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pill: {
    backgroundColor: 'rgba(0,0,0,.35)',
    borderRadius: 20,
    paddingHorizontal: 16,
    paddingVertical: 9,
  },
  dark: {
    minHeight: 44,
    borderRadius: 22,
    paddingHorizontal: 20,
    backgroundColor: 'rgba(0,0,0,.35)',
    justifyContent: 'center',
  },
  tick: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: 'rgba(0,0,0,.35)',
    borderRadius: 18,
    padding: 12,
    maxWidth: 380,
  },
  wrong: { backgroundColor: '#fff', borderRadius: 12, paddingHorizontal: 12, paddingVertical: 8 },
  chances: {
    alignSelf: 'stretch',
    maxWidth: 420,
    backgroundColor: 'rgba(0,0,0,.35)',
    borderRadius: 18,
    paddingHorizontal: 14,
  },
  chance: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 4 },
  dot: { width: 12, height: 12, borderRadius: 6, borderWidth: 1, borderColor: '#fff9' },
  over: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: 'rgba(18,5,47,.82)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  box: {
    width: '100%',
    maxWidth: 330,
    backgroundColor: '#fff',
    borderRadius: 32,
    paddingHorizontal: 22,
    paddingBottom: 22,
    alignItems: 'center',
  },
  boxButton: {
    alignSelf: 'stretch',
    minHeight: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  foil: {
    userSelect: 'none',
    width: W,
    height: H,
    borderRadius: 24,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
