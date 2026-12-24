import { Ionicons } from '@expo/vector-icons';
import {
  ANALYTICS_RANGES,
  trend,
  type AnalyticsRange,
  type AnalyticsResponse,
} from '@sampledge/contracts';
import { LinearGradient } from 'expo-linear-gradient';
import { router, Stack, type Href } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  type ScrollViewInstance,
  View,
} from 'react-native';
import Svg, { Polygon, Polyline } from 'react-native-svg';
import { Avatar } from '../components/Avatar';
import { BarsM, DonutM, HBarsM, HeatmapM, RingM, useViz } from '../components/InsightCharts';
import { Card, type IconName } from '../components/insights/parts';
import { netErrorText } from '../components/NetworkBits';
import { Screen } from '../components/Screen';
import { Text } from '../components/Text';
import { canInWorkspace } from '../lib/access';
import { dayLabel, localZone } from '../lib/insights';
import { useApp, useWorkspace } from '../state/AppProvider';
import { usePeople, useTenantRole } from '../state/hooks';
import { radius, space } from '../theme/themes';
import { useTheme } from '../theme/ThemeProvider';
import { useSectionLook, withSection } from '../ui/section';

type Figure = Exclude<keyof AnalyticsResponse['daily'][number], 'date'>;

/** The web's cards: one look per figure, white text readable on both ends of each gradient. */
const FIGURES: {
  id: Figure;
  label: string;
  mine?: string;
  icon: IconName;
  colors: [string, string];
}[] = [
  { id: 'messages', label: 'Messages', icon: 'chatbubbles', colors: ['#3730A3', '#7C3AED'] },
  {
    id: 'activePeople',
    label: 'Active people',
    mine: 'Conversations',
    icon: 'people',
    colors: ['#075985', '#0E7490'],
  },
  { id: 'callMinutes', label: 'Time in calls', icon: 'call', colors: ['#6B21A8', '#C026D3'] },
  { id: 'meetings', label: 'Meetings', icon: 'calendar', colors: ['#9F1239', '#E11D48'] },
  {
    id: 'filesShared',
    label: 'Files shared',
    icon: 'document-text',
    colors: ['#7C2D12', '#C2410C'],
  },
  {
    id: 'tasksCompleted',
    label: 'Tasks completed',
    icon: 'checkbox',
    colors: ['#14532D', '#15803D'],
  },
  {
    id: 'approvalsDecided',
    label: 'Approvals decided',
    icon: 'shield-checkmark',
    colors: ['#134E4A', '#0F766E'],
  },
];
const WHITE = '#FFFFFF';
const SHADE = 'rgba(0,0,0,0.25)';
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const hours = (min: number) =>
  min < 60 ? `${min} min` : `${min < 600 ? (min / 60).toFixed(1) : Math.round(min / 60)} h`;
const figureText = (id: Figure, n: number) =>
  id === 'callMinutes' ? hours(Math.round(n)) : n.toLocaleString();
const hourText = (h: number) => new Date(2026, 0, 1, h).toLocaleTimeString([], { hour: 'numeric' });

/** The figures for a period: the copy on this phone at once, then the server's, every minute. */
function useAnalytics(range: AnalyticsRange, scope: 'org' | 'me') {
  const { engine } = useWorkspace();
  const { engineState } = useApp();
  const [data, setData] = useState<AnalyticsResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const path = `/v1/analytics?range=${range}&scope=${scope}&tz=${encodeURIComponent(localZone())}`;
  const current = useRef(path);
  current.current = path;
  const reload = useCallback(async () => {
    try {
      const v = await engine.workLoad<AnalyticsResponse>(path);
      if (current.current !== path) return;
      setData(v?.work ? v : null);
      setError(v ? null : 'Work Analytics needs a connection the first time.');
    } catch (e) {
      if (current.current === path) setError(netErrorText(e));
    }
  }, [engine, path]);
  useEffect(() => {
    setData(null);
    void reload();
    const t = setInterval(() => void reload(), 60_000);
    return () => clearInterval(t);
  }, [reload, engineState?.networkUp]);
  return { data, error, reload };
}

/**
 * Work Analytics (docs/analytics.md): the Work side's own section, as on the web. Owners and
 * admins switch between the whole organization and their own activity. Personal and social
 * figures are in Insights, on the Connect side.
 */
