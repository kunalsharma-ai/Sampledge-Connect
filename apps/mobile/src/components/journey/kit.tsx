import { Ionicons } from '@expo/vector-icons';
import {
  JOURNEY_FRAMES,
  addDays,
  dayDiff,
  journeyTheme,
  type JourneyFile,
  type JourneyPerson,
  type JourneyPrefs,
} from '@sampledge/contracts';
import { LinearGradient } from 'expo-linear-gradient';
import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
  type ImageStyle,
  type StyleProp,
  type TextInputProps,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Defs, LinearGradient as SvgGradient, Path, Stop } from 'react-native-svg';
import { confirmThen } from '../../lib/confirm';
import { dayText, todayYmd } from '../../state/useCalendy';
import { useJourneyFiles, useJourneyPicture } from '../../state/useJourney';
import {
  alpha,
  contrast,
  iconInk,
  mix,
  radius,
  readableOn,
  space,
  THEMES,
} from '../../theme/themes';
import { ThemeOverride, useTheme } from '../../theme/ThemeProvider';
import { PressableScale } from '../../ui/PressableScale';
import { Avatar } from '../Avatar';
import { Button } from '../Button';
import { DatePick, Pills, TimePick } from '../Calendy';
import { Text } from '../Text';

/** The pieces every part of My Journey on the phone is drawn with (docs/my-journey.md). */
export type IconName = keyof typeof Ionicons.glyphMap;
export const GOOD = '#059669';

// ─── the person's look ───────────────────────────────────────────────────────

export interface Look {
  p: string;
  s: string;
  a: string;
  sky: [string, string];
  cards: JourneyPrefs['look']['cards'];
  background: JourneyPrefs['look']['background'];
}
const lookOf = (l: JourneyPrefs['look'] | null): Look => {
  const t = journeyTheme(l?.theme ?? '');
  const p = l?.primary ?? t.primary;
  const s = l?.secondary ?? t.secondary;
  return {
    p,
    s,
    a: l?.accent ?? t.accent,
    sky: l?.primary || l?.secondary ? [p, s] : t.sky,
    cards: l?.cards ?? 'glass',
    background: l?.background ?? 'gradient',
  };
};
const LookContext = createContext<Look>(lookOf(null));
export const useLook = () => useContext(LookContext);
/** Everything inside takes the colours, and light or dark, chosen in My Journey's settings. */
export function LookProvider({
  look,
  children,
}: {
  look: JourneyPrefs['look'] | null;
  children: ReactNode;
}) {
  const { theme } = useTheme();
  const l = useMemo(() => lookOf(look), [look]);
  const mode = look?.mode ?? 'app';
  const own =
    mode === 'app' || (mode === 'dark') === theme.dark
      ? null
      : THEMES[mode === 'dark' ? 'midnight' : 'arctic'];
  const colors = useMemo(() => {
    const c = (own ?? theme).colors;
    // Buttons in a light theme are deep enough for white words.
    let base = l.p;
    if (!(own ?? theme).dark)
      for (let i = 0; i < 8 && contrast('#FFFFFF', base) < 4.5; i++)
        base = mix(base, '#0B1020', 0.1);
    const accent = iconInk(base, c.surface, c.text);
    return { ...c, accent, accentSecondary: l.s, onAccent: readableOn(accent) };
  }, [own, theme, l]);
  return (
    <LookContext.Provider value={l}>
      <ThemeOverride colors={colors} dark={own?.dark}>
        {children}
      </ThemeOverride>
    </LookContext.Provider>
  );
}
/** The soft sky behind the section. */
export function Sky() {
  const l = useLook();
  const { theme } = useTheme();
  if (l.background === 'plain') return null;
  const k = (theme.dark ? 0.26 : 0.2) * (l.background === 'soft' ? 0.5 : 1);
  return (
    <LinearGradient
      pointerEvents="none"
      colors={[alpha(l.sky[1], k), 'transparent', alpha(l.sky[0], k * 0.7)]}
      locations={[0, 0.55, 1]}
      start={{ x: 1, y: 0 }}
      end={{ x: 0, y: 1 }}
      style={StyleSheet.absoluteFill}
    />
  );
}

// ─── layout ──────────────────────────────────────────────────────────────────

