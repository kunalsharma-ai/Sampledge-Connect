import { smoothPath } from '@sampledge/contracts';
import { useId, useState, type ReactNode } from 'react';
import { ScrollView, View, type LayoutChangeEvent } from 'react-native';
import Svg, {
  Circle,
  Defs,
  G,
  Line,
  LinearGradient,
  Path,
  Polyline,
  Rect,
  Stop,
} from 'react-native-svg';
import { alpha, radius, space } from '../theme/themes';
import { useTheme } from '../theme/ThemeProvider';
import { Text } from './Text';

/**
 * Analytics & Insights charts for the phone: SVG, theme colours, and touch to read exact
 * numbers (drag along a line chart; tap a bar). Accessible labels give the totals.
 */

const nf = new Intl.NumberFormat();
export const fmt = (n: number) => nf.format(Math.round(n * 10) / 10);

/** Series colours in a fixed order, checked for colour-blind readers (the web's --sc-viz-*). */
export const VIZ = {
  light: ['#0d8154', '#008a17', '#ee7fac', '#f2a600', '#00b894', '#f47230'],
  dark: ['#febd56', '#0aac23', '#e24d8b', '#d28e05', '#00a888', '#e76624'],
} as const;
export const useViz = (): readonly string[] => VIZ[useTheme().theme.dark ? 'dark' : 'light'];

function useWidth(initial = 320): [number, (e: LayoutChangeEvent) => void] {
  const [w, setW] = useState(initial);
  return [w, (e) => setW(Math.max(160, e.nativeEvent.layout.width))];
}

const niceMax = (n: number) => {
  if (n <= 5) return 5;
  const p = 10 ** Math.floor(Math.log10(n));
  return Math.ceil(n / p) * p;
};

export interface MSeries {
  label: string;
  values: number[];
  color?: string;
  dashed?: boolean;
  area?: boolean;
}

export function LineChartM({
  labels,
  series,
  height = 200,
  smooth = false,
  formatLabel = (s) => s,
  formatValue = fmt,
}: {
  labels: string[];
  series: MSeries[];
  height?: number;
  /** Curves instead of straight lines; they never pass a value that isn't there. */
  smooth?: boolean;
  formatLabel?: (s: string) => string;
  formatValue?: (n: number) => string;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const [width, onLayout] = useWidth();
  const [hover, setHover] = useState<number | null>(null);
  // Two charts on one screen must not share a gradient.
  const grad = `g${useId().replace(/\W/g, '')}`;
  const padL = 38;
  const padT = 8;
  const padB = 22;
  const iw = width - padL - 8;
  const ih = height - padT - padB;
  const max = niceMax(Math.max(1, ...series.flatMap((s) => s.values)));
  const n = Math.max(1, labels.length);
  const x = (i: number) => padL + (n === 1 ? iw / 2 : (i / (n - 1)) * iw);
  const y = (v: number) => padT + ih - (v / max) * ih;
  const pick = (px: number) => {
    const i = n === 1 ? 0 : Math.round(((px - padL) / iw) * (n - 1));
    setHover(Math.max(0, Math.min(n - 1, i)));
  };
  const colorOf = (s: MSeries, i: number) => s.color ?? (i ? c.accentSecondary : c.accent);
  return (
    <View
      onLayout={onLayout}
      accessible
      accessibilityLabel={series
        .map((s) => `${s.label}: ${fmt(s.values.at(-1) ?? 0)} at the end`)
        .join('. ')}
      onStartShouldSetResponder={() => true}
      onMoveShouldSetResponder={() => true}
      onResponderGrant={(e) => pick(e.nativeEvent.locationX)}
      onResponderMove={(e) => pick(e.nativeEvent.locationX)}
      onResponderRelease={() => setTimeout(() => setHover(null), 1800)}
    >
      <Svg width={width} height={height}>
        <Defs>
          {series.map((s, i) => (
            <LinearGradient key={i} id={`${grad}${i}`} x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={colorOf(s, i)} stopOpacity={0.35} />
              <Stop offset="1" stopColor={colorOf(s, i)} stopOpacity={0} />
            </LinearGradient>
          ))}
        </Defs>
        {[0, 0.5, 1].map((t) => (
          <Line
            key={t}
            x1={padL}
            x2={width - 8}
            y1={y(t * max)}
            y2={y(t * max)}
            stroke={c.border}
            strokeDasharray={t ? '3 4' : undefined}
          />
        ))}
        {series.map((s, i) => {
          if (!s.values.length) return null;
          const pts = s.values.map((v, j): [number, number] => [x(j), y(v)]);
          const line = smooth ? smoothPath(pts) : `M${pts.map((p) => p.join(',')).join(' L')}`;
          const last = pts.at(-1)!;
          return (
            <G key={i}>
              {s.area ? (
                <Path
                  d={`${line} L${last[0]},${y(0)} L${x(0)},${y(0)} Z`}
                  fill={`url(#${grad}${i})`}
                />
              ) : null}
              <Path
                d={line}
                fill="none"
                stroke={s.dashed ? c.textSubtle : colorOf(s, i)}
                strokeWidth={s.dashed ? 1.5 : smooth ? 3 : 2.25}
                strokeDasharray={s.dashed ? '5 5' : undefined}
                strokeLinejoin="round"
              />
              {smooth && !s.dashed ? (
                <Circle cx={last[0]} cy={last[1]} r={4.5} fill={colorOf(s, i)} />
              ) : null}
            </G>
          );
        })}
        {hover !== null ? (
          <>
            <Line x1={x(hover)} x2={x(hover)} y1={padT} y2={padT + ih} stroke={c.textSubtle} />
            {series.map((s, i) =>
              s.values[hover] !== undefined ? (
                <Circle
                  key={i}
                  cx={x(hover)}
                  cy={y(s.values[hover]!)}
                  r={4}
                  fill={c.surface}
                  stroke={colorOf(s, i)}
                  strokeWidth={2}
                />
              ) : null,
            )}
          </>
        ) : null}
      </Svg>
      <Text variant="meta" tone="subtle" style={{ position: 'absolute', left: 0, top: 0 }}>
        {formatValue(max)}
      </Text>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginLeft: padL - 4 }}>
        <Text variant="meta" tone="subtle">
          {formatLabel(labels[0] ?? '')}
        </Text>
        <Text variant="meta" tone="subtle">
          {formatLabel(labels.at(-1) ?? '')}
        </Text>
      </View>
      {hover !== null ? (
        <View
          style={{
            position: 'absolute',
            top: 4,
            left: Math.min(Math.max(padL, x(hover) + 8), width - 150),
            backgroundColor: c.surfaceRaised,
            borderColor: c.border,
            borderWidth: 1,
            borderRadius: radius.sm,
            padding: space.sm,
            minWidth: 130,
          }}
        >
          <Text variant="label">{formatLabel(labels[hover] ?? '')}</Text>
          {series.map((s, i) => (
            <Text key={i} variant="meta" tone="muted">
              {s.label}: {formatValue(s.values[hover] ?? 0)}
            </Text>
          ))}
        </View>
      ) : null}
    </View>
  );
}

