import { createHash } from 'node:crypto';
import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationShutdown,
  type OnModuleInit,
} from '@nestjs/common';
import type { Collection, Db } from 'mongodb';
import nodemailer, { type Transporter } from 'nodemailer';
import type { EmailCategory, EmailStatus } from '@sampledge/contracts';
import { MONGO_DB } from '../database/database.module.js';
import { newId } from '../database/tenant-db.js';
import { runJob } from '../health/jobs.js';
import { decryptSecret, encryptSecret } from '../integration-settings/cipher.js';
import { IntegrationSettingsService } from '../integration-settings/integration-settings.service.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';
import { inlinePictures } from './mail-art.js';
import { MailError, explainSmtpError, smtpFrom, smtpOptions, type SmtpSettings } from './smtp.js';
import { AppSwitches } from '../system/app-switches.service.js';

export interface OutgoingMail {
  to: { name: string; email: string };
  subject: string;
  text: string;
  /** Pictures from assets/email are written as `cid:sc-…` and attached when it is sent. */
  html: string;
  /** A calendar invite: sent as a text/calendar alternative part plus an invite.ics attachment. */
  calendar?: { method: 'REQUEST' | 'CANCEL'; content: string };
  /** Extra headers, e.g. List-Unsubscribe on Business broadcasts. */
  headers?: Record<string, string>;
}

export interface SendOptions {
  category?: EmailCategory;
  userId?: string | null;
  /** Set for account invitations, so a newer one can replace an unsent older one. */
  invitationId?: string | null;
  /**
   * Try again by itself after a temporary failure, and allow a retry by hand until `validUntil`.
   * The message is kept encrypted until it is sent.
   */
  retry?: boolean;
  /** When the link inside stops working: no retries after that. */
  validUntil?: Date;
  /** False for bulk mail that keeps its own delivery log (Business campaigns). */
  log?: boolean;
}

export interface EmailDeliveryDoc {
  _id: string;
  /** null = platform mail (console, health alerts). */
  tenantId: string | null;
  userId: string | null;
  invitationId: string | null;
  to: string;
  from: string | null;
  subject: string;
  category: EmailCategory;
  status: EmailStatus;
  source: 'tenant' | 'platform' | 'env' | null;
  /** Every try, by itself or by hand. */
  attempts: number;
  /** Tries since it was last (re)started; picks the wait before the next one. */
  round: number;
  smtpResponse: string | null;
  failureReason: string | null;
  createdAt: Date;
  lastAttemptAt: Date | null;
  nextAttemptAt: Date | null;
  sentAt: Date | null;
  validUntil: Date | null;
  /** The encrypted message, only while it may still have to be sent. */
  sealed: string | null;
}

type Route = SmtpSettings & { source: 'tenant' | 'platform' | 'env' };

const NOT_SET_UP = 'Email isn’t set up on this server yet';
/** Waits before the automatic retries. */
const BACKOFF_MIN = [1, 5, 15, 60, 180];
/** A try that never finished (the server stopped in the middle) is picked up again after this. */
const STUCK_MS = 5 * 60_000;
const SWEEP_MS = 20_000;

/** Account emails must arrive even when the organization switched its own mail server off. */
const ACCOUNT_MAIL =
  /^(invite_|account_|password_|email_verification$|sign_in_code$|sign_in_alert$)/;

/** What people are told by email besides signing in, invitations and security. */
const NOTICES: readonly EmailCategory[] = ['meeting', 'plan', 'voice', 'greeting_card', 'other'];

/** Codes and meeting titles don't belong in a log that the Console Admin reads. */
function loggedSubject(category: EmailCategory, subject: string): string {
  if (category === 'meeting') return 'Meeting email (title not kept)';
  if (category === 'greeting_card') return 'Greeting card (title not kept)';
  return subject.replace(/\d{6}/g, '••••••').slice(0, 300);
}

/**
 * Outgoing email through SMTP. Settings come from the database (Integrations → Email: the
 * organization's own, else the Console Admin's, else legacy env), and a saved change takes
 * effect on every API node without a restart. Every message is written to the delivery log
 * (docs/email.md); temporary failures of messages sent with `retry` are tried again.
 */
