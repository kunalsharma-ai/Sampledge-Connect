import {
  LIVE_ANALYTICS_DAYS,
  liveAudienceLabel,
  liveCategoryLabel,
  liveCount,
  liveDuration,
  type LiveAnalytics,
  type LiveExplore,
  type LiveMinePage,
  type LiveReport,
  type LiveTotals,
} from '@sampledge/contracts';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { confirmThen } from '../../lib/confirm';
import { useAttempt, useLiveData, useLiveSend } from '../../state/useLive';
import { radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { Button } from '../Button';
import { Chips } from '../Chips';
import { HBarsM, LineChartM } from '../InsightCharts';
import { SmallButton } from '../NetworkBits';
import { Text } from '../Text';
import { AchievementSheet } from './LiveAchievement';
import { SummaryCard } from './LiveBits';
import { ListState, LiveBox, PastRow, LiveSection, liveTo, liveWhen } from './LiveCards';

/** Your own broadcasts and their numbers. Only you see them. */

export function MySessions() {
  const got = useLiveData<LiveMinePage>('/mine');
  const send = useLiveSend();
  const { error, run } = useAttempt();
  const [more, setMore] = useState<LiveMinePage | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const first = got.data?.items ?? [];
  const items = [
    ...first,
    ...(more?.items ?? []).filter((m) => !first.some((d) => d.liveId === m.liveId)),
  ];
  const next = more ? more.next : got.data?.next;
  return (
    <View style={{ gap: space.md }}>
      <ListState
        of={got}
        what="your broadcasts"
        empty={
          !items.length && {
            title: 'No broadcasts yet',
            body: 'After you go live, the numbers of each broadcast are here. Only you see them.',
          }
        }
      />
      {error ? <Text tone="danger">{error}</Text> : null}
      {items.map((s) => (
        <LiveBox key={s.liveId}>
          <Pressable
            onPress={() => setOpen(open === s.liveId ? null : s.liveId)}
            accessibilityRole="button"
            accessibilityState={{ expanded: open === s.liveId }}
            style={{ gap: 3 }}
          >
            <Text variant="bodyStrong">{s.title}</Text>
            <Text variant="meta" tone="muted">
              {liveWhen(s.startedAt)}, {liveAudienceLabel(s.audience)}
            </Text>
            <Text variant="meta" tone="muted">
              {liveDuration(s.durationSeconds)}, {liveCount(s.uniqueViewers)} watched,{' '}
              {liveCount(s.comments)} comments, {liveCount(s.reactionTotal)} reactions
            </Text>
          </Pressable>
          {open === s.liveId ? (
            <>
              <SummaryCard s={s} />
              <Report id={s.liveId} />
              <View style={styles.wrap}>
                {s.replayId ? (
                  <SmallButton
                    icon="play"
                    title="Replay"
                    onPress={() => liveTo.replay(s.replayId!)}
                  />
                ) : null}
                <SmallButton
                  kind="danger"
                  title="Delete"
                  onPress={() =>
                    confirmThen(
                      'Delete this broadcast?',
                      'Its numbers, comments, viewer list and recording are erased. This can’t be undone.',
                      'Delete',
                      () =>
                        void run(async () => {
                          await send('DELETE', `/${s.liveId}`);
                          setMore(null);
                          await got.reload();
                        }),
                    )
                  }
                />
              </View>
            </>
          ) : null}
        </LiveBox>
      ))}
      {next ? (
        <Button
          title="Show more"
          kind="quiet"
          onPress={() =>
            void run(async () => {
              const p = await send<LiveMinePage>('GET', `/mine?before=${encodeURIComponent(next)}`);
              setMore({ items: [...(more?.items ?? []), ...p.items], next: p.next });
            })
          }
        />
      ) : null}
    </View>
  );
}

/** What you watched, for you only; kept while "Keep what I watched" is on in Explore. */
export function Watched() {
  const got = useLiveData<LiveExplore>('/explore');
  const watched = got.data?.watched ?? [];
  return (
    <View>
      {watched.map((p) => (
        <PastRow key={p.liveId} past={p} />
      ))}
      <ListState
        of={got}
        what="what you watched"
        icon="time-outline"
        empty={
          !watched.length && {
            title: 'Nothing here yet',
            body: got.data?.prefs.history
              ? 'Broadcasts you watched appear here once they are over. Only you see this.'
              : 'You switched this off in Explore, under What Explore shows me.',
          }
        }
      />
    </View>
  );
}

function Report({ id }: { id: string }) {
  const [share, setShare] = useState(false);
  const got = useLiveData<LiveReport>(`/${id}/report`);
  const r = got.data;
  if (!r) return <ListState of={got} what="its numbers" />;
  return (
    <View style={{ gap: space.lg }}>
      <Button icon="trophy-outline" title="Share your achievement" onPress={() => setShare(true)} />
      {share ? (
        <AchievementSheet
          of={{
            title: r.summary.title,
            startedAt: r.summary.startedAt,
            numbers: r.summary,
            first: r.first,
          }}
          onClose={() => setShare(false)}
        />
      ) : null}
      {r.timeline.length > 1 ? (
        <LiveSection title="People watching, minute by minute">
          <LineChartM
            labels={r.timeline.map((t) => String(t.minute))}
            series={[{ label: 'Watching', values: r.timeline.map((t) => t.viewers), area: true }]}
            formatLabel={(m) => `${m} min`}
          />
        </LiveSection>
      ) : null}
      {r.summary.uniqueViewers ? (
        <LiveSection
          title="How long people stayed"
          hint="Percent of viewers who stayed at least this part of the broadcast"
        >
          <HBarsM
            items={r.retention.map((v, i) => ({
              key: String(i),
              label: `${i * 10}% of it`,
              value: v,
            }))}
          />
        </LiveSection>
      ) : null}
      {r.polls.map((p, i) => (
        <LiveSection key={i} title={p.question} hint={`${p.voters} answered`}>
          <HBarsM
            items={p.options.map((o, n) => ({
              key: String(n),
              label: o.correct ? `${o.text} (right answer)` : o.text,
              value: o.votes,
            }))}
          />
        </LiveSection>
      ))}
      {r.battles.length ? (
        <LiveSection title="Battles">
          {r.battles.map((b, i) => (
            <Text key={i}>
              {b.names[0]} {b.votes[0]}, {b.names[1]} {b.votes[1]}.{' '}
              {b.winner ? `${b.winner} won.` : 'A draw.'}
            </Text>
          ))}
        </LiveSection>
      ) : null}
      {r.questions.length ? (
        <LiveSection title="Questions people asked">
          {r.questions.map((q, i) => (
            <View key={i}>
              <Text>{q.text}</Text>
              <Text variant="meta" tone="muted">
                {q.votes} votes{q.answered ? ', answered' : ''}
              </Text>
            </View>
          ))}
        </LiveSection>
      ) : null}
    </View>
  );
}

function change(now: number, before: number): string {
  if (!before) return now ? 'None the period before' : 'Same as before';
  const p = Math.round(((now - before) / before) * 100);
  return p === 0 ? 'Same as before' : `${p > 0 ? '+' : '−'}${Math.abs(p)}% from before`;
}
const TILES: [string, keyof LiveTotals, boolean?][] = [
  ['Broadcasts', 'broadcasts'],
  ['Viewers', 'viewers'],
  ['Most at once', 'peak'],
  ['Total watch time', 'watchSeconds', true],
  ['Average watch time', 'averageWatchSeconds', true],
  ['Time on air', 'liveSeconds', true],
  ['New followers', 'newFollowers'],
  ['Comments', 'comments'],
  ['Questions', 'questions'],
  ['Reactions', 'reactions'],
  ['Poll voters', 'pollVoters'],
  ['Replay views', 'replayViews'],
];

export function MyNumbers() {
  const c = useTheme().theme.colors;
  const [days, setDays] = useState('30');
  const got = useLiveData<LiveAnalytics>(`/analytics?days=${days}`);
  const { data } = got;
  return (
    <View style={{ gap: space.lg }}>
      <Chips
        label="Time"
        options={LIVE_ANALYTICS_DAYS.map((d) => ({ key: String(d), label: `${d} days` }))}
        selected={[days]}
        onToggle={setDays}
      />
      <ListState
        of={got}
        what="your numbers"
        icon="stats-chart-outline"
        empty={
          !data?.sessions.length && {
            title: 'No broadcasts in this time',
            body: 'Your viewers, watch time and followers appear here after you go live.',
          }
        }
      />
      {data?.sessions.length ? (
        <>
          <View style={styles.wrap}>
            {TILES.map(([label, k, time]) => (
              <View key={k} accessible style={[styles.tile, { backgroundColor: c.surfaceRaised }]}>
                <Text variant="heading">
                  {time ? liveDuration(data.now[k]) : liveCount(data.now[k])}
                </Text>
                <Text variant="meta">{label}</Text>
                <Text variant="meta" tone="muted">
                  {change(data.now[k], data.before[k])}
                </Text>
              </View>
            ))}
          </View>
          {data.sessions.length > 1 ? (
            <LiveSection title="Viewers of each broadcast">
              <LineChartM
                labels={data.sessions.map((s) => s.startedAt)}
                series={[
                  {
                    label: 'Viewers',
                    values: data.sessions.map((s) => s.uniqueViewers),
                    area: true,
                  },
                ]}
                formatLabel={(d) =>
                  new Date(d).toLocaleDateString([], { day: 'numeric', month: 'short' })
                }
              />
            </LiveSection>
          ) : null}
          <LiveSection title="Viewers by category">
            <HBarsM
              items={data.categories.map((x) => ({
                key: x.id,
                label: liveCategoryLabel(x.id),
                value: x.viewers,
                note: `in ${x.broadcasts}`,
              }))}
            />
          </LiveSection>
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  tile: { flexGrow: 1, flexBasis: '45%', borderRadius: radius.md, padding: space.md, gap: 2 },
});
