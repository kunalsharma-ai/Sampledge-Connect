import { Ionicons } from '@expo/vector-icons';
import {
  CONTENT_SORTS,
  HUB_DONUTS,
  SIDE_LEAD,
  goalTitle,
  hubSections,
  sideSectionFigures,
  sideMetrics,
  sideStack,
  sideTrends,
  addDays,
  compactNumber,
  insightFormatLabel,
  type AchievementList,
  type ContentSort,
  type HubContentDetail,
  type HubContentPage,
  type HubDataSectionId,
  type HubFinding,
  type HubGroupReport,
  type HubGroupRow,
  type HubMetricId,
  type HubSectionData,
  type InsightContent,
  type InsightGoal,
  type InsightsDashboard,
} from '@sampledge/contracts';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { useEffect, useState, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { insightsQuery, localZone } from '../../lib/insights';
import { useCelebrationState, useCelebrations } from '../../state/useCelebrations';
import { useNet } from '../../state/useNetwork';
import { alpha, radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { Button } from '../Button';
import { AchievementItem } from '../Celebrations';
import { CalendarM, HBarsM, HeatmapM, LineChartM, RingM, fmt, useViz } from '../InsightCharts';
import { Glass } from '../Glass';
import { Text } from '../Text';
import { HUB_ICONS, HubTile, Look, Rise, Vivid, useVivid } from './look';
import {
  BarsCard,
  BreakdownCard,
  Card,
  EmptyNote,
  FigureRows,
  LeadCards,
  Pill,
  Sheet,
  TopLine,
  TrendCard,
  dateLabel,
  hubPath,
  longDate,
  useHub,
  useHubNet,
  type IconName,
  type Selection,
} from './parts';
import { UpdatesCard } from './updates';

/** The body of each data section on the phone. */

export function SectionBody({
  d,
  sel,
  join,
}: {
  d: HubSectionData;
  sel: Selection;
  join: ReactNode;
}) {
  const { side } = useHub();
  if (d.section === 'overview') return <Overview d={d} join={join} />;
  if (d.section === 'insights') return <Findings d={d} join={join} />;
  const ids = sideMetrics(d.section, side).filter((id) => d.metrics[id]);
  if (!ids.length) return <>{join}</>;
  const rest = [
    ...ids.slice(4),
    ...(Object.keys(d.metrics) as HubMetricId[]).filter((id) => !ids.includes(id)),
  ];
  const stack = sideStack(d.section, side);
  return (
    <>
      <LeadCards ids={ids.slice(0, 4)} values={d.metrics} />
      {d.section === 'streaks' ? <Streaks d={d} /> : null}
      <TrendCard key={d.section} metrics={sideTrends(d.section, side)} values={d.metrics} />
      <UpdatesCard key={`${d.section}-updates`} d={d} />
      {rest.length ? (
        <Card title="More figures" icon="list">
          <FigureRows ids={rest} values={d.metrics} />
        </Card>
      ) : null}
      {stack ? (
        <BarsCard
          title={stack.title}
          metrics={stack.metrics}
          values={d.metrics}
          stacked={!stack.side}
        />
      ) : null}
      {Object.entries(d.breakdowns).map(([k, b]) => (
        <BreakdownCard key={k} b={b} donut={HUB_DONUTS.has(k)} />
      ))}
      {Object.entries(d.heatmaps)
        .filter(([, h]) => h.grid.flat().some((n) => n))
        .map(([k, h]) => (
          <Card key={k} title={h.title} icon="time" sub={`By weekday and hour in ${d.tz}`}>
            <HeatmapM grid={h.grid} noun={h.noun} />
          </Card>
        ))}
      {d.calendar?.days.length ? (
        <Card title="Activity calendar" icon="calendar" sub={`${d.calendar.title} per day`}>
          <CalendarM days={d.calendar.days} noun={d.calendar.noun} />
        </Card>
      ) : null}
      {d.section === 'social' ? <ContentCard sel={sel} type="post" title="Your posts" /> : null}
      {d.section === 'content' ? (
        <>
          <Topics d={d} />
          <ContentCard sel={sel} type="all" title="All content" />
        </>
      ) : null}
      {d.section === 'stories' ? <Stories d={d} /> : null}
      {d.section === 'groups' ? <Groups d={d} sel={sel} /> : null}
      {d.section === 'rewards' ? <Rewards d={d} sel={sel} /> : null}
    </>
  );
}

// ─── overview and insights ───────────────────────────────────────────────────

function Overview({ d, join }: { d: HubSectionData; join: ReactNode }) {
  const hub = useHub();
  const { side } = hub;
  const linked = side === 'work' || d.social === 'linked';
  const leads = [...new Set([...SIDE_LEAD[side], ...sideMetrics('overview', side)])]
    .filter((id) => d.metrics[id])
    .slice(0, 4);
  return (
    <>
      {linked ? null : join}
      <LeadCards ids={leads} values={d.metrics} />
      <TrendCard metrics={sideTrends('overview', side)} values={d.metrics} />
      {linked || d.findings?.length ? (
        <Look section="insights">
          <Card
            title="Worth knowing"
            sub="Found in your own numbers"
            icon="bulb"
            onPress={() => hub.go('insights')}
          >
            {d.findings?.length ? (
              d.findings.map((f) => <Finding key={f.id} f={f} />)
            ) : (
              <EmptyNote
                icon="bulb-outline"
                title="No patterns yet"
                text="Insights show here once there is enough activity to be sure of them."
              />
            )}
          </Card>
        </Look>
      ) : null}
      <UpdatesCard d={d} />
      <GoalsStrip />
      <SectionCards d={d} linked={linked} />
      <BreakdownCard b={d.breakdowns.actions} donut />
      <BreakdownCard b={d.breakdowns.engagementMix} donut />
      {Object.entries(d.heatmaps)
        .filter(([, h]) => h.grid.flat().some((n) => n))
        .map(([k, h]) => (
          <Card key={k} title={h.title} icon="time" sub={`By weekday and hour in ${d.tz}`}>
            <HeatmapM grid={h.grid} noun={h.noun} />
          </Card>
        ))}
    </>
  );
}

/** Running goals, closest to done first, or the way to set one. */
function GoalsStrip() {
  const hub = useHub();
  const { data } = useHubNet<{ items: InsightGoal[] }>(
    `goals?tz=${encodeURIComponent(localZone())}&side=${hub.side}`,
  );
  if (!data) return null;
  const goals = data.items
    .filter((g) => g.status === 'active')
    .sort((a, b) => b.percent - a.percent)
    .slice(0, 3);
  return (
    <Look section="goals">
      <Card
        title={goals.length ? 'Goals' : 'Set a goal'}
        icon="flag"
        sub={
          goals.length
            ? 'Moved only by what you really do'
            : 'Pick a target and watch your activity move towards it'
        }
        onPress={() => hub.go('goals')}
      >
        {goals.map((g) => (
          <View
            key={g.goalId}
            style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}
          >
            <RingM percent={g.percent} size={64} stroke={8} label={`${g.percent}% done`}>
              <Text variant="label">{g.percent}%</Text>
            </RingM>
            <View style={{ flex: 1 }}>
              <Text variant="label">{goalTitle(g)}</Text>
              <Text variant="meta" tone="muted">
                {g.daysLeft} {g.daysLeft === 1 ? 'day' : 'days'} left
              </Text>
            </View>
          </View>
        ))}
      </Card>
    </Look>
  );
}

/** Needs a SampConnect Network profile before it can count anything. */
const NEEDS_PROFILE = new Set<HubDataSectionId>([
  'social',
  'audience',
  'content',
  'engagement',
  'stories',
  'networking',
]);

/** A card for every section in its own colours, with the overview's figures about it. */
function SectionCards({ d, linked }: { d: HubSectionData; linked: boolean }) {
  const hub = useHub();
  const info = new Map(hubSections(hub.side).map((s) => [s.id, s]));
  const cards = sideSectionFigures(hub.side)
    .map(({ section, ids }) => ({ section, ids: ids.filter((id) => d.metrics[id]).slice(0, 5) }))
    .sort((a, b) => Number(!a.ids.length) - Number(!b.ids.length));
  return (
    <>
      <Text variant="title" accessibilityRole="header">
        Explore every section
      </Text>
      {cards.map(({ section, ids }) => (
        <Look key={section} section={section}>
          <Rise>
            <Glass style={{ padding: 0, overflow: 'hidden' }}>
              <Pressable
                onPress={() => hub.go(section)}
                accessibilityRole="button"
                accessibilityLabel={`Open ${info.get(section)!.label}`}
              >
                <Vivid
                  section={section}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: space.md,
                    padding: space.md,
                  }}
                >
                  <Ionicons
                    name={HUB_ICONS[section]}
                    size={96}
                    color="rgba(255,255,255,0.13)"
                    style={{ position: 'absolute', right: 20, top: -14 }}
                  />
                  <HubTile section={section} size={40} />
                  <SectionTitle
                    section={section}
                    title={info.get(section)!.label}
                    text={info.get(section)!.blurb}
                  />
                </Vivid>
              </Pressable>
              <View style={{ paddingHorizontal: space.md, paddingVertical: space.xs }}>
                {ids.length ? (
                  <FigureRows ids={ids} values={d.metrics} />
                ) : (
                  <Text variant="meta" tone="muted" style={{ paddingVertical: space.sm }}>
                    {linked || !NEEDS_PROFILE.has(section)
                      ? 'Open it for its own figures and charts.'
                      : 'Starts counting once you join SampConnect Network.'}
                  </Text>
                )}
              </View>
            </Glass>
          </Rise>
        </Look>
      ))}
    </>
  );
}

