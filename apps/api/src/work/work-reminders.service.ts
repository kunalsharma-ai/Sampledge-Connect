import { Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { ACTIVE_TASK_STATUSES } from '@sampledge/contracts';
import { WorkStore } from '../integrations/collections.js';
import type { TaskDoc } from '../integrations/docs.js';
import { TasksService } from './tasks.service.js';

const SWEEP_MS = 60_000;

/**
 * Due reminders for tasks (docs/work.md): when `dueAt - reminderMinutes` has passed, the
 * assignees are notified once per due date. A claim (`remindedFor`) makes sure only one
 * replica sends each reminder; moving the due date clears it.
 */
@Injectable()
export class WorkRemindersService implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger('WorkReminders');
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private readonly store: WorkStore,
    private readonly tasks: TasksService,
  ) {}

  onModuleInit() {
    if (process.env.NODE_ENV === 'test' && !process.env.WORK_REMINDERS) return;
    this.timer = setInterval(() => void this.sweep().catch(() => undefined), SWEEP_MS);
    this.timer.unref?.();
  }
  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  /** Sends every reminder that is due now. Returns how many were sent. */
  async sweep(now = new Date()): Promise<number> {
    const col = this.store.raw.collection<TaskDoc>('tasks');
    let sent = 0;
    for (let i = 0; i < 200; i++) {
      const t = await col.findOneAndUpdate(
        {
          status: { $in: [...ACTIVE_TASK_STATUSES] },
          archivedAt: null,
          reminderMinutes: { $gte: 0 },
          dueAt: { $type: 'date', $gt: new Date(now.getTime() - 86_400_000) },
          $expr: {
            $and: [
              { $ne: ['$remindedFor', '$dueAt'] },
              {
                $lte: [
                  { $subtract: ['$dueAt', { $multiply: ['$reminderMinutes', 60_000] }] },
                  now,
                ],
              },
            ],
          },
        },
        [{ $set: { remindedFor: '$dueAt' } }],
        { returnDocument: 'after' },
      );
      if (!t) break;
      try {
        await this.tasks.sendDueReminder(t.tenantId, t);
        sent++;
      } catch (e) {
        this.log.warn(`reminder for task ${t._id} failed: ${String(e)}`);
      }
    }
    return sent;
  }
}
