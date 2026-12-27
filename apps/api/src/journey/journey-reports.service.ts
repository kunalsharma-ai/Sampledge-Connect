import { Injectable } from '@nestjs/common';
import {
  JOURNEY_MOODS,
  addDays,
  dayDiff,
  daysByHabit,
  habitPeriod,
  journeyDays,
  rate,
  sumDays,
  type HabitDay,
  type JournalFields,
  type JourneyAnalytics,
  type JourneyCounts,
  type JourneyWrapped,
} from '@sampledge/contracts';
import { z } from 'zod';
import { AppError, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { renderPdf } from '../documents/pdf.js';
import { toCsv, toXlsx, type Sheet } from '../insights/report.js';
import { JourneyStore, habitOut, type Me } from './journey-store.js';

const RangeSchema = z.object({ from: z.iso.date(), to: z.iso.date() });
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const TYPES = {
  pdf: 'application/pdf',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  csv: 'text/csv; charset=utf-8',
} as const;

/** Reports of My Journey, worked out from the saved days when asked for. Nothing is estimated. */
@Injectable()
export class JourneyReports {
  constructor(private readonly store: JourneyStore) {}

  private range(q: Record<string, unknown>) {
    const r = parse(RangeSchema, { from: q.from, to: q.to });
    if (r.to < r.from) throw new AppError('VALIDATION_FAILED', 'The end is before the start');
    if (dayDiff(r.from, r.to) > 731)
      throw new AppError('VALIDATION_FAILED', 'Choose two years at most');
    return r;
  }
  private async counted(me: Me, from: string, to: string) {
    const rows = await this.store
      .t(me.o)
      .journey_events.find(
        { userId: me.o.userId, off: false, day: { $gte: from, $lte: to } },
        { projection: { xp: 1, counts: 1, key: 1, title: 1, icon: 1, day: 1 } },
      )
      .sort({ day: 1 })
      .toArray();
    const sum: Required<Pick<JourneyCounts, 'goal' | 'milestone' | 'focus_minutes' | 'habit'>> & {
      xp: number;
    } = { goal: 0, milestone: 0, focus_minutes: 0, habit: 0, xp: 0 };
    for (const r of rows) {
      sum.xp += r.xp;
      for (const k of ['goal', 'milestone', 'focus_minutes', 'habit'] as const)
        sum[k] += r.counts[k] ?? 0;
    }
    return { rows, sum };
  }

  async analytics(ctx: TenantContext, q: Record<string, unknown>): Promise<JourneyAnalytics> {
    return this.build(await this.store.me(ctx), this.range(q));
  }
  private async build(
    me: Me,
    { from, to }: { from: string; to: string },
  ): Promise<JourneyAnalytics> {
    const t = this.store.t(me.o);
    const span = dayDiff(from, to) + 1;
    const earlier = addDays(from, -span);
    const rest = me.prefs.restDays;
    const [docs, days, active, events, moods] = await Promise.all([
      this.store.habits(me.o),
      this.store.days(me.o, earlier, to),
      t.journey_goals.countDocuments({ userId: me.o.userId, status: 'active' }),
      this.counted(me, from, to),
      t.journey_notes
        .find(
          { userId: me.o.userId, kind: 'journal', key: { $gte: from, $lte: to } },
          { projection: { key: 1, 'data.mood': 1, 'data.energy': 1 } },
        )
        .sort({ key: 1 })
        .toArray(),
    ]);
    const habits = docs.map(habitOut);
    const by = daysByHabit(days);
    const rows = journeyDays(habits, by, from, to, me.today, rest);
    const now = sumDays(rows);
    const week = Array.from({ length: 7 }, () => ({ planned: 0, done: 0 }));
    let run = 0;
    let longest = 0;
    for (const r of rows) {
      const w = week[new Date(`${r.date}T00:00:00Z`).getUTCDay()]!;
      w.planned += r.planned;
      w.done += r.done;
      if (r.done) longest = Math.max(longest, ++run);
      else if (r.planned && r.date !== me.today) run = 0;
    }
    const best = week
      .map((w, day) => ({ day, rate: rate(w.done, w.planned) }))
      .filter((w): w is { day: number; rate: number } => w.rate !== null && w.rate > 0)
      .sort((a, b) => b.rate - a.rate)[0];
    const per = habits
      .map((h) => ({
        habitId: h.habitId,
        name: h.name,
        icon: h.icon,
        color: h.color,
        categoryId: h.categoryId,
        ...habitPeriod(h, by.get(h.habitId), from, to, me.today, rest),
      }))
      .filter((h) => h.planned > 0);
    return {
      from,
      to,
      days: rows,
      ...now,
      before: sumDays(journeyDays(habits, by, earlier, addDays(from, -1), me.today, rest)),
      bestWeekday: best ?? null,
      habits: per
        .map(({ categoryId, ...h }) => {
          void categoryId;
          return h;
        })
        .sort((a, b) => b.done - a.done),
      categories: me.prefs.categories
        .map((c) => {
          const own = per.filter((h) => h.categoryId === c.id);
          return {
            id: c.id,
            name: c.name,
            color: c.color,
            planned: own.reduce((n, h) => n + h.planned, 0),
            done: own.reduce((n, h) => n + h.done, 0),
          };
        })
        .filter((c) => c.planned > 0),
      goals: { reached: events.sum.goal, milestones: events.sum.milestone, active },
      focusMinutes: events.sum.focus_minutes,
      xp: events.sum.xp,
      moods: moods.map((m) => {
        const d = m.data as Partial<JournalFields>;
        return {
          date: m.key,
          mood: JOURNEY_MOODS.find((x) => x.id === d.mood)?.value ?? null,
          energy: d.energy ?? null,
        };
      }),
      longest,
    };
  }

  /** The year as it really was, from what was counted. */
  async wrapped(ctx: TenantContext, value: string): Promise<JourneyWrapped> {
    const me = await this.store.me(ctx);
    const year = Number(value);
    const thisYear = Number(me.today.slice(0, 4));
    if (!Number.isInteger(year) || year < 2020 || year > thisYear)
      throw new AppError('VALIDATION_FAILED', 'Choose a year that has begun');
    const [from, to] = [`${year}-01-01`, `${year}-12-31`];
    const t = this.store.t(me.o);
    const [a, events, last, journalDays] = await Promise.all([
      this.build(me, { from, to }),
      this.counted(me, from, to),
      this.counted(me, `${year - 1}-01-01`, `${year - 1}-12-31`),
      t.journey_notes.countDocuments({
        userId: me.o.userId,
        kind: 'journal',
        key: { $gte: from, $lte: to },
      }),
    ]);
    const months = Array.from({ length: 12 }, (_, i) => {
      const m = `${year}-${String(i + 1).padStart(2, '0')}`;
      return { month: i + 1, ...sumDays(a.days.filter((d) => d.date.startsWith(m))) };
    });
    const top = [...months].sort((x, y) => y.done - x.done)[0]!;
    return {
      year,
      complete: year < thisYear,
      habitsDone: a.done,
      activeDays: a.days.filter((d) => d.done > 0).length,
      longestStreak: a.longest,
      goalsReached: a.goals.reached,
      milestones: a.goals.milestones,
      focusMinutes: a.focusMinutes,
      journalDays,
      xp: a.xp,
      badges: me.profile.badges
        .filter((b) => b.at.toISOString().startsWith(String(year)))
        .map((b) => b.id),
      months,
      bestMonth: top.done ? top.month : null,
      topHabits: a.habits
        .slice(0, 5)
        .map((h) => ({ name: h.name, icon: h.icon, color: h.color, done: h.done })),
      bigMoments: events.rows
        .filter((e) => /^(goal|milestone|challenge|streak):/.test(e.key))
        .sort((x, y) => Number(y.key.startsWith('goal:')) - Number(x.key.startsWith('goal:')))
        .slice(0, 8)
        .sort((x, y) => x.day.localeCompare(y.day))
        .map((e) => ({ title: e.title, date: e.day, icon: e.icon })),
      lastYear:
        last.sum.habit || last.sum.goal
          ? { habitsDone: last.sum.habit, goalsReached: last.sum.goal }
          : null,
    };
  }

  async report(ctx: TenantContext, q: Record<string, unknown>) {
    const format = q.format as keyof typeof TYPES;
    if (!Object.hasOwn(TYPES, String(format)))
      throw new AppError('VALIDATION_FAILED', 'Choose PDF, Excel or CSV');
    const me = await this.store.me(ctx);
    const r = this.range(q);
    const [a, goals, days] = await Promise.all([
      this.build(me, r),
      this.store.goals(me.o),
      format === 'pdf' ? ([] as HabitDay[]) : this.store.days(me.o, r.from, r.to),
    ]);
    const pct = (d: number, p: number) => (p ? `${rate(d, p)}%` : '-');
    const facts: [string, string][] = [
      ['Period', `${a.from} to ${a.to}`],
      ['Habit days done', `${a.done} of ${a.planned} (${pct(a.done, a.planned)})`],
      ['The period before', `${a.before.done} of ${a.before.planned}`],
      ['Longest run of active days', String(a.longest)],
      ['Best weekday', a.bestWeekday ? WEEKDAYS[a.bestWeekday.day]! : '-'],
      ['Goals reached', String(a.goals.reached)],
      ['Milestones reached', String(a.goals.milestones)],
      ['Focus time', `${a.focusMinutes} minutes`],
    ];
    const open = goals.filter((g) => g.status !== 'archived');
    const tables = {
      Habits: {
        columns: ['Habit', 'Done', 'Planned', 'Rate', 'Longest run'],
        rows: a.habits.map((h) => [h.name, h.done, h.planned, pct(h.done, h.planned), h.longest]),
      },
      Categories: {
        columns: ['Category', 'Done', 'Planned', 'Rate'],
        rows: a.categories.map((c) => [c.name, c.done, c.planned, pct(c.done, c.planned)]),
      },
      Goals: {
        columns: ['Goal', 'Status', 'Milestones', 'Target date'],
        rows: open.map((g) => [
          g.title,
          { active: 'Active', paused: 'Paused', done: 'Reached', archived: '' }[g.status],
          `${g.milestones.filter((m) => m.done).length} of ${g.milestones.length}`,
          g.targetDate ?? '-',
        ]),
      },
    };
    const name = `My Journey ${a.from} to ${a.to}.${format}`;
    if (format === 'pdf') {
      const widths: Record<keyof typeof tables, number[]> = {
        Habits: [40, 13, 15, 13, 19],
        Categories: [52, 16, 16, 16],
        Goals: [46, 16, 18, 20],
      };
      const body = await renderPdf(
        {
          title: 'My Journey',
          subtitle: `${a.from} to ${a.to}`,
          eyebrow: 'Personal report',
          orgName: '',
          appName: 'SampConnect',
          logo: null,
          brand: '#10b981',
          language: 'en',
          facts,
          blocks: (Object.keys(tables) as (keyof typeof tables)[]).flatMap((k) =>
            tables[k].rows.length
              ? [
                  { kind: 'heading' as const, text: k },
                  {
                    kind: 'table' as const,
                    columns: tables[k].columns,
                    widths: widths[k],
                    rows: tables[k].rows.map((x) => x.map(String)),
                  },
                ]
              : [],
          ),
          footer: 'Made for you by SampConnect. Only you can create this report.',
          watermark: null,
          author: 'SampConnect',
          subject: 'My Journey',
        },
        'modern',
      );
      return { name, type: TYPES.pdf, body };
    }
    const nameOf = new Map(a.habits.map((h) => [h.habitId, h.name]));
    const sheets: Sheet[] = [
      { name: 'Summary', rows: [['My Journey'], ...facts] },
      ...Object.entries(tables).map(([k, v]) => ({ name: k, rows: [v.columns, ...v.rows] })),
      {
        name: 'Days',
        rows: [['Date', 'Planned', 'Done'], ...a.days.map((d) => [d.date, d.planned, d.done])],
      },
      {
        name: 'Records',
        rows: [
          ['Date', 'Habit', 'Value', 'Target', 'Done', 'Note'],
          ...days
            .sort((x, y) => x.date.localeCompare(y.date))
            .map((d) => [
              d.date,
              nameOf.get(d.habitId) ?? '',
              d.value,
              d.target,
              d.done
                ? 'Yes'
                : d.mark === 'rest'
                  ? 'Rest'
                  : d.mark === 'protected'
                    ? 'Protected'
                    : 'No',
              d.note,
            ]),
        ],
      },
    ];
    return { name, type: TYPES[format], body: format === 'csv' ? toCsv(sheets) : toXlsx(sheets) };
  }
}
