import { Ionicons } from '@expo/vector-icons';
import {
  HUB_GROUPS,
  INSIGHT_DEFINITIONS,
  INSIGHT_PERIODS,
  INSIGHT_PERIOD_LABEL,
  hubMetric,
  hubSections,
  sideMetrics,
  type HubAccess,
  type HubDataSectionId,
  type HubMetricId,
  type HubMetricValue,
  type HubSectionData,
  type HubSectionId,
  type HubSide,
  type InsightPeriod,
  type NetworkLinkStatus,
} from '@sampledge/contracts';
import Constants from 'expo-constants';
import { Stack } from 'expo-router';
import { useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  type ScrollViewInstance,
  View,
} from 'react-native';
import { Button } from '../components/Button';
import { netErrorText } from '../components/NetworkBits';
import { Screen } from '../components/Screen';
import { Text } from '../components/Text';
import { GoalsSection } from '../components/insights/goals';
import {
  Card,
  Field,
  HubContext,
  MetricSheet,
  Pill,
  Sheet,
  hubPath,
  longDate,
  ready,
  useHubNet,
  type IconName,
  type Selection,
} from '../components/insights/parts';
import { ReportsSection } from '../components/insights/reports';
import { SectionBody } from '../components/insights/sections';
import { devicePlatform, useApp, useWorkspace } from '../state/AppProvider';
import { useInNetwork, useNet } from '../state/useNetwork';
import { alpha, radius, space } from '../theme/themes';
import { useTheme } from '../theme/ThemeProvider';
import { withSection } from '../ui/section';

const ICONS: Record<HubSectionId, IconName> = {
  overview: 'grid-outline',
  insights: 'bulb-outline',
  social: 'newspaper-outline',
  audience: 'people-outline',
  content: 'bar-chart-outline',
  engagement: 'heart-outline',
  stories: 'aperture-outline',
  networking: 'git-network-outline',
  communication: 'chatbubbles-outline',
  calls: 'call-outline',
  groups: 'people-circle-outline',
  productivity: 'checkbox-outline',
  streaks: 'flame-outline',
  rewards: 'trophy-outline',
  goals: 'flag-outline',
  reports: 'document-text-outline',
};
const isData = (id: HubSectionId): id is HubDataSectionId => id !== 'goals' && id !== 'reports';

/**
 * Analytics & Insights on the phone: the web's sections, one column, with a section row and a
 * period button that stay in reach. Cached for offline, live when new activity arrives.
 *
 * Each side of the Work | Connect switch has its own (docs/insights.md): `work` counts the
 * workspace account only (/work-insights), `social` the personal account only (/insights).
 */