export function BarsM({
  labels,
  series,
  height = 170,
  stacked = false,
  formatLabel = (s) => s,
  formatValue = fmt,
}: {
  labels: string[];
  series: MSeries[];
  height?: number;
  stacked?: boolean;
  formatLabel?: (s: string) => string;
  formatValue?: (n: number) => string;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const viz = useViz();
  const [width, onLayout] = useWidth();
  const [hover, setHover] = useState<number | null>(null);
  const ih = height - 8;
  const tops = stacked
    ? labels.map((_, i) => series.reduce((t, s) => t + (s.values[i] ?? 0), 0))
    : series.flatMap((s) => s.values);
  const max = niceMax(Math.max(1, ...tops));
  const base = 4 + ih;
  const n = Math.max(1, labels.length);
  const slot = width / n;
  const across = stacked ? 1 : series.length;
  const bw = Math.max(2, Math.min(18, (slot * 0.7) / across));
  const colorOf = (s: MSeries, i: number) => s.color ?? viz[i % viz.length]!;
  const pick = (x: number) => setHover(Math.max(0, Math.min(n - 1, Math.floor(x / slot))));
  return (
    <View
      onLayout={onLayout}
      accessible
      accessibilityLabel={series
        .map((s) => `${s.label}: ${formatValue(s.values.reduce((t, v) => t + v, 0))}`)
        .join('. ')}
    >
      <View
        onStartShouldSetResponder={() => true}
        onResponderGrant={(e) => pick(e.nativeEvent.locationX)}
        onResponderMove={(e) => pick(e.nativeEvent.locationX)}
      >
        <Svg width={width} height={height} pointerEvents="none">
          <Line x1={0} x2={width} y1={base} y2={base} stroke={c.border} />
          {labels.map((_, i) => {
            let up = 0;
            return series.map((s, si) => {
              const h = ((s.values[i] ?? 0) / max) * ih;
              const y = base - up - h;
              if (stacked) up += h;
              return h > 0 ? (
                <Rect
                  key={`${i}-${si}`}
                  x={i * slot + (slot - bw * across) / 2 + (stacked ? 0 : si * bw)}
                  y={y}
                  width={Math.max(1.5, bw - 1)}
                  height={Math.max(1.5, h - (stacked ? 1 : 0))}
                  rx={2}
                  fill={colorOf(s, si)}
                  opacity={hover === null || hover === i ? 1 : 0.4}
                />
              ) : null;
            });
          })}
        </Svg>
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <Text variant="meta" tone="subtle">
          {formatLabel(labels[0] ?? '')}
        </Text>
        <Text variant="meta" tone="subtle">
          {formatLabel(labels.at(-1) ?? '')}
        </Text>
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.md, marginTop: space.sm }}>
        {hover !== null ? <Text variant="label">{formatLabel(labels[hover] ?? '')}</Text> : null}
        {series.map((s, i) => (
          <View key={s.label} style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
            <View
              style={{ width: 9, height: 9, borderRadius: 2, backgroundColor: colorOf(s, i) }}
            />
            <Text variant="meta" tone="muted">
              {s.label}{' '}
              {formatValue(
                hover === null ? s.values.reduce((t, v) => t + v, 0) : (s.values[hover] ?? 0),
              )}
            </Text>
          </View>
        ))}
      </View>
    </View>
  );
}