function SectionTitle({
  section,
  title,
  text,
}: {
  section: HubDataSectionId;
  title: string;
  text: string;
}) {
  const { fg } = useVivid(section);
  return (
    <>
      <View style={{ flex: 1 }}>
        <Text variant="heading" style={{ color: fg }}>
          {title}
        </Text>
        <Text variant="meta" numberOfLines={2} style={{ color: fg }}>
          {text}
        </Text>
      </View>
      <Ionicons name="arrow-forward" size={20} color={fg} />
    </>
  );
}

const TONE_WORD: Record<HubFinding['tone'], string> = {
  up: 'Going up',
  down: 'Going down',
  record: 'New record',
  pattern: 'Pattern',
  idea: 'Idea to try',
};
const TONE_ICON: Record<HubFinding['tone'], IconName> = {
  up: 'trending-up',
  down: 'trending-down',
  record: 'trophy',
  pattern: 'pulse',
  idea: 'bulb',
};

function Finding({ f, full }: { f: HubFinding; full?: boolean }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const hub = useHub();
  const color =
    f.tone === 'up'
      ? c.success
      : f.tone === 'down'
        ? c.danger
        : f.tone === 'record'
          ? c.warning
          : c.accent;
  return (
    <Pressable
      onPress={() => hub.go(f.section)}
      accessibilityRole="button"
      style={{ flexDirection: 'row', gap: space.md }}
    >
      <View
        style={{
          width: 36,
          height: 36,
          borderRadius: 10,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: alpha(color, 0.15),
        }}
      >
        <Ionicons name={TONE_ICON[f.tone]} size={18} color={color} />
      </View>
      <View style={{ flex: 1, gap: 4 }}>
        <Text variant="meta" style={{ color: c.accent, fontWeight: '600' }}>
          {TONE_WORD[f.tone]}
        </Text>
        <Text variant="bodyStrong">{f.title}</Text>
        <Text variant="meta" tone="muted">
          {f.detail}
        </Text>
        {full ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {f.evidence.map((e) => (
              <View
                key={e.label}
                style={{
                  borderRadius: radius.sm,
                  paddingHorizontal: 8,
                  paddingVertical: 4,
                  backgroundColor: c.surfaceRaised,
                }}
              >
                <Text variant="meta" tone="subtle">
                  {e.label}
                </Text>
                <Text variant="label">{e.value}</Text>
              </View>
            ))}
          </View>
        ) : null}
      </View>
    </Pressable>
  );
}

