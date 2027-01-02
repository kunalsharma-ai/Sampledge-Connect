import { Ionicons } from '@expo/vector-icons';
import {
  addDays,
  defaultGranularity,
  hubChange,
  hubMetric,
  hubSections,
  hubValueText,
  HUB_UPDATE_LABEL,
  rollupSeries,
  type HubBreakdown,
  type HubMetricId,
  type HubMetricValue,
  type HubSectionId,
  type HubSide,
  type HubUpdate,
  type InsightGranularity,
  type InsightPeriod,
  type ResolvedPeriod,
} from '@sampledge/contracts';
import { LinearGradient } from 'expo-linear-gradient';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { alpha, radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { insightsQuery } from '../../lib/insights';
import { useWorkspace } from '../../state/AppProvider';
import { useNet } from '../../state/useNetwork';
import { Button } from '../Button';
import { Glass } from '../Glass';
import { BarsM, DonutM, HBarsM, LineChartM, useViz } from '../InsightCharts';
import { Text } from '../Text';
import {
  Draw,
  HUB_ICONS,
  Look,
  Rise,
  ScrolledContext,
  Vivid,
  Wave,
  useCountUp,
  useVivid,
  type IconName,
} from './look';

/** Building blocks every Analytics & Insights section uses on the phone (docs/insights.md). */

export type { IconName };
export interface Selection {
  period: InsightPeriod;
  from?: string;
  to?: string;
}

export interface HubNav {
  /** Work or Connect: every figure on screen is this side's. */
  side: HubSide;
  range: ResolvedPeriod;
  compare: boolean;
  go: (s: HubSectionId) => void;
  openMetric: (id: HubMetricId, v: HubMetricValue) => void;
}
export const HubContext = createContext<HubNav | null>(null);
export const useHub = () => useContext(HubContext)!;

const YMD = /^\d{4}-\d{2}-\d{2}$/;
export const isDay = (d: string | undefined): d is string =>
  !!d && YMD.test(d) && !Number.isNaN(Date.parse(d));
export const ready = (sel: Selection) =>
  sel.period !== 'custom' || (isDay(sel.from) && isDay(sel.to) && sel.from <= sel.to);

/** A path of the hub: cached for offline, read again when new activity arrives. */
export function useHubNet<T>(path: string | null) {
  const { engine } = useWorkspace();
  const net = useNet<T>(path ? `/v1/network/insights/hub/${path}` : null);
  const { reload } = net;
  useEffect(
    () =>
      engine.events.on('network', (e) => {
        if (e.scope === 'insights') void reload();
      }),
    [engine, reload],
  );
  return net;
}
export const hubPath = (path: string, sel: Selection, extra = '') =>
  ready(sel) ? `${path}?${insightsQuery(sel)}${extra}` : null;

export function dateLabel(d: string, g: InsightGranularity = 'day') {
  const dt = new Date(`${d.slice(0, 10)}T12:00:00Z`);
  if (g === 'month')
    return dt.toLocaleDateString([], { month: 'short', year: '2-digit', timeZone: 'UTC' });
  if (g === 'quarter') return `Q${Math.floor(dt.getUTCMonth() / 3) + 1} ${dt.getUTCFullYear()}`;
  return dt.toLocaleDateString([], { month: 'short', day: 'numeric', timeZone: 'UTC' });
}
export const longDate = (d: string) =>
  new Date(`${d.slice(0, 10)}T12:00:00Z`).toLocaleDateString([], {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });

export function Pill({
  label,
  icon,
  on,
  solid,
  onPress,
}: {
  label: string;
  icon?: IconName;
  on: boolean;
  solid?: boolean;
  onPress: () => void;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const fg = on ? (solid ? c.onAccent : c.accent) : c.textMuted;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: on }}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 5,
        minHeight: 36,
        paddingHorizontal: space.md,
        borderRadius: radius.pill,
        borderWidth: 1,
        borderColor: on ? c.accent : c.border,
        backgroundColor: on ? (solid ? c.accent : alpha(c.accent, 0.14)) : 'transparent',
      }}
    >
      {icon ? <Ionicons name={icon} size={14} color={fg} /> : null}
      <Text variant="label" style={{ color: fg }}>
        {label}
      </Text>
    </Pressable>
  );
}

