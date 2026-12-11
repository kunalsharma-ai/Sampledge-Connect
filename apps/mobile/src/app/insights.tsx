import { Ionicons } from '@expo/vector-icons';
import {
  INSIGHT_DEFINITIONS,
  INSIGHT_PERIODS,
  INSIGHT_PERIOD_LABEL,
  compactNumber,
  defaultGranularity,
  insightChange,
  rollupDays,
  type InsightContent,
  type InsightContentDetail,
  type InsightDayMetric,
  type InsightPeriod,
  type InsightTotals,
  type InsightsDashboard,
  type NetworkLinkStatus,
  type AchievementList,
} from '@sampledge/contracts';
import { LinearGradient } from 'expo-linear-gradient';
import { Stack, router } from 'expo-router';
import { useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  TextInput,
  View,
} from 'react-native';
import { Glass } from '../components/Glass';
import { BarsM, DonutM, HBarsM, HeatmapM, LineChartM, fmt } from '../components/InsightCharts';
import { Screen } from '../components/Screen';
import { Text } from '../components/Text';
import { dayLabel, insightsQuery, localZone } from '../lib/insights';
import { shareDocument } from '../lib/localFiles';
import { devicePlatform, useApp, useWorkspace } from '../state/AppProvider';
import { Button } from '../components/Button';
import { AchievementItem } from '../components/Celebrations';
import { useCelebrationState, useCelebrations } from '../state/useCelebrations';
import { netErrorText } from '../components/NetworkBits';
import Constants from 'expo-constants';
import { useInNetwork, useNet } from '../state/useNetwork';
import { alpha, radius, space } from '../theme/themes';
import { useTheme } from '../theme/ThemeProvider';
import { withSection } from '../ui/section';

type Tab = 'overview' | 'audience' | 'content' | 'profile' | 'status' | 'badges';
const TABS: { key: Tab; label: string }[] = [
  { key: 'overview', label: 'Overview' },
  { key: 'audience', label: 'Audience' },
  { key: 'content', label: 'Content' },
  { key: 'profile', label: 'Profile' },
  { key: 'status', label: 'Status' },
  { key: 'badges', label: 'Achievements' },
];
const METRICS: { key: InsightDayMetric; label: string }[] = [
  { key: 'followers', label: 'Followers' },
  { key: 'impressions', label: 'Impressions' },
  { key: 'engagements', label: 'Engagements' },
  { key: 'profileVisits', label: 'Profile visits' },
  { key: 'statusViews', label: 'Status views' },
];
const MIME = {
  pdf: 'application/pdf',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  csv: 'text/csv',
} as const;

/**
 * Analytics & Insights on the phone: the same dashboard as the web (followers, reach,
 * engagement, profile, status, content, audience, achievements) for any period, compared with
 * the previous one. Cached for offline, refreshed live when new activity arrives.
 */
/**
 * The same insights in both accounts: the personal space reads its own, the work space reads
 * the SampConnect Network profile it is linked to. A work account that has not joined yet is
 * offered one button to join.
 */
function Insights() {
  const network = useInNetwork();
  const link = useNet<NetworkLinkStatus>(network ? null : '/v1/network/link');
  if (network || link.data?.linked) return <DashboardScreen />;
  return <JoinForInsights status={link.data} loading={link.loading} />;
}