export function useCardStyle(tone?: string): ViewStyle {
  const { theme } = useTheme();
  const l = useLook();
  const c = theme.colors;
  return {
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: tone ? alpha(tone, theme.dark ? 0.4 : 0.28) : c.border,
    backgroundColor:
      l.cards === 'solid'
        ? c.surface
        : l.cards === 'soft'
          ? mix(c.surface, tone ?? l.p, theme.dark ? 0.12 : 0.07)
          : alpha(c.surface, theme.dark ? 0.72 : 0.82),
    shadowColor: theme.dark ? '#000000' : '#1E1B4B',
    shadowOpacity: theme.dark ? 0.3 : 0.08,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 5 },
  };
}
export function Card({
  title,
  hint,
  action,
  tone,
  children,
  onPress,
  style,
  testID,
}: {
  title?: string;
  hint?: string;
  action?: ReactNode;
  tone?: string;
  children?: ReactNode;
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}) {
  const base = useCardStyle(tone);
  const c = useTheme().theme.colors;
  const inner = (
    <>
      {title || action ? (
        <View style={styles.cardHead}>
          {tone ? <View style={[styles.stripe, { backgroundColor: tone }]} /> : null}
          <View style={{ flex: 1, minWidth: 0 }}>
            {title ? <Text variant="bodyStrong">{title}</Text> : null}
            {hint ? (
              <Text variant="meta" tone="muted">
                {hint}
              </Text>
            ) : null}
          </View>
          {action ??
            (onPress ? <Ionicons name="chevron-forward" size={16} color={c.textSubtle} /> : null)}
        </View>
      ) : null}
      {children}
    </>
  );
  const box = [base, { padding: space.lg, gap: space.md }, style];
  return onPress ? (
    <PressableScale
      onPress={onPress}
      scaleTo={0.98}
      accessibilityRole="button"
      accessibilityLabel={title}
      testID={testID}
      style={box}
    >
      {inner}
    </PressableScale>
  ) : (
    <View style={box} testID={testID}>
      {inner}
    </View>
  );
}
export function Page({
  title,
  text,
  action,
  children,
}: {
  title: string;
  text?: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <View style={{ gap: space.md }}>
      <View style={[styles.line, { alignItems: 'flex-end' }]}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text variant="title" accessibilityRole="header">
            {title}
          </Text>
          {text ? (
            <Text variant="label" tone="muted">
              {text}
            </Text>
          ) : null}
        </View>
        {action}
      </View>
      {children}
    </View>
  );
}
/** The bold card at the top of a page. */
export function Hero({ children, testID }: { children: ReactNode; testID?: string }) {
  const l = useLook();
  // White text stays readable whatever colours were chosen.
  const deep = (hex: string) => mix(hex, '#0B1020', 0.32);
  return (
    <LinearGradient
      colors={[deep(l.p), deep(mix(l.p, l.s, 0.55)), deep(l.s)]}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={styles.hero}
      testID={testID}
    >
      {children}
    </LinearGradient>
  );
}
export function Tile({
  icon,
  color,
  size = 42,
  dim,
}: {
  icon: string;
  color: string;
  size?: number;
  dim?: boolean;
}) {
  return (
    <LinearGradient
      colors={[mix(color, '#FFFFFF', 0.3), color, mix(color, '#000000', 0.22)]}
      start={{ x: 0.1, y: 0 }}
      end={{ x: 0.9, y: 1 }}
      style={{
        width: size,
        height: size,
        borderRadius: size * 0.3,
        alignItems: 'center',
        justifyContent: 'center',
        opacity: dim ? 0.4 : 1,
        borderTopWidth: 1,
        borderColor: 'rgba(255,255,255,0.45)',
      }}
    >
      <Text
        accessibilityElementsHidden
        style={{ fontSize: size * 0.46, lineHeight: size * 0.62, textAlign: 'center' }}
      >
        {icon}
      </Text>
    </LinearGradient>
  );
}
export function Empty({
  icon,
  title,
  text,
  action,
}: {
  icon: string;
  title: string;
  text: string;
  action?: ReactNode;
}) {
  const l = useLook();
  return (
    <View style={{ alignItems: 'center', gap: space.sm, paddingVertical: space.xl }}>
      <Tile icon={icon} color={l.p} size={64} />
      <Text variant="heading" style={{ textAlign: 'center' }}>
        {title}
      </Text>
      <Text variant="label" tone="muted" style={{ textAlign: 'center', maxWidth: 320 }}>
        {text}
      </Text>
      {action}
    </View>
  );
}
/** Loading and error of something read from the server. */
export function Waiting({ error, retry }: { error: string | null; retry: () => void }) {
  const base = useCardStyle();
  return error ? (
    <Card>
      <Text variant="bodyStrong">This didn’t load</Text>
      <Text variant="label" tone="muted">
        {error}
      </Text>
      <Small title="Try again" onPress={retry} />
    </Card>
  ) : (
    <View accessibilityLabel="Loading" style={{ gap: space.sm }}>
      {[0, 1, 2].map((i) => (
        <View key={i} style={[base, { height: 76, opacity: 0.6 }]} />
      ))}
    </View>
  );
}
const InLine = createContext(false);
/** A small button: an icon, words, or both. */
export function Small({
  title,
  icon,
  onPress,
  label,
  tone,
  fill,
  disabled,
  busy,
}: {
  title?: string;
  icon?: IconName;
  onPress: () => void;
  /** Said by a screen reader when there are no words. */
  label?: string;
  tone?: 'danger';
  fill?: boolean;
  disabled?: boolean;
  busy?: boolean;
}) {
  const c = useTheme().theme.colors;
  const ink = tone === 'danger' ? c.danger : fill ? c.onAccent : c.text;
  const inLine = useContext(InLine);
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || busy}
      hitSlop={6}
      accessibilityRole="button"
      accessibilityLabel={label ?? title}
      accessibilityState={{ disabled: !!disabled }}
      style={({ pressed }) => [
        styles.small,
        inLine && { alignSelf: 'center' },
        {
          backgroundColor: fill ? c.accent : alpha(tone === 'danger' ? c.danger : c.text, 0.07),
          opacity: disabled ? 0.4 : pressed ? 0.7 : 1,
        },
        !title && { paddingHorizontal: 8 },
      ]}
    >
      {busy ? (
        <ActivityIndicator size="small" color={ink} />
      ) : icon ? (
        <Ionicons name={icon} size={16} color={ink} />
      ) : null}
      {title ? (
        <Text variant="label" style={{ color: ink }}>
          {title}
        </Text>
      ) : null}
    </Pressable>
  );
}
export const Line = ({
  children,
  wrap,
  style,
  testID,
}: {
  children: ReactNode;
  wrap?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}) => (
  <InLine.Provider value>
    <View testID={testID} style={[styles.line, wrap && { flexWrap: 'wrap' }, style]}>
      {children}
    </View>
  </InLine.Provider>
);

