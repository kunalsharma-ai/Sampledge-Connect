import { Injectable, Logger } from '@nestjs/common';
import {
  NOTIFICATION_PREVIEW_LENGTH,
  calendyDate,
  calendyInstant,
  safeTimeZone,
  type CalendySchedule,
  type NotificationKind,
} from '@sampledge/contracts';
import type { CalendyPrefsDoc, UserDoc, WorldEventDoc } from '../database/documents.js';
import { TenantDb, newId } from '../database/tenant-db.js';
import type { Identity } from '../network/linked-identity.js';
import { NotificationsService, toNotification } from '../notifications/notifications.service.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';

const CHUNK = 500;

export interface WorldActor {
  userId: string;
  name: string;
  avatarUrl: string | null;
}
type Kind = Extract<NotificationKind, `calendar_${string}`>;
type Told = Pick<WorldEventDoc, '_id' | 'title' | 'nextDate'> & CalendySchedule;

/** A shared event's day and time as somebody in `zone` reads it. */
export function worldWhen(e: CalendySchedule, date: string, zone: string): string {
  const day = (d: string) =>
    new Intl.DateTimeFormat('en-GB', {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      timeZone: 'UTC',
    }).format(new Date(`${d}T00:00:00Z`));
  if (e.allDay) return day(date);
  const at = calendyInstant(date, e.time, e.timeZone);
  const time = new Intl.DateTimeFormat('en-GB', {
    timeZone: zone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(at);
  return `${day(calendyDate(at, zone))} at ${time}`;
}

/**
 * Tells people about shared events (docs/global-calendar.md → Notifications). A company-wide
 * event reaches thousands, so people are told in batches: one insert and one push per batch and
 * time zone, in the background.
 */
@Injectable()
export class WorldNotices {
  private readonly log = new Logger('GlobalCalendar');

  constructor(
    private readonly db: TenantDb,
    private readonly realtime: RealtimePublisher,
    private readonly notifications: NotificationsService,
  ) {}

  /** The calendar time zone of each of these people, by user id; absent when unknown. */
  async zones(userIds: string[]): Promise<Map<string, string>> {
    if (!userIds.length) return new Map();
    const [prefs, users] = await Promise.all([
      this.db.raw
        .collection<CalendyPrefsDoc>('calendy_prefs')
        .find(
          { userId: { $in: userIds } },
          { projection: { userId: 1, 'prefs.timeZone': 1, 'prefs.fixedZone': 1 } },
        )
        .toArray(),
      this.db.raw
        .collection<UserDoc>('users')
        .find({ _id: { $in: userIds } }, { projection: { timeZone: 1, detectedTimeZone: 1 } })
        .toArray(),
    ]);
    const out = new Map<string, string>();
    for (const u of users) {
      const zone = u.timeZone ?? u.detectedTimeZone;
      if (zone) out.set(u._id, safeTimeZone(zone));
    }
    for (const p of prefs)
      out.set(p.userId, safeTimeZone(p.prefs?.fixedZone ?? p.prefs?.timeZone ?? 'UTC'));
    return out;
  }

  /** `text` gets the event's time in the reader's own zone. */
  async tell(
    to: Identity[],
    kind: Kind,
    actor: WorldActor,
    e: Told,
    text: (when: string) => string,
    date = e.nextDate ?? e.date,
  ): Promise<void> {
    const byTenant = new Map<string, Set<string>>();
    for (const t of to) {
      if (t.userId === actor.userId && kind !== 'calendar_reminder') continue;
      const l = byTenant.get(t.tenantId) ?? new Set();
      byTenant.set(t.tenantId, l.add(t.userId));
    }
    for (const [tenantId, set] of byTenant) {
      const all = [...set];
      for (let i = 0; i < all.length; i += CHUNK)
        await this.batch(
          tenantId,
          all.slice(i, i + CHUNK),
          kind,
          actor,
          e,
          text,
          kind === 'calendar_reminder' ? e.title : actor.name,
          date,
        ).catch((err) => this.log.warn(`notice failed: ${(err as Error).message}`));
    }
  }

  private async batch(
    tenantId: string,
    userIds: string[],
    kind: Kind,
    actor: WorldActor,
    e: Told,
    text: (when: string) => string,
    pushTitle: string,
    date: string,
  ) {
    const zones = await this.zones(userIds);
    const byText = new Map<string, string[]>();
    const say = new Map<string, string>();
    for (const id of userIds) {
      const zone = zones.get(id) ?? e.timeZone;
      if (!say.has(zone)) say.set(zone, text(worldWhen(e, date, zone)));
      const t = say.get(zone)!;
      byText.set(t, [...(byText.get(t) ?? []), id]);
    }
    const now = new Date();
    const target = { calendarEventId: e._id, calendarDate: date };
    for (const [t, ids] of byText) {
      const rows = await this.db.for(tenantId).notifications.insertMany(
        ids.map((userId) => ({
          userId,
          kind,
          conversationId: null,
          messageId: newId(),
          actorId: actor.userId,
          actorName: actor.name,
          actorAvatarUrl: actor.avatarUrl,
          ...target,
          preview: `${e.title}: ${t}`.slice(0, NOTIFICATION_PREVIEW_LENGTH),
          createdAt: now,
          readAt: null,
        })),
      );
      const own = new Map(rows.map((r) => [r.userId, r]));
      const heard: string[] = [];
      for (const r of rows) if (await this.notifications.tell(tenantId, r)) heard.push(r.userId);
      const reminder = kind === 'calendar_reminder';
      await this.notifications
        .pushToUsers(
          tenantId,
          heard,
          pushTitle,
          reminder ? t : `${e.title}: ${t}`,
          { type: 'calendy', kind, ...target },
          {
            actorId: reminder ? null : actor.userId,
            category: reminder ? 'reminders' : 'meetings',
            dataFor: (id) => {
              const r = own.get(id);
              return r ? { notificationId: r._id, messageId: r.messageId } : {};
            },
          },
        )
        .catch((err) => this.log.warn(`calendar push failed: ${String(err)}`));
    }
  }

  /** Invitations about this event no longer need an answer. */
  async close(tenantId: string, eventId: string, userId?: string) {
    await this.notifications.complete(tenantId, {
      ...(userId ? { userId } : {}),
      calendarEventId: eventId,
      kind: 'calendar_invite',
    });
  }
}