function JoinForInsights({
  status,
  loading,
}: {
  status: NetworkLinkStatus | undefined;
  loading: boolean;
}) {
  const { theme } = useTheme();
  const { sessions } = useApp();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <Screen edges={['bottom']}>
      <Stack.Screen options={{ title: 'Analytics & Insights' }} />
      <View style={{ flex: 1, justifyContent: 'center', padding: space.lg }} testID="insights-join">
        <Glass style={{ padding: space.xl, gap: space.md, alignItems: 'center' }}>
          <Ionicons name="trending-up-outline" size={40} color={theme.colors.accent} />
          <Text variant="heading">Analytics & Insights</Text>
          {!status ? (
            <Text tone="muted" style={{ textAlign: 'center' }}>
              {loading
                ? 'Checking your account…'
                : 'Couldn’t check your account. Try again when you’re online.'}
            </Text>
          ) : !status.allowed ? (
            <Text tone="muted" style={{ textAlign: 'center' }}>
              {status.reason ?? 'SampConnect Network is turned off for your organization.'}
            </Text>
          ) : (
            <>
              <Text tone="muted" style={{ textAlign: 'center' }}>
                Your followers, profile visits, status views and post reach are counted on your
                SampConnect Network profile, and show here and in your personal space. Join the
                network to start seeing them.
              </Text>
              {error ? <Text tone="danger">{error}</Text> : null}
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
            </>
          )}
        </Glass>
      </View>
    </Screen>
  );
}

function DashboardScreen() {
  const { theme } = useTheme();
  const c = theme.colors;
  const { engine } = useWorkspace();
  const [period, setPeriod] = useState<InsightPeriod>('last_30_days');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [tab, setTab] = useState<Tab>('overview');
  const [refreshing, setRefreshing] = useState(false);
  const [open, setOpen] = useState<InsightContent | null>(null);
  const [help, setHelp] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const ready =
    period !== 'custom' || (/^\d{4}-\d{2}-\d{2}$/.test(from) && /^\d{4}-\d{2}-\d{2}$/.test(to));
  const query = insightsQuery({ period, from, to });
  const {
    data: d,
    loading,
    reload,
  } = useNet<InsightsDashboard>(ready ? `/v1/network/insights?${query}` : null);

  const download = async (format: 'pdf' | 'xlsx' | 'csv') => {
    setBusy(format);
    setError(null);
    try {
      const uri = await engine.downloadInsightsReport(query, format, INSIGHT_PERIOD_LABEL[period]);
      await shareDocument(uri, MIME[format], 'Analytics & Insights report');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Download failed');
    } finally {
      setBusy(null);
    }
  };

  return (
    <Screen edges={['bottom']}>
      <Stack.Screen
        options={{
          title: 'Analytics & Insights',
          headerRight: () => (
            <Pressable onPress={() => setHelp(true)} accessibilityLabel="How we count" hitSlop={8}>
              <Ionicons name="help-circle-outline" size={22} color={c.textMuted} />
            </Pressable>
          ),
        }}
      />
      <ScrollView
        contentContainerStyle={{ padding: space.lg, gap: space.lg, paddingBottom: 100 }}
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
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: space.sm }}
        >
          {INSIGHT_PERIODS.map((p) => (
            <Pill
              key={p}
              label={INSIGHT_PERIOD_LABEL[p]}
              on={p === period}
              onPress={() => setPeriod(p)}
            />
          ))}
        </ScrollView>
        {period === 'custom' ? (
          <View style={{ flexDirection: 'row', gap: space.sm, alignItems: 'center' }}>
            <DateField label="From" value={from} onChange={setFrom} />
            <Text tone="subtle">to</Text>
            <DateField label="To" value={to} onChange={setTo} />
          </View>
        ) : null}

        {!d ? (
          loading ? (
            <ActivityIndicator style={{ marginTop: space.xxl }} color={c.accent} />
          ) : (
            <Text tone="muted">
              {ready
                ? 'Insights need a connection the first time.'
                : 'Enter both dates as YYYY-MM-DD.'}
            </Text>
          )
        ) : (
          <>
            <Hero d={d} />
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ gap: space.xs }}
            >
              {TABS.map((t) => (
                <Pill
                  key={t.key}
                  label={t.label}
                  on={tab === t.key}
                  onPress={() => setTab(t.key)}
                  subtle
                />
              ))}
            </ScrollView>
            {tab === 'overview' ? <Overview d={d} /> : null}
            {tab === 'audience' ? <Audience d={d} /> : null}
            {tab === 'content' ? <ContentTab d={d} onOpen={setOpen} /> : null}
            {tab === 'profile' ? <ProfileTab d={d} /> : null}
            {tab === 'status' ? <StatusTab d={d} onOpen={setOpen} /> : null}
            {tab === 'badges' ? <Badges d={d} /> : null}

            <Card
              title="Download a report"
              sub={`${INSIGHT_PERIOD_LABEL[period]} · with comparisons and achievements`}
            >
              <View style={{ flexDirection: 'row', gap: space.sm }}>
                {(['pdf', 'xlsx', 'csv'] as const).map((f) => (
                  <Pressable
                    key={f}
                    onPress={() => void download(f)}
                    disabled={!!busy}
                    accessibilityRole="button"
                    accessibilityLabel={`Download ${f === 'xlsx' ? 'Excel' : f.toUpperCase()} report`}
                    style={{
                      flex: 1,
                      alignItems: 'center',
                      gap: 4,
                      padding: space.md,
                      borderRadius: radius.md,
                      backgroundColor: c.surfaceRaised,
                      borderWidth: 1,
                      borderColor: c.border,
                    }}
                  >
                    {busy === f ? (
                      <ActivityIndicator color={c.accent} />
                    ) : (
                      <Ionicons
                        name={f === 'pdf' ? 'document-text-outline' : 'grid-outline'}
                        size={20}
                        color={c.accent}
                      />
                    )}
                    <Text variant="label">{f === 'xlsx' ? 'Excel' : f.toUpperCase()}</Text>
                  </Pressable>
                ))}
              </View>
              {error ? (
                <Text tone="danger" variant="meta">
                  {error}
                </Text>
              ) : null}
            </Card>
            <Text variant="meta" tone="subtle" style={{ textAlign: 'center' }}>
              {d.dataSince
                ? `Recorded since ${dayLabel(d.dataSince)} · in ${localZone()} · updated ${new Date(d.generatedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`
                : 'No activity recorded yet.'}
            </Text>
          </>
        )}
      </ScrollView>
      <ContentSheet content={open} onClose={() => setOpen(null)} />
      <Modal visible={help} animationType="slide" transparent onRequestClose={() => setHelp(false)}>
        <Sheet onClose={() => setHelp(false)} title="How we count">
          {INSIGHT_DEFINITIONS.map((x) => (
            <View key={x.metric} style={{ gap: 2 }}>
              <Text variant="label">{x.metric}</Text>
              <Text variant="meta" tone="muted">
                {x.definition}
              </Text>
            </View>
          ))}
        </Sheet>
      </Modal>
    </Screen>
  );
}

