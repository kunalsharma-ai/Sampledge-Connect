import {
  HUB_FIGURES,
  HUB_POST_KIND_INFO,
  INSIGHT_PERIODS,
  INSIGHT_PERIOD_LABEL,
  addDaysYmd,
  hubFigureChange,
  hubFigureText,
  type HubFigureId,
  type HubHome,
  type HubInsightFile,
  type HubInsights,
} from '@sampledge/contracts';
import { useState, type ReactNode } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { insightsQuery } from '../../lib/insights';
import { todayYmd, useCalendy } from '../../state/useCalendy';
import { useHubActions, useHubRead } from '../../state/useCommunityHub';
import { weights, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { EmptyState } from '../../ui/EmptyState';
import { DatePick } from '../Calendy';
import { HBarsM, LineChartM } from '../InsightCharts';
import { dateLabel, ready, type Selection } from '../insights/parts';
import { Text } from '../Text';
import { Choice } from '../voice/VoiceBits';
import { ChannelIcon, HubCard, PillButton, count, openPost, tryTo } from './HubBits';
import { LogoLoader } from '../AnimatedLogo';

const GROUPS = [
  ['audience', 'Followers'],
  ['content', 'Posts and engagement'],
  ['channels', 'Channels'],
] as const;
const orUnknown = (n: number | null) => (n === null ? 'Unavailable' : n.toLocaleString('en'));
const sum = (l: number[]) => l.reduce((a, b) => a + b, 0);

/** Channel analytics: what really happened inside the company's channels. */
export function HubInsightsPage({ home }: { home: HubHome }) {
  const c = useTheme().theme.colors;
  const act = useHubActions();
  const { prefs } = useCalendy();
  const [sel, setSel] = useState<Selection>({ period: 'last_30_days' });
  const [channelId, setChannelId] = useState('');
  const [saving, setSaving] = useState<HubInsightFile | null>(null);
  const today = todayYmd(new Date());
  const query = `${insightsQuery(sel)}${channelId ? `&channelId=${channelId}` : ''}`;
  const { data: d, missing } = useHubRead<HubInsights>(ready(sel) ? `/insights?${query}` : null);
  const save = async (format: HubInsightFile) => {
    setSaving(format);
    await tryTo(act.saveInsights(query, format), 'Couldn’t make the file');
    setSaving(null);
  };
  return (
    <ScrollView
      contentContainerStyle={{ padding: space.lg, gap: space.md, paddingBottom: 110 }}
      testID="hub-insights"
    >
      <Text tone="muted">
        Only what happened inside your company’s channels. Numbers from social media are on the
        Social media page and are never mixed in.
      </Text>
      <Choice
        label="Period"
        value={sel.period}
        options={INSIGHT_PERIODS.map((p) => ({ id: p, label: INSIGHT_PERIOD_LABEL[p] }))}
        onChange={(period) =>
          setSel(
            period === 'custom' ? { period, from: addDaysYmd(today, -13), to: today } : { period },
          )
        }
      />
      {sel.period === 'custom' ? (
        <>
          <DatePick
            label="From"
            value={sel.from ?? today}
            onChange={(from) => setSel({ ...sel, from })}
            prefs={prefs}
          />
          <DatePick
            label="To"
            value={sel.to ?? today}
            min={sel.from}
            onChange={(to) => setSel({ ...sel, to })}
            prefs={prefs}
          />
        </>
      ) : null}
      <Choice
        label="Channel"
        value={channelId}
        options={[
          { id: '', label: 'Every channel you look after' },
          ...home.channels
            .filter((x) => x.can.manage)
            .map((x) => ({ id: x.channelId, label: x.name })),
        ]}
        onChange={setChannelId}
      />
      <View style={{ flexDirection: 'row', gap: space.sm }}>
        {(['xlsx', 'pdf'] as const).map((f) => (
          <PillButton
            key={f}
            icon="download-outline"
            title={saving === f ? 'Making it…' : f === 'pdf' ? 'PDF' : 'Excel'}
            label={`Download as ${f === 'pdf' ? 'PDF' : 'Excel'}`}
            disabled={!d || !!saving}
            onPress={() => void save(f)}
          />
        ))}
      </View>
      {d ? (
        <Numbers d={d} onChannel={setChannelId} />
      ) : missing ? (
        <EmptyState
          icon="cloud-offline"
          title="Couldn’t load the numbers"
          body="Check your connection."
        />
      ) : (
        <LogoLoader color={c.accent} style={{ marginTop: space.xl }} />
      )}
    </ScrollView>
  );
}

function Figure({ id, d }: { id: HubFigureId; d: HubInsights }) {
  const c = useTheme().theme.colors;
  const f = d.figures[id];
  const info = HUB_FIGURES.find((x) => x.id === id)!;
  const change = hubFigureChange(id, f);
  return (
    <View style={{ flexBasis: '47%', flexGrow: 1 }}>
      <HubCard style={{ gap: 2 }}>
        <Text variant="meta" tone="muted">
          {info.label}
        </Text>
        <Text
          variant={f.value === null ? 'label' : 'title'}
          tone={f.value === null ? 'subtle' : 'default'}
        >
          {hubFigureText(id, f.value)}
        </Text>
        {change ? (
          <Text
            variant="meta"
            style={{
              color: change.good === null ? c.textMuted : change.good ? c.success : c.danger,
            }}
          >
            {change.direction ? change.text : 'No change'}
          </Text>
        ) : null}
      </HubCard>
    </View>
  );
}

function Panel({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <HubCard style={{ gap: space.md }}>
      <View>
        <Text variant="heading">{title}</Text>
        {note ? (
          <Text variant="meta" tone="subtle">
            {note}
          </Text>
        ) : null}
      </View>
      {children}
    </HubCard>
  );
}
const Nothing = ({ text = 'Nothing in this period.' }: { text?: string }) => (
  <Text tone="subtle" style={{ textAlign: 'center', paddingVertical: space.md }}>
    {text}
  </Text>
);

function Numbers({ d, onChannel }: { d: HubInsights; onChannel: (id: string) => void }) {
  const [meaning, setMeaning] = useState(false);
  const days = d.followersDaily.map((_, i) => addDaysYmd(d.range.from, i));
  // Days before the first count are unknown, not zero: the line starts where counting did.
  const first = d.followersDaily.findIndex((v) => v !== null);
  const engaged = d.daily.reactions.map((v, i) => v + d.daily.comments[i]!);
  return (
    <>
      <Text variant="meta" tone="subtle">
        {dateLabel(d.range.from)} to {dateLabel(d.range.to)}, compared with{' '}
        {dateLabel(d.range.compareFrom)} to {dateLabel(d.range.compareTo)}.
        {d.followersSince
          ? ` New and lost followers are counted since ${dateLabel(d.followersSince)}.`
          : ''}
      </Text>
      {GROUPS.map(([g, label]) =>
        g === 'channels' && d.channel ? null : (
          <View key={g} style={{ gap: space.sm }}>
            <Text variant="heading">{label}</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
              {HUB_FIGURES.filter((f) => f.group === g).map((f) => (
                <Figure key={f.id} id={f.id} d={d} />
              ))}
            </View>
          </View>
        ),
      )}
      <Panel title="Followers day by day">
        {first < 0 || days.length - first < 2 ? (
          <Nothing text="Shows once followers were counted on two days." />
        ) : (
          <LineChartM
            labels={days.slice(first)}
            formatLabel={(x) => dateLabel(x)}
            series={[
              { label: 'Followers', values: d.followersDaily.slice(first).map((v) => v ?? 0) },
            ]}
          />
        )}
      </Panel>
      <Panel title="Views and engagement">
        {days.length > 1 && sum(d.daily.views) + sum(engaged) ? (
          <LineChartM
            labels={days}
            formatLabel={(x) => dateLabel(x)}
            series={[
              { label: 'Views', values: d.daily.views },
              { label: 'Reactions and comments', values: engaged },
            ]}
          />
        ) : (
          <Nothing text={days.length > 1 ? undefined : 'Choose more than one day to see a line.'} />
        )}
      </Panel>
      {d.channel ? null : (
        <Panel title="Channel by channel">
          {d.channels.map((x) => (
            <Pressable
              key={x.channel.channelId}
              onPress={() => onChannel(x.channel.channelId)}
              accessibilityRole="button"
              accessibilityLabel={`Numbers of ${x.channel.name}`}
              style={{ flexDirection: 'row', gap: space.md, alignItems: 'center' }}
            >
              <ChannelIcon channel={x.channel} size={34} />
              <View style={{ flex: 1 }}>
                <Text variant="label" style={{ fontWeight: weights.semibold }}>
                  {x.channel.name}
                </Text>
                <Text variant="meta" tone="muted">
                  {x.followers === null ? 'Followers unavailable' : count(x.followers, 'follower')}{' '}
                  · new {orUnknown(x.gained)} · lost {orUnknown(x.lost)} · {x.active} active
                </Text>
                <Text variant="meta" tone="muted">
                  {count(x.posts, 'post')} · {count(x.views, 'view')} · {x.engagement} engagement
                </Text>
              </View>
            </Pressable>
          ))}
        </Panel>
      )}
      <Panel title="Posts people engaged with most" note="Reactions, comments and shares together">
        {d.topPosts.length ? (
          d.topPosts.map((p) => (
            <Pressable
              key={p.postId}
              onPress={() => openPost(p.postId)}
              accessibilityRole="button"
              style={{ gap: 2 }}
            >
              <Text numberOfLines={2}>{p.text || HUB_POST_KIND_INFO[p.kind].label}</Text>
              <Text variant="meta" tone="subtle">
                {p.author.name} in {p.channel.name} · {count(p.views, 'view')} ·{' '}
                {count(p.reactions, 'reaction')} · {count(p.comments, 'comment')} ·{' '}
                {count(p.shares, 'share')}
              </Text>
            </Pressable>
          ))
        ) : (
          <Nothing />
        )}
      </Panel>
      <Panel
        title="Who takes part, by department"
        note="In percent: people who saw, reacted, voted, commented or posted"
      >
        {d.departments.length ? (
          <HBarsM
            items={d.departments.map((x) => ({
              key: x.departmentId,
              label: x.name,
              value: x.people ? Math.round((x.active / x.people) * 100) : 0,
              note: `% (${x.active} of ${x.people})`,
            }))}
          />
        ) : (
          <Nothing text="No departments are set up yet." />
        )}
      </Panel>
      <Panel title="Kinds of posts">
        {d.kinds.length ? (
          <HBarsM
            items={d.kinds.map((k) => ({
              key: k.kind,
              label: HUB_POST_KIND_INFO[k.kind].label,
              value: k.posts,
            }))}
          />
        ) : (
          <Nothing />
        )}
      </Panel>
      <View style={{ flexDirection: 'row' }}>
        <PillButton
          icon="information-circle-outline"
          title="What the numbers mean"
          onPress={() => setMeaning(!meaning)}
        />
      </View>
      {meaning ? (
        <HubCard style={{ gap: space.md }}>
          {HUB_FIGURES.map((f) => (
            <View key={f.id}>
              <Text variant="label" style={{ fontWeight: weights.semibold }}>
                {f.label}
              </Text>
              <Text variant="label" tone="muted">
                {f.hint}
              </Text>
            </View>
          ))}
        </HubCard>
      ) : null}
    </>
  );
}
