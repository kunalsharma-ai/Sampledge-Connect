import { Ionicons } from '@expo/vector-icons';
import {
  INSIGHT_RANGES,
  SHARE_CHANNEL_LABELS,
  type CardInsightTotals,
  type InsightRange,
} from '@sampledge/contracts';
import { useState } from 'react';
import { Alert, Pressable, StyleSheet, View } from 'react-native';
import { useWorkspace } from '../../state/AppProvider';
import { alpha, radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { Chips } from '../Chips';
import { Glass } from '../Glass';
import { Text } from '../Text';
import { useInsights } from './useScan';
import { LogoLoader } from '../AnimatedLogo';

const RANGE_LABEL: Record<InsightRange, string> = {
  '7d': '7 days',
  '30d': '30 days',
  '90d': '90 days',
  '12m': '12 months',
};
const KPIS: {
  key: keyof CardInsightTotals;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  color: string;
}[] = [
  { key: 'scans', label: 'QR scans', icon: 'scan-outline', color: '#5B8CFF' },
  { key: 'linkVisits', label: 'Link visits', icon: 'link-outline', color: '#8B5CF6' },
  {
    key: 'uniqueVisitors',
    label: 'Unique visitors',
    icon: 'finger-print-outline',
    color: '#10B981',
  },
  { key: 'visits', label: 'Profile views', icon: 'eye-outline', color: '#3B82F6' },
  { key: 'shares', label: 'Shares', icon: 'share-social-outline', color: '#EC4899' },
  { key: 'contactsSaved', label: 'Contacts saved', icon: 'person-add-outline', color: '#F59E0B' },
];
const flag = (r: string) =>
  /^[A-Z]{2}$/.test(r)
    ? String.fromCodePoint(...[...r].map((ch) => 0x1f1e6 + ch.charCodeAt(0) - 65))
    : '🌐';
const regionName = (r: string) => {
  try {
    return new Intl.DisplayNames(['en'], { type: 'region' }).of(r) ?? r;
  } catch {
    return r;
  }
};

export function InsightsPanel() {
  const { theme } = useTheme();
  const c = theme.colors;
  const { engine } = useWorkspace();
  const [range, setRange] = useState<InsightRange>('30d');
  const { data, loading } = useInsights(range);

  const clear = () =>
    Alert.alert(
      'Clear insights?',
      'Removes all scan and visit history for your code. Can’t be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Clear',
          style: 'destructive',
          onPress: () =>
            void engine
              .clearScanInsights()
              .catch((e: unknown) =>
                Alert.alert('Could not clear', e instanceof Error ? e.message : String(e)),
              ),
        },
      ],
    );

  if (!data)
    return loading ? (
      <LogoLoader color={c.accent} style={{ marginTop: space.xl }} />
    ) : (
      <Text tone="muted">Insights need a connection the first time.</Text>
    );

  const max = Math.max(1, ...data.series.map((d) => d.scans + d.link));
  return (
    <View style={{ gap: space.lg }}>
      <Chips
        label="Period"
        options={INSIGHT_RANGES.map((k) => ({ key: k, label: RANGE_LABEL[k] }))}
        selected={[range]}
        onToggle={setRange}
      />
      {!data.tracking.insights ? (
        <Text variant="meta" tone="muted">
          Counting is off in Privacy. Turn it on to see new visits.
        </Text>
      ) : null}
      <View style={styles.kpis}>
        {KPIS.map((k) => {
          const now = data.totals[k.key];
          const before = data.previous[k.key];
          const delta = before ? Math.round(((now - before) / before) * 100) : null;
          return (
            <Glass key={k.key} style={styles.kpi}>
              <Ionicons name={k.icon} size={18} color={k.color} />
              <Text variant="meta" tone="muted">
                {k.label}
              </Text>
              <Text variant="title">{now}</Text>
              <Text
                variant="meta"
                style={{ color: delta === null ? c.success : delta >= 0 ? c.success : c.danger }}
              >
                {delta === null ? (now ? 'New' : '—') : `${delta >= 0 ? '+' : ''}${delta}%`}
              </Text>
            </Glass>
          );
        })}
      </View>

      <Glass style={{ padding: space.lg, gap: space.md }}>
        <Text variant="heading">{range === '12m' ? 'Monthly engagement' : 'Daily engagement'}</Text>
        <View style={{ flexDirection: 'row', gap: space.md }}>
          <Legend color="#5B8CFF" label="Scans" />
          <Legend color="#8B5CF6" label="Link visits" />
        </View>
        <View
          style={styles.chart}
          accessible
          accessibilityLabel={`${data.totals.scans} scans and ${data.totals.linkVisits} link visits`}
        >
          {data.series.map((d) => {
            const total = d.scans + d.link;
            return (
              <View key={d.date} style={{ flex: 1, height: '100%', justifyContent: 'flex-end' }}>
                <View
                  style={{
                    height: `${Math.max(total ? 4 : 1.5, (total / max) * 100)}%`,
                    borderTopLeftRadius: 3,
                    borderTopRightRadius: 3,
                    overflow: 'hidden',
                    backgroundColor: total ? undefined : alpha(c.text, 0.1),
                  }}
                >
                  <View style={{ flex: d.link, backgroundColor: '#8B5CF6' }} />
                  <View style={{ flex: d.scans, backgroundColor: '#5B8CFF' }} />
                </View>
              </View>
            );
          })}
        </View>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <Text variant="meta" tone="subtle">
            {data.series[0]?.date}
          </Text>
          <Text variant="meta" tone="subtle">
            {data.series.at(-1)?.date}
          </Text>
        </View>
      </Glass>

      <Bars
        title="Shared on"
        rows={data.shares.map((s) => ({
          key: s.channel,
          label: SHARE_CHANNEL_LABELS[s.channel],
          count: s.count,
        }))}
        empty="No shares yet."
      />
      <Bars
        title="Devices"
        rows={data.devices.map((d) => ({
          key: d.device,
          label: d.device[0]!.toUpperCase() + d.device.slice(1),
          count: d.count,
        }))}
        empty={data.tracking.details ? 'No visits yet.' : 'Device details are off in Privacy.'}
      />
      <Bars
        title="Countries and regions"
        rows={data.regions.map((r) => ({
          key: r.region,
          label: `${flag(r.region)}  ${regionName(r.region)}`,
          count: r.count,
        }))}
        empty={data.tracking.details ? 'No visits yet.' : 'Country details are off in Privacy.'}
      />

      <Glass style={{ padding: space.lg, gap: space.sm }}>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <Text variant="heading" style={{ flex: 1 }}>
            Scan history
          </Text>
          <Pressable onPress={clear} accessibilityRole="button">
            <Text variant="label" tone="danger">
              Clear insights
            </Text>
          </Pressable>
        </View>
        {data.recent.length ? (
          data.recent.slice(0, 25).map((r, i) => (
            <View key={`${r.at}${i}`} style={styles.recent}>
              <Ionicons
                name={
                  r.kind === 'share'
                    ? 'share-social-outline'
                    : r.kind === 'contact'
                      ? 'person-add-outline'
                      : r.source === 'qr'
                        ? 'scan-outline'
                        : 'link-outline'
                }
                size={16}
                color={c.accent}
              />
              <Text variant="label" style={{ flex: 1 }} numberOfLines={1}>
                {r.kind === 'share'
                  ? `Shared on ${r.channel ? SHARE_CHANNEL_LABELS[r.channel] : 'a channel'}`
                  : r.kind === 'contact'
                    ? 'Saved your contact'
                    : r.source === 'qr'
                      ? 'Scanned your code'
                      : r.source === 'app'
                        ? 'Opened in the app'
                        : 'Opened your link'}
                {[r.device, r.region ? regionName(r.region) : null].filter(Boolean).length
                  ? ` · ${[r.device, r.region ? regionName(r.region) : null].filter(Boolean).join(' · ')}`
                  : ''}
              </Text>
              <Text variant="meta" tone="subtle">
                {new Date(r.at).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}
              </Text>
            </View>
          ))
        ) : (
          <Text variant="meta" tone="subtle">
            Nothing yet. Share your code to get started.
          </Text>
        )}
      </Glass>
    </View>
  );
}