// ─── pieces ─────────────────────────────────────────────────────────────────

function Pill({
  label,
  on,
  onPress,
  subtle,
}: {
  label: string;
  on: boolean;
  onPress: () => void;
  subtle?: boolean;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ checked: on }}
      aria-checked={on}
      style={{
        paddingHorizontal: space.md,
        paddingVertical: 7,
        borderRadius: radius.pill,
        borderWidth: 1,
        borderColor: on ? c.accent : c.border,
        backgroundColor: on ? (subtle ? alpha(c.accent, 0.15) : c.accent) : 'transparent',
      }}
    >
      <Text variant="label" style={{ color: on ? (subtle ? c.accent : c.onAccent) : c.textMuted }}>
        {label}
      </Text>
    </Pressable>
  );
}

function DateField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  return (
    <TextInput
      accessibilityLabel={label}
      placeholder="YYYY-MM-DD"
      placeholderTextColor={c.textSubtle}
      value={value}
      onChangeText={onChange}
      autoCapitalize="none"
      style={{
        flex: 1,
        borderWidth: 1,
        borderColor: c.border,
        borderRadius: radius.md,
        paddingHorizontal: space.md,
        paddingVertical: space.sm,
        color: c.text,
        backgroundColor: c.surfaceRaised,
      }}
    />
  );
}