function WorkAnalytics() {
  const { theme } = useTheme();
  const c = theme.colors;
  const admin = canInWorkspace(useTenantRole(), 'analytics.org');
  const [range, setRange] = useState<AnalyticsRange>('30d');
  const [scope, setScope] = useState<'org' | 'me'>(admin ? 'org' : 'me');
  const [figure, setFigure] = useState<Figure>('messages');
  const [refreshing, setRefreshing] = useState(false);
  const { data, error, reload } = useAnalytics(range, scope);
  const look = useSectionLook('analytics');
  const viz = useViz();
  const scroll = useRef<ScrollViewInstance>(null);
  const chartY = useRef(0);
  const open = (href: string) => router.push(href as Href);

  return (
    <Screen edges={['bottom']}>
      <Stack.Screen options={{ title: 'Work Analytics' }} />
      <ScrollView
        ref={scroll}
        testID="work-analytics-screen"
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
              void reload().finally(() => setRefreshing(false));
            }}
          />
        }
      >
        <LinearGradient
          colors={[look.from, look.via, look.via]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={{ borderRadius: 24, padding: space.lg, gap: space.md }}
        >
          <View>
            <Text variant="title" style={{ color: WHITE }} accessibilityRole="header">
              {scope === 'org' ? 'How your organization works' : 'Your own work'}
            </Text>
            <Text variant="meta" style={{ color: WHITE }}>
              Last {range.replace('d', ' days')}
              {data
                ? `, updated ${new Date(data.generatedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`
                : ''}
            </Text>
          </View>
          <Segments
            label="Period"
            value={range}
            onChange={setRange}
            options={ANALYTICS_RANGES.map((x) => [x, x.replace('d', ' days')] as const)}
          />
          {admin ? (
            <Segments
              label="Whose activity"
              value={scope}
              onChange={setScope}
              options={[
                ['org', 'Organization'],
                ['me', 'Just me'],
              ]}
            />
          ) : null}
          {data ? <Highlights d={data} /> : null}
        </LinearGradient>

        <Pressable
          onPress={() => open('/work-insights')}
          accessibilityRole="button"
          testID="open-work-insights"
          style={({ pressed }) => ({
            flexDirection: 'row',
            alignItems: 'center',
            gap: space.md,
            minHeight: 56,
            paddingHorizontal: space.lg,
            borderRadius: radius.lg,
            borderWidth: 1,
            borderColor: c.border,
            backgroundColor: c.surface,
            opacity: pressed ? 0.8 : 1,
          })}
        >
          <Ionicons name="bulb" size={20} color={c.accent} />
          <View style={{ flex: 1 }}>
            <Text variant="label">My work insights</Text>
            <Text variant="meta" tone="muted">
              Patterns, goals and reports about your own work
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={c.textSubtle} />
        </Pressable>

        {data ? (
          <>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
              {FIGURES.map((f) => (
                <Tile
                  key={f.id}
                  label={(scope === 'me' && f.mine) || f.label}
                  icon={f.icon}
                  colors={f.colors}
                  value={figureText(f.id, data.totals[f.id])}
                  pct={trend(data.totals[f.id], data.previous[f.id])}
                  isNew={!data.previous[f.id] && !!data.totals[f.id]}
                  series={data.daily.map((d) => d[f.id])}
                  hint={
                    f.id === 'tasksCompleted'
                      ? `${data.totals.tasksCreated.toLocaleString()} created`
                      : f.id === 'callMinutes'
                        ? `${data.work.calls.toLocaleString()} ${data.work.calls === 1 ? 'call' : 'calls'}`
                        : undefined
                  }
                  on={figure === f.id}
                  onPress={() => {
                    setFigure(f.id);
                    scroll.current?.scrollTo({ y: chartY.current - 12, animated: true });
                  }}
                />
              ))}
              <Tile
                label="Median time to decide"
                icon="hourglass"
                colors={['#1E293B', '#475569']}
                value={
                  data.totals.medianApprovalHours === null
                    ? '–'
                    : `${data.totals.medianApprovalHours} h`
                }
                hint="From request to decision"
                onPress={() => open('/approvals')}
              />
            </View>
            <View onLayout={(e) => (chartY.current = e.nativeEvent.layout.y)}>
              <Daily d={data} figure={figure} onFigure={setFigure} mine={scope === 'me'} />
            </View>
            <Tasks d={data} onOpen={() => open('/tasks')} />
            <Approvals d={data} onOpen={() => open('/approvals')} />
            <Card
              title={scope === 'me' ? 'When you message' : 'When people message'}
              sub={`By weekday and hour in ${data.tz}`}
            >
              <HeatmapM grid={data.heatmap} noun="messages" />
            </Card>
            {data.totals.messages ? (
              <>
                <Card title="Where conversations happen" sub="Share of messages">
                  <DonutM
                    items={[
                      { label: 'Channels', value: data.byKind.channel },
                      { label: 'Groups', value: data.byKind.group },
                      { label: 'Direct messages', value: data.byKind.dm },
                    ]}
                    centerLabel="messages"
                  />
                </Card>
                <Card title="Busiest conversations">
                  <HBarsM
                    color={viz[0]}
                    items={data.topConversations.map((x) => ({
                      key: x.conversationId ?? 'dm',
                      label: x.name,
                      value: x.messages,
                      note: `${x.people} ${x.people === 1 ? 'person' : 'people'}`,
                    }))}
                  />
                </Card>
              </>
            ) : null}
            {scope === 'org' && data.topPeople.length ? <People d={data} /> : null}
            <Text variant="meta" tone="subtle">
              Only this workspace’s activity is counted. Your personal and social activity is in
              Connect, under Insights. Direct messages are only ever counted together, never named.
            </Text>
          </>
        ) : error ? (
          <Text tone="muted">{error}</Text>
        ) : (
          <ActivityIndicator style={{ marginTop: space.xxl }} color={c.accent} />
        )}
      </ScrollView>
    </Screen>
  );
}