function Findings({ d, join }: { d: HubSectionData; join: ReactNode }) {
  const hub = useHub();
  return (
    <>
      {d.findings?.map((f) => (
        <Look key={f.id} section={f.section}>
          <Rise>
            <Glass style={{ padding: space.lg, overflow: 'hidden' }}>
              <TopLine />
              <Finding f={f} full />
            </Glass>
          </Rise>
        </Look>
      ))}
      {d.findings?.length ? null : (
        <Card title="Found in your numbers" icon="bulb">
          <EmptyNote
            icon="bulb-outline"
            title="Nothing certain enough to say yet"
            text="An insight only shows when your own activity backs it up."
          />
        </Card>
      )}
      {hub.side === 'work' || d.social === 'linked' ? null : join}
      {d.gaps?.length ? (
        <Card title="Not enough data yet" icon="hourglass" sub="What each of these still needs">
          {d.gaps.map((g) => (
            <View key={g.id} style={{ flexDirection: 'row', gap: space.md, alignItems: 'center' }}>
              <RingM
                percent={(g.have / g.target) * 100}
                size={48}
                stroke={5}
                label={`${g.have} of ${g.target}`}
              >
                <Text variant="meta">
                  {g.have}/{g.target}
                </Text>
              </RingM>
              <View style={{ flex: 1 }}>
                <Text variant="label">{g.title}</Text>
                <Text variant="meta" tone="muted">
                  {g.need}
                </Text>
              </View>
            </View>
          ))}
        </Card>
      ) : null}
    </>
  );
}

