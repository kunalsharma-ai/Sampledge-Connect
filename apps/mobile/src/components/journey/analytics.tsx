import {
  SCORE_PARTS,
  addDays,
  dayDiff,
  weekStartOf,
  type JourneyAnalytics,
} from '@sampledge/contracts';
import { useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { dayText } from '../../state/useCalendy';
import { useJourneyData, useJourneyFiles, type Journey } from '../../state/useJourney';
import { space } from '../../theme/themes';
import { Text } from '../Text';
import { minutesText } from './focus';
import {
  Bar,
  Card,
  Choose,
  Columns,
  Field,
  Heat,
  JDate,
  Line,
  Page,
  Problem,
  Ring,
  SaveRow,
  Small,
  Tabs,
  Trend,
  WEEKDAYS,
  Waiting,
  plural,
  shortDay,
  useCardStyle,
  useRun,
} from './kit';

const rate = (done: number, planned: number) =>
  planned ? Math.round((done / planned) * 100) : null;
const SPANS = [
  { id: 'day', name: 'Today', days: 1 },
  { id: 'week', name: 'Week', days: 7 },
  { id: 'month', name: 'Month', days: 30 },
  { id: 'year', name: 'Year', days: 365 },
  { id: 'own', name: 'My dates', days: 0 },
] as const;
type Span = (typeof SPANS)[number]['id'];
function useSpan(j: Journey) {
  const { today, prefs } = j.s;
  const [span, setSpan] = useState<Span>('month');
  const [own, setOwn] = useState({ from: addDays(today, -89), to: today });
  const from =
    span === 'own' ? own.from : addDays(today, 1 - SPANS.find((x) => x.id === span)!.days);
  const to = span === 'own' ? own.to : today;
  const pick = (
    <>
      <Tabs value={span} onChange={setSpan} tabs={SPANS} />
      {span === 'own' ? (
        <>
          <JDate
            label="From"
            value={own.from}
            weekStart={prefs.weekStart}
            onChange={(d) =>
              d <= own.to && d >= addDays(own.to, -730) && setOwn({ ...own, from: d })
            }
          />
          <JDate
            label="To"
            value={own.to}
            min={own.from}
            weekStart={prefs.weekStart}
            onChange={(d) => d >= own.from && d <= today && setOwn({ ...own, to: d })}
          />
        </>
      ) : null}
    </>
  );
  return { from, to, pick };
}
/** Days, or weeks and months when there are too many days to read. */
function grouped(days: JourneyAnalytics['days'], weekStart: number) {
  const by = days.length > 180 ? 'month' : days.length > 45 ? 'week' : 'day';
  const m = new Map<string, { planned: number; done: number }>();
  for (const d of days) {
    const k =
      by === 'day'
        ? d.date
        : by === 'week'
          ? weekStartOf(d.date, weekStart)
          : `${d.date.slice(0, 7)}-01`;
    const x = m.get(k) ?? { planned: 0, done: 0 };
    m.set(k, { planned: x.planned + d.planned, done: x.done + d.done });
  }
  const name = (k: string) => (by === 'month' ? dayText(k, { month: 'short' }) : shortDay(k));
  return [...m].map(([k, v]) => {
    const p = rate(v.done, v.planned);
    return {
      id: k,
      label: name(k),
      done: v.done,
      value: p,
      tip: `${by === 'week' ? 'Week of ' : ''}${name(k)}: ${v.done} of ${v.planned} done${p === null ? '' : `, ${p}%`}`,
    };
  });
}
export function AnalyticsPage({ j }: { j: Journey }) {
  const { s } = j;
  const box = useCardStyle();
  const { from, to, pick } = useSpan(j);
  const got = useJourneyData<JourneyAnalytics>(j, `/analytics?from=${from}&to=${to}`);
  const [table, setTable] = useState(false);
  const a = got.data;
  const now = a ? rate(a.done, a.planned) : null;
  const was = a ? rate(a.before.done, a.before.planned) : null;
  const rows = a ? grouped(a.days, s.prefs.weekStart) : [];
  const fact = (n: ReactNode, t: string) => (
    <View style={[box, styles.fact]}>
      <Text variant="title" numberOfLines={1} adjustsFontSizeToFit>
        {n}
      </Text>
      <Text variant="meta" tone="muted">
        {t}
      </Text>
    </View>
  );
  return (
    <Page title="Progress Analytics" text="Counted from what you recorded. Rest days are left out.">
      {pick}
      {!a ? (
        <Waiting error={got.error} retry={() => void got.reload()} />
      ) : (
        <View style={{ gap: space.md, opacity: got.fresh ? 1 : 0.6 }} testID="analytics">
          <View style={styles.facts}>
            {fact(
              now === null ? '–' : `${now}%`,
              was === null || now === null
                ? 'of planned habit days done'
                : `done, ${now === was ? 'same as' : `${now > was ? '▲' : '▼'} ${Math.abs(now - was)} points against`} the period before`,
            )}
            {fact(plural(a.longest, 'day'), 'longest streak in this period')}
            {fact(a.goals.reached, `goals reached, ${plural(a.goals.milestones, 'milestone')}`)}
            {fact(minutesText(a.focusMinutes * 60), 'of focus')}
          </View>
          <Card title="Habit days done">
            <Columns
              label="Habit days done over time"
              rows={rows.map((r) => ({ ...r, value: r.done }))}
            />
          </Card>
          <Card
            title="Share of the plan"
            hint={
              a.bestWeekday
                ? `${WEEKDAYS[a.bestWeekday.day]} is your best day, ${a.bestWeekday.rate}% done`
                : undefined
            }
          >
            <Trend label="Percent of planned habits done over time" rows={rows} />
          </Card>
          {a.days.length > 6 ? (
            <Card title="Every day" hint="Darker means more of the day’s plan was done.">
              <Heat days={a.days} weekStart={s.prefs.weekStart} />
            </Card>
          ) : null}
          <Card title="Categories">
            {a.categories.map((x) => {
              const p = rate(x.done, x.planned) ?? 0;
              return (
                <View key={x.id} style={{ gap: 4 }}>
                  <Line>
                    <Text variant="label" style={{ flex: 1 }} numberOfLines={1}>
                      {x.name}
                    </Text>
                    <Text variant="meta" tone="muted">
                      {x.done} of {x.planned}, {p}%
                    </Text>
                  </Line>
                  <Bar value={p} color={x.color} label={x.name} />
                </View>
              );
            })}
            {!a.categories.length ? (
              <Text variant="meta" tone="muted">
                Nothing planned in this period.
              </Text>
            ) : null}
          </Card>
          <Card title="Habits">
            {a.habits.map((h) => (
              <Line key={h.habitId}>
                <Ring
                  value={rate(h.done, h.planned)}
                  size={44}
                  width={5}
                  color={h.color}
                  label={h.name}
                >
                  <Text>{h.icon}</Text>
                </Ring>
                <Text variant="label" style={{ flex: 1 }} numberOfLines={2}>
                  {h.name}
                </Text>
                <View style={{ alignItems: 'flex-end' }}>
                  <Text variant="meta" tone="muted">
                    {h.done} of {h.planned}
                  </Text>
                  <Text variant="meta" tone="muted">
                    best {plural(h.longest, 'day')}
                  </Text>
                </View>
              </Line>
            ))}
            {!a.habits.length ? (
              <Text variant="meta" tone="muted">
                Nothing planned in this period.
              </Text>
            ) : null}
          </Card>
          {a.moods.some((m) => m.mood) ? (
            <Card title="Mood from your journal" hint="5 is great, 1 is hard. Only you see this.">
              <Trend
                label="Mood over time"
                min={1}
                max={5}
                color="#bd6236"
                rows={a.moods.map((m) => ({
                  id: m.date,
                  label: shortDay(m.date),
                  value: m.mood,
                  tip: `${shortDay(m.date)}: mood ${m.mood ?? 'not written'}${m.energy ? `, energy ${m.energy}` : ''}`,
                }))}
              />
            </Card>
          ) : null}
          <ScoreCard j={j} />
          <Small
            title={table ? 'Hide the table' : 'Show the numbers as a table'}
            onPress={() => setTable(!table)}
          />
          {table ? (
            <Card>
              <Line>
                <Text variant="meta" tone="muted" style={{ flex: 1 }}>
                  Day
                </Text>
                <Text variant="meta" tone="muted" style={styles.cell}>
                  Planned
                </Text>
                <Text variant="meta" tone="muted" style={styles.cell}>
                  Done
                </Text>
              </Line>
              {[...a.days]
                .reverse()
                .slice(0, 120)
                .map((d) => (
                  <Line key={d.date}>
                    <Text variant="label" style={{ flex: 1 }}>
                      {shortDay(d.date)}
                    </Text>
                    <Text variant="label" style={styles.cell}>
                      {d.planned}
                    </Text>
                    <Text variant="label" style={styles.cell}>
                      {d.done}
                    </Text>
                  </Line>
                ))}
              {a.days.length > 120 ? (
                <Text variant="meta" tone="muted">
                  The last 120 days. A report has all of them.
                </Text>
              ) : null}
            </Card>
          ) : null}
        </View>
      )}
    </Page>
  );
}
const TEAL = '#0d9488';
function ScoreCard({ j }: { j: Journey }) {
  const { score } = j.s;
  return (
    <Card
      title="Personal Growth Score"
      hint="What it is made of. You choose the weights in Settings. Parts without anything to measure are left out. It is a personal measure of your own records, not a medical or psychological one."
    >
      <View style={{ alignItems: 'center' }}>
        <Ring
          value={score.total}
          size={120}
          width={12}
          color={TEAL}
          to="#63ab89"
          label="Personal Growth Score"
        >
          <Text variant="display">{score.total ?? '–'}</Text>
        </Ring>
      </View>
      {score.parts.map((p) => {
        const x = SCORE_PARTS.find((y) => y.id === p.id)!;
        return (
          <View key={p.id} style={{ gap: 3 }}>
            <Line>
              <Text variant="label" style={{ flex: 1 }}>
                {x.name}
              </Text>
              <Text variant="meta" tone="muted">
                {p.value === null ? 'not used' : `${Math.round(p.value)} × ${p.weight}`}
              </Text>
            </Line>
            <Bar value={p.value ?? 0} color={TEAL} label={x.name} height={5} />
            <Text variant="meta" tone="subtle">
              {x.how}
            </Text>
          </View>
        );
      })}
    </Card>
  );
}
const FORMATS = [
  { id: 'pdf', name: 'PDF', type: 'application/pdf' },
  {
    id: 'xlsx',
    name: 'Excel',
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  },
  { id: 'csv', name: 'CSV', type: 'text/csv' },
] as const;
export function ReportsPage({ j }: { j: Journey }) {
  const { from, to, pick } = useSpan(j);
  const files = useJourneyFiles();
  const { run, busy, problem } = useRun();
  const [format, setFormat] = useState<(typeof FORMATS)[number]['id']>('pdf');
  return (
    <Page title="Reports" text="Your progress as a file to keep, print or show a coach.">
      <Card
        title="Make a report"
        hint={`${shortDay(from)} to ${shortDay(to)}, ${plural(dayDiff(from, to) + 1, 'day')}`}
      >
        {pick}
        <Field label="File">
          <Choose label="File" value={format} onChange={setFormat} options={FORMATS} />
        </Field>
        <Text variant="label" tone="muted">
          It has your habits, streaks, goals, milestones, categories and focus time. Your journal is
          never in it.
        </Text>
        <Problem text={problem} />
        <SaveRow
          title="Save or send the report"
          busy={busy}
          disabled={!j.online}
          onSave={() =>
            void run(
              files.save(
                `report?from=${from}&to=${to}&format=${format}`,
                `my-journey-${from}-${to}.${format}`,
                FORMATS.find((f) => f.id === format)!.type,
              ),
            )
          }
        />
      </Card>
    </Page>
  );
}
const styles = StyleSheet.create({
  facts: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  fact: { flexBasis: '46%', flexGrow: 1, padding: space.lg, gap: 2 },
  cell: { width: 64, textAlign: 'right' },
});