/** A sheet from the bottom, in the same look. */
export function Sheet({
  title,
  text,
  onClose,
  children,
  testID,
}: {
  title: string;
  text?: string;
  onClose: () => void;
  children: ReactNode;
  testID?: string;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const insets = useSafeAreaInsets();
  return (
    <Modal transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(5,8,20,0.55)' }}
      >
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onClose}
          accessibilityLabel="Close this"
        />
        <View style={[styles.sheet, { backgroundColor: c.surface }]} testID={testID}>
          <View style={styles.line}>
            <View style={{ flex: 1 }}>
              <Text variant="title" accessibilityRole="header">
                {title}
              </Text>
              {text ? (
                <Text variant="label" tone="muted">
                  {text}
                </Text>
              ) : null}
            </View>
            <Pressable
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel="Close"
              hitSlop={12}
            >
              <Ionicons name="close" size={24} color={c.textMuted} />
            </Pressable>
          </View>
          <ScrollView
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ gap: space.lg, paddingBottom: insets.bottom + space.xl }}
          >
            {children}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
export const confirmDelete = (title: string, text: string, yes: string, run: () => void) =>
  confirmThen(title, text, yes, run);

const SayContext = createContext<(text: string) => void>(() => {});
/** A short word at the bottom of the screen: what was done, or what went wrong. */
export const useSay = () => useContext(SayContext);
export function SayProvider({ children }: { children: ReactNode }) {
  const c = useTheme().theme.colors;
  const [text, setText] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const say = useCallback((t: string) => {
    clearTimeout(timer.current);
    setText(t);
    timer.current = setTimeout(() => setText(null), 4000);
  }, []);
  useEffect(() => () => clearTimeout(timer.current), []);
  return (
    <SayContext.Provider value={say}>
      {children}
      {text ? (
        <View pointerEvents="none" style={styles.say} accessibilityLiveRegion="polite">
          <Text
            variant="label"
            style={{
              color: c.surface,
              backgroundColor: c.text,
              paddingHorizontal: space.lg,
              paddingVertical: space.md,
              borderRadius: radius.pill,
              overflow: 'hidden',
            }}
          >
            {text}
          </Text>
        </View>
      ) : null}
    </SayContext.Provider>
  );
}
/** Runs something on the server. What went wrong is also in `problem`, for inside a sheet. */
export function useRun() {
  const say = useSay();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const run = async <T,>(p: Promise<T>, ok?: string): Promise<{ value: T } | null> => {
    setBusy(true);
    setProblem(null);
    try {
      const value = await p;
      if (ok) say(ok);
      return { value };
    } catch (e) {
      say((e as Error).message);
      setProblem((e as Error).message);
      return null;
    } finally {
      setBusy(false);
    }
  };
  return { run, busy, problem };
}

// ─── marks ───────────────────────────────────────────────────────────────────