// ─── content ─────────────────────────────────────────────────────────────────

const nameOf = (c: InsightContent) =>
  c.deleted
    ? `Deleted ${c.subjectType === 'status' ? 'story' : 'post'}`
    : c.text || `${insightFormatLabel(c.format)}, no words`;

function ContentRow({
  c: it,
  value,
  note,
  onPress,
}: {
  c: InsightContent;
  value: string;
  note: string;
  onPress: () => void;
}) {
  const { theme } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={{
        minHeight: 48,
        flexDirection: 'row',
        alignItems: 'center',
        gap: space.md,
        borderTopWidth: StyleSheet.hairlineWidth,
        borderColor: theme.colors.border,
        paddingTop: space.sm,
      }}
    >
      <View style={{ flex: 1 }}>
        <Text variant="label" numberOfLines={1}>
          {nameOf(it)}
        </Text>
        <Text variant="meta" tone="subtle">
          {it.subjectType === 'status' ? 'Story' : 'Post'} · {insightFormatLabel(it.format)}
          {it.createdAt ? ` · ${dateLabel(it.createdAt)}` : ''}
        </Text>
      </View>
      <View style={{ alignItems: 'flex-end' }}>
        <Text variant="bodyStrong">{value}</Text>
        <Text variant="meta" tone="subtle">
          {note}
        </Text>
      </View>
    </Pressable>
  );
}