export function Field({
  label,
  value,
  onChange,
  placeholder,
  numeric,
  maxLength,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  numeric?: boolean;
  maxLength?: number;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  return (
    <View style={{ flex: 1, gap: 4 }}>
      <Text variant="meta" tone="muted">
        {label}
      </Text>
      <TextInput
        accessibilityLabel={label}
        placeholder={placeholder}
        placeholderTextColor={c.textSubtle}
        value={value}
        onChangeText={onChange}
        autoCapitalize={numeric ? 'none' : 'sentences'}
        keyboardType={numeric ? 'numbers-and-punctuation' : 'default'}
        maxLength={maxLength}
        style={{
          minHeight: 44,
          borderWidth: 1,
          borderColor: c.border,
          borderRadius: radius.md,
          paddingHorizontal: space.md,
          color: c.text,
          backgroundColor: c.surfaceRaised,
        }}
      />
    </View>
  );
}

/** A line of the section's colour along the top of a card. */
export function TopLine() {
  const { accent } = useTheme().theme.colors;
  return (
    <LinearGradient
      pointerEvents="none"
      colors={[accent, alpha(accent, 0.1)]}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 0 }}
      style={{ position: 'absolute', left: 0, right: 0, top: 0, height: 3 }}
    />
  );
}

export function Card({
  title,
  sub,
  icon,
  onPress,
  testID,
  children,
}: {
  title: string;
  sub?: string;
  icon?: IconName;
  onPress?: () => void;
  testID?: string;
  children?: ReactNode;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  return (
    <Rise>
      <Glass style={{ padding: space.lg, gap: space.md, overflow: 'hidden' }}>
        <TopLine />
        <Pressable
          testID={testID}
          disabled={!onPress}
          onPress={onPress}
          accessibilityRole={onPress ? 'button' : 'header'}
          style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}
        >
          {icon ? (
            <View
              style={{
                width: 36,
                height: 36,
                borderRadius: 11,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: c.accent,
              }}
            >
              <Ionicons name={icon} size={19} color={c.onAccent} />
            </View>
          ) : null}
          <View style={{ flex: 1 }}>
            <Text variant="heading">{title}</Text>
            {sub ? (
              <Text variant="meta" tone="subtle">
                {sub}
              </Text>
            ) : null}
          </View>
          {onPress ? <Ionicons name="chevron-forward" size={18} color={c.accent} /> : null}
        </Pressable>
        {children}
      </Glass>
    </Rise>
  );
}

export function EmptyNote({ icon, title, text }: { icon: IconName; title: string; text: string }) {
  const { theme } = useTheme();
  const c = theme.colors;
  return (
    <View style={{ alignItems: 'center', gap: 6, paddingVertical: space.lg }}>
      <View
        style={{
          width: 44,
          height: 44,
          borderRadius: 22,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: alpha(c.accent, 0.14),
        }}
      >
        <Ionicons name={icon} size={22} color={c.accent} />
      </View>
      <Text variant="bodyStrong" style={{ textAlign: 'center' }}>
        {title}
      </Text>
      <Text variant="meta" tone="muted" style={{ textAlign: 'center' }}>
        {text}
      </Text>
    </View>
  );
}

type Moved = Pick<HubUpdate, 'good' | 'kind' | 'change'>;
/** The change since the period before. Null without something to compare with. */
function moved(id: HubMetricId, v: HubMetricValue): Moved | null {
  const ch = hubChange(id, v);
  return (
    ch && {
      good: ch.good,
      change: ch.text,
      kind:
        ch.text === 'New' ? 'new' : ch.direction > 0 ? 'up' : ch.direction < 0 ? 'down' : 'same',
    }
  );
}

