import { Ionicons } from '@expo/vector-icons';
import {
  HUB_GROUPS,
  INSIGHT_DEFINITIONS,
  INSIGHT_PERIODS,
  INSIGHT_PERIOD_LABEL,
  hubLiveChanges,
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
import { INSIGHT_LOOKS } from '@sampledge/design-tokens';
import Constants from 'expo-constants';
import { Stack } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  type ScrollViewInstance,
  View,
} from 'react-native';
import { withVoiceShortcut } from '../components/voice/VoiceShortcut';
import { Button } from '../components/Button';
import { netErrorText } from '../components/NetworkBits';
import { Screen } from '../components/Screen';
import { Text } from '../components/Text';
import { GoalsSection } from '../components/insights/goals';
import { Hero, type LiveNews } from '../components/insights/hero';
import {
  HUB_ICONS,
  HubTile,
  Look,
  Orb,
  Scrolled,
  ScrolledContext,
  Vivid,
  useVivid,
} from '../components/insights/look';
import {
  Field,
  HubContext,
  MetricSheet,
  Pill,
  Sheet,
  hubPath,
  longDate,
  ready,
  useHubNet,
  type Selection,
} from '../components/insights/parts';
import { ReportsSection } from '../components/insights/reports';
import { SectionBody } from '../components/insights/sections';
import { devicePlatform, useApp, useWorkspace } from '../state/AppProvider';
import { useInNetwork, useNet } from '../state/useNetwork';
import { alpha, radius, space } from '../theme/themes';
import { ThemeOverride, useTheme } from '../theme/ThemeProvider';
import { useSectionLook, withSection } from '../ui/section';
import { LogoLoader } from '../components/AnimatedLogo';

/** Personal and social figures only; work figures are in Work Analytics (docs/analytics.md). */
const SIDE: HubSide = 'social';
const SECTIONS = hubSections(SIDE);
const isData = (id: HubSectionId): id is HubDataSectionId => id !== 'goals' && id !== 'reports';

/**
 * Analytics & Insights on the phone: the web's sections, one column, with a section row and a
 * period button that stay in reach. Cached for offline, live when new activity arrives.
 *
 * On the Connect side: it counts the personal account only (docs/insights.md). Work's figures
 * are in Work Analytics (/work-analytics).
 */