function Segments<T extends string>({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: T;
  onChange: (v: T) => void;
  options: readonly (readonly [T, string])[];
}) {
  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={label}
      style={{ flexDirection: 'row', backgroundColor: SHADE, borderRadius: radius.md, padding: 3 }}
    >
      {options.map(([id, text]) => (
        <Pressable
          key={id}
          onPress={() => onChange(id)}
          accessibilityRole="radio"
          accessibilityState={{ checked: id === value }}
          style={{
            flex: 1,
            minHeight: 40,
            alignItems: 'center',
            justifyContent: 'center',
            borderRadius: radius.md - 3,
            backgroundColor: id === value ? WHITE : 'transparent',
          }}
        >
          <Text variant="label" style={{ color: id === value ? '#312E81' : WHITE }}>
            {text}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

/** What stands out in the period, in words. Only said when the numbers show it. */
function Highlights({ d }: { d: AnalyticsResponse }) {
  const best = d.daily.reduce((a, b) => (b.messages > a.messages ? b : a));
  const hour = d.heatmap
    .flatMap((row, w) => row.map((n, h) => ({ w, h, n })))
    .reduce((a, b) => (b.n > a.n ? b : a));
  const worked = d.daily.filter((x) => x.messages || x.tasksCompleted || x.callMinutes).length;
  const top = d.topConversations.find((x) => x.conversationId);
  const items: [IconName, string, string][] = [
    ...(best.messages
      ? ([['trophy', 'Busiest day', dayLabel(best.date)]] as [IconName, string, string][])
      : []),
    ...(hour.n
      ? ([['time', 'Peak hour', `${WEEKDAYS[hour.w]}, ${hourText(hour.h)}`]] as [
          IconName,
          string,
          string,
        ][])
      : []),
    ...(top ? ([['flame', 'Busiest place', top.name]] as [IconName, string, string][]) : []),
    ['calendar', 'Active days', `${worked} of ${d.daily.length}`],
  ];
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
      {items.map(([icon, label, value]) => (
        <View
          key={label}
          style={{
            flexBasis: '46%',
            flexGrow: 1,
            flexDirection: 'row',
            alignItems: 'center',
            gap: space.sm,
            padding: space.sm,
            borderRadius: radius.md,
            backgroundColor: SHADE,
          }}
        >
          <Ionicons name={icon} size={18} color={WHITE} />
          <View style={{ flex: 1 }}>
            <Text variant="meta" style={{ color: WHITE }}>
              {label}
            </Text>
            <Text variant="bodyStrong" style={{ color: WHITE }} numberOfLines={1}>
              {value}
            </Text>
          </View>
        </View>
      ))}
    </View>
  );
}

function Tile({
  label,
  icon,
  colors,
  value,
  pct = null,
  isNew,
  series,
  hint,
  on = false,
  onPress,
}: {
  label: string;
  icon: IconName;
  colors: [string, string];
  value: string;
  pct?: number | null;
  isNew?: boolean;
  series?: number[];
  hint?: string;
  on?: boolean;
  onPress: () => void;
}) {
  const { theme } = useTheme();
  const max = Math.max(1, ...(series ?? []));
  const pts = (series ?? []).map(
    (v, i) => `${(i / Math.max(1, series!.length - 1)) * 60},${26 - (v / max) * 22}`,
  );
  const change = pct !== null ? `${pct > 0 ? '+' : ''}${pct}%` : isNew ? 'New' : null;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${label}: ${value}${change ? `, ${change} since the period before` : ''}`}
      accessibilityState={{ selected: on }}
      style={({ pressed }) => ({
        flexBasis: '47%',
        flexGrow: 1,
        borderRadius: radius.lg + 3,
        borderWidth: 3,
        borderColor: on ? theme.colors.accent : 'transparent',
        opacity: pressed ? 0.85 : 1,
      })}
    >
      <LinearGradient
        colors={colors}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={{
          minHeight: 124,
          borderRadius: radius.lg,
          padding: space.md,
          overflow: 'hidden',
        }}
      >
        <View style={{ position: 'absolute', right: -10, top: -8, opacity: 0.15 }}>
          <Ionicons name={icon} size={70} color={WHITE} />
        </View>
        <Text variant="meta" style={{ color: WHITE }} numberOfLines={1}>
          {label}
        </Text>
        <Text variant="title" style={{ color: WHITE }} numberOfLines={1} adjustsFontSizeToFit>
          {value}
        </Text>
        <View
          style={{
            marginTop: 'auto',
            flexDirection: 'row',
            alignItems: 'flex-end',
            justifyContent: 'space-between',
            gap: space.xs,
          }}
        >
          <View style={{ flexShrink: 1, gap: 2 }}>
            {change ? (
              <View
                style={{
                  alignSelf: 'flex-start',
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 2,
                  backgroundColor: SHADE,
                  borderRadius: radius.pill,
                  paddingHorizontal: 7,
                  paddingVertical: 1,
                }}
              >
                {pct ? (
                  <Ionicons name={pct > 0 ? 'arrow-up' : 'arrow-down'} size={11} color={WHITE} />
                ) : null}
                <Text variant="meta" style={{ color: WHITE }}>
                  {change}
                </Text>
              </View>
            ) : null}
            {hint ? (
              <Text variant="meta" style={{ color: WHITE }} numberOfLines={1}>
                {hint}
              </Text>
            ) : null}
          </View>
          {series?.some((x) => x) ? (
            <Svg width={60} height={28}>
              <Polygon points={`0,28 ${pts.join(' ')} 60,28`} fill={WHITE} opacity={0.22} />
              <Polyline points={pts.join(' ')} fill="none" stroke={WHITE} strokeWidth={2} />
            </Svg>
          ) : null}
        </View>
      </LinearGradient>
    </Pressable>
  );
}

function Daily({
  d,
  figure,
  onFigure,
  mine,
}: {
  d: AnalyticsResponse;
  figure: Figure;
  onFigure: (f: Figure) => void;
  mine: boolean;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const nameFor = (f: (typeof FIGURES)[number]) => (mine && f.mine) || f.label;
  const f = FIGURES.find((x) => x.id === figure)!;
  const values = d.daily.map((x) => x[figure]);
  return (
    <Card title={`${nameFor(f)} per day`} sub={`Last ${d.range.replace('d', ' days')}`}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: space.xs }}
      >
        {FIGURES.map((x) => {
          const on = x.id === figure;
          return (
            <Pressable
              key={x.id}
              onPress={() => onFigure(x.id)}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              style={{
                minHeight: 36,
                flexDirection: 'row',
                alignItems: 'center',
                gap: 5,
                paddingHorizontal: space.md,
                borderRadius: radius.pill,
                borderWidth: 1,
                borderColor: on ? x.colors[1] : c.border,
                backgroundColor: on ? x.colors[0] : 'transparent',
              }}
            >
              <Ionicons name={x.icon} size={14} color={on ? WHITE : c.textMuted} />
              <Text variant="label" style={{ color: on ? WHITE : c.textMuted }}>
                {nameFor(x)}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>
      {values.some((x) => x) ? (
        <BarsM
          labels={d.daily.map((x) => x.date)}
          formatLabel={dayLabel}
          formatValue={(n) => figureText(figure, n)}
          series={[{ label: nameFor(f), values, color: c.accent }]}
        />
      ) : (
        <Text variant="meta" tone="muted">
          Nothing recorded in this period.
        </Text>
      )}
    </Card>
  );
}

function Stat({ label, value, alert }: { label: string; value: number; alert?: boolean }) {
  const { theme } = useTheme();
  return (
    <View
      style={{
        flex: 1,
        padding: space.sm,
        borderRadius: radius.md,
        backgroundColor: theme.colors.surfaceRaised,
      }}
    >
      <Text variant="meta" tone="muted">
        {label}
      </Text>
      <Text variant="heading" tone={alert && value ? 'danger' : 'default'}>
        {value.toLocaleString()}
      </Text>
    </View>
  );
}

function Tasks({ d, onOpen }: { d: AnalyticsResponse; onOpen: () => void }) {
  const viz = useViz();
  const w = d.work;
  const step = d.range === '7d' ? 1 : 7;
  const rows: { date: string; created: number; completed: number }[] = [];
  d.daily.forEach((x, i) => {
    if (i % step === 0) rows.push({ date: x.date, created: 0, completed: 0 });
    rows.at(-1)!.created += x.tasksCreated;
    rows.at(-1)!.completed += x.tasksCompleted;
  });
  return (
    <Card
      title="Tasks created and completed"
      sub={step === 7 ? 'Per week' : 'Per day'}
      onPress={onOpen}
    >
      {rows.some((x) => x.created || x.completed) ? (
        <BarsM
          labels={rows.map((x) => x.date)}
          formatLabel={dayLabel}
          series={[
            { label: 'Created', values: rows.map((x) => x.created), color: viz[0] },
            { label: 'Completed', values: rows.map((x) => x.completed), color: viz[1] },
          ]}
        />
      ) : (
        <Text variant="meta" tone="muted">
          No tasks were created or completed in this period.
        </Text>
      )}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
        <RingM
          size={84}
          stroke={9}
          color={viz[1]}
          percent={w.tasksDue ? (w.tasksOnTime / w.tasksDue) * 100 : 0}
          label={
            w.tasksDue
              ? `${w.tasksOnTime} of ${w.tasksDue} tasks with a due date finished on time`
              : 'No finished task had a due date'
          }
        >
          <Text variant="bodyStrong">
            {w.tasksDue ? `${Math.round((w.tasksOnTime / w.tasksDue) * 100)}%` : '–'}
          </Text>
          <Text variant="meta" tone="subtle">
            on time
          </Text>
        </RingM>
        <Stat label="Open now" value={w.tasksOpen} />
        <Stat label="Overdue" value={w.tasksOverdue} alert />
      </View>
    </Card>
  );
}

function Approvals({ d, onOpen }: { d: AnalyticsResponse; onOpen: () => void }) {
  const viz = useViz();
  const w = d.work;
  const decided = w.approved + w.rejected;
  return (
    <Card title="Approvals" sub="Decided in this period" onPress={onOpen}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
        <RingM
          size={84}
          stroke={9}
          color={viz[4]}
          percent={decided ? (w.approved / decided) * 100 : 0}
          label={decided ? `${w.approved} of ${decided} approved` : 'Nothing decided'}
        >
          <Text variant="bodyStrong">
            {decided ? `${Math.round((w.approved / decided) * 100)}%` : '–'}
          </Text>
          <Text variant="meta" tone="subtle">
            approved
          </Text>
        </RingM>
        <Stat label="Approved" value={w.approved} />
        <Stat label="Rejected" value={w.rejected} />
        <Stat label="Waiting" value={w.approvalsPending} />
      </View>
    </Card>
  );
}

function People({ d }: { d: AnalyticsResponse }) {
  const nameOf = usePeople();
  return (
    <Card title="Most active people">
      {d.topPeople.map((x, i) => (
        <Pressable
          key={x.userId}
          accessibilityRole="button"
          onPress={() => router.push({ pathname: '/person/[id]', params: { id: x.userId } })}
          style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 44 }}
        >
          <Text variant="meta" tone="subtle" style={{ width: 16 }}>
            {i + 1}
          </Text>
          <Avatar name={nameOf(x.userId)} size={32} />
          <Text variant="label" style={{ flex: 1 }} numberOfLines={1}>
            {nameOf(x.userId)}
          </Text>
          <Text variant="meta" tone="muted">
            {x.messages.toLocaleString()} messages
          </Text>
        </Pressable>
      ))}
    </Card>
  );
}

export default withSection('analytics', WorkAnalytics);