function Card({
  title,
  sub,
  children,
}: {
  title: string;
  sub?: string;
  children: React.ReactNode;
}) {
  return (
    <Glass style={{ padding: space.lg, gap: space.md }}>
      <View>
        <Text variant="heading">{title}</Text>
        {sub ? (
          <Text variant="meta" tone="subtle">
            {sub}
          </Text>
        ) : null}
      </View>
      {children}
    </Glass>
  );
}

function Change({ now, before }: { now: number | null; before: number | null }) {
  const { theme } = useTheme();
  const c = theme.colors;
  if (now === null || before === null)
    return (
      <Text variant="meta" tone="subtle">
        –
      </Text>
    );
  const ch = insightChange(now, before);
  if (ch === null)
    return (
      <Text variant="meta" tone="subtle">
        {now ? 'New' : 'No change'}
      </Text>
    );
  const color = ch === 0 ? c.textMuted : ch > 0 ? c.success : c.danger;
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 2,
        backgroundColor: alpha(color, 0.15),
        borderRadius: radius.pill,
        paddingHorizontal: 6,
        paddingVertical: 1,
      }}
    >
      <Ionicons name={ch >= 0 ? 'arrow-up' : 'arrow-down'} size={11} color={color} />
      <Text variant="meta" style={{ color }}>
        {Math.abs(ch)}%
      </Text>
    </View>
  );
}

function Kpis({
  d,
  items,
}: {
  d: InsightsDashboard;
  items: [keyof InsightTotals, string, boolean?][];
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
      {items.map(([k, label, percent]) => {
        const now = d.totals[k] as number | null;
        return (
          <View
            key={k}
            accessible
            accessibilityLabel={`${label}: ${now === null ? 'none' : fmt(now)}`}
            style={{
              width: '48.5%',
              padding: space.md,
              borderRadius: radius.md,
              backgroundColor: alpha(c.surface, theme.dark ? 0.75 : 0.9),
              borderWidth: 1,
              borderColor: c.border,
              gap: 4,
            }}
          >
            <Text variant="meta" tone="subtle" numberOfLines={1}>
              {label}
            </Text>
            <Text variant="title">{now === null ? '–' : percent ? `${now}%` : fmt(now)}</Text>
            <Change now={now} before={d.previous[k] as number | null} />
          </View>
        );
      })}
    </View>
  );
}

function Hero({ d }: { d: InsightsDashboard }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const t = d.totals;
  const best = d.achievements.find((a) => a.inPeriod) ?? d.achievements.find((a) => a.earnedAt);
  return (
    <LinearGradient
      colors={[c.accent, c.accentSecondary]}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={{ borderRadius: radius.xl, padding: space.xl, gap: space.md }}
    >
      <Text variant="overline" style={{ color: c.onAccent, opacity: 0.85 }}>
        {d.range.label}
      </Text>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: space.sm }}>
        <Text variant="display" style={{ color: c.onAccent, fontSize: 40, lineHeight: 44 }}>
          {fmt(t.followers)}
        </Text>
        <Text variant="bodyStrong" style={{ color: c.onAccent, marginBottom: 6 }}>
          followers
        </Text>
      </View>
      <Text style={{ color: c.onAccent }}>
        {t.netFollowers >= 0 ? '+' : ''}
        {fmt(t.netFollowers)} net · {fmt(t.followersGained)} gained · {fmt(t.followersLost)} lost
      </Text>
      <View style={{ flexDirection: 'row', gap: space.sm }}>
        {(
          [
            ['Impressions', t.impressions],
            ['Reach', t.reach],
            ['Engaged', t.engagements],
          ] as const
        ).map(([l, v]) => (
          <View
            key={l}
            style={{
              flex: 1,
              backgroundColor: 'rgba(255,255,255,0.16)',
              borderRadius: radius.md,
              padding: space.sm,
            }}
          >
            <Text variant="meta" style={{ color: c.onAccent, opacity: 0.85 }}>
              {l}
            </Text>
            <Text variant="heading" style={{ color: c.onAccent }}>
              {compactNumber(v)}
            </Text>
          </View>
        ))}
      </View>
      {best ? (
        <View style={{ flexDirection: 'row', gap: space.sm, alignItems: 'center' }}>
          <Ionicons name="trophy" size={18} color={c.onAccent} />
          <Text variant="label" style={{ color: c.onAccent, flex: 1 }} numberOfLines={2}>
            {best.title}: {best.description}
          </Text>
        </View>
      ) : null}
    </LinearGradient>
  );
}

