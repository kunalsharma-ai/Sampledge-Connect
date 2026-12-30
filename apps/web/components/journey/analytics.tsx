'use client';
import * as React from 'react';
import { Download } from 'lucide-react';
import {
  SCORE_PARTS,
  addDays,
  dayDiff,
  rate,
  weekStartOf,
  type JourneyAnalytics,
} from '@sampledge/contracts';
import { Button, useToast } from '@sampledge/ui';
import { useJourneyData, useJourneyFiles, type Journey } from '@/lib/journey';
import { dayText } from '@/lib/calendy';
import { minutesText } from './focus';
import {
  Bar,
  Card,
  Chips,
  Columns,
  Field,
  Heat,
  Line,
  Page,
  Ring,
  Tabs,
  Waiting,
  WEEKDAYS,
  fieldClass,
  plural,
  shortDay,
} from './ui';

const SPANS = [
  { id: 'day', name: 'Today' },
  { id: 'week', name: 'Week' },
  { id: 'month', name: 'Month' },
  { id: 'year', name: 'Year' },
  { id: 'own', name: 'My dates' },
] as const;
type Span = (typeof SPANS)[number]['id'];
function useSpan(j: Journey, first: Span) {
  const { today } = j.s;
  const [span, setSpan] = React.useState<Span>(first);
  const [own, setOwn] = React.useState({ from: addDays(today, -89), to: today });
  const from =
    span === 'day'
      ? today
      : span === 'week'
        ? addDays(today, -6)
        : span === 'month'
          ? addDays(today, -29)
          : span === 'year'
            ? addDays(today, -364)
            : own.from;
  const to = span === 'own' ? own.to : today;
  const pick = (
    <div className="flex flex-wrap items-end gap-3">
      <Tabs label="Period" value={span} onChange={setSpan} tabs={SPANS} />
      {span === 'own' ? (
        <>
          <Field label="From">
            <input
              type="date"
              max={own.to}
              min={addDays(own.to, -730)}
              value={own.from}
              onChange={(e) =>
                e.target.value &&
                e.target.value <= own.to &&
                setOwn({ ...own, from: e.target.value })
              }
              className={fieldClass}
            />
          </Field>
          <Field label="To">
            <input
              type="date"
              min={own.from}
              max={today}
              value={own.to}
              onChange={(e) =>
                e.target.value &&
                e.target.value >= own.from &&
                e.target.value <= today &&
                setOwn({ ...own, to: e.target.value })
              }
              className={fieldClass}
            />
          </Field>
        </>
      ) : null}
    </div>
  );
  return { from, to, pick, span };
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
  const { from, to, pick } = useSpan(j, 'month');
  const got = useJourneyData<JourneyAnalytics>(j, `/analytics?from=${from}&to=${to}`);
  const [table, setTable] = React.useState(false);
  const a = got.data;
  const now = a ? rate(a.done, a.planned) : null;
  const was = a ? rate(a.before.done, a.before.planned) : null;
  const rows = a ? grouped(a.days, s.prefs.weekStart) : [];
  const fact = (n: React.ReactNode, t: string) => (
    <div className="jy-card flex flex-col-reverse p-4">
      <dt className="text-meta text-text-muted">{t}</dt>
      <dd className="font-display text-h2 font-extrabold tabular-nums text-text">{n}</dd>
    </div>
  );
  return (
    <Page title="Progress Analytics" text="Counted from what you recorded. Rest days are left out.">
      {pick}
      {!a ? (
        <Waiting error={got.error} retry={got.reload} />
      ) : (
        <div
          className="flex flex-col gap-4 transition-opacity"
          style={{ opacity: got.fresh ? 1 : 0.6 }}
          data-testid="analytics"
        >
          <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {fact(
              now === null ? '–' : `${now}%`,
              was === null || now === null
                ? 'of planned habit days done'
                : `done, ${now === was ? 'same as' : `${now > was ? '▲' : '▼'} ${Math.abs(now - was)} points against`} the period before`,
            )}
            {fact(plural(a.longest, 'day'), 'longest streak in this period')}
            {fact(a.goals.reached, `goals reached, ${plural(a.goals.milestones, 'milestone')}`)}
            {fact(minutesText(a.focusMinutes * 60), 'of focus')}
          </dl>
          <div className="grid gap-4 xl:grid-cols-2">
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
              <Line label="Percent of planned habits done over time" rows={rows} />
            </Card>
          </div>
          {a.days.length > 6 ? (
            <Card title="Every day" hint="Darker means more of the day’s plan was done.">
              <Heat days={a.days} weekStart={s.prefs.weekStart} />
            </Card>
          ) : null}
          <div className="grid gap-4 xl:grid-cols-2">
            <Card title="Categories">
              {a.categories.length ? (
                <ul className="flex flex-col gap-3">
                  {a.categories.map((c) => {
                    const p = rate(c.done, c.planned) ?? 0;
                    return (
                      <li key={c.id}>
                        <p className="flex justify-between gap-2 text-label font-normal text-text">
                          <span className="truncate">{c.name}</span>
                          <span className="tabular-nums text-text-muted">
                            {c.done} of {c.planned}, {p}%
                          </span>
                        </p>
                        <Bar value={p} color={c.color} label={c.name} className="mt-1" />
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="text-meta text-text-muted">Nothing planned in this period.</p>
              )}
            </Card>
            <Card title="Habits">
              <ul className="flex flex-col gap-3">
                {a.habits.map((h) => {
                  const p = rate(h.done, h.planned);
                  return (
                    <li key={h.habitId} className="flex items-center gap-3">
                      <Ring value={p} size={44} width={5} color={h.color} label={h.name}>
                        <span aria-hidden>{h.icon}</span>
                      </Ring>
                      <span className="min-w-0 flex-1 truncate text-label font-normal text-text">
                        {h.name}
                      </span>
                      <span className="text-end text-meta tabular-nums text-text-muted">
                        {h.done} of {h.planned}
                        <br />
                        best {plural(h.longest, 'day')}
                      </span>
                    </li>
                  );
                })}
              </ul>
              {!a.habits.length ? (
                <p className="text-meta text-text-muted">Nothing planned in this period.</p>
              ) : null}
            </Card>
          </div>
          {a.moods.some((m) => m.mood) ? (
            <Card title="Mood from your journal" hint="5 is great, 1 is hard. Only you see this.">
              <Line
                label="Mood over time"
                min={1}
                max={5}
                color="#8b5cf6"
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
          <Button
            variant="ghost"
            size="sm"
            className="self-start"
            aria-expanded={table}
            onClick={() => setTable(!table)}
          >
            {table ? 'Hide the table' : 'Show the numbers as a table'}
          </Button>
          {table ? (
            <div className="jy-card max-h-96 overflow-auto">
              <table className="w-full text-label font-normal">
                <thead className="sticky top-0 bg-surface text-start text-text-muted">
                  <tr>
                    <th className="p-2 ps-4 text-start">Day</th>
                    <th className="p-2 text-end">Planned</th>
                    <th className="p-2 pe-4 text-end">Done</th>
                  </tr>
                </thead>
                <tbody>
                  {[...a.days].reverse().map((d) => (
                    <tr key={d.date} className="border-t border-border tabular-nums text-text">
                      <td className="p-2 ps-4">{shortDay(d.date)}</td>
                      <td className="p-2 text-end">{d.planned}</td>
                      <td className="p-2 pe-4 text-end">{d.done}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
        </div>
      )}
    </Page>
  );
}
function ScoreCard({ j }: { j: Journey }) {
  const { score } = j.s;
  return (
    <Card
      title="Personal Growth Score"
      hint="What it is made of. You choose the weights in Settings. Parts without anything to measure are left out. It is a personal measure of your own records, not a medical or psychological one."
    >
      <div className="flex flex-wrap items-center gap-6">
        <Ring
          value={score.total}
          size={120}
          width={12}
          color="#0d9488"
          to="#0ea5e9"
          label="Personal Growth Score"
        >
          <span className="font-display text-h1 font-extrabold tabular-nums text-text">
            {score.total ?? '–'}
          </span>
        </Ring>
        <ul className="grid min-w-0 flex-1 basis-72 gap-3 sm:grid-cols-2">
          {score.parts.map((p) => {
            const x = SCORE_PARTS.find((y) => y.id === p.id)!;
            return (
              <li key={p.id}>
                <p className="flex justify-between text-label font-normal text-text">
                  <span>{x.name}</span>
                  <span className="tabular-nums text-text-muted">
                    {p.value === null ? 'not used' : `${Math.round(p.value)} × ${p.weight}`}
                  </span>
                </p>
                <Bar value={p.value ?? 0} color="#0d9488" label={x.name} className="my-1 !h-1.5" />
                <p className="text-meta text-text-subtle">{x.how}</p>
              </li>
            );
          })}
        </ul>
      </div>
    </Card>
  );
}
export function ReportsPage({ j }: { j: Journey }) {
  const { from, to, pick } = useSpan(j, 'month');
  const files = useJourneyFiles();
  const { toast } = useToast();
  const [format, setFormat] = React.useState<'pdf' | 'xlsx' | 'csv'>('pdf');
  const [busy, setBusy] = React.useState(false);
  return (
    <Page title="Reports" text="Your progress as a file to keep, print or show a coach.">
      <Card
        title="Make a report"
        hint={`${shortDay(from)} to ${shortDay(to)}, ${plural(dayDiff(from, to) + 1, 'day')}`}
      >
        <div className="flex flex-col items-start gap-5">
          {pick}
          <Chips
            label="File"
            value={format}
            onChange={setFormat}
            options={[
              { id: 'pdf', name: 'PDF' },
              { id: 'xlsx', name: 'Excel' },
              { id: 'csv', name: 'CSV' },
            ]}
          />
          <p className="max-w-prose text-label font-normal text-text-muted">
            It has your habits, streaks, goals, milestones, categories and focus time. Your journal
            is never in it.
          </p>
          <Button
            variant="secondary"
            loading={busy}
            disabled={!j.online}
            onClick={async () => {
              setBusy(true);
              try {
                await files.save(
                  `report?from=${from}&to=${to}&format=${format}`,
                  `my-journey-${from}-${to}.${format}`,
                );
              } catch (e) {
                toast({ title: (e as Error).message, tone: 'danger' });
              }
              setBusy(false);
            }}
          >
            <Download /> Download
          </Button>
        </div>
      </Card>
    </Page>
  );
}