function Insights() {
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
  const access = useHubNet<HubAccess>(`access?side=${SIDE}`);
  const path = isData(section) ? hubPath(`sections/${section}`, sel, `&side=${SIDE}`) : null;
  const { data, loading, reload } = useHubNet<HubSectionData>(path);
  // While another section loads, the last one's figures are not shown under its name.
  const d = data?.section === section ? data : null;
  const info = SECTIONS.find((s) => s.id === section)!;

  // What moved since the last count of what is on screen, while it is on screen.
  const [live, setLive] = useState<LiveNews | null>(null);
  const last = useRef<HubSectionData | null>(null);
  useEffect(() => setLive(null), [section, sel]);
  useEffect(() => {
    if (!d) return;
    const changes = hubLiveChanges(last.current, d);
    if (changes.length) setLive({ since: last.current!.generatedAt, changes });
    last.current = d;
  }, [d]);
  const [page] = useState(() => new Scrolled());
  const [heroGone, setHeroGone] = useState(false);

  const go = (id: HubSectionId) => {
    if (isData(section)) setFrom(section);
    setSection(id);
    setSheet(null);
    setHeroGone(false);
    scroll.current?.scrollTo({ y: 0, animated: false });
    chips.current?.scrollTo({ x: Math.max(0, (chipX.current[id] ?? 0) - 90), animated: true });
  };
  const nav = useMemo(
    () =>
      d
        ? {
            side: SIDE,
            range: d.range,
            compare,
            go,
            openMetric: (id: HubMetricId, v: HubMetricValue) => setMetric({ id, v }),
          }
        : null,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [d, compare, section],
  );

  return (
    <Look section={section}>
      <ScrolledContext.Provider value={page}>
        <Screen edges={['bottom']}>
          <Stack.Screen
            options={{
              title: 'Analytics & Insights',
              headerRight: withVoiceShortcut(() => (
                <Pressable
                  onPress={() => setSheet('help')}
                  accessibilityLabel="How we count"
                  hitSlop={8}
                >
                  <Ionicons name="help-circle-outline" size={22} color={c.textMuted} />
                </Pressable>
              )),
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
              <Pill
                label="All"
                icon="apps-outline"
                on={false}
                onPress={() => setSheet('sections')}
              />
              {SECTIONS.map((s) => (
                <View
                  key={s.id}
                  onLayout={(e) => (chipX.current[s.id as HubSectionId] = e.nativeEvent.layout.x)}
                >
                  <SectionChip
                    id={s.id as HubSectionId}
                    label={s.short}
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
                <Pill
                  label="Export"
                  icon="download-outline"
                  on={false}
                  onPress={() => go('reports')}
                />
              </View>
            ) : null}
          </View>
          <ScrollView
            ref={scroll}
            testID="insights-screen"
            scrollEventThrottle={100}
            onScroll={(e) => {
              page.tell();
              setHeroGone(e.nativeEvent.contentOffset.y > 420);
            }}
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
            <Hero
              key={section}
              info={info}
              d={d}
              compare={compare}
              live={live}
              still={heroGone || !!sheet || !!metric}
              onOpen={(id) => d?.metrics[id] && setMetric({ id, v: d.metrics[id] })}
            />
            {section === 'goals' ? (
              <GoalsSection side={SIDE} linked={access.data?.social !== 'not_linked'} />
            ) : section === 'reports' ? (
              <ReportsSection
                side={SIDE}
                access={access.data}
                sel={sel}
                first={from}
                onPeriod={() => setSheet('period')}
              />
            ) : nav && d ? (
              <HubContext.Provider value={nav}>
                <SectionBody
                  key={d.section}
                  d={d}
                  sel={sel}
                  join={
                    <Look section="social">
                      <JoinCard />
                    </Look>
                  }
                />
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
              <LogoLoader color={c.accent} style={{ marginTop: space.xxl }} />
            ) : (
              <Text tone="muted">This section needs a connection the first time.</Text>
            )}
          </ScrollView>

          {sheet === 'sections' ? (
            <Sheet title="Sections" onClose={() => setSheet(null)}>
              {HUB_GROUPS.filter((g) => SECTIONS.some((s) => s.group === g.id)).map((g) => (
                <View key={g.id} style={{ gap: space.xs }}>
                  <Text variant="meta" tone="subtle">
                    {g.label}
                  </Text>
                  {SECTIONS.filter((s) => s.group === g.id).map((s) => (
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
                      <HubTile section={s.id as HubSectionId} />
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
                Every figure comes from real activity. Nothing is estimated, and no message is ever
                read to make one.
              </Text>
              {(isData(section) && sideMetrics(section, SIDE).length
                ? sideMetrics(section, SIDE).map((id) => [hubMetric(id).label, hubMetric(id).how])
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
      </ScrolledContext.Provider>
    </Look>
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

/** A white button on a strong gradient. */
const ON_VIVID = { accent: '#FFFFFF', onAccent: '#111827' };

/** For a work account without a SampConnect Network profile: what is missing, and one button. */
function JoinCard() {
  const network = useInNetwork();
  const { sessions } = useApp();
  const link = useNet<NetworkLinkStatus>(network ? null : '/v1/network/link');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const allowed = link.data?.allowed !== false;
  const { fg, glow } = useVivid('social');
  return (
    <View testID="insights-join">
      <Vivid section="social" style={{ borderRadius: radius.xl, padding: space.lg, gap: space.md }}>
        <Orb color={glow} size={240} still style={{ right: -80, top: -110 }} />
        <Text variant="title" style={{ color: fg }}>
          Switch on your social figures
        </Text>
        <Text variant="label" style={{ color: fg }}>
          {allowed
            ? 'Followers, posts and stories belong to a SampConnect Network profile. Join, and they are counted here from then on. Your work figures are in Work Analytics.'
            : (link.data?.reason ?? 'SampConnect Network is turned off for your organization.')}
        </Text>
        <View
          accessibilityLabel="What is counted after joining"
          style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}
        >
          {(['audience', 'social', 'engagement', 'stories', 'networking', 'content'] as const).map(
            (id) => (
              <View
                key={id}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 6,
                  padding: 5,
                  paddingRight: space.md,
                  borderRadius: radius.md,
                  backgroundColor: 'rgba(0,0,0,0.25)',
                }}
              >
                <HubTile section={id} size={26} />
                <Text variant="meta" style={{ color: fg }}>
                  {SECTIONS.find((s) => s.id === id)!.short}
                </Text>
              </View>
            ),
          )}
        </View>
        {error ? (
          <Text accessibilityRole="alert" style={{ color: fg, fontWeight: '600' }}>
            {error}
          </Text>
        ) : null}
        {allowed && link.data ? (
          <ThemeOverride colors={ON_VIVID}>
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
          </ThemeOverride>
        ) : null}
      </Vivid>
    </View>
  );
}

/** A section in the row on top: its own colours, filled when it is the open one. */
function SectionChip({
  id,
  label,
  on,
  onPress,
}: {
  id: HubSectionId;
  label: string;
  on: boolean;
  onPress: () => void;
}) {
  const { theme } = useTheme();
  const look = useSectionLook(INSIGHT_LOOKS[id], 'network');
  const { fg } = useVivid(id);
  const row = {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 38,
    paddingHorizontal: space.md,
    borderRadius: radius.pill,
  } as const;
  const inside = (
    <>
      <Ionicons name={HUB_ICONS[id]} size={15} color={on ? fg : look.ink} />
      <Text variant="label" style={on ? { color: fg } : undefined}>
        {label}
      </Text>
    </>
  );
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: on }}
    >
      {on ? (
        <Vivid section={id} style={row}>
          {inside}
        </Vivid>
      ) : (
        <View style={[row, { backgroundColor: alpha(look.ink, theme.dark ? 0.2 : 0.1) }]}>
          {inside}
        </View>
      )}
    </Pressable>
  );
}

export default withSection('insights', Insights);