@Injectable()
export class MailerService implements OnModuleInit, OnApplicationShutdown {
  private readonly log = new Logger(MailerService.name);
  /** Pooled transports by settings fingerprint, so tenants sharing a server share a pool. */
  private readonly transports = new Map<string, Transporter>();
  private readonly stopListening: () => void;
  private readonly deliveries: Collection<EmailDeliveryDoc>;
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private readonly settings: IntegrationSettingsService,
    private readonly realtime: RealtimePublisher,
    @Inject(MONGO_DB) db: Db,
    private readonly switches: AppSwitches,
  ) {
    this.deliveries = db.collection<EmailDeliveryDoc>('email_deliveries');
    // Hot reload: new settings get a new transport; close the old pools.
    this.stopListening = settings.onChange('smtp', () => this.closeAll());
  }

  onModuleInit() {
    this.timer = setInterval(() => void runJob('mail.retry', () => this.sweep()), SWEEP_MS);
    this.timer.unref();
  }

  // ---------- settings ----------

  private async route(tenantId: string | null): Promise<Route | null> {
    const r = await this.settings.get(tenantId, 'smtp');
    const s = r?.enabled ? smtpFrom(r.values) : null;
    if (!r || !s) return null;
    if (r.unreadable?.includes('password'))
      throw new MailError(
        'The saved SMTP password can’t be read, because the server’s encryption key changed. Enter the password again.',
        true,
      );
    return { ...s, source: r.source };
  }

  /** The servers to try, best first. Account mail also falls back to the platform's server. */
  private async routes(tenantId: string | null, category: EmailCategory): Promise<Route[]> {
    const fallback = !!tenantId && ACCOUNT_MAIL.test(category);
    let problem: unknown = null;
    const own = await this.route(tenantId).catch((e: unknown) => ((problem = e), null));
    const platform =
      fallback && own?.source !== 'platform' && own?.source !== 'env'
        ? await this.route(null).catch(() => null)
        : null;
    const out = [own, platform].filter((x): x is Route => !!x);
    if (!out.length && problem) throw problem as Error;
    return out;
  }

  async enabled(tenantId: string | null, category: EmailCategory = 'other'): Promise<boolean> {
    // Settings that can't be read are still "on": sending then reports the real reason.
    return this.routes(tenantId, category).then(
      (r) => r.length > 0,
      () => true,
    );
  }

  /** The From address, for ORGANIZER lines in calendar invites. */
  async fromAddress(tenantId: string | null): Promise<{ name: string; email: string } | null> {
    const s = await this.route(tenantId).catch(() => null);
    return s ? { name: s.fromName ?? '', email: s.fromEmail } : null;
  }

  private transporter(s: SmtpSettings): Transporter {
    const key = createHash('sha256').update(JSON.stringify(s)).digest('hex');
    let t = this.transports.get(key);
    if (!t) {
      t = nodemailer.createTransport({
        ...smtpOptions(s),
        ...(s.username ? { auth: { user: s.username, pass: s.password ?? '' } } : {}),
        pool: true,
        maxConnections: 3,
      });
      this.transports.set(key, t);
    }
    return t;
  }

  // ---------- sending ----------

  /** Sends one message. Throws a MailError with a log-safe reason when it wasn't accepted. */
  async send(tenantId: string | null, mail: OutgoingMail, opts: SendOptions = {}): Promise<void> {
    if (opts.log === false) {
      await this.attempt(tenantId, mail, opts.category ?? 'other');
      return;
    }
    const d = await this.deliver(tenantId, mail, opts);
    if (d.status !== 'sent')
      throw new MailError(
        d.failureReason ?? 'Sending failed',
        d.status === 'queued',
        d.smtpResponse,
      );
  }

  /** Sends one message and answers with its delivery record. Never throws for mail trouble. */
  async deliver(
    tenantId: string | null,
    mail: OutgoingMail,
    opts: SendOptions = {},
  ): Promise<EmailDeliveryDoc> {
    const category = opts.category ?? 'other';
    const doc: EmailDeliveryDoc = {
      _id: newId(),
      tenantId,
      userId: opts.userId ?? null,
      invitationId: opts.invitationId ?? null,
      to: mail.to.email,
      from: null,
      subject: loggedSubject(category, mail.subject),
      category,
      status: 'pending',
      source: null,
      attempts: 0,
      round: 0,
      smtpResponse: null,
      failureReason: null,
      createdAt: new Date(),
      lastAttemptAt: new Date(),
      nextAttemptAt: null,
      sentAt: null,
      validUntil: opts.validUntil ?? null,
      sealed: opts.retry ? encryptSecret(JSON.stringify(mail)) : null,
    };
    await this.deliveries.insertOne(doc);
    return this.run(doc, mail);
  }

  /** One try of a logged message; writes the outcome. */
  private async run(doc: EmailDeliveryDoc, mail: OutgoingMail): Promise<EmailDeliveryDoc> {
    const now = new Date();
    let set: Partial<EmailDeliveryDoc>;
    try {
      const r = await this.attempt(doc.tenantId, mail, doc.category);
      set = {
        status: 'sent',
        source: r.source,
        from: r.from,
        smtpResponse: r.response,
        failureReason: null,
        sentAt: new Date(),
        nextAttemptAt: null,
        sealed: null,
      };
    } catch (e) {
      const err = explainSmtpError(e, null);
      const wait = BACKOFF_MIN[doc.round];
      const next = wait === undefined ? null : new Date(now.getTime() + wait * 60_000);
      const again =
        !!doc.sealed &&
        err.transient &&
        !!next &&
        (!doc.validUntil || next.getTime() < doc.validUntil.getTime());
      set = {
        status: again ? 'queued' : 'failed',
        smtpResponse: err.smtpResponse,
        failureReason: err.message,
        nextAttemptAt: again ? next : null,
      };
      this.log.warn(
        `${doc.category} email ${doc._id} was not sent (try ${doc.attempts + 1}${again ? ', will retry' : ''}): ${err.message}${err.smtpResponse ? ` [${err.smtpResponse}]` : ''}`,
      );
    }
    const updated: EmailDeliveryDoc = {
      ...doc,
      ...set,
      attempts: doc.attempts + 1,
      round: doc.round + 1,
      lastAttemptAt: now,
    };
    await this.deliveries.updateOne(
      { _id: doc._id },
      { $set: { ...set, attempts: updated.attempts, round: updated.round, lastAttemptAt: now } },
    );
    this.realtime.toPlatform('platform:changed', { area: 'email' });
    if (doc.invitationId && doc.tenantId)
      this.realtime.toTenant(doc.tenantId, 'tenant:updated', { area: 'access' });
    return updated;
  }

  private async attempt(tenantId: string | null, mail: OutgoingMail, category: EmailCategory) {
    // Members of MADP's panels have no address here (docs/panel-network.md).
    if (mail.to.email.endsWith('@panel.invalid')) throw new MailError('No email address', false);
    if (this.switches.isOff('notifications') && NOTICES.includes(category))
      throw new MailError('Notifications are switched off for the whole of SampConnect', false);
    const routes = await this.routes(tenantId, category);
    // Email may be set up in a minute: worth another try later.
    if (!routes.length) throw new MailError(NOT_SET_UP, true);
    let last: MailError | null = null;
    for (const s of routes) {
      try {
        const info = (await this.transporter(s).sendMail({
          from: s.fromName ? { name: s.fromName, address: s.fromEmail } : s.fromEmail,
          ...(s.replyTo ? { replyTo: s.replyTo } : {}),
          to: { name: mail.to.name, address: mail.to.email },
          subject: mail.subject,
          text: mail.text,
          html: mail.html,
          attachments: inlinePictures(mail.html),
          ...(mail.headers ? { headers: mail.headers } : {}),
          ...(mail.calendar
            ? {
                icalEvent: {
                  method: mail.calendar.method,
                  filename: mail.calendar.method === 'CANCEL' ? 'cancel.ics' : 'invite.ics',
                  content: mail.calendar.content,
                },
              }
            : {}),
        })) as { response?: string };
        return {
          source: s.source,
          from: s.fromEmail,
          response: (info.response ?? '').slice(0, 300) || null,
        };
      } catch (e) {
        last = explainSmtpError(e, s);
        // The recipient is wrong whichever server is used.
        if (!last.transient) break;
      }
    }
    throw last!;
  }

  // ---------- retries ----------

  private async claim(id: string, from: EmailStatus[]): Promise<EmailDeliveryDoc | null> {
    return this.deliveries.findOneAndUpdate(
      { _id: id, status: { $in: from }, sealed: { $gt: '' } },
      { $set: { status: 'pending', lastAttemptAt: new Date() } },
      { returnDocument: 'after' },
    );
  }

  private open(doc: EmailDeliveryDoc): OutgoingMail | null {
    try {
      return JSON.parse(decryptSecret(doc.sealed!)) as OutgoingMail;
    } catch {
      return null;
    }
  }

  private async again(doc: EmailDeliveryDoc): Promise<EmailDeliveryDoc> {
    const mail = this.open(doc);
    if (mail) return this.run(doc, mail);
    const set = {
      status: 'failed' as const,
      nextAttemptAt: null,
      sealed: null,
      failureReason: 'The kept message can’t be read any more. Send it again from where it began.',
    };
    await this.deliveries.updateOne({ _id: doc._id }, { $set: set });
    return { ...doc, ...set };
  }

  /** Sends what is due. One node claims each message, so nothing is sent twice. */
  async sweep(): Promise<number> {
    const now = new Date();
    await this.deliveries.updateMany(
      {
        status: 'pending',
        lastAttemptAt: { $lt: new Date(now.getTime() - STUCK_MS) },
        sealed: { $gt: '' },
      },
      { $set: { status: 'queued', nextAttemptAt: now } },
    );
    await this.deliveries.updateMany(
      {
        status: 'pending',
        lastAttemptAt: { $lt: new Date(now.getTime() - STUCK_MS) },
        sealed: null,
      },
      { $set: { status: 'failed', failureReason: 'The server stopped while sending this email.' } },
    );
    // A message whose link has expired is of no use: forget it.
    await this.deliveries.updateMany(
      { validUntil: { $lt: now }, sealed: { $gt: '' } },
      { $set: { status: 'failed', nextAttemptAt: null, sealed: null } },
    );
    const due = await this.deliveries
      .find({ status: 'queued', nextAttemptAt: { $lte: now } }, { projection: { _id: 1 } })
      .sort({ nextAttemptAt: 1 })
      .limit(50)
      .toArray();
    let n = 0;
    for (const { _id } of due) {
      const doc = await this.claim(_id, ['queued']);
      if (doc) {
        await this.again(doc);
        n++;
      }
    }
    return n;
  }

  /** Retry by hand. null = nothing to retry (sent meanwhile, expired, or not kept). */
  async retry(id: string): Promise<EmailDeliveryDoc | null> {
    const doc = await this.claim(id, ['failed', 'queued']);
    // A retry by hand starts the automatic tries over.
    return doc ? this.again({ ...doc, round: 0 }) : null;
  }

  /** Queues every failed message that can still be sent; the next pass sends them. */
  async retryAllFailed(): Promise<number> {
    const r = await this.deliveries.updateMany(
      { status: { $in: ['failed', 'queued'] }, sealed: { $gt: '' } },
      { $set: { status: 'queued', nextAttemptAt: new Date(), round: 0 } },
    );
    if (r.modifiedCount) void runJob('mail.retry', () => this.sweep());
    return r.modifiedCount;
  }

  /** A newer invitation replaces older ones that haven't gone out: their links are dead. */
  async supersede(invitationId: string): Promise<void> {
    await this.deliveries.updateMany(
      { invitationId, sealed: { $gt: '' } },
      {
        $set: {
          status: 'failed',
          nextAttemptAt: null,
          sealed: null,
          failureReason: 'Replaced by a newer invitation or cancelled.',
        },
      },
    );
  }

  private closeAll() {
    for (const t of this.transports.values()) t.close();
    this.transports.clear();
  }

  onApplicationShutdown() {
    if (this.timer) clearInterval(this.timer);
    this.stopListening();
    this.closeAll();
  }
}
