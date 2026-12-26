import { Ionicons } from '@expo/vector-icons';
import { smoothPath, type HubSectionId } from '@sampledge/contracts';
import { INSIGHT_LOOKS, sectionVivid } from '@sampledge/design-tokens';
import { LinearGradient } from 'expo-linear-gradient';
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  Dimensions,
  View,
  type LayoutChangeEvent,
  type StyleProp,
  type ViewInstance,
  type ViewStyle,
} from 'react-native';
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Circle, Defs, Path, RadialGradient, Stop } from 'react-native-svg';
import { ThemeOverride, useTheme } from '../../theme/ThemeProvider';
import { useSectionLook } from '../../ui/section';

/** Each part of Analytics & Insights in its own colours, and how it moves (docs/insights.md). */

export type IconName = keyof typeof Ionicons.glyphMap;
export const HUB_ICONS: Record<HubSectionId, IconName> = {
  overview: 'grid',
  insights: 'bulb',
  social: 'newspaper',
  audience: 'people',
  content: 'bar-chart',
  engagement: 'heart',
  stories: 'aperture',
  networking: 'git-network',
  communication: 'chatbubbles',
  calls: 'call',
  groups: 'people-circle',
  productivity: 'checkbox',
  streaks: 'flame',
  rewards: 'trophy',
  goals: 'flag',
  reports: 'document-text',
};

/** Strong gradients white text reads on; your accent when section colours are off. */
export function useVivid(section: HubSectionId, other = false) {
  const { theme } = useTheme();
  const key = INSIGHT_LOOKS[section];
  const look = useSectionLook(key, 'network');
  const c = theme.colors;
  return useMemo(
    () =>
      look.on
        ? {
            colors: sectionVivid(key, 'network', other),
            line: look.stops,
            glow: look.to,
            fg: '#FFFFFF',
          }
        : {
            colors: [c.accent, c.accent] as [string, string],
            line: look.stops,
            glow: c.accent,
            fg: c.onAccent,
          },
    [look, key, other, c.accent, c.onAccent],
  );
}

/** Everything inside takes this section's colours. */
export function Look({ section, children }: { section: HubSectionId; children: ReactNode }) {
  const look = useSectionLook(INSIGHT_LOOKS[section], 'network');
  const colors = useMemo(
    () => (look.on ? { accent: look.ink, onAccent: look.inkFg } : null),
    [look.on, look.ink, look.inkFg],
  );
  return <ThemeOverride colors={colors}>{children}</ThemeOverride>;
}

export function Vivid({
  section,
  other,
  style,
  children,
}: {
  section: HubSectionId;
  other?: boolean;
  style?: StyleProp<ViewStyle>;
  children?: ReactNode;
}) {
  const v = useVivid(section, other);
  return (
    <LinearGradient
      colors={v.colors}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={[{ overflow: 'hidden' }, style]}
    >
      {children}
    </LinearGradient>
  );
}

export function HubTile({ section, size = 36 }: { section: HubSectionId; size?: number }) {
  const v = useVivid(section);
  return (
    <LinearGradient
      colors={v.line}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={{
        width: size,
        height: size,
        borderRadius: size * 0.3,
        alignItems: 'center',
        justifyContent: 'center',
        borderWidth: 1,
        borderColor: 'rgba(255,255,255,0.35)',
      }}
    >
      <Ionicons name={HUB_ICONS[section]} size={size * 0.52} color="#FFFFFF" />
    </LinearGradient>
  );
}

// ─── motion ──────────────────────────────────────────────────────────────────

/** Tells what is inside that the page was scrolled, so it can check if it came into view. */
export class Scrolled {
  private readonly listeners = new Set<() => void>();
  on(fn: () => void) {
    this.listeners.add(fn);
    return () => void this.listeners.delete(fn);
  }
  tell() {
    for (const fn of this.listeners) fn();
  }
}
export const ScrolledContext = createContext<Scrolled | null>(null);

/** True once the view has been on screen, so an entrance plays when somebody can see it. */
function useSeen() {
  const page = useContext(ScrolledContext);
  const ref = useRef<ViewInstance>(null);
  const [seen, setSeen] = useState(!page);
  useEffect(() => {
    if (seen || !page) return;
    // A view that still can't be measured after a while is shown rather than kept hidden.
    const look = (late?: boolean) =>
      ref.current?.measureInWindow((_x, y, _w, h) => {
        if (h > 0 ? y < Dimensions.get('window').height - 40 : late) setSeen(true);
      });
    const soon = setTimeout(() => look(), 60);
    const later = setTimeout(() => look(true), 1500);
    const off = page.on(() => look());
    return () => {
      clearTimeout(soon);
      clearTimeout(later);
      off();
    };
  }, [page, seen]);
  return { ref, seen };
}

const EASE = Easing.bezier(0.2, 0.8, 0.2, 1);