function useSeries(d: InsightsDashboard) {
  const g = defaultGranularity(d.range.days);
  return { g, cur: rollupDays(d.daily, g), prev: rollupDays(d.previousDaily, g) };
}

function Overview({ d }: { d: InsightsDashboard }) {
  const [metric, setMetric] = useState<InsightDayMetric>('followers');
  const { cur, prev } = useSeries(d);
  const label = METRICS.find((m) => m.key === metric)!.label;
  return (
    <>
      <Kpis
        d={d}
        items={[
          ['followersGained', 'New followers'],
          ['impressions', 'Impressions'],
          ['reach', 'Reach'],
          ['engagements', 'Engagements'],
          ['engagementRate', 'Engagement rate', true],
          ['profileVisits', 'Profile visits'],
          ['contentViews', 'Content views'],
          ['statusViews', 'Status views'],
        ]}
      />
      <Card
        title="Performance over time"
        sub={`${label}: solid is now, dashed is the previous period`}
      >
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: space.xs }}
        >
          {METRICS.map((m) => (
            <Pill
              key={m.key}
              label={m.label}
              on={metric === m.key}
              onPress={() => setMetric(m.key)}
              subtle
            />
          ))}
        </ScrollView>
        <LineChartM
          labels={cur.map((x) => x.date)}
          formatLabel={dayLabel}
          series={[
            { label, values: cur.map((x) => x[metric]), area: true },
            { label: 'Previous', values: prev.map((x) => x[metric]), dashed: true },
          ]}
        />
      </Card>
      <Card title="Engagement mix">
        {d.engagementMix.length ? (
          <DonutM
            centerLabel="engagements"
            items={d.engagementMix.map((m) => ({ label: m.label, value: m.count }))}
          />
        ) : (
          <Text tone="muted">No engagements in this period yet.</Text>
        )}
      </Card>
      <Card title="This period vs previous">
        {(
          [
            ['followersGained', 'New followers'],
            ['impressions', 'Impressions'],
            ['engagements', 'Engagements'],
            ['profileVisits', 'Profile visits'],
            ['statusViews', 'Status views'],
            ['commentsAndReplies', 'Comments & replies'],
          ] as const
        ).map(([k, l]) => (
          <View key={k} style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
            <Text style={{ flex: 1 }}>{l}</Text>
            <Text tone="subtle">{fmt(d.previous[k])} →</Text>
            <Text variant="bodyStrong">{fmt(d.totals[k])}</Text>
            <Change now={d.totals[k]} before={d.previous[k]} />
          </View>
        ))}
      </Card>
    </>
  );
}

const flag = (code: string) =>
  String.fromCodePoint(...[...code.toUpperCase()].map((ch) => 0x1f1e6 + ch.charCodeAt(0) - 65));