/** A change in colour, arrow and words. `on` a strong gradient it sits on white. */
export function ChangePill({ u, on, labelled }: { u: Moved; on?: 'vivid'; labelled?: boolean }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const color = on
    ? u.good === null
      ? '#044C30'
      : u.good
        ? '#166534'
        : '#B91C1C'
    : u.good === null
      ? c.textMuted
      : u.good
        ? c.success
        : c.danger;
  const word = HUB_UPDATE_LABEL[u.kind];
  return (
    <View
      accessible
      accessibilityLabel={`${word}: ${u.change} since the previous period`}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 3,
        backgroundColor: on ? '#FFFFFF' : alpha(color, 0.15),
        borderRadius: radius.pill,
        paddingHorizontal: 8,
        paddingVertical: 2,
      }}
    >
      <Ionicons
        name={
          u.kind === 'up'
            ? 'arrow-up'
            : u.kind === 'down'
              ? 'arrow-down'
              : u.kind === 'new'
                ? 'sparkles'
                : 'remove'
        }
        size={11}
        color={color}
      />
      <Text variant="meta" style={{ color, fontWeight: '600' }}>
        {labelled && u.kind !== 'new' && u.kind !== 'same' ? `${word} ${u.change}` : u.change}
      </Text>
    </View>
  );
}

export function Change({ id, v }: { id: HubMetricId; v: HubMetricValue }) {
  const u = moved(id, v);
  return u ? <ChangePill u={u} /> : null;
}

/** The figures a section leads with: two to a row, on their section's own gradient. */
export function LeadCards({
  ids,
  values,
}: {
  ids: readonly HubMetricId[];
  values: Partial<Record<HubMetricId, HubMetricValue>>;
}) {
  const list = ids.filter((id) => values[id]);
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.md }}>
      {list.map((id, i) => (
        <Rise key={id} index={i} style={{ flexBasis: '46%', flexGrow: 1 }}>
          <LeadCard
            id={id}
            v={values[id]!}
            other={i % 2 === 1 && hubMetric(id).section === hubMetric(list[i - 1]!).section}
          />
        </Rise>
      ))}
    </View>
  );
}

function LeadCard({ id, v, other }: { id: HubMetricId; v: HubMetricValue; other: boolean }) {
  const hub = useHub();
  const info = hubMetric(id);
  const { fg } = useVivid(info.section);
  const [width, setWidth] = useState(0);
  const shown = useCountUp(v.value ?? 0);
  const u = hub.compare ? moved(id, v) : null;
  const curve = v.series && v.series.filter((x) => x).length > 2 ? v.series : null;
  return (
    <Pressable
      testID={`metric-${id}`}
      accessibilityRole="button"
      accessibilityLabel={`${info.label}: ${hubValueText(v.value, info.unit)}${u ? `, ${u.change} since the previous period` : ''}`}
      onPress={() => hub.openMetric(id, v)}
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      style={({ pressed }) => ({
        flexGrow: 1,
        transform: [{ scale: pressed ? 0.97 : 1 }],
      })}
    >
      <Vivid
        section={info.section}
        other={other}
        style={{ flexGrow: 1, minHeight: 138, padding: space.md, gap: 2, borderRadius: radius.xl }}
      >
        <Ionicons
          name={HUB_ICONS[info.section]}
          size={92}
          color="rgba(255,255,255,0.13)"
          style={{ position: 'absolute', right: -18, top: -16 }}
        />
        {curve && width ? <Wave values={curve} width={width} height={46} strong /> : null}
        <Text variant="label" numberOfLines={2} style={{ color: fg }}>
          {info.label}
        </Text>
        <Text
          variant="display"
          numberOfLines={1}
          adjustsFontSizeToFit
          style={{ color: fg, fontSize: 30, lineHeight: 38 }}
        >
          {v.value === null ? '–' : hubValueText(shown, info.unit)}
        </Text>
        {u ? (
          <View style={{ alignItems: 'flex-start' }}>
            <ChangePill u={u} on="vivid" />
          </View>
        ) : null}
      </Vivid>
    </Pressable>
  );
}