export function Insights({ side = 'social' }: { side?: HubSide }) {
  const work = side === 'work';
  const all = useMemo(() => hubSections(side), [side]);
  const { theme } = useTheme();
  const c = theme.colors;
  const { engine } = useWorkspace();
  const [section, setSection] = useState<HubSectionId>('overview');
  const [from, setFrom] = useState<HubDataSectionId>('overview');
  const [sel, setSel] = useState<Selection>({ period: 'last_30_days' });
  const [compare, setCompare] = useState(true);
  const [sheet, setSheet] = useState<'period' | 'sections' | 'help' | null>(null);
  const [metric, setMetric] = useState<{ id: HubMetricId; v: HubMetricValue } | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const scroll = useRef<ScrollViewInstance>(null);
  // The section row follows when a section is opened from a card or the list of all sections.
  const chips = useRef<ScrollViewInstance>(null);
  const chipX = useRef<Partial<Record<HubSectionId, number>>>({});
  const access = useHubNet<HubAccess>(`access?side=${side}`);
  const path = isData(section) ? hubPath(`sections/${section}`, sel, `&side=${side}`) : null;
  const { data, loading, reload } = useHubNet<HubSectionData>(path);
  // While another section loads, the last one's figures are not shown under its name.
  const d = data?.section === section ? data : null;
  const info = all.find((s) => s.id === section)!;

  const go = (id: HubSectionId) => {
    if (isData(section)) setFrom(section);
    setSection(id);
    setSheet(null);
    scroll.current?.scrollTo({ y: 0, animated: false });
    chips.current?.scrollTo({ x: Math.max(0, (chipX.current[id] ?? 0) - 90), animated: true });
  };
  const nav = useMemo(
    () =>
      d
        ? {
            side,
            range: d.range,
            compare,
            go,
            openMetric: (id: HubMetricId, v: HubMetricValue) => setMetric({ id, v }),
          }
        : null,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [d, side, compare, section],
  );

  return (
    <Screen edges={['bottom']}>
      <Stack.Screen
        options={{
          title: work ? 'My work insights' : 'Analytics & Insights',
          headerRight: () => (
            <Pressable
              onPress={() => setSheet('help')}
              accessibilityLabel="How we count"
              hitSlop={8}
            >
              <Ionicons name="help-circle-outline" size={22} color={c.textMuted} />
            </Pressable>
          ),
        }}
      />
      <View
        style={{
          borderBottomWidth: 1,
          borderColor: c.border,
          paddingVertical: space.sm,
          gap: space.sm,
        }}
      >
        <ScrollView
          ref={chips}
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: space.xs, paddingHorizontal: space.lg }}
        >
          <Pill label="All" icon="apps-outline" on={false} onPress={() => setSheet('sections')} />
          {all.map((s) => (
            <View
              key={s.id}
              onLayout={(e) => (chipX.current[s.id as HubSectionId] = e.nativeEvent.layout.x)}
            >
              <Pill
                label={s.short}
                icon={ICONS[s.id as HubSectionId]}
                solid
                on={s.id === section}
                onPress={() => go(s.id as HubSectionId)}
              />
            </View>
          ))}
        </ScrollView>
        {isData(section) ? (
          <View style={{ flexDirection: 'row', gap: space.xs, paddingHorizontal: space.lg }}>
            <Pill
              label={
                sel.period === 'custom' && ready(sel)
                  ? `${longDate(sel.from!)} to ${longDate(sel.to!)}`
                  : INSIGHT_PERIOD_LABEL[sel.period]
              }
              icon="calendar-outline"
              on
              onPress={() => setSheet('period')}
            />
            <Pill
              label="Compare"
              icon="git-compare-outline"
              on={compare}
              onPress={() => setCompare(!compare)}
            />
            <Pill label="Export" icon="download-outline" on={false} onPress={() => go('reports')} />
          </View>
        ) : null}
      </View>
      <ScrollView
        ref={scroll}
        testID={work ? 'work-insights-screen' : 'insights-screen'}
        contentContainerStyle={{
          padding: space.lg,
          gap: space.lg,
          paddingBottom: 100,
          width: '100%',
          maxWidth: 760,
          alignSelf: 'center',
        }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            tintColor={c.accent}
            onRefresh={() => {
              setRefreshing(true);
              // Counts again instead of using the server's short cache.
              void (
                path
                  ? engine.insightsHub('GET', `${path}&fresh=1`).catch(() => undefined)
                  : Promise.resolve()
              )
                .then(reload)
                .finally(() => setRefreshing(false));
            }}
          />
        }
      >
        <View>
          <Text variant="title" accessibilityRole="header">
            {info.label}
          </Text>
          <Text variant="meta" tone="muted">
            {info.blurb}
          </Text>
        </View>
        {section === 'goals' ? (
          <GoalsSection side={side} linked={access.data?.social !== 'not_linked'} />
        ) : section === 'reports' ? (
          <ReportsSection
            side={side}
            access={access.data}
            sel={sel}
            first={from}
            onPeriod={() => setSheet('period')}
          />
        ) : nav && d ? (
          <HubContext.Provider value={nav}>
            <SectionBody d={d} sel={sel} join={<JoinCard />} />
            <View style={{ gap: 4 }}>
              {d.notes.map((n) => (
                <Text key={n} variant="meta" tone="subtle">
                  {n}
                </Text>
              ))}
              <Text variant="meta" tone="subtle">
                Updated{' '}
                {new Date(d.generatedAt).toLocaleTimeString([], {
                  hour: 'numeric',
                  minute: '2-digit',
                })}
                . Days and hours are in {d.tz}. Only you see these numbers.
              </Text>
            </View>
            <MetricSheet open={metric} onClose={() => setMetric(null)} />
          </HubContext.Provider>
        ) : loading || data ? (
          <ActivityIndicator style={{ marginTop: space.xxl }} color={c.accent} />
        ) : (
          <Text tone="muted">This section needs a connection the first time.</Text>
        )}
      </ScrollView>

      {sheet === 'sections' ? (
        <Sheet title="Sections" onClose={() => setSheet(null)}>
          {HUB_GROUPS.filter((g) => all.some((s) => s.group === g.id)).map((g) => (
            <View key={g.id} style={{ gap: space.xs }}>
              <Text variant="meta" tone="subtle">
                {g.label}
              </Text>
              {all
                .filter((s) => s.group === g.id)
                .map((s) => (
                  <Pressable
                    key={s.id}
                    onPress={() => go(s.id as HubSectionId)}
                    accessibilityRole="button"
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: space.md,
                      minHeight: 48,
                      paddingHorizontal: space.sm,
                      borderRadius: radius.md,
                      backgroundColor: s.id === section ? alpha(c.accent, 0.14) : 'transparent',
                    }}
                  >
                    <Ionicons name={ICONS[s.id as HubSectionId]} size={20} color={c.accent} />
                    <View style={{ flex: 1 }}>
                      <Text variant="label">{s.label}</Text>
                      <Text variant="meta" tone="subtle" numberOfLines={1}>
                        {s.blurb}
                      </Text>
                    </View>
                  </Pressable>
                ))}
            </View>
          ))}
        </Sheet>
      ) : null}
      {sheet === 'period' ? (
        <PeriodSheet sel={sel} onPick={setSel} onClose={() => setSheet(null)} />
      ) : null}
      {sheet === 'help' ? (
        <Sheet title="How we count" onClose={() => setSheet(null)}>
          <Text variant="meta" tone="muted">
            Every figure comes from real activity. Nothing is estimated, and no message is ever read
            to make one.
          </Text>
          {(isData(section) && sideMetrics(section, side).length
            ? sideMetrics(section, side).map((id) => [hubMetric(id).label, hubMetric(id).how])
            : INSIGHT_DEFINITIONS.map((x) => [x.metric, x.definition])
          ).map(([l, how]) => (
            <View key={l} style={{ gap: 2 }}>
              <Text variant="label">{l}</Text>
              <Text variant="meta" tone="muted">
                {how}
              </Text>
            </View>
          ))}
        </Sheet>
      ) : null}
    </Screen>
  );
}

