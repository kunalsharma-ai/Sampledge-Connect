import { Injectable, Logger } from '@nestjs/common';
import { notificationLink } from '@sampledge/contracts';
import type { CalendyPrefsDoc } from '../database/documents.js';
import { TenantDb } from '../database/tenant-db.js';
import { AccountMailService } from '../mail/account-mail.service.js';
import { renderMail, type MailBrand } from '../mail/layout.js';
import { MailerService, type OutgoingMail } from '../mail/mailer.service.js';

export interface ReminderMail {
  title: string;
  /** "Tomorrow at 09:30", in the reader's own zone. */
  when: string;
  startsAt: Date;
  timeZone: string;
  allDay: boolean;
  place: string;
  link: string | null;
  /** Where in the app it opens. */
  path: string;
}

/** The event on its day, in the app: the same link a notification opens. */
export const calendarPath = (calendarEventId: string, calendarDate: string) =>
  notificationLink({ type: 'calendy', kind: 'calendar_reminder', calendarEventId, calendarDate });

export function calendarReminderMail(p: {
  to: { name: string; email: string };
  brand: MailBrand;
  base: string;
  e: ReminderMail;
}): OutgoingMail {
  const { e } = p;
  return renderMail(p.to, `Reminder: ${e.title}`, p.brand, {
    art: 'reminder',
    tone: 'meeting',
    eyebrow: 'My Calendar',
    preview: `${e.when}${e.place ? `, ${e.place}` : ''}`,
    title: e.title,
    paragraphs: [`Hello ${p.to.name}, this is the reminder you asked for.`],
    event: {
      title: e.title,
      startsAt: e.startsAt,
      timeZone: e.timeZone,
      lines: [e.when, ...(e.allDay ? [] : [e.timeZone.replace(/_/g, ' ')]), e.place].filter(
        Boolean,
      ),
    },
    button: { label: 'Open the event', url: `${p.base}${e.path}` },
    ...(e.link && /^https?:/.test(e.link)
      ? { links: { label: 'Join', items: [{ label: 'Open its link', url: e.link }] } }
      : {}),
    note: 'You get these because email reminders are on in My Calendar → Settings.',
  });
}

/** Reminders by email too, for whoever switched that on in My Calendar's settings. */
@Injectable()
export class CalendarMail {
  private readonly log = new Logger('CalendarMail');

  constructor(
    private readonly db: TenantDb,
    private readonly accounts: AccountMailService,
    private readonly mailer: MailerService,
  ) {}

  /** Never throws: the notification in the app went out already. */
  async remind(tenantId: string, userId: string, e: ReminderMail): Promise<void> {
    try {
      const p = await this.db
        .for(tenantId)
        .calendy_prefs.findOne({ userId }, { projection: { 'prefs.emailReminders': 1 } });
      if (!(p as CalendyPrefsDoc | null)?.prefs?.emailReminders) return;
      if (!(await this.mailer.enabled(tenantId, 'meeting'))) return;
      const [t, u] = await Promise.all([
        this.db.tenants.findOne({ _id: tenantId }),
        this.db.for(tenantId).users.findOne({ _id: userId, status: 'active' }),
      ]);
      if (!u) return;
      await this.mailer.deliver(
        tenantId,
        calendarReminderMail({
          to: { name: u.displayName, email: u.email },
          brand: await this.accounts.brand(t),
          base: this.accounts.webBase,
          e,
        }),
        { category: 'meeting', userId },
      );
    } catch (err) {
      this.log.warn(`reminder email failed: ${(err as Error).message}`);
    }
  }
}