/** The other figures, as rows: label, value and change. */
export function FigureRows({
  ids,
  values,
}: {
  ids: readonly HubMetricId[];
  values: Partial<Record<HubMetricId, HubMetricValue>>;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const hub = useHub();
  const list = ids.filter((id) => values[id]);
  return (
    <View>
      {list.map((id, i) => {
        const v = values[id]!;
        const info = hubMetric(id);
        return (
          <Pressable
            key={id}
            testID={`metric-${id}`}
            accessibilityRole="button"
            onPress={() => hub.openMetric(id, v)}
            style={{
              minHeight: 44,
              flexDirection: 'row',
              alignItems: 'center',
              gap: space.sm,
              borderTopWidth: i ? StyleSheet.hairlineWidth : 0,
              borderColor: c.border,
            }}
          >
            <Text variant="label" tone="muted" style={{ flex: 1 }} numberOfLines={1}>
              {info.label}
            </Text>
            {hub.compare ? <Change id={id} v={v} /> : null}
            <Text variant="bodyStrong">{hubValueText(v.value, info.unit)}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function MetricLine({ id, v, height }: { id: HubMetricId; v: HubMetricValue; height?: number }) {
  const hub = useHub();
  const info = hubMetric(id);
  const g = defaultGranularity(hub.range.days);
  const cur = rollupSeries(hub.range.from, v.series!, g, info.level);
  const prev =
    hub.compare && v.previousSeries?.length
      ? rollupSeries(hub.range.compareFrom, v.previousSeries, g, info.level).slice(0, cur.length)
      : [];
  return (
    <Draw>
      <LineChartM
        smooth
        height={height}
        labels={cur.map((p) => p.date)}
        formatLabel={(l) => dateLabel(l, g)}
        formatValue={(n) => hubValueText(n, info.unit)}
        series={[
          { label: info.label, values: cur.map((p) => p.value), area: true },
          ...(prev.length
            ? [{ label: 'Before', values: prev.map((p) => p.value), dashed: true }]
            : []),
        ]}
      />
    </Draw>
  );
}

/** Switch between a section's main figures on one chart. */
export function TrendCard({
  metrics,
  values,
}: {
  metrics: readonly HubMetricId[];
  values: Partial<Record<HubMetricId, HubMetricValue>>;
}) {
  const hub = useHub();
  const [picked, setPicked] = useState<HubMetricId | null>(null);
  const list = metrics.filter((m) => values[m]?.series);
  const id = picked && list.includes(picked) ? picked : list[0];
  if (!id || hub.range.days < 2) return null;
  const v = values[id]!;
  const empty = !v.series!.some((x) => x) && !(hub.compare && v.previousSeries?.some((x) => x));
  return (
    // The chart takes the colours of the figure on it.
    <Look section={hubMetric(id).section}>
      <Card
        title="Over time"
        icon="trending-up"
        sub={hub.compare ? 'The dashed line is the period before' : undefined}
      >
        {list.length > 1 ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ gap: space.xs }}
          >
            {list.map((m) => (
              <Pill
                key={m}
                label={hubMetric(m).label}
                solid
                on={m === id}
                onPress={() => setPicked(m)}
              />
            ))}
          </ScrollView>
        ) : null}
        {empty ? (
          <Text variant="meta" tone="muted">
            Nothing recorded in this period yet. {hubMetric(id).how}
          </Text>
        ) : (
          <MetricLine key={id} id={id} v={v} />
        )}
      </Card>
    </Look>
  );
}

export function BarsCard({
  title,
  metrics,
  values,
  stacked,
}: {
  title: string;
  metrics: readonly HubMetricId[];
  values: Partial<Record<HubMetricId, HubMetricValue>>;
  stacked: boolean;
}) {
  const hub = useHub();
  const viz = useViz();
  const g = defaultGranularity(hub.range.days);
  const list = metrics
    .map((m, i) => ({ m, color: viz[i % viz.length] }))
    .filter(({ m }) => values[m]?.series?.some((x) => x));
  if (!list.length || hub.range.days < 2) return null;
  const series = list.map(({ m, color }) => ({
    label: hubMetric(m).label,
    color,
    points: rollupSeries(hub.range.from, values[m]!.series!, g, hubMetric(m).level),
  }));
  return (
    <Card title={title} icon="stats-chart" sub="Touch a bar for its numbers">
      <Draw>
        <BarsM
          stacked={stacked}
          labels={series[0]!.points.map((p) => p.date)}
          formatLabel={(l) => dateLabel(l, g)}
          series={series.map((s) => ({
            label: s.label,
            color: s.color,
            values: s.points.map((p) => p.value),
          }))}
        />
      </Draw>
    </Card>
  );
}

export function BreakdownCard({ b, donut }: { b: HubBreakdown | undefined; donut: boolean }) {
  const items = b?.items.filter((i) => i.count > 0) ?? [];
  if (!b || !items.length) return null;
  const total = items.reduce((n, i) => n + i.count, 0);
  // A donut stays readable with up to six parts: the rest become one.
  const slices =
    items.length > 6
      ? [
          ...items.slice(0, 5),
          { key: 'rest', label: 'Other', count: items.slice(5).reduce((n, i) => n + i.count, 0) },
        ]
      : items;
  return (
    <Card title={b.title} sub={b.note} icon={donut ? 'pie-chart' : 'podium'}>
      {donut ? (
        <DonutM
          items={slices.map((i) => ({ label: i.label, value: i.count }))}
          centerLabel="in total"
        />
      ) : (
        <Draw>
          <HBarsM
            items={items.slice(0, 8).map((i) => ({
              key: i.key,
              label: i.label,
              value: i.count,
              note: b.title.startsWith('Average')
                ? undefined
                : `(${Math.round((i.count / total) * 100)}%)`,
            }))}
          />
        </Draw>
      )}
    </Card>
  );
}

export function Sheet({
  title,
  visible = true,
  onClose,
  children,
}: {
  title: string;
  visible?: boolean;
  onClose: () => void;
  children: ReactNode;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.45)' }}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onClose}
          accessibilityLabel="Close this"
        />
        <View
          style={{
            maxHeight: '88%',
            width: '100%',
            maxWidth: 640,
            alignSelf: 'center',
            backgroundColor: c.surface,
            borderTopLeftRadius: radius.xl,
            borderTopRightRadius: radius.xl,
            padding: space.xl,
            gap: space.md,
          }}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <Text variant="title" style={{ flex: 1 }}>
              {title}
            </Text>
            <Pressable onPress={onClose} accessibilityLabel="Close" hitSlop={10}>
              <Ionicons name="close" size={24} color={c.textMuted} />
            </Pressable>
          </View>
          <ScrollView
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ gap: space.md, paddingBottom: space.xl }}
          >
            <ScrolledContext.Provider value={null}>{children}</ScrolledContext.Provider>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

/** Everything about one figure: chart, best day, comparison and how it is counted. */
export function MetricSheet({
  open,
  onClose,
}: {
  open: { id: HubMetricId; v: HubMetricValue } | null;
  onClose: () => void;
}) {
  const hub = useHub();
  const { theme } = useTheme();
  const c = theme.colors;
  if (!open) return null;
  const { id, v } = open;
  const info = hubMetric(id);
  const place = hubSections(hub.side).find((x) => x.id === info.section);
  const best =
    v.series && !info.level
      ? v.series.reduce((top, x, i) => (x > v.series![top]! ? i : top), 0)
      : null;
  const facts: [string, string][] = [
    ['Previous period', hubValueText(v.previous, info.unit)],
    ...(best !== null && hub.range.days > 1
      ? ([
          ['Average a day', hubValueText((v.value ?? 0) / hub.range.days, info.unit)],
          [
            'Best day',
            v.series![best]
              ? `${dateLabel(addDays(hub.range.from, best))}: ${hubValueText(v.series![best]!, info.unit)}`
              : '–',
          ],
        ] as [string, string][])
      : []),
  ];
  return (
    <Sheet title={info.label} onClose={onClose}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
        <Text variant="title" style={{ fontSize: 34, lineHeight: 40 }}>
          {hubValueText(v.value, info.unit)}
        </Text>
        <Change id={id} v={v} />
      </View>
      {v.series && hub.range.days > 1 ? <MetricLine id={id} v={v} height={210} /> : null}
      {facts.map(([l, x]) => (
        <View key={l} style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <Text variant="label" tone="muted">
            {l}
          </Text>
          <Text variant="label">{x}</Text>
        </View>
      ))}
      <View
        style={{
          borderWidth: 1,
          borderColor: c.border,
          borderRadius: radius.md,
          padding: space.md,
          gap: 2,
        }}
      >
        <Text variant="label">How this is counted</Text>
        <Text variant="meta" tone="muted">
          {info.how}
        </Text>
      </View>
      {place ? (
        <Button
          title={`Open ${place.label}`}
          kind="quiet"
          icon="arrow-forward"
          onPress={() => {
            onClose();
            hub.go(info.section);
          }}
        />
      ) : null}
    </Sheet>
  );
}