function PeriodSheet({
  sel,
  onPick,
  onClose,
}: {
  sel: Selection;
  onPick: (s: Selection) => void;
  onClose: () => void;
}) {
  const today = new Date().toLocaleDateString('en-CA');
  const [custom, setCustom] = useState(sel.period === 'custom');
  const [from, setFrom] = useState(
    sel.from ?? new Date(Date.now() - 13 * 86_400_000).toLocaleDateString('en-CA'),
  );
  const [to, setTo] = useState(sel.to ?? today);
  const range: Selection = { period: 'custom', from, to };
  const pick = (period: InsightPeriod) => {
    if (period === 'custom') return setCustom(true);
    onPick({ period });
    onClose();
  };
  return (
    <Sheet title="Period" onClose={onClose}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
        {INSIGHT_PERIODS.map((p) => (
          <Pill
            key={p}
            label={INSIGHT_PERIOD_LABEL[p]}
            solid
            on={custom ? p === 'custom' : p === sel.period}
            onPress={() => pick(p)}
          />
        ))}
      </View>
      {custom ? (
        <>
          <View style={{ flexDirection: 'row', gap: space.sm }}>
            <Field
              label="From"
              value={from}
              onChange={setFrom}
              placeholder="YYYY-MM-DD"
              numeric
              maxLength={10}
            />
            <Field
              label="To"
              value={to}
              onChange={setTo}
              placeholder="YYYY-MM-DD"
              numeric
              maxLength={10}
            />
          </View>
          <Button
            title="Show this range"
            disabled={!ready(range) || to > today}
            onPress={() => {
              onPick(range);
              onClose();
            }}
          />
        </>
      ) : null}
    </Sheet>
  );
}

/** For a work account without a SampConnect Network profile: what is missing, and one button. */
function JoinCard() {
  const network = useInNetwork();
  const { sessions } = useApp();
  const link = useNet<NetworkLinkStatus>(network ? null : '/v1/network/link');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const allowed = link.data?.allowed !== false;
  return (
    <View testID="insights-join">
      <Card title="Followers, posts and stories aren’t counted yet">
        <Text variant="label" tone="muted">
          {allowed
            ? 'They belong to a SampConnect Network profile. Join, and they show here. Your work figures are in Work Analytics.'
            : (link.data?.reason ?? 'SampConnect Network is turned off for your organization.')}
        </Text>
        {error ? <Text tone="danger">{error}</Text> : null}
        {allowed && link.data ? (
          <Button
            title="Join SampConnect Network"
            busy={busy}
            onPress={async () => {
              setBusy(true);
              setError(null);
              try {
                await sessions.openNetwork({
                  name: Constants.deviceName ?? `${Platform.OS} device`,
                  platform: devicePlatform,
                });
              } catch (e) {
                setError(netErrorText(e));
              } finally {
                setBusy(false);
              }
            }}
          />
        ) : null}
      </Card>
    </View>
  );
}

/** Connect's own: personal and social activity. */
function ConnectInsights() {
  return <Insights />;
}

export default withSection('insights', ConnectInsights);