export function DonutM({
  items,
  centerLabel,
}: {
  items: { label: string; value: number }[];
  centerLabel: string;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const colors = useViz();
  const size = 130;
  const r = 50;
  const circ = 2 * Math.PI * r;
  const total = items.reduce((t, i) => t + Math.max(0, i.value), 0);
  let acc = 0;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.lg }}>
      <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
        <Svg width={size} height={size} style={{ position: 'absolute' }}>
          <Circle cx={65} cy={65} r={r} stroke={c.surfaceSunken} strokeWidth={16} fill="none" />
          {total
            ? items.map((it, i) => {
                const len = (Math.max(0, it.value) / total) * circ;
                const off = acc;
                acc += len;
                return (
                  <Circle
                    key={it.label}
                    cx={65}
                    cy={65}
                    r={r}
                    fill="none"
                    stroke={colors[i % colors.length]}
                    strokeWidth={16}
                    strokeDasharray={`${Math.max(0, len - 2)} ${circ}`}
                    strokeDashoffset={-off}
                    rotation={-90}
                    origin="65, 65"
                  />
                );
              })
            : null}
        </Svg>
        <Text variant="title">{fmt(total)}</Text>
        <Text variant="meta" tone="subtle">
          {centerLabel}
        </Text>
      </View>
      <View style={{ flex: 1, gap: space.xs }}>
        {items.map((it, i) => (
          <View
            key={it.label}
            style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}
          >
            <View
              style={{
                width: 10,
                height: 10,
                borderRadius: 3,
                backgroundColor: colors[i % colors.length],
              }}
            />
            <Text variant="meta" tone="muted" style={{ flex: 1 }}>
              {it.label}
            </Text>
            <Text variant="label">{fmt(it.value)}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

export function HBarsM({
  items,
  color,
}: {
  items: { key: string; label: string; value: number; note?: string }[];
  color?: string;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const max = Math.max(1, ...items.map((i) => i.value));
  return (
    <View style={{ gap: space.md }}>
      {items.map((it) => (
        <View key={it.key} accessible accessibilityLabel={`${it.label}: ${fmt(it.value)}`}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4 }}>
            <Text variant="label" numberOfLines={1} style={{ flex: 1 }}>
              {it.label}
            </Text>
            <Text variant="meta" tone="muted">
              {fmt(it.value)}
              {it.note ? ` ${it.note}` : ''}
            </Text>
          </View>
          <View style={{ height: 8, borderRadius: 4, backgroundColor: c.surfaceSunken }}>
            <View
              style={{
                height: 8,
                borderRadius: 4,
                width: `${(it.value / max) * 100}%`,
                backgroundColor: color ?? c.accent,
              }}
            />
          </View>
        </View>
      ))}
    </View>
  );
}

const DAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export function HeatmapM({ grid, noun = 'times' }: { grid: number[][]; noun?: string }) {
  const [hover, setHover] = useState<[number, number] | null>(null);
  const { theme } = useTheme();
  const c = theme.colors;
  const [width, onLayout] = useWidth();
  const max = Math.max(1, ...grid.flat());
  const cell = Math.floor((width - 16) / 24) - 1;
  return (
    <View onLayout={onLayout} style={{ gap: 2 }}>
      {grid.map((row, d) => (
        <View key={d} style={{ flexDirection: 'row', alignItems: 'center', gap: 1 }}>
          <Text variant="meta" tone="subtle" style={{ width: 14 }}>
            {DAYS[d]}
          </Text>
          {row.map((v, h) => (
            <View
              key={h}
              onTouchStart={() => setHover([d, h])}
              style={{
                width: cell,
                height: cell,
                borderRadius: 2,
                backgroundColor: v ? alpha(c.accent, 0.15 + (v / max) * 0.85) : c.surfaceSunken,
              }}
            />
          ))}
        </View>
      ))}
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginLeft: 14 }}>
        {['0:00', '6:00', '12:00', '18:00', '23:00'].map((l) => (
          <Text key={l} variant="meta" tone="subtle">
            {l}
          </Text>
        ))}
      </View>
      {hover ? (
        <Text variant="meta" tone="muted">
          {DAY_NAMES[hover[0]]} {hover[1]}:00, {fmt(grid[hover[0]]![hover[1]]!)} {noun}
        </Text>
      ) : null}
    </View>
  );
}