function ContentCard({
  sel,
  type,
  title,
}: {
  sel: Selection;
  type: 'all' | 'post';
  title: string;
}) {
  const [sort, setSort] = useState<ContentSort>('best');
  const [kind, setKind] = useState<'all' | 'post' | 'status'>(type);
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<InsightContent | null>(null);
  useEffect(() => setPage(1), [sort, kind, sel]);
  const { data, loading } = useHubNet<HubContentPage>(
    hubPath('content', sel, `&sort=${sort}&type=${kind}&page=${page}`),
  );
  return (
    <Card title={title} icon="albums" sub="Tap one to see how it did">
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: space.xs }}
      >
        {type === 'all'
          ? (
              [
                ['all', 'All'],
                ['post', 'Posts'],
                ['status', 'Stories'],
              ] as const
            ).map(([k, l]) => (
              <Pill key={k} label={l} solid on={kind === k} onPress={() => setKind(k)} />
            ))
          : null}
        {CONTENT_SORTS.map((s) => (
          <Pill key={s.id} label={s.label} on={sort === s.id} onPress={() => setSort(s.id)} />
        ))}
      </ScrollView>
      {!data ? (
        loading ? (
          <ActivityIndicator />
        ) : (
          <Text variant="meta" tone="muted">
            This list needs a connection the first time.
          </Text>
        )
      ) : data.items.length ? (
        <>
          {data.items.map((c) => (
            <ContentRow
              key={c.subjectId}
              c={c}
              value={compactNumber(c.engagements)}
              note={`${compactNumber(c.reach)} reached`}
              onPress={() => setOpen(c)}
            />
          ))}
          {data.pages > 1 ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
              <Button
                title="Back"
                kind="quiet"
                disabled={data.page <= 1}
                onPress={() => setPage(data.page - 1)}
              />
              <Text variant="meta" tone="muted" style={{ flex: 1, textAlign: 'center' }}>
                Page {data.page} of {data.pages}
              </Text>
              <Button
                title="Next"
                kind="quiet"
                disabled={data.page >= data.pages}
                onPress={() => setPage(data.page + 1)}
              />
            </View>
          ) : null}
        </>
      ) : (
        <EmptyNote
          icon="sparkles-outline"
          title="Nothing to rank yet"
          text="Posts and stories with views or interactions in this period show here."
        />
      )}
      <ContentSheet content={open} onClose={() => setOpen(null)} />
    </Card>
  );
}

function ContentSheet({
  content,
  onClose,
}: {
  content: InsightContent | null;
  onClose: () => void;
}) {
  const { data } = useHubNet<HubContentDetail>(
    content
      ? `content/${content.subjectType}/${content.subjectId}?tz=${encodeURIComponent(localZone())}`
      : null,
  );
  const viz = useViz();
  if (!content) return null;
  const mine = data?.content.subjectId === content.subjectId ? data : undefined;
  const c = mine?.content ?? content;
  const story = c.subjectType === 'status';
  const figures: [string, string][] = [
    [story ? 'Views' : 'Impressions', fmt(c.impressions)],
    ['Reach', fmt(c.reach)],
    ['Likes', fmt(c.reactions)],
    ['Comments', fmt(c.comments)],
    ['Shares', fmt(c.shares)],
    ...((story
      ? [
          [
            'Watched to end',
            mine ? (mine.completionRate === null ? '–' : `${mine.completionRate}%`) : '…',
          ],
        ]
      : [
          ['Saves', fmt(c.saves)],
          ['Link clicks', fmt(c.linkClicks)],
          ['Followers brought', mine ? fmt(mine.follows) : '…'],
        ]) as [string, string][]),
    ['Rate', c.engagementRate === null ? '–' : `${c.engagementRate}%`],
  ];
  return (
    <Sheet title={story ? 'Story insights' : 'Post insights'} onClose={onClose}>
      <Text tone="muted">{c.deleted ? 'Deleted. Its numbers are kept.' : nameOf(c)}</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: space.md }}>
        {figures.map(([l, v]) => (
          <View key={l} style={{ width: '33%' }}>
            <Text variant="meta" tone="subtle">
              {l}
            </Text>
            <Text variant="heading">{v}</Text>
          </View>
        ))}
      </View>
      {mine?.timeline.length ? (
        <LineChartM
          height={170}
          labels={mine.timeline.map((p) => p.at)}
          formatLabel={(l) =>
            l.includes('T') ? `${dateLabel(l)} ${l.slice(11, 16)}` : dateLabel(l)
          }
          series={[
            {
              label: 'Views',
              values: mine.timeline.map((p) => p.impressions),
              area: true,
              color: viz[0],
            },
            {
              label: 'Interactions',
              values: mine.timeline.map((p) => p.engagements),
              color: viz[1],
            },
          ]}
        />
      ) : null}
    </Sheet>
  );
}

