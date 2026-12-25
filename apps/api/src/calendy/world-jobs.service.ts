import { randomBytes } from 'node:crypto';
import {
  Inject,
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import {
  calendarLink,
  calendyInstant,
  calendyWhen,
  calendyDate,
  nextWorldOccurrence,
  worldCategory,
} from '@sampledge/contracts';
import type { Redis } from 'ioredis';
import { APP_CONFIG, type AppConfig } from '../config/config.js';
import type { WorldEventDoc, WorldEventPersonDoc } from '../database/documents.js';
import { TenantDb } from '../database/tenant-db.js';
import { runJob } from '../health/jobs.js';
import { REDIS } from '../redis/redis.module.js';
import { CalendarFilesService } from './calendar-files.service.js';
import { CalendarMail } from './calendar-mail.js';
import { CalendyService } from './calendy.service.js';
import { WorldEventsService } from './world-events.service.js';
import { WorldNotices } from './world-notices.service.js';

const SWEEP_MS = 30_000;
const MAX_PER_SWEEP = 5000;
/** People reminded side by side; the rest of a large event follows in the same sweep. */
const AT_ONCE = 20;

/**
 * Shared events' own clock (docs/global-calendar.md → Reminders), one replica at a time: moves
 * repeating events on to their next day, sends the reminders that came due, and removes files
 * of events that were never saved.
 */
@Injectable()
export class WorldJobs implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger('GlobalCalendar');
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private readonly db: TenantDb,
    private readonly events: WorldEventsService,
    private readonly notices: WorldNotices,
    private readonly calendy: CalendyService,
    private readonly files: CalendarFilesService,
    private readonly mail: CalendarMail,
    @Inject(REDIS) private readonly redis: Redis,
    @Inject(APP_CONFIG) private readonly cfg: AppConfig,
  ) {}

  onModuleInit() {
    if (this.cfg.NODE_ENV === 'test') return;
    this.timer = setInterval(() => void runJob('calendar.world', () => this.sweep()), SWEEP_MS);
    this.timer.unref();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  async sweep(now = new Date()): Promise<{ sent: number; rolled: number }> {
    const token = randomBytes(8).toString('hex');
    const key = 'calendar:world:sweep';
    if ((await this.redis.set(key, token, 'PX', 5 * 60_000, 'NX')) !== 'OK')
      return { sent: 0, rolled: 0 };
    try {
      const rolled = await this.roll(now);
      const sent = await this.remindAll(now);
      await this.files.sweep(now);
      return { sent, rolled };
    } finally {
      if ((await this.redis.get(key)) === token) await this.redis.del(key);
    }
  }

  private async roll(now: Date): Promise<number> {
    const rows = await this.db.world.events
      .find({ nextEnd: { $lte: now } })
      .limit(MAX_PER_SWEEP)
      .toArray();
    if (!rows.length) return 0;
    await this.db.world.events.bulkWrite(
      rows.map((e) => {
        const next = nextWorldOccurrence(e, now);
        return {
          updateOne: {
            filter: { _id: e._id, nextEnd: e.nextEnd },
            update: {
              $set: {
                nextDate: next?.date ?? null,
                nextStart: next?.start ?? null,
                nextEnd: next?.end ?? null,
              },
            },
          },
        };
      }),
      { ordered: false },
    );
    return rows.length;
  }

  private async remindAll(now: Date): Promise<number> {
    const due = await this.db.world.people
      .find({ nextRemindAt: { $lte: now } })
      .sort({ nextRemindAt: 1 })
      .limit(MAX_PER_SWEEP)
      .toArray();
    const events = new Map(
      (
        await this.db.world.events
          .find({ _id: { $in: [...new Set(due.map((d) => d.eventId))] } })
          .toArray()
      ).map((e) => [e._id, e]),
    );
    let sent = 0;
    for (let i = 0; i < due.length; i += AT_ONCE) {
      const done = await Promise.all(
        due.slice(i, i + AT_ONCE).map((p) =>
          this.remind(p, events.get(p.eventId), now).catch((err) => {
            this.log.warn(`reminder failed: ${(err as Error).message}`);
            return 0;
          }),
        ),
      );
      sent += done.reduce((a, b) => a + b, 0);
    }
    return sent;
  }

  private async remind(
    p: WorldEventPersonDoc,
    e: WorldEventDoc | undefined,
    now: Date,
  ): Promise<number> {
    const zone = (await this.notices.zones([p.userId])).get(p.userId) ?? e?.timeZone ?? 'UTC';
    const at = p.nextRemindAt!;
    const due = e ? this.events.remindAt(e, p, zone, new Date(at.getTime() - 1)) : null;
    // Whoever moves the time on is the one that sends.
    const claimed = await this.db.world.people.updateOne(
      { _id: p._id, nextRemindAt: at },
      {
        $set: { nextRemindAt: e ? (this.events.remindAt(e, p, zone, now)?.at ?? null) : null },
      },
    );
    if (!claimed.modifiedCount || !e || !due) return 0;
    const start = calendyInstant(due.date, e.allDay ? null : e.time, e.allDay ? zone : e.timeZone);
    const lasts = e.allDay ? e.days * 86_400_000 : e.durationMinutes * 60_000;
    if (now.getTime() >= start.getTime() + lasts) return 0;
    if (!(await this.calendy.allowed(p.tenantId, p.userId, 'calendar.reminders'))) return 0;
    if (!(await this.events.canSee(p, e))) return 0;
    const date = e.allDay ? due.date : calendyDate(start, zone);
    const time = e.allDay
      ? null
      : new Intl.DateTimeFormat('en-GB', {
          timeZone: zone,
          hour: '2-digit',
          minute: '2-digit',
          hourCycle: 'h23',
        }).format(start);
    const said = calendyWhen({ allDay: e.allDay, time, timeZone: zone }, date, now);
    const when = `${said[0]!.toUpperCase()}${said.slice(1)}`;
    await this.notices.tell(
      [p],
      'calendar_reminder',
      { userId: p.userId, name: '', avatarUrl: null },
      { ...e, title: `${worldCategory(e.category).emoji} ${e.title}` },
      () => `${when}${e.location ? ` · ${e.location}` : ''}`,
      due.date,
    );
    void this.mail.remind(p.tenantId, p.userId, {
      title: e.title,
      when,
      startsAt: start,
      timeZone: zone,
      allDay: e.allDay,
      place: e.location,
      link: e.link,
      path: calendarLink(e._id, due.date),
    });
    return 1;
  }
}