/** Rises into place the first time it is seen. */
export function Rise({
  index = 0,
  style,
  children,
}: {
  index?: number;
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  const { reducedMotion } = useTheme();
  const { ref, seen } = useSeen();
  const p = useSharedValue(reducedMotion ? 1 : 0);
  useEffect(() => {
    if (reducedMotion) p.value = 1;
    else if (seen) p.value = withDelay(index * 70, withTiming(1, { duration: 480, easing: EASE }));
  }, [seen, reducedMotion, index, p]);
  const anim = useAnimatedStyle(() => ({
    opacity: p.value,
    transform: [{ translateY: 18 * (1 - p.value) }],
  }));
  return (
    <View ref={ref} collapsable={false} style={style}>
      <Animated.View style={[{ flexGrow: 1 }, anim]}>{children}</Animated.View>
    </View>
  );
}

/** Uncovers a chart from left to right the first time it is seen. */
export function Draw({ children }: { children: ReactNode }) {
  const { reducedMotion } = useTheme();
  const { ref, seen } = useSeen();
  const [width, setWidth] = useState(0);
  const p = useSharedValue(reducedMotion ? 1 : 0);
  useEffect(() => {
    if (reducedMotion) p.value = 1;
    else if (seen && width) p.value = withTiming(1, { duration: 1000, easing: EASE });
  }, [seen, reducedMotion, width, p]);
  const anim = useAnimatedStyle(() => ({ width: `${p.value * 100}%` }));
  return (
    <View
      ref={ref}
      collapsable={false}
      onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)}
    >
      <Animated.View style={[{ overflow: 'hidden' }, anim]}>
        <View style={{ width: width || '100%' }}>{children}</View>
      </Animated.View>
    </View>
  );
}

/** A number that counts up to its value, and on to the next one when it changes. */
export function useCountUp(value: number): number {
  const { reducedMotion } = useTheme();
  const [shown, setShown] = useState(reducedMotion ? value : 0);
  const from = useRef(0);
  useEffect(() => {
    if (reducedMotion) {
      from.current = value;
      return setShown(value);
    }
    const a = from.current;
    const start = Date.now();
    let raf = 0;
    const tick = () => {
      const t = Math.min(1, (Date.now() - start) / 900);
      const now = a + (value - a) * (1 - (1 - t) ** 3);
      from.current = now;
      setShown(t < 1 ? now : value);
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, reducedMotion]);
  return Number.isInteger(value) ? Math.round(shown) : shown;
}

/** A soft light that drifts behind a hero. Runs off the JavaScript thread; rests when `still`. */
export function Orb({
  color,
  size,
  still,
  style,
}: {
  color: string;
  size: number;
  still?: boolean;
  style: StyleProp<ViewStyle>;
}) {
  const { reducedMotion } = useTheme();
  const p = useSharedValue(0);
  const rest = still || reducedMotion;
  useEffect(() => {
    if (rest) cancelAnimation(p);
    else
      p.value = withRepeat(
        withTiming(1, { duration: 14_000, easing: Easing.inOut(Easing.quad) }),
        -1,
        true,
      );
    return () => cancelAnimation(p);
  }, [rest, p]);
  const anim = useAnimatedStyle(() => ({
    transform: [
      { translateX: -50 * p.value },
      { translateY: 26 * p.value },
      { scale: 1 + 0.2 * p.value },
    ],
  }));
  const id = `orb${color.replace(/\W/g, '')}${size}`;
  return (
    <Animated.View
      pointerEvents="none"
      style={[{ position: 'absolute', width: size, height: size, opacity: 0.36 }, style, anim]}
    >
      <Svg width={size} height={size}>
        <Defs>
          <RadialGradient id={id}>
            <Stop offset="0" stopColor={color} stopOpacity={1} />
            <Stop offset="1" stopColor={color} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Circle cx={size / 2} cy={size / 2} r={size / 2} fill={`url(#${id})`} />
      </Svg>
    </Animated.View>
  );
}

/** The beat next to "Live". */
export function LiveDot({ still }: { still?: boolean }) {
  const { reducedMotion } = useTheme();
  const p = useSharedValue(0);
  const rest = still || reducedMotion;
  useEffect(() => {
    if (rest) {
      cancelAnimation(p);
      p.value = 0;
    } else p.value = withRepeat(withTiming(1, { duration: 1800 }), -1);
    return () => cancelAnimation(p);
  }, [rest, p]);
  const ring = useAnimatedStyle(() => ({
    opacity: 1 - p.value,
    transform: [{ scale: 1 + 1.8 * p.value }],
  }));
  const dot = { width: 8, height: 8, borderRadius: 4, backgroundColor: '#4ADE80' };
  return (
    <View>
      <Animated.View style={[dot, { position: 'absolute' }, ring]} />
      <View style={dot} />
    </View>
  );
}

/** Days as a white curve along the bottom. Decoration: the chart below reads them. */
export function Wave({
  values,
  width,
  height,
  strong,
}: {
  values: number[];
  width: number;
  height: number;
  strong?: boolean;
}) {
  const top = Math.max(...values);
  const low = Math.min(0, ...values);
  const line = smoothPath(
    values.map((v, i) => [
      (i / (values.length - 1)) * width,
      height - 2 - ((v - low) / (top - low || 1)) * (height - 6),
    ]),
  );
  return (
    <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, bottom: 0 }}>
      <Svg width={width} height={height}>
        <Path d={`${line} L${width},${height} L0,${height} Z`} fill="rgba(255,255,255,0.13)" />
        <Path
          d={line}
          fill="none"
          stroke={`rgba(255,255,255,${strong ? 0.85 : 0.35})`}
          strokeWidth={2}
        />
      </Svg>
    </View>
  );
}