function Topics({ d }: { d: HubSectionData }) {
  return (
    <Card title="Topics" icon="pricetag" sub="Your hashtags, by the interactions their posts got">
      {d.topics?.length ? (
        <HBarsM
          items={d.topics.slice(0, 8).map((t) => ({
            key: t.tag,
            label: `#${t.tag}`,
            value: t.engagements,
            note: `in ${t.posts} ${t.posts === 1 ? 'post' : 'posts'}`,
          }))}
        />
      ) : (
        <Text variant="meta" tone="muted">
          Add hashtags to your posts to see which subjects your audience responds to.
        </Text>
      )}
    </Card>
  );
}

function Stories({ d }: { d: HubSectionData }) {
  const [open, setOpen] = useState<InsightContent | null>(null);
  const { accent } = useTheme().theme.colors;
  const stories = d.stories ?? [];
  const runs = d.storyRuns ?? [];
  return (
    <>
      <Card title="Story by story" icon="aperture">
        {stories.length ? (
          stories
            .slice(0, 20)
            .map((s) => (
              <ContentRow
                key={s.subjectId}
                c={s}
                value={`${fmt(s.views)} views`}
                note={
                  s.completionRate === null
                    ? 'completion not measured'
                    : `${s.completionRate}% to the end`
                }
                onPress={() => setOpen(s)}
              />
            ))
        ) : (
          <EmptyNote
            icon="aperture-outline"
            title="No stories with activity"
            text="Post a status: its views, replies and completion show here."
          />
        )}
      </Card>
      <Card
        title="Viewers kept"
        icon="eye"
        sub="Of those who saw the day’s first story, how many saw each next one"
      >
        {runs.length ? (
          runs.slice(0, 4).map((r) => (
            <View key={r.day} style={{ gap: 4 }}>
              <Text variant="meta" tone="muted">
                {dateLabel(r.day)}
              </Text>
              <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 4, height: 76 }}>
                {r.frames.map((f) => (
                  <View key={f.subjectId} style={{ flex: 1, maxWidth: 48, alignItems: 'center' }}>
                    <Text variant="meta">
                      {f.retained === null ? '–' : `${Math.round(f.retained)}%`}
                    </Text>
                    <View
                      style={{
                        width: '100%',
                        height: Math.max(3, (f.retained ?? 0) * 0.5),
                        borderRadius: 3,
                        backgroundColor: accent,
                      }}
                    />
                  </View>
                ))}
              </View>
            </View>
          ))
        ) : (
          <Text variant="meta" tone="muted">
            Post two or more stories on the same day to see where viewers stop.
          </Text>
        )}
      </Card>
      <ContentSheet content={open} onClose={() => setOpen(null)} />
    </>
  );
}

// ─── groups ──────────────────────────────────────────────────────────────────

function Groups({ d, sel }: { d: HubSectionData; sel: Selection }) {
  const [open, setOpen] = useState<HubGroupRow | null>(null);
  const { theme } = useTheme();
  const c = theme.colors;
  return (
    <Card
      title="Your groups and channels"
      icon="people-circle"
      sub="Groups you run have a detailed report"
    >
      {d.groups?.length ? (
        d.groups.map((g) => (
          <Pressable
            key={g.conversationId}
            disabled={!g.admin}
            onPress={() => setOpen(g)}
            accessibilityRole={g.admin ? 'button' : undefined}
            style={{ minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: space.md }}
          >
            <Ionicons
              name={g.kind === 'group' ? 'people-outline' : 'chatbubbles-outline'}
              size={20}
              color={c.textMuted}
            />
            <View style={{ flex: 1 }}>
              <Text variant="label" numberOfLines={1}>
                {g.name}
              </Text>
              <Text variant="meta" tone="subtle">
                {fmt(g.members)} members{g.admin ? ' · you run it' : ''}
              </Text>
            </View>
            <View style={{ alignItems: 'flex-end' }}>
              <Text variant="bodyStrong">{fmt(g.messages)}</Text>
              <Text variant="meta" tone="subtle">
                {fmt(g.mine)} yours
              </Text>
            </View>
            {g.admin ? (
              <Ionicons name="chevron-forward" size={16} color={c.textSubtle} />
            ) : (
              <View style={{ width: 16 }} />
            )}
          </Pressable>
        ))
      ) : (
        <EmptyNote
          icon="people-outline"
          title="You are not in a group yet"
          text="Start a group or join a community, and its activity shows here."
        />
      )}
      {open ? <GroupSheet g={open} sel={sel} onClose={() => setOpen(null)} /> : null}
    </Card>
  );
}

