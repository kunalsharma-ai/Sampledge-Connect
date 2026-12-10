import { useState } from 'react';
import { View, type LayoutChangeEvent } from 'react-native';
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
  formatLabel = (s) => s,
}: {
  labels: string[];
  series: MSeries[];
  height?: number;
  formatLabel?: (s: string) => string;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const [width, onLayout] = useWidth();
  const [hover, setHover] = useState<number | null>(null);
  const padL = 32;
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
            <LinearGradient key={i} id={`g${i}`} x1="0" y1="0" x2="0" y2="1">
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
          const pts = s.values.map((v, j) => `${x(j)},${y(v)}`);
          return (
            <G key={i}>
              {s.area ? (
                <Path
                  d={`M${x(0)},${y(0)} L${pts.join(' L')} L${x(s.values.length - 1)},${y(0)} Z`}
                  fill={`url(#g${i})`}
                />
              ) : null}
              <Polyline
                points={pts.join(' ')}
                fill="none"
                stroke={s.dashed ? c.textSubtle : colorOf(s, i)}
                strokeWidth={s.dashed ? 1.5 : 2.25}
                strokeDasharray={s.dashed ? '5 5' : undefined}
                strokeLinejoin="round"
              />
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
        {fmt(max)}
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
              {s.label}: {fmt(s.values[hover] ?? 0)}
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
  formatLabel = (s) => s,
}: {
  labels: string[];
  series: MSeries[];
  height?: number;
  formatLabel?: (s: string) => string;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const [width, onLayout] = useWidth();
  const [hover, setHover] = useState<number | null>(null);
  const ih = height - 8;
  const all = series.flatMap((s) => s.values);
  const pos = niceMax(Math.max(1, ...all));
  const neg = Math.min(0, ...all) < 0 ? niceMax(-Math.min(...all)) : 0;
  const total = pos + neg;
  const zero = 4 + (pos / total) * ih;
  const n = Math.max(1, labels.length);
  const slot = width / n;
  const bw = Math.max(2, Math.min(18, (slot * 0.7) / series.length));
  return (
    <View onLayout={onLayout}>
      <Svg width={width} height={height}>
        <Line x1={0} x2={width} y1={zero} y2={zero} stroke={c.border} />
        {labels.map((_, i) =>
          series.map((s, si) => {
            const v = s.values[i] ?? 0;
            const h = (Math.abs(v) / total) * ih;
            return (
              <Rect
                key={`${i}-${si}`}
                x={i * slot + (slot - bw * series.length) / 2 + si * bw}
                y={v >= 0 ? zero - h : zero}
                width={bw - 1}
                height={Math.max(v ? 1.5 : 0, h)}
                rx={2}
                fill={s.color ?? (si ? c.accent : c.accentSecondary)}
                opacity={hover === null || hover === i ? 1 : 0.45}
                onPress={() => setHover(hover === i ? null : i)}
              />
            );
          }),
        )}
      </Svg>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <Text variant="meta" tone="subtle">
          {formatLabel(labels[0] ?? '')}
        </Text>
        <Text variant="meta" tone="subtle">
          {hover !== null
            ? `${formatLabel(labels[hover] ?? '')}: ${series.map((s) => `${s.label} ${fmt(Math.abs(s.values[hover] ?? 0))}`).join(' · ')}`
            : ''}
        </Text>
        <Text variant="meta" tone="subtle">
          {formatLabel(labels.at(-1) ?? '')}
        </Text>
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
  const colors = [c.accent, c.accentSecondary, c.success, c.warning, c.danger, c.textMuted];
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

export function HeatmapM({ grid }: { grid: number[][] }) {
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
    </View>
  );
}