/** A progress ring with whatever belongs in the middle. */
export function RingM({
  percent,
  size = 64,
  stroke = 7,
  color,
  track,
  label,
  children,
}: {
  percent: number;
  size?: number;
  stroke?: number;
  color?: string;
  /** The part not filled yet. */
  track?: string;
  label: string;
  children?: ReactNode;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const r = (size - stroke) / 2;
  const circ = 2 * Math.PI * r;
  const p = Math.min(100, Math.max(0, percent));
  return (
    <View
      accessible
      accessibilityLabel={label}
      style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}
    >
      <Svg width={size} height={size} style={{ position: 'absolute' }}>
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={track ?? c.surfaceSunken}
          strokeWidth={stroke}
        />
        {p > 0 ? (
          <Circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            stroke={color ?? c.accent}
            strokeWidth={stroke}
            strokeLinecap="round"
            strokeDasharray={`${(p / 100) * circ} ${circ}`}
            rotation={-90}
            origin={`${size / 2}, ${size / 2}`}
          />
        ) : null}
      </Svg>
      {children}
    </View>
  );
}

/** A small trend line for a figure's card. */
export function SparkM({ values, color }: { values: number[]; color: string }) {
  const w = 60;
  const h = 22;
  const max = Math.max(...values);
  const min = Math.min(...values);
  const pts = values.map(
    (v, i) =>
      `${(i / Math.max(1, values.length - 1)) * w},${h - 2 - ((v - min) / (max - min || 1)) * (h - 4)}`,
  );
  return (
    <Svg width={w} height={h}>
      <Polyline points={pts.join(' ')} fill="none" stroke={color} strokeWidth={1.8} />
    </Svg>
  );
}

/** Activity per day over the last half year or more, a column per week. */
export function CalendarM({
  days,
  noun,
}: {
  days: { day: string; value: number }[];
  noun: string;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const [hover, setHover] = useState<string | null>(null);
  const by = new Map(days.map((d) => [d.day, d.value]));
  const max = Math.max(1, ...days.map((d) => d.value));
  const at = (d: string, n: number) =>
    new Date(Date.parse(`${d}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
  const today = new Date().toLocaleDateString('en-CA');
  const from = [days[0]?.day ?? today, at(today, -181)].sort()[0]!;
  const weeks: string[][] = [];
  for (let w = at(from, -new Date(`${from}T00:00:00Z`).getUTCDay()); w <= today; w = at(w, 7))
    weeks.push([0, 1, 2, 3, 4, 5, 6].map((i) => at(w, i)).filter((d) => d <= today));
  const active = days.filter((d) => d.value > 0).length;
  // The newest week first in the row, shown right to left, so it is in view without scrolling.
  return (
    <View accessible accessibilityLabel={`Active on ${active} days`} style={{ gap: space.sm }}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={{ transform: [{ scaleX: -1 }] }}
      >
        <View style={{ flexDirection: 'row', gap: 3, transform: [{ scaleX: -1 }] }}>
          {weeks.map((w) => (
            <View key={w[0]} style={{ gap: 3 }}>
              {w.map((d) => {
                const v = by.get(d) ?? 0;
                return (
                  <View
                    key={d}
                    onTouchStart={() => setHover(d)}
                    style={{
                      width: 13,
                      height: 13,
                      borderRadius: 3,
                      backgroundColor: v
                        ? alpha(c.accent, 0.22 + Math.sqrt(v / max) * 0.78)
                        : c.surfaceSunken,
                    }}
                  />
                );
              })}
            </View>
          ))}
        </View>
      </ScrollView>
      <Text variant="meta" tone="muted">
        {hover
          ? `${new Date(`${hover}T12:00:00Z`).toLocaleDateString([], { day: 'numeric', month: 'short', timeZone: 'UTC' })}: ${fmt(by.get(hover) ?? 0)} ${noun}`
          : `Active on ${active} ${active === 1 ? 'day' : 'days'}`}
      </Text>
    </View>
  );
}