function GroupSheet({ g, sel, onClose }: { g: HubGroupRow; sel: Selection; onClose: () => void }) {
  const { data, loading } = useHubNet<HubGroupReport>(hubPath(`groups/${g.conversationId}`, sel));
  return (
    <Sheet title={g.name} onClose={onClose}>
      <Text variant="meta" tone="muted">
        For its admins only. Members are counted, never named.
      </Text>
      {!data ? (
        loading ? (
          <ActivityIndicator />
        ) : (
          <Text tone="muted">
            This report isn’t available. Your workspace may have switched group reports off.
          </Text>
        )
      ) : (
        <>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: space.md }}>
            {(
              [
                ['Members', fmt(data.members)],
                ['New members', fmt(data.newMembers)],
                ['Messages', fmt(data.messages)],
                ['People who wrote', fmt(data.posters)],
                ['Reactions', fmt(data.reactions)],
                ['Calls', fmt(data.calls)],
                [
                  'Saw the latest message',
                  data.readLatestPct === null ? '–' : `${data.readLatestPct}%`,
                ],
              ] as const
            ).map(([l, v]) => (
              <View key={l} style={{ width: '50%' }}>
                <Text variant="meta" tone="subtle">
                  {l}
                </Text>
                <Text variant="heading">{v}</Text>
              </View>
            ))}
          </View>
          {data.messages && data.range.days > 1 ? (
            <LineChartM
              height={160}
              labels={data.daily.map((_, i) => addDays(data.range.from, i))}
              formatLabel={(l) => dateLabel(l)}
              series={[{ label: 'Messages', values: data.daily, area: true }]}
            />
          ) : null}
          <Text variant="label">How members take part</Text>
          <HBarsM
            items={data.spread.map((s) => ({ key: s.key, label: s.label, value: s.count }))}
          />
          {data.messages ? (
            <>
              <Text variant="label">When the group is active</Text>
              <HeatmapM grid={data.heat} noun="messages" />
            </>
          ) : null}
        </>
      )}
    </Sheet>
  );
}

// ─── streaks and rewards ─────────────────────────────────────────────────────

function Streaks({ d }: { d: HubSectionData }) {
  const streaks = (d.streaks ?? []).filter((s) => s.longest);
  const missions = d.missions ?? [];
  const { theme } = useTheme();
  return (
    <>
      <Card title="Your streaks" icon="flame" onPress={() => router.push('/streaks')}>
        {streaks.length ? (
          streaks.map((s) => (
            <View
              key={s.kind}
              style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}
            >
              <RingM
                percent={
                  s.nextMilestone ? (s.current / s.nextMilestone) * 100 : s.current ? 100 : 0
                }
                size={52}
                stroke={6}
                color={s.color}
                label={`${s.title}: ${s.current} days`}
              >
                <Text>{s.emoji}</Text>
              </RingM>
              <View style={{ flex: 1 }}>
                <Text variant="label">{s.title}</Text>
                <Text variant="meta" tone="muted">
                  {s.current} now · {s.longest} at best
                </Text>
                {s.nextMilestone && s.current ? (
                  <Text variant="meta" tone="subtle">
                    {s.nextMilestone - s.current} more to {s.nextMilestone} days
                  </Text>
                ) : null}
              </View>
            </View>
          ))
        ) : (
          <EmptyNote
            icon="flame-outline"
            title="No streak yet"
            text="Share a status, post, play or comment two days in a row to start one."
          />
        )}
      </Card>
      {missions.length ? (
        <Card
          title="Today’s challenges"
          icon="checkmark-done"
          sub={`${missions.filter((m) => m.done).length} of ${missions.length} done`}
        >
          {missions.map((m) => (
            <View key={m.id} style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
              {m.done ? (
                <Ionicons name="checkmark-circle" size={20} color={theme.colors.success} />
              ) : (
                <Text>{m.emoji}</Text>
              )}
              <Text variant="label" tone={m.done ? 'subtle' : 'default'} style={{ flex: 1 }}>
                {m.title}
              </Text>
              <Text variant="meta" tone="subtle">
                {Math.min(m.progress, m.goal)}/{m.goal}
              </Text>
            </View>
          ))}
        </Card>
      ) : null}
    </>
  );
}