function Audience({ d }: { d: InsightsDashboard }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const { cur } = useSeries(d);
  const a = d.audience;
  return (
    <>
      <Kpis
        d={d}
        items={[
          ['followers', 'Total followers'],
          ['followersGained', 'Gained'],
          ['followersLost', 'Unfollows'],
          ['audienceGrowthPct', 'Audience growth', true],
        ]}
      />
      <Card title="Follower growth">
        <LineChartM
          labels={cur.map((x) => x.date)}
          formatLabel={dayLabel}
          series={[{ label: 'Followers', values: cur.map((x) => x.followers), area: true }]}
        />
      </Card>
      <Card title="Gained and lost">
        <BarsM
          labels={cur.map((x) => x.date)}
          formatLabel={dayLabel}
          series={[
            { label: 'Gained', values: cur.map((x) => x.followersGained), color: c.success },
            { label: 'Lost', values: cur.map((x) => -x.followersLost), color: c.danger },
          ]}
        />
      </Card>
      <Card
        title="Where your followers are"
        sub={`${fmt(a.withLocation)} of ${fmt(a.followers)} show a location publicly`}
      >
        {a.countries.length ? (
          <HBarsM
            items={a.countries
              .slice(0, 8)
              .map((x) => ({ key: x.key, label: `${flag(x.key)}  ${x.label}`, value: x.count }))}
          />
        ) : (
          <Text tone="muted">No public locations among your followers yet.</Text>
        )}
      </Card>
      <Card title="Who engages">
        <HBarsM
          color={c.success}
          items={a.segments.map((s) => ({
            key: s.key,
            label: s.label,
            value: s.count,
            note: `· ${fmt(s.interactions)}`,
          }))}
        />
      </Card>
      <Card title="When your audience is active" sub={`By day and hour, ${d.tz}`}>
        <HeatmapM grid={a.activeHours} />
      </Card>
    </>
  );
}