function Legend({ color, label }: { color: string; label: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
      <View style={{ width: 10, height: 10, borderRadius: 3, backgroundColor: color }} />
      <Text variant="meta" tone="muted">
        {label}
      </Text>
    </View>
  );
}

function Bars({
  title,
  rows,
  empty,
}: {
  title: string;
  rows: { key: string; label: string; count: number }[];
  empty: string;
}) {
  const { theme } = useTheme();
  const max = Math.max(1, ...rows.map((r) => r.count));
  return (
    <Glass style={{ padding: space.lg, gap: space.sm }}>
      <Text variant="heading">{title}</Text>
      {rows.length ? (
        rows.map((r) => (
          <View key={r.key} style={{ gap: 4 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <Text variant="label">{r.label}</Text>
              <Text variant="meta" tone="muted">
                {r.count}
              </Text>
            </View>
            <View style={[styles.track, { backgroundColor: alpha(theme.colors.text, 0.08) }]}>
              <View
                style={[
                  styles.fill,
                  { width: `${(r.count / max) * 100}%`, backgroundColor: '#6E7CFF' },
                ]}
              />
            </View>
          </View>
        ))
      ) : (
        <Text variant="meta" tone="subtle">
          {empty}
        </Text>
      )}
    </Glass>
  );
}

const styles = StyleSheet.create({
  kpis: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  kpi: { width: '48.5%', padding: space.md, gap: 2 },
  chart: { flexDirection: 'row', height: 140, alignItems: 'flex-end', gap: 2 },
  recent: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: 4 },
  track: { height: 6, borderRadius: radius.pill, overflow: 'hidden' },
  fill: { height: 6, borderRadius: radius.pill },
});