const TIER_COLORS: Record<string, [string, string]> = {
  bronze: ['#c2803e', '#f0b27a'],
  silver: ['#87a093', '#d9eae1'],
  gold: ['#d4a017', '#ffe082'],
  platinum: ['#098557', '#ffcf54'],
};

function Rewards({ d, sel }: { d: HubSectionData; sel: Selection }) {
  const badges = d.badges ?? [];
  return (
    <>
      <Card title="Your badges" icon="trophy" sub={`${badges.length} earned`}>
        {badges.length ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: space.md }}>
            {badges.map((b) => (
              <View
                key={b.id}
                accessible
                accessibilityLabel={`${b.title}. ${b.description}`}
                style={{ width: '33%', alignItems: 'center', gap: 2, paddingHorizontal: 4 }}
              >
                <Text style={{ fontSize: 28, lineHeight: 36 }}>{b.emoji}</Text>
                <Text variant="meta" numberOfLines={2} style={{ textAlign: 'center' }}>
                  {b.title}
                </Text>
                {b.earnedAt ? (
                  <Text variant="meta" tone="subtle">
                    {dateLabel(b.earnedAt)}
                  </Text>
                ) : null}
              </View>
            ))}
          </View>
        ) : (
          <EmptyNote
            icon="trophy-outline"
            title="Your first badge is close"
            text="Badges come from real activity: a 3-day streak, your first post, your first win."
          />
        )}
      </Card>
      {d.social === 'linked' ? <Milestones sel={sel} /> : null}
      <MyAchievements />
    </>
  );
}

/** Audience milestones (docs/insights.md → Achievements). */
function Milestones({ sel }: { sel: Selection }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const { data } = useNet<InsightsDashboard>(`/v1/network/insights?${insightsQuery(sel)}`);
  if (!data?.achievements.length) return null;
  const list = [...data.achievements].sort((a, b) => Number(!!b.earnedAt) - Number(!!a.earnedAt));
  return (
    <Card title="Audience milestones" icon="ribbon" sub="Followers, visits and views, all time">
      {list.map((a) => (
        <View key={a.id} style={{ flexDirection: 'row', gap: space.md, alignItems: 'center' }}>
          {a.earnedAt ? (
            <LinearGradient
              colors={TIER_COLORS[a.tier]!}
              style={{
                width: 44,
                height: 44,
                borderRadius: 22,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Ionicons name="trophy" size={20} color="#fff" />
            </LinearGradient>
          ) : (
            <RingM
              percent={a.progress ? (a.progress.current / a.progress.target) * 100 : 0}
              size={44}
              stroke={5}
              label={`${a.title}: ${a.progress?.current ?? 0} of ${a.progress?.target ?? 0}`}
            >
              <Ionicons name="lock-closed" size={15} color={c.textSubtle} />
            </RingM>
          )}
          <View style={{ flex: 1 }}>
            <Text variant="label">{a.title}</Text>
            <Text variant="meta" tone="subtle">
              {a.earnedAt
                ? longDate(a.earnedAt)
                : a.progress
                  ? `${fmt(a.progress.current)} of ${fmt(a.progress.target)}`
                  : ''}
            </Text>
          </View>
        </View>
      ))}
    </Card>
  );
}

/** Your own achievements (added by you, milestones, birthdays; docs/celebrations.md). */
function MyAchievements() {
  const { policy } = useCelebrationState();
  const { data } = useCelebrations<AchievementList>('/v1/celebrations/achievements', [
    'achievements',
  ]);
  if (!policy.achievementsEnabled) return null;
  const items = data?.items ?? [];
  return (
    <Card title="Your achievements" icon="medal" sub={`${items.length} on your profile`}>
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