export function Ring({
  value,
  size = 72,
  width = 8,
  color,
  to,
  label,
  children,
  light,
}: {
  /** 0 to 100, or null when there is nothing to measure. */
  value: number | null;
  size?: number;
  width?: number;
  color?: string;
  to?: string;
  label: string;
  children?: ReactNode;
  /** On a dark card. */
  light?: boolean;
}) {
  const id = useId().replace(/\W/g, '');
  const l = useLook();
  const c = useTheme().theme.colors;
  const r = (size - width) / 2;
  const len = 2 * Math.PI * r;
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={`${label}: ${value === null ? 'nothing yet' : `${value}%`}`}
      style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}
    >
      <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
        <Defs>
          <SvgGradient id={id} x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor={color ?? l.p} />
            <Stop offset="1" stopColor={to ?? color ?? l.p} />
          </SvgGradient>
        </Defs>
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          strokeWidth={width}
          stroke={light ? '#FFFFFF' : c.text}
          strokeOpacity={light ? 0.22 : 0.12}
        />
        {value ? (
          <Circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            strokeWidth={width}
            strokeLinecap="round"
            stroke={`url(#${id})`}
            strokeDasharray={`${(len * Math.min(100, value)) / 100} ${len}`}
            transform={`rotate(-90 ${size / 2} ${size / 2})`}
          />
        ) : null}
      </Svg>
      {children}
    </View>
  );
}
export function Bar({
  value,
  color,
  label,
  height = 7,
}: {
  value: number;
  color?: string;
  label: string;
  height?: number;
}) {
  const l = useLook();
  const v = Math.max(0, Math.min(100, value));
  const tint = color ?? l.p;
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      accessibilityValue={{ min: 0, max: 100, now: Math.round(v) }}
      style={{
        height,
        borderRadius: height,
        backgroundColor: alpha(tint, 0.2),
        overflow: 'hidden',
      }}
    >
      <View
        style={{ width: `${v}%`, height: '100%', borderRadius: height, backgroundColor: tint }}
      />
    </View>
  );
}
export function Flame({ size = 48, cold }: { size?: number; cold?: boolean }) {
  const id = useId().replace(/\W/g, '');
  return (
    <Svg viewBox="0 0 48 56" width={size} height={(size * 56) / 48} opacity={cold ? 0.4 : 1}>
      <Defs>
        <SvgGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={cold ? '#94a3b8' : '#facc15'} />
          <Stop offset="0.5" stopColor={cold ? '#94a3b8' : '#fb923c'} />
          <Stop offset="1" stopColor={cold ? '#64748b' : '#e11d48'} />
        </SvgGradient>
      </Defs>
      <Path
        fill={`url(#${id})`}
        d="M25 1c2 9-4 13-8 19-2-3-3-5-3-8C7 18 3 26 3 34c0 12 9 21 21 21s21-9 21-21c0-13-12-19-20-33Z"
      />
      <Path
        fill="#fef3c7"
        opacity={0.9}
        d="M25 28c1 5-8 9-8 17 0 5 3 8 7 8s8-3 8-8c0-7-6-9-7-17Z"
      />
    </Svg>
  );
}
export interface ChartRow {
  id: string;
  label: string;
  value: number | null;
  /** The whole sentence, shown when the mark is touched. */
  tip: string;
}
const Tip = ({ text }: { text: string | undefined }) => (
  <Text variant="meta" tone="muted" accessibilityLiveRegion="polite" style={{ minHeight: 16 }}>
    {text ?? 'Touch the chart to read a day'}
  </Text>
);
/** Columns over time: one measure, one colour, the value when touched. */
export function Columns({
  rows,
  max,
  height = 110,
  color,
  label,
}: {
  rows: ChartRow[];
  max?: number;
  height?: number;
  color?: string;
  label: string;
}) {
  const l = useLook();
  const c = useTheme().theme.colors;
  const [at, setAt] = useState<number | null>(null);
  const top = max ?? Math.max(1, ...rows.map((r) => r.value ?? 0));
  const tint = color ?? l.p;
  return (
    <View accessibilityLabel={label} style={{ gap: 4 }}>
      <Tip text={at === null ? undefined : rows[at]?.tip} />
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 2, height }}>
        {rows.map((r, i) => (
          <Pressable
            key={r.id}
            onPress={() => setAt(at === i ? null : i)}
            accessibilityRole="button"
            accessibilityLabel={r.tip}
            style={{ flex: 1, height: '100%', justifyContent: 'flex-end' }}
          >
            <View
              style={{
                height: r.value ? `${Math.max(3, (r.value / top) * 100)}%` : 2,
                backgroundColor: r.value ? tint : c.border,
                opacity: at === null || at === i ? 1 : 0.45,
                borderTopLeftRadius: 4,
                borderTopRightRadius: 4,
              }}
            />
          </Pressable>
        ))}
      </View>
      <Ends rows={rows} />
    </View>
  );
}
const Ends = ({ rows }: { rows: ChartRow[] }) => (
  <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
    {[rows[0], rows.length > 6 ? rows[Math.floor(rows.length / 2)] : null, rows.at(-1)].map(
      (r, i) =>
        r ? (
          <Text key={i} variant="meta" tone="subtle">
            {r.label}
          </Text>
        ) : null,
    )}
  </View>
);
/** A line over time; touch it to read a day. */
export function Trend({
  rows,
  min = 0,
  max = 100,
  color,
  label,
}: {
  rows: ChartRow[];
  min?: number;
  max?: number;
  color?: string;
  label: string;
}) {
  const id = useId().replace(/\W/g, '');
  const l = useLook();
  const c = useTheme().theme.colors;
  const [w, setW] = useState(0);
  const [at, setAt] = useState<number | null>(null);
  const H = 120;
  const tint = color ?? l.p;
  const x = (i: number) => (rows.length > 1 ? 5 + (i / (rows.length - 1)) * (w - 10) : w / 2);
  const y = (v: number) => H - 8 - ((v - min) / (max - min)) * (H - 18);
  const pts = rows.flatMap((r, i) => (r.value === null ? [] : [{ i, x: x(i), y: y(r.value) }]));
  const d = pts.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join('');
  const near = (px: number) => {
    const best = [...pts].sort((a, b) => Math.abs(a.x - px) - Math.abs(b.x - px))[0];
    setAt(best ? best.i : null);
  };
  const dot = pts.find((p) => p.i === at) ?? (pts.length === 1 ? pts[0] : undefined);
  return (
    <View style={{ gap: 4 }}>
      <Tip text={at === null ? undefined : rows[at]?.tip} />
      <View
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={label}
        accessibilityValue={{ text: at === null ? `${pts.length} points` : rows[at]!.tip }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={(e) => {
          const k = pts.findIndex((p) => p.i === at);
          const n = k < 0 ? 0 : k + (e.nativeEvent.actionName === 'increment' ? 1 : -1);
          setAt(pts[Math.max(0, Math.min(pts.length - 1, n))]?.i ?? null);
        }}
        onLayout={(e) => setW(e.nativeEvent.layout.width)}
        onStartShouldSetResponder={() => true}
        onResponderGrant={(e) => near(e.nativeEvent.locationX)}
        onResponderMove={(e) => near(e.nativeEvent.locationX)}
        style={{ height: H }}
      >
        {w ? (
          <Svg width={w} height={H} pointerEvents="none">
            <Defs>
              <SvgGradient id={id} x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor={tint} stopOpacity={0.28} />
                <Stop offset="1" stopColor={tint} stopOpacity={0} />
              </SvgGradient>
            </Defs>
            {[min, (min + max) / 2, max].map((v) => (
              <Path
                key={v}
                d={`M0 ${y(v)}H${w}`}
                stroke={c.textSubtle}
                strokeOpacity={0.25}
                strokeWidth={1}
              />
            ))}
            {pts.length > 1 ? (
              <Path d={`${d}L${pts.at(-1)!.x} ${H}L${pts[0]!.x} ${H}Z`} fill={`url(#${id})`} />
            ) : null}
            <Path d={d} fill="none" stroke={tint} strokeWidth={2} strokeLinejoin="round" />
            {dot ? (
              <Circle cx={dot.x} cy={dot.y} r={5} fill={tint} stroke={c.surface} strokeWidth={2} />
            ) : null}
          </Svg>
        ) : null}
      </View>
      <Ends rows={rows} />
    </View>
  );
}
/** Days as squares, a week a column; darker means more of the day was done. */
export function Heat({
  days,
  weekStart,
}: {
  days: { date: string; planned: number; done: number }[];
  weekStart: number;
}) {
  const c = useTheme().theme.colors;
  const [at, setAt] = useState<string>();
  const lead = days.length
    ? (new Date(`${days[0]!.date}T00:00:00Z`).getUTCDay() - weekStart + 7) % 7
    : 0;
  const cells = [...Array.from({ length: lead }, () => null), ...days];
  const weeks = Array.from({ length: Math.ceil(cells.length / 7) }, (_, i) =>
    cells.slice(i * 7, i * 7 + 7),
  );
  const shade = [0, 0.3, 0.52, 0.76, 1];
  return (
    <View style={{ gap: space.sm }}>
      <Tip text={at} />
      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        <View style={{ flexDirection: 'row', gap: 3 }}>
          {weeks.map((w, i) => (
            <View key={i} style={{ gap: 3 }}>
              {w.map((d, k) => {
                if (!d) return <View key={k} style={styles.heat} />;
                const n = d.planned ? d.done / d.planned : 0;
                const level = !d.done ? 0 : n >= 1 ? 4 : n >= 0.66 ? 3 : n >= 0.33 ? 2 : 1;
                const tip = `${shortDay(d.date)}: ${
                  d.planned ? `${d.done} of ${d.planned} done` : 'nothing planned'
                }`;
                return (
                  <Pressable
                    key={k}
                    onPress={() => setAt(tip)}
                    accessibilityLabel={tip}
                    style={[
                      styles.heat,
                      { backgroundColor: level ? alpha(GOOD, shade[level]!) : alpha(c.text, 0.09) },
                    ]}
                  />
                );
              })}
            </View>
          ))}
        </View>
      </ScrollView>
      <Line>
        <Text variant="meta" tone="subtle">
          Less
        </Text>
        {shade.slice(1).map((n) => (
          <View key={n} style={[styles.heat, { backgroundColor: alpha(GOOD, n) }]} />
        ))}
        <Text variant="meta" tone="subtle">
          All done
        </Text>
      </Line>
    </View>
  );
}

// ─── fields ──────────────────────────────────────────────────────────────────

export function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <View style={{ gap: 6 }}>
      <Text variant="label">{label}</Text>
      {children}
      {hint ? (
        <Text variant="meta" tone="muted">
          {hint}
        </Text>
      ) : null}
    </View>
  );
}
export function Input({ label, style, ...p }: { label: string } & TextInputProps) {
  const c = useTheme().theme.colors;
  return (
    <TextInput
      accessibilityLabel={label}
      placeholderTextColor={c.textSubtle}
      {...p}
      style={[
        styles.input,
        { color: c.text, borderColor: c.border, backgroundColor: c.surfaceSunken },
        p.multiline && { minHeight: 76, textAlignVertical: 'top' },
        style,
      ]}
    />
  );
}
/** Text kept while it is written, and handed over when the field is left. */
export function DraftInput({
  value,
  onSave,
  ...p
}: { label: string; value: string; onSave: (v: string) => void } & Omit<
  TextInputProps,
  'value' | 'onChangeText' | 'onBlur'
>) {
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  return (
    <Input
      {...p}
      value={v}
      onChangeText={setV}
      onBlur={() => v !== value && onSave(v)}
      onSubmitEditing={() => !p.multiline && v !== value && onSave(v)}
    />
  );
}
export function Num({
  value,
  onChange,
  label,
  placeholder,
  width,
}: {
  value: number | null;
  onChange: (v: number | null) => void;
  label: string;
  placeholder?: string;
  width?: number;
}) {
  const [v, setV] = useState(value === null ? '' : String(value));
  useEffect(() => {
    setV((had) =>
      had !== '' && Number(had) === value ? had : value === null ? '' : String(value),
    );
  }, [value]);
  return (
    <Input
      label={label}
      keyboardType="decimal-pad"
      placeholder={placeholder}
      value={v}
      onChangeText={(t) => {
        const x = t.replace(',', '.').replace(/[^\d.-]/g, '');
        setV(x);
        if (x === '') onChange(null);
        else if (Number.isFinite(Number(x))) onChange(Number(x));
      }}
      style={width ? { width, textAlign: 'center' } : undefined}
    />
  );
}
export function Choose<T extends string | number>({
  options,
  value,
  onChange,
  label,
}: {
  options: readonly { id: T; name: string }[];
  /** One choice, or several. */
  value: T | readonly T[];
  onChange: (id: T) => void;
  label: string;
}) {
  const many = Array.isArray(value);
  return (
    <Pills
      radio={!many}
      label={label}
      options={options.map((o) => ({ id: o.id, label: o.name }))}
      picked={many ? [...(value as readonly T[])] : [value as T]}
      onToggle={onChange}
    />
  );
}
/** A line of tabs that scrolls sideways. */
export function Tabs<T extends string>({
  tabs,
  value,
  onChange,
}: {
  tabs: readonly { id: T; name: string }[];
  value: T;
  onChange: (id: T) => void;
}) {
  const c = useTheme().theme.colors;
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      accessibilityRole="tablist"
      contentContainerStyle={{ gap: space.sm }}
      style={{ flexGrow: 0 }}
    >
      {tabs.map((t) => {
        const on = t.id === value;
        return (
          <Pressable
            key={t.id}
            onPress={() => onChange(t.id)}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            style={[styles.tab, { backgroundColor: on ? c.accent : alpha(c.text, 0.07) }]}
          >
            <Text variant="label" style={{ color: on ? c.onAccent : c.textMuted }}>
              {t.name}
            </Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}
/** A date that may be left out. */
export function MaybeDate({
  label,
  value,
  onChange,
  weekStart,
  min,
}: {
  label: string;
  value: string | null;
  onChange: (d: string | null) => void;
  weekStart: JourneyPrefs['weekStart'];
  min?: string;
}) {
  const prefs = { weekStart, weekendDays: [0, 6] } as Parameters<typeof DatePick>[0]['prefs'];
  if (!value)
    return (
      <Small
        title={label}
        icon="calendar-outline"
        onPress={() => onChange(min ?? todayYmd(new Date()))}
      />
    );
  return (
    <View style={{ gap: 4 }}>
      <DatePick label={label} value={value} min={min} onChange={onChange} prefs={prefs} />
      <Pressable
        onPress={() => onChange(null)}
        hitSlop={8}
        accessibilityRole="button"
        accessibilityLabel={`No date: ${label}`}
      >
        <Text variant="meta" tone="accent">
          Remove the date
        </Text>
      </Pressable>
    </View>
  );
}
export function JDate({
  label,
  value,
  onChange,
  weekStart,
  min,
}: {
  label: string;
  value: string;
  onChange: (d: string) => void;
  weekStart: JourneyPrefs['weekStart'];
  min?: string;
}) {
  return (
    <DatePick
      label={label}
      value={value}
      min={min}
      onChange={onChange}
      prefs={{ weekStart, weekendDays: [0, 6] } as Parameters<typeof DatePick>[0]['prefs']}
    />
  );
}
/** Times already chosen, and one more. */
export function Times({
  label,
  value,
  max,
  onChange,
}: {
  label: string;
  value: string[];
  max: number;
  onChange: (v: string[]) => void;
}) {
  return (
    <View style={{ gap: space.sm }}>
      {value.map((t, i) => (
        <Line key={i}>
          <View style={{ flex: 1 }}>
            <TimePick
              label={label}
              value={t}
              onChange={(x) => onChange(value.map((y, k) => (k === i ? x : y)))}
            />
          </View>
          <Small
            icon="close"
            label={`Remove ${label.toLowerCase()} ${t}`}
            onPress={() => onChange(value.filter((_, k) => k !== i))}
          />
        </Line>
      ))}
      {value.length < max ? (
        <Small
          title={`Add a ${label.toLowerCase()}`}
          icon="add"
          onPress={() => onChange([...value, value.length ? '18:00' : '08:00'])}
        />
      ) : null}
    </View>
  );
}
export const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;
export const weekdaysFrom = (start: number) =>
  Array.from({ length: 7 }, (_, i) => ({ id: (start + i) % 7, name: WEEKDAYS[(start + i) % 7]! }));
export const flip = <T,>(l: readonly T[], x: T) =>
  l.includes(x) ? l.filter((y) => y !== x) : [...l, x];

export const COLORS = [
  '#10b981',
  '#14b8b8',
  '#0ea5e9',
  '#2563eb',
  '#8b5cf6',
  '#a78bfa',
  '#ec4899',
  '#e0457b',
  '#f9703e',
  '#f59e0b',
  '#d4a017',
  '#64748b',
];
const COLOR_NAMES = [
  'Green',
  'Teal',
  'Sky blue',
  'Blue',
  'Violet',
  'Lavender',
  'Pink',
  'Rose',
  'Coral',
  'Amber',
  'Gold',
  'Slate',
];
export function ColorPick({ value, onChange }: { value: string; onChange: (c: string) => void }) {
  const c = useTheme().theme.colors;
  return (
    <Line wrap>
      {[...COLORS, ...(COLORS.includes(value) ? [] : [value])].map((x, i) => (
        <Pressable
          key={x}
          onPress={() => onChange(x)}
          accessibilityRole="radio"
          accessibilityState={{ checked: x === value }}
          accessibilityLabel={COLOR_NAMES[i] ?? 'Own colour'}
          style={[
            styles.dot,
            { backgroundColor: x, borderColor: x === value ? c.text : 'transparent' },
          ]}
        />
      ))}
    </Line>
  );
}
const ICONS =
  '✨ 🎯 💧 📚 🏃 🧘 💪 🥗 😴 ☀️ 🌙 🚶 🚴 🏊 🧠 ✍️ 📝 🎓 💻 💼 📈 💰 🏦 🐷 🏡 👨‍👩‍👧 🤝 ❤️ 📞 🙏 🌱 🌍 🎨 🎸 🎹 📷 🍳 🧹 🧺 🪴 💊 🦷 🚭 📵 ☕ 🍎 🥕 ✈️ 🏔️ 🚗 🏆 🥇 🔥 ⭐ 🎉 🎁 🧩 ♟️ 🐶 🕊️'.split(
    ' ',
  );
export function IconPick({
  value,
  color,
  onChange,
}: {
  value: string;
  color: string;
  onChange: (e: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const c = useTheme().theme.colors;
  return (
    <>
      <Pressable
        onPress={() => setOpen(true)}
        accessibilityRole="button"
        accessibilityLabel="Choose an icon"
      >
        <Tile icon={value} color={color} size={52} />
      </Pressable>
      {open ? (
        <Sheet title="Choose an icon" onClose={() => setOpen(false)}>
          <Input
            label="Any emoji"
            placeholder="Type or paste any emoji"
            onChangeText={(t) => {
              const e = t.trim();
              if (!/\p{Extended_Pictographic}/u.test(e) || e.length > 16) return;
              onChange(e);
              setOpen(false);
            }}
          />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
            {ICONS.map((e) => (
              <Pressable
                key={e}
                onPress={() => {
                  onChange(e);
                  setOpen(false);
                }}
                accessibilityRole="button"
                accessibilityLabel={e}
                style={[styles.emoji, e === value && { backgroundColor: alpha(c.accent, 0.2) }]}
              >
                <Text style={{ fontSize: 26, lineHeight: 34 }}>{e}</Text>
              </Pressable>
            ))}
          </View>
        </Sheet>
      ) : null}
    </>
  );
}
export const Problem = ({ text }: { text: string | null }) =>
  text ? (
    <Text variant="label" tone="danger" accessibilityLiveRegion="assertive">
      {text}
    </Text>
  ) : null;
export function SaveRow({
  title,
  onSave,
  busy,
  disabled,
}: {
  title: string;
  onSave: () => void;
  busy?: boolean;
  disabled?: boolean;
}) {
  return <Button title={title} onPress={onSave} busy={busy} disabled={disabled} />;
}

// ─── pictures and files ──────────────────────────────────────────────────────

export function Picture({
  fileId,
  alt,
  style,
  fit = 'cover',
}: {
  fileId: string;
  alt: string;
  style?: StyleProp<ImageStyle>;
  fit?: 'cover' | 'contain';
}) {
  const { src, failed, fail } = useJourneyPicture(fileId);
  const c = useTheme().theme.colors;
  if (!src || failed)
    return (
      <View
        style={[
          {
            minHeight: 72,
            backgroundColor: c.surfaceSunken,
            alignItems: 'center',
            justifyContent: 'center',
          },
          style as StyleProp<ViewStyle>,
        ]}
      >
        {failed ? <Ionicons name="image-outline" size={22} color={c.textSubtle} /> : null}
      </View>
    );
  return (
    <Image source={src} accessibilityLabel={alt} onError={fail} resizeMode={fit} style={style} />
  );
}
/** Adds photos from the phone, or any file. */
export function AddFile({
  onDone,
  title,
  kind = 'photo',
}: {
  onDone: (f: JourneyFile) => void;
  title: string;
  kind?: 'photo' | 'file';
}) {
  const files = useJourneyFiles();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pick = async () => {
    setError(null);
    try {
      if (kind === 'photo') {
        const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 });
        const a = r.canceled ? null : r.assets[0];
        if (!a) return;
        setBusy(true);
        onDone(await files.photo(a));
      } else {
        const r = await DocumentPicker.getDocumentAsync({ copyToCacheDirectory: true });
        const a = r.canceled ? null : r.assets[0];
        if (!a) return;
        setBusy(true);
        onDone(await files.upload(a.name, a.mimeType ?? 'application/octet-stream', a.uri));
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <View style={{ gap: 4, alignItems: 'flex-start' }}>
      <Small
        title={title}
        icon={kind === 'photo' ? 'image-outline' : 'attach'}
        busy={busy}
        onPress={() => void pick()}
      />
      <Problem text={error} />
    </View>
  );
}
export function PicturePick({
  value,
  onChange,
}: {
  value: string | null;
  onChange: (id: string | null) => void;
}) {
  return value ? (
    <Line>
      <Picture fileId={value} alt="" style={{ width: 96, height: 64, borderRadius: radius.sm }} />
      <Small title="Remove" icon="close" onPress={() => onChange(null)} />
    </Line>
  ) : (
    <AddFile title="Add a picture" onDone={(f) => onChange(f.fileId)} />
  );
}
export function FileList({
  files,
  onRemove,
}: {
  files: JourneyFile[];
  onRemove?: (id: string) => void;
}) {
  const api = useJourneyFiles();
  const c = useTheme().theme.colors;
  const [error, setError] = useState<string | null>(null);
  return (
    <View style={{ gap: space.sm }}>
      {files.map((f) => (
        <Line key={f.fileId}>
          {f.mimeType.startsWith('image/') ? (
            <Picture
              fileId={f.fileId}
              alt=""
              style={{ width: 38, height: 38, minHeight: 0, borderRadius: 8 }}
            />
          ) : (
            <Ionicons name="document-text-outline" size={24} color={c.textMuted} />
          )}
          <Pressable
            style={{ flex: 1 }}
            accessibilityRole="button"
            accessibilityLabel={`Open ${f.fileName}`}
            onPress={() =>
              void api
                .save(`files/${f.fileId}`, f.fileName, f.mimeType)
                .catch((e: Error) => setError(e.message))
            }
          >
            <Text variant="label" numberOfLines={1}>
              {f.fileName}
            </Text>
          </Pressable>
          {onRemove ? (
            <Small icon="close" label={`Remove ${f.fileName}`} onPress={() => onRemove(f.fileId)} />
          ) : null}
        </Line>
      ))}
      <Problem text={error} />
    </View>
  );
}

// ─── people ──────────────────────────────────────────────────────────────────

export const Face = ({
  person,
  size = 32,
}: {
  person: Pick<JourneyPerson, 'name' | 'avatarUrl'>;
  size?: number;
}) => <Avatar name={person.name} uri={person.avatarUrl} size={size} />;
/** The person's picture with the frame they unlocked. */
export function FramedFace({
  person,
  frame,
  size = 56,
}: {
  person: JourneyPerson;
  frame: string | null;
  size?: number;
}) {
  const f = JOURNEY_FRAMES.find((x) => x.id === frame);
  return (
    <LinearGradient
      colors={f ? [...f.colors] : ['rgba(255,255,255,0.4)', 'rgba(255,255,255,0.4)']}
      style={{ padding: 4, borderRadius: size }}
    >
      <View style={{ borderRadius: size, overflow: 'hidden' }}>
        <Avatar name={person.name} uri={person.avatarUrl} size={size} />
      </View>
    </LinearGradient>
  );
}
export function PeoplePick({
  people,
  picked,
  onChange,
  max,
}: {
  people: JourneyPerson[];
  picked: string[];
  onChange: (keys: string[]) => void;
  max: number;
}) {
  const [q, setQ] = useState('');
  const c = useTheme().theme.colors;
  if (!people.length)
    return (
      <Text variant="label" tone="muted">
        Nobody to choose yet. Connect with people first, then they appear here.
      </Text>
    );
  const shown = people
    .filter((p) => p.name.toLowerCase().includes(q.trim().toLowerCase()))
    .slice(0, 40);
  return (
    <View style={{ gap: space.sm }}>
      {people.length > 6 ? (
        <Input label="Search people" placeholder="Search people" value={q} onChangeText={setQ} />
      ) : null}
      {shown.map((p) => {
        const on = picked.includes(p.key);
        return (
          <Pressable
            key={p.key}
            disabled={!on && picked.length >= max}
            onPress={() => onChange(flip(picked, p.key))}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: on }}
            aria-checked={on}
            accessibilityLabel={p.name}
            style={[styles.line, { paddingVertical: 4 }]}
          >
            <Face person={p} />
            <Text style={{ flex: 1 }} numberOfLines={1}>
              {p.name}
            </Text>
            <Ionicons
              name={on ? 'checkbox' : 'square-outline'}
              size={22}
              color={on ? c.accent : c.textSubtle}
            />
          </Pressable>
        );
      })}
    </View>
  );
}

// ─── words ───────────────────────────────────────────────────────────────────

export const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
export const shortDay = (d: string) => dayText(d, { day: 'numeric', month: 'short' });
export const longDay = (d: string) =>
  dayText(d, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
export function whenText(d: string, today: string): string {
  const n = dayDiff(today, d);
  if (n === 0) return 'Today';
  if (n === 1) return 'Tomorrow';
  if (n === -1) return 'Yesterday';
  if (n < 0) return `${-n} days ago`;
  return n < 15 ? `In ${n} days` : shortDay(d);
}
/** The same inside a sentence: "in 3 days", but "Jul 15". */
export const whenIn = (d: string, today: string) =>
  whenText(d, today).replace(/^(Today|Tomorrow|Yesterday|In )/, (w) => w.toLowerCase());
export const lastDays = (today: string, n: number) =>
  Array.from({ length: n }, (_, i) => addDays(today, i - n + 1));
/** A row id made on this phone. */
export const rowId = () => Math.random().toString(36).slice(2, 12);

export const styles = StyleSheet.create({
  line: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  stripe: { width: 4, height: 18, borderRadius: 4 },
  hero: { borderRadius: radius.xl, padding: space.lg, gap: space.md, overflow: 'hidden' },
  small: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'flex-start',
    gap: 6,
    minHeight: 34,
    paddingHorizontal: 12,
    borderRadius: radius.pill,
  },
  sheet: {
    maxHeight: '90%',
    width: '100%',
    maxWidth: 640,
    alignSelf: 'center',
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    padding: space.lg,
    gap: space.md,
  },
  say: {
    position: 'absolute',
    left: space.lg,
    right: space.lg,
    bottom: 28,
    alignItems: 'center',
  },
  heat: { width: 14, height: 14, borderRadius: 4 },
  input: {
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: space.md,
    paddingVertical: 10,
    fontSize: 15,
  },
  tab: {
    minHeight: 36,
    justifyContent: 'center',
    paddingHorizontal: 14,
    borderRadius: radius.pill,
  },
  dot: { width: 32, height: 32, borderRadius: 16, borderWidth: 3 },
  emoji: { width: '14.28%', alignItems: 'center', paddingVertical: 6, borderRadius: radius.md },
});