function ContentList({
  items,
  onOpen,
}: {
  items: InsightContent[];
  onOpen: (c: InsightContent) => void;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  if (!items.length)
    return <Text tone="muted">Nothing with views or engagement in this period.</Text>;
  return (
    <View style={{ gap: space.xs }}>
      {items.map((it, i) => (
        <Pressable
          key={it.subjectId}
          onPress={() => onOpen(it)}
          accessibilityRole="button"
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: space.md,
            paddingVertical: space.sm,
          }}
        >
          <View
            style={{
              width: 28,
              height: 28,
              borderRadius: 8,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: i === 0 ? c.accent : c.surfaceSunken,
            }}
          >
            <Text variant="label" style={{ color: i === 0 ? c.onAccent : c.textMuted }}>
              {i + 1}
            </Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text variant="bodyStrong" numberOfLines={1}>
              {it.deleted ? `Deleted ${it.subjectType}` : it.text || it.format}
            </Text>
            <Text variant="meta" tone="subtle">
              {fmt(it.impressions)} views · {fmt(it.engagements)} engagements
            </Text>
          </View>
          <Text variant="label" tone="accent">
            {it.engagementRate === null ? '–' : `${it.engagementRate}%`}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

function ContentTab({ d, onOpen }: { d: InsightsDashboard; onOpen: (c: InsightContent) => void }) {
  const h = d.highlights;
  return (
    <>
      <Kpis
        d={d}
        items={[
          ['postImpressions', 'Post impressions'],
          ['postReach', 'Post reach'],
          ['reactions', 'Likes & reactions'],
          ['commentsAndReplies', 'Comments & replies'],
          ['shares', 'Shares & reposts'],
          ['saves', 'Saves'],
        ]}
      />
      <Card title="Highlights">
        {(
          [
            ['Most liked post', h.mostLikedPost],
            ['Most viewed post', h.mostViewedPost],
            ['Most commented', h.mostCommentedPost],
            ['Most shared', h.mostSharedPost],
            ['Best video', h.bestVideo],
            ['Best status', h.bestStatus],
          ] as const
        ).map(([l, it]) => (
          <Pressable
            key={l}
            disabled={!it}
            onPress={() => it && onOpen(it)}
            style={{ flexDirection: 'row', gap: space.sm }}
          >
            <Text variant="label" tone="subtle" style={{ width: 120 }}>
              {l}
            </Text>
            <Text
              variant="label"
              numberOfLines={1}
              style={{ flex: 1 }}
              tone={it ? 'default' : 'subtle'}
            >
              {it ? it.text || it.format : 'Nothing yet'}
            </Text>
          </Pressable>
        ))}
      </Card>
      <Card title="Top posts">
        {d.topPosts.length ? (
          <ContentList items={d.topPosts} onOpen={onOpen} />
        ) : (
          <Text tone="muted">
            When you publish posts, impressions, reach, likes, comments, reposts and saves for each
            one appear here.
          </Text>
        )}
      </Card>
      <Card title="Top statuses">
        <ContentList items={d.topStatuses} onOpen={onOpen} />
      </Card>
    </>
  );
}

function ProfileTab({ d }: { d: InsightsDashboard }) {
  const { cur } = useSeries(d);
  const { theme } = useTheme();
  return (
    <>
      <Kpis
        d={d}
        items={[
          ['profileVisits', 'Profile visits'],
          ['uniqueProfileVisitors', 'Unique visitors'],
          ['profileImpressions', 'Search appearances'],
          ['followerConversion', 'Follower conversion', true],
          ['connectionRequests', 'Connection requests'],
          ['profileLinkClicks', 'Link clicks'],
        ]}
      />
      <Card title="Profile visibility">
        <LineChartM
          labels={cur.map((x) => x.date)}
          formatLabel={dayLabel}
          series={[
            { label: 'Visits', values: cur.map((x) => x.profileVisits), area: true },
            { label: 'Search appearances', values: cur.map((x) => x.profileImpressions) },
          ]}
        />
      </Card>
      {d.profileLinks.length ? (
        <Card title="What people opened">
          <HBarsM
            color={theme.colors.accentSecondary}
            items={d.profileLinks.map((l) => ({ key: l.key, label: l.label, value: l.count }))}
          />
        </Card>
      ) : null}
    </>
  );
}

function StatusTab({ d, onOpen }: { d: InsightsDashboard; onOpen: (c: InsightContent) => void }) {
  const { cur } = useSeries(d);
  return (
    <>
      <Kpis
        d={d}
        items={[
          ['statusesPublished', 'Statuses posted'],
          ['statusViews', 'Views'],
          ['uniqueStatusViewers', 'Unique viewers'],
          ['statusInteractions', 'Interactions'],
        ]}
      />
      <Card title="Status views over time">
        <LineChartM
          labels={cur.map((x) => x.date)}
          formatLabel={dayLabel}
          series={[{ label: 'Views', values: cur.map((x) => x.statusViews), area: true }]}
        />
      </Card>
      <Card title="Your statuses" sub="Tap one to see how it did">
        <ContentList items={d.topStatuses} onOpen={onOpen} />
      </Card>
    </>
  );
}

const TIER_COLORS: Record<string, [string, string]> = {
  bronze: ['#c2803e', '#f0b27a'],
  silver: ['#8e9aaf', '#dfe6f0'],
  gold: ['#d4a017', '#ffe082'],
  platinum: ['#6d5bd0', '#7ee8fa'],
};

/** Your own achievements (added by you, milestones, birthdays; docs/celebrations.md). */
function MyAchievements() {
  const { policy } = useCelebrationState();
  const { data } = useCelebrations<AchievementList>('/v1/celebrations/achievements', [
    'achievements',
  ]);
  if (!policy.achievementsEnabled) return null;
  const items = data?.items ?? [];
  return (
    <Card title="Your achievements" sub={`${items.length} on your profile`}>
      {items.slice(0, 6).map((a) => (
        <AchievementItem
          key={a.id}
          a={a}
          policy={policy}
          onPress={() =>
            router.push({ pathname: '/celebrations/achievement', params: { id: a.id } })
          }
        />
      ))}
      <Button
        title={items.length ? 'See all and add' : 'Add an achievement'}
        kind="quiet"
        icon="add"
        onPress={() => router.push(items.length ? '/celebrations' : '/celebrations/achievement')}
      />
    </Card>
  );
}

function Badges({ d }: { d: InsightsDashboard }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const earned = d.achievements.filter((a) => a.earnedAt);
  const next = d.achievements.filter((a) => !a.earnedAt);
  return (
    <>
      <MyAchievements />
      <Card title="Earned" sub={`${earned.length} achievements`}>
        {earned.length ? (
          earned.map((a) => (
            <View key={a.id} style={{ flexDirection: 'row', gap: space.md, alignItems: 'center' }}>
              <LinearGradient
                colors={TIER_COLORS[a.tier]!}
                style={{
                  width: 48,
                  height: 48,
                  borderRadius: 24,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Ionicons name="trophy" size={22} color="#fff" />
              </LinearGradient>
              <View style={{ flex: 1 }}>
                <Text variant="bodyStrong">
                  {a.title}
                  {a.inPeriod ? '  ✨' : ''}
                </Text>
                <Text variant="meta" tone="muted">
                  {a.description}
                </Text>
                <Text variant="meta" tone="subtle">
                  {a.tier} · {dayLabel(a.earnedAt!)}
                </Text>
              </View>
            </View>
          ))
        ) : (
          <Text tone="muted">Your first badge comes with your first follower.</Text>
        )}
      </Card>
      {next.length ? (
        <Card title="Up next">
          {next.map((a) => (
            <View key={a.id} style={{ gap: 4 }}>
              <Text variant="label">{a.title}</Text>
              {a.progress ? (
                <>
                  <View style={{ height: 8, borderRadius: 4, backgroundColor: c.surfaceSunken }}>
                    <View
                      style={{
                        height: 8,
                        borderRadius: 4,
                        backgroundColor: c.accent,
                        width: `${Math.min(100, (a.progress.current / a.progress.target) * 100)}%`,
                      }}
                    />
                  </View>
                  <Text variant="meta" tone="subtle">
                    {fmt(a.progress.current)} / {fmt(a.progress.target)}
                  </Text>
                </>
              ) : null}
            </View>
          ))}
        </Card>
      ) : null}
    </>
  );
}

function Sheet({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  return (
    <View style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.45)' }}>
      <View
        style={{
          maxHeight: '85%',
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
        <ScrollView contentContainerStyle={{ gap: space.md, paddingBottom: space.xl }}>
          {children}
        </ScrollView>
      </View>
    </View>
  );
}

function ContentSheet({
  content,
  onClose,
}: {
  content: InsightContent | null;
  onClose: () => void;
}) {
  const { data } = useNet<InsightContentDetail>(
    content
      ? `/v1/network/insights/content/${content.subjectType}/${content.subjectId}?tz=${encodeURIComponent(localZone())}`
      : null,
  );
  const it = data?.content ?? content;
  return (
    <Modal visible={!!content} animationType="slide" transparent onRequestClose={onClose}>
      {it ? (
        <Sheet
          title={it.subjectType === 'status' ? 'Status insights' : 'Post insights'}
          onClose={onClose}
        >
          <Text tone="muted">
            {it.deleted ? 'Deleted. Its numbers are kept.' : it.text || it.format}
          </Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
            {(
              [
                ['Impressions', it.impressions],
                ['Reach', it.reach],
                ['Likes', it.reactions],
                ['Comments', it.comments],
                ['Shares', it.shares],
                ['Saves', it.saves],
              ] as const
            ).map(([l, v]) => (
              <View key={l} style={{ width: '31%' }}>
                <Text variant="meta" tone="subtle">
                  {l}
                </Text>
                <Text variant="heading">{fmt(v)}</Text>
              </View>
            ))}
          </View>
          <Text variant="label">
            Engagement rate {it.engagementRate === null ? '–' : `${it.engagementRate}%`}
          </Text>
          {data?.timeline.length ? (
            <LineChartM
              height={170}
              labels={data.timeline.map((p) => p.at)}
              formatLabel={(l) =>
                l.includes('T') ? `${dayLabel(l)} ${l.slice(11, 16)}` : dayLabel(l)
              }
              series={[
                { label: 'Views', values: data.timeline.map((p) => p.impressions), area: true },
                { label: 'Engagements', values: data.timeline.map((p) => p.engagements) },
              ]}
            />
          ) : null}
        </Sheet>
      ) : null}
    </Modal>
  );
}

export default withSection('insights', Insights);
