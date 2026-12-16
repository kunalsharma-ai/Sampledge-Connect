import { Injectable } from '@nestjs/common';
import {
  ACTIVE_TASK_STATUSES,
  TASK_PRIORITIES,
  TASK_STATUSES,
  WorkReportQuerySchema,
  tenantCan,
  type WorkReport,
} from '@sampledge/contracts';
import { parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { WorkStore } from '../integrations/collections.js';
import type { ApprovalDoc, TaskDoc } from '../integrations/docs.js';
import { BoardsService } from './boards.service.js';
import { waitingOn } from './approvals.service.js';

const DAY = 86_400_000;
const ACTIVE = new Set<string>(ACTIVE_TASK_STATUSES);
const median = (xs: number[]) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return Math.round((s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2) * 10) / 10;
};
const dayKey = (d: Date) => d.toISOString().slice(0, 10);

/**
 * Reports for the Tasks & Approvals hub (docs/work.md): counts, on-time rate, cycle time,
 * a created/completed trend, workload per person, time logged and approval turnaround.
 * "me" covers what the person is on; "team" adds their boards (and everything for admins).
 */
@Injectable()
export class WorkReportService {
  constructor(
    private readonly store: WorkStore,
    private readonly boards: BoardsService,
  ) {}

  async report(ctx: TenantContext, query: unknown): Promise<WorkReport> {
    const q = parse(WorkReportQuerySchema, query);
    const w = this.store.for(ctx.tenantId);
    const to = new Date();
    const from = new Date(to.getTime() - q.days * DAY);
    const admin = tenantCan(ctx, 'work.manage');

    const mine = [
      { assigneeIds: ctx.userId },
      { createdBy: ctx.userId },
      { watcherIds: ctx.userId },
    ];
    let taskFilter: Record<string, unknown>;
    if (q.boardId) {
      await this.boards.load(ctx, q.boardId);
      taskFilter = { boardId: q.boardId };
    } else if (q.who === 'team') {
      if (admin) taskFilter = {};
      else {
        const boards = await w.work_boards
          .find({ memberIds: ctx.userId }, { projection: { _id: 1 } })
          .toArray();
        taskFilter = { $or: [...mine, { boardId: { $in: boards.map((b) => b._id) } }] };
      }
    } else taskFilter = { $or: mine };

    const tasks = (await w.tasks
      .find(taskFilter, {
        projection: {
          status: 1,
          priority: 1,
          labels: 1,
          assigneeIds: 1,
          createdAt: 1,
          completedAt: 1,
          dueAt: 1,
          archivedAt: 1,
        },
        limit: 10_000,
      })
      .toArray()) as TaskDoc[];

    const now = to.getTime();
    const weekEnd = now + 7 * DAY;
    const byStatus: Record<string, number> = Object.fromEntries(TASK_STATUSES.map((s) => [s, 0]));
    const byPriority: Record<string, number> = Object.fromEntries(
      TASK_PRIORITIES.map((p) => [p, 0]),
    );
    const labels = new Map<string, number>();
    const people = new Map<
      string,
      { open: number; done: number; overdue: number; timeLoggedMinutes: number }
    >();
    const person = (u: string) => {
      let p = people.get(u);
      if (!p) people.set(u, (p = { open: 0, done: 0, overdue: 0, timeLoggedMinutes: 0 }));
      return p;
    };
    const trend = new Map<string, { created: number; completed: number }>();
    for (let t = from.getTime(); t <= now; t += DAY)
      trend.set(dayKey(new Date(t)), { created: 0, completed: 0 });

    let open = 0;
    let done = 0;
    let overdue = 0;
    let dueThisWeek = 0;
    let createdInRange = 0;
    let completedInRange = 0;
    let onTime = 0;
    let withDue = 0;
    const cycle: number[] = [];
    for (const t of tasks) {
      const active = ACTIVE.has(t.status);
      const late = active && t.dueAt && t.dueAt.getTime() < now;
      if (!t.archivedAt) {
        byStatus[t.status] = (byStatus[t.status] ?? 0) + 1;
        if (active) byPriority[t.priority] = (byPriority[t.priority] ?? 0) + 1;
        if (active) open++;
        if (late) overdue++;
        if (active && t.dueAt && t.dueAt.getTime() >= now && t.dueAt.getTime() <= weekEnd)
          dueThisWeek++;
        for (const l of t.labels ?? []) if (active) labels.set(l, (labels.get(l) ?? 0) + 1);
        for (const u of t.assigneeIds) {
          const p = person(u);
          if (active) p.open++;
          if (late) p.overdue++;
        }
      }
      if (t.status === 'done') done++;
      if (t.createdAt >= from) {
        createdInRange++;
        const k = trend.get(dayKey(t.createdAt));
        if (k) k.created++;
      }
      if (t.status === 'done' && t.completedAt && t.completedAt >= from) {
        completedInRange++;
        const k = trend.get(dayKey(t.completedAt));
        if (k) k.completed++;
        cycle.push((t.completedAt.getTime() - t.createdAt.getTime()) / 3_600_000);
        if (t.dueAt) {
          withDue++;
          // Done by the end of the due day counts as on time.
          if (t.completedAt.getTime() <= t.dueAt.getTime() + DAY - 1) onTime++;
        }
        for (const u of t.assigneeIds) person(u).done++;
      }
    }

    const time = await w.work_activity
      .aggregate<{ _id: string; minutes: number }>([
        {
          $match: {
            targetKind: 'task',
            action: 'time_logged',
            at: { $gte: from },
            targetId: { $in: tasks.map((t) => t._id) },
          },
        },
        { $group: { _id: '$actorId', minutes: { $sum: '$minutes' } } },
      ])
      .toArray();
    let timeLogged = 0;
    for (const r of time) {
      timeLogged += r.minutes;
      if (q.who === 'team' || r._id === ctx.userId) person(r._id).timeLoggedMinutes += r.minutes;
    }

    // Approvals.
    const involved = [
      { requesterId: ctx.userId },
      { approverIds: ctx.userId },
      { watcherIds: ctx.userId },
    ];
    const approvals = (await w.approvals
      .find(q.who === 'team' && admin ? {} : { $or: involved }, { limit: 10_000 })
      .toArray()) as ApprovalDoc[];
    const cats = new Map<string, number>();
    let pending = 0;
    let approved = 0;
    let rejected = 0;
    let changes = 0;
    let waitingOnMe = 0;
    const turnaround: number[] = [];
    for (const a of approvals) {
      if (a.status === 'pending') pending++;
      if (a.status === 'changes_requested') changes++;
      if (waitingOn(a).includes(ctx.userId)) waitingOnMe++;
      if (a.createdAt < from) continue;
      cats.set(a.category, (cats.get(a.category) ?? 0) + 1);
      if (a.status === 'approved') approved++;
      if (a.status === 'rejected') rejected++;
      if (a.decidedAt && (a.status === 'approved' || a.status === 'rejected'))
        turnaround.push((a.decidedAt.getTime() - a.createdAt.getTime()) / 3_600_000);
    }

    const peopleRows = [...people.entries()]
      .filter(([u]) => q.who === 'team' || q.boardId || u === ctx.userId)
      .map(([userId, p]) => ({ userId, ...p }))
      .sort((a, b) => b.open + b.done - (a.open + a.done))
      .slice(0, 50);

    return {
      from: from.toISOString(),
      to: to.toISOString(),
      tasks: {
        total: tasks.filter((t) => !t.archivedAt).length,
        open,
        done,
        overdue,
        dueThisWeek,
        createdInRange,
        completedInRange,
        onTimeRate: withDue ? Math.round((onTime / withDue) * 100) : null,
        medianCycleHours: median(cycle),
        timeLoggedMinutes: timeLogged,
        byStatus,
        byPriority,
        byLabel: [...labels.entries()]
          .map(([label, count]) => ({ label, count }))
          .sort((a, b) => b.count - a.count)
          .slice(0, 12),
      },
      trend: [...trend.entries()].map(([day, v]) => ({ day, ...v })),
      people: peopleRows,
      approvals: {
        pending,
        approved,
        rejected,
        changesRequested: changes,
        waitingOnMe,
        medianDecisionHours: median(turnaround),
        byCategory: [...cats.entries()]
          .map(([category, count]) => ({ category: category as ApprovalDoc['category'], count }))
          .sort((a, b) => b.count - a.count),
      },
    };
  }
}
