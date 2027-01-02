import { createHash } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import type { Collection, Db } from 'mongodb';
import { z } from 'zod';
import { AppError } from '../common/errors.js';
import { MONGO_DB } from '../database/database.module.js';
import { IntegrationSettingsService } from '../integration-settings/integration-settings.service.js';
import { AccountMailService } from '../mail/account-mail.service.js';
import { EmailAdminService } from '../mail/email-admin.service.js';
import type { EmailDeliveryDoc } from '../mail/mailer.service.js';
import { securityFor, smtpFrom } from '../mail/smtp.js';
import { MasterActing } from './master-acting.service.js';
import type { MasterContext } from './master-operators.js';

/** The automatic email every connected application offers under this name. */
const INVITATION = 'client.invitation';
const INVITATION_LABEL = 'Invitation to a new client';
/** The Master Console waits 10 seconds for a save and 25 for a test. */
const SAVE_MS = 8_000;
const TEST_MS = 20_000;

const plain = /^[^\r\n]*$/;
const name = /^[^\r\n<>"]*$/;
export const EmailSave = z.object({
  baseVersion: z.string().min(1).max(200),
  settings: z.object({
    host: z
      .string()
      .trim()
      .toLowerCase()
      .max(253)
      .regex(/^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$/),
    port: z.number().int().min(1).max(65535),
    security: z.enum(['tls', 'starttls']),
    username: z.string().trim().max(254).regex(plain).nullable(),
    password: z.string().min(1).max(500).regex(plain).optional(),
    fromName: z.string().trim().min(1).max(100).regex(name),
    fromEmail: z.string().trim().email().max(254),
    replyTo: z.string().trim().email().max(254).nullable(),
    automatic: z.record(z.string().max(64), z.boolean()),
  }),
});
export const EmailTest = z.object({ to: z.string().trim().email().max(254) });

/**
 * SampConnect's own words for a mail problem. Some messages repeat what the mail server said, and a
 * server can say anything, so a message that isn't known to be ours is replaced.
 */
const OURS =
  /^(Signed in to |Reached |Enter the username|The mail server (refused the (username|sender|recipient)|can’t accept|\S+ was not found)|\S+:\d+ (has a security|doesn’t|refused|did not)|Email isn’t set up|Email is switched off)/;
const own = (m: string | null | undefined) =>
  m && OURS.test(m) ? m.slice(0, 500) : 'The mail server did not accept the email.';

const later = <T>(ms: number, v: T) =>
  new Promise<T>((r) => {
    setTimeout(() => r(v), ms).unref();
  });

/**
 * SampConnect's platform mail settings for the Master Console: the same record, through the same
 * services, as Console → Email (docs/master-console.md → Email). No password ever leaves here.
 */
@Injectable()
export class MasterEmail {
  private readonly deliveries: Collection<EmailDeliveryDoc>;

  constructor(
    private readonly acting: MasterActing,
    private readonly admin: EmailAdminService,
    private readonly settings: IntegrationSettingsService,
    private readonly mails: AccountMailService,
    @Inject(MONGO_DB) mongo: Db,
  ) {
    this.deliveries = mongo.collection<EmailDeliveryDoc>('email_deliveries');
  }

  private async now(ctx: MasterContext) {
    const a = await this.acting.for(ctx);
    const [{ smtp: view }, eff, invite] = await Promise.all([
      a.use(this.admin).overview(a.own),
      this.settings.get(null, 'smtp'),
      this.mails.invitesNewClients(),
    ]);
    return { view, eff, invite, smtp: eff ? smtpFrom(eff.values) : null };
  }

  /** Why a new client could not get the invitation now, or null. */
  async cannotInvite(): Promise<string | null> {
    const [eff, invite] = await Promise.all([
      this.settings.get(null, 'smtp'),
      this.mails.invitesNewClients(),
    ]);
    const s = eff?.enabled ? smtpFrom(eff.values) : null;
    if (!s || (s.username && !s.password))
      return 'Email is not set up, so nobody would get their invitation.';
    return invite ? null : 'The invitation email to new clients is switched off.';
  }

  async status(ctx: MasterContext) {
    const { view, eff, invite, smtp: s } = await this.now(ctx);
    const saved = view.saved;
    // Settings of the server's own file change only with a restart.
    const since = saved
      ? new Date(saved.updatedAt)
      : new Date(Date.now() - process.uptime() * 1000);
    const [[sent], recent] = await Promise.all([
      this.deliveries
        .find({
          tenantId: null,
          category: 'test',
          status: { $in: ['sent', 'failed'] },
          createdAt: { $gte: since },
        })
        .sort({ createdAt: -1 })
        .limit(1)
        .toArray(),
      this.deliveries
        .find({ category: 'invite_super_admin_primary' })
        .sort({ createdAt: -1 })
        .limit(20)
        .toArray(),
    ]);
    const check = view.lastTest;
    return {
      version:
        !eff && invite
          ? '0'
          : createHash('sha256')
              .update(
                JSON.stringify([
                  eff?.source,
                  saved?.updatedAt,
                  invite,
                  s && { ...s, password: undefined },
                ]),
              )
              .digest('hex')
              .slice(0, 24),
      configured: !!s && !!eff?.enabled && (!s.username || !!s.password),
      source: !eff ? 'none' : saved ? 'saved' : 'server',
      locked: null,
      host: s?.host ?? null,
      port: s?.port ?? null,
      security: s?.security ?? null,
      username: s?.username ?? null,
      hasPassword: !!s?.password,
      fromName: s?.fromName ?? null,
      fromEmail: s?.fromEmail ?? null,
      replyTo: s?.replyTo ?? null,
      automatic: [
        {
          key: INVITATION,
          label: INVITATION_LABEL,
          description:
            'Sent once to the first Super Admin of an organization the SampConnect team sets up, with a link to choose a password.',
          enabled: invite,
          fixed: false,
        },
      ],
      lastTest: sent
        ? {
            at: (sent.sentAt ?? sent.createdAt).toISOString(),
            ok: sent.status === 'sent',
            message:
              sent.status === 'sent'
                ? `Accepted by ${s?.host ?? 'the mail server'}.`
                : own(sent.failureReason),
          }
        : check
          ? { at: check.testedAt, ok: check.ok, message: own(check.message) }
          : null,
      recent: recent.map((d) => ({
        at: (d.sentAt ?? d.createdAt).toISOString(),
        label: INVITATION_LABEL,
        to: d.to,
        status: d.status === 'pending' ? 'queued' : d.status === 'bounced' ? 'failed' : d.status,
        detail: d.failureReason ? own(d.failureReason) : null,
      })),
    };
  }

  async save(ctx: MasterContext, body: z.infer<typeof EmailSave>) {
    const { view, eff, invite, smtp: was } = await this.now(ctx);
    const answer = async (
      outcome: 'applied' | 'refused' | 'conflict',
      message?: string,
      fields?: Record<string, string>,
    ) => ({ outcome, message, fields, status: await this.status(ctx) });
    if (body.baseVersion !== (await this.status(ctx)).version)
      return answer('conflict', 'The email settings were changed in the meantime.');

    const n = body.settings;
    if (Object.keys(n.automatic).some((k) => k !== INVITATION))
      return answer('refused', 'SampConnect has no such automatic email.');
    if (securityFor(n.port, n.security) !== n.security)
      return answer('refused', 'This port does not fit the encryption.', {
        security:
          n.port === 465
            ? 'Port 465 needs SSL/TLS.'
            : `Port ${n.port} needs STARTTLS. SSL/TLS uses port 465.`,
      });
    const samePlace =
      was?.host.toLowerCase() === n.host &&
      was.port === n.port &&
      was.security === n.security &&
      was.username === n.username;
    if (n.username && !n.password && !(samePlace && was?.password))
      return answer('refused', 'The password is needed again.', {
        password: was?.password
          ? 'Enter the password again, because the server or account is different.'
          : 'Enter the password.',
      });

    const a = await this.acting.for(ctx);
    // Values that came from the server's own file are not in the saved record yet.
    const kept = view.saved || !eff ? {} : { ...eff.values };
    const values = {
      ...kept,
      host: n.host,
      port: n.port,
      security: n.security,
      username: n.username,
      fromName: n.fromName,
      from: n.fromEmail,
      replyTo: n.replyTo,
      ...(!n.username ? { password: null } : n.password ? { password: n.password } : {}),
    };
    try {
      // Saving also signs in to the mail server, which can take longer than the Master Console waits.
      const saving = a.use(this.admin).save(a.own, { enabled: true, values }, null);
      saving.catch(() => undefined);
      await Promise.race([saving, later(SAVE_MS, null)]);
    } catch (e) {
      if (e instanceof AppError && e.status < 500) return answer('refused', e.message);
      throw e;
    }
    const on = n.automatic[INVITATION];
    if (on !== undefined && on !== invite) {
      await this.mails.inviteNewClients(on);
      await a.audit.record({
        ctx: a.own,
        action: 'platform.email_invitation_switched',
        target: { type: 'integration', id: 'smtp', label: INVITATION_LABEL },
        metadata: { from: invite ? 'On' : 'Off', to: on ? 'On' : 'Off' },
      });
    }
    const done = await answer('applied');
    const notes = [
      ...(eff && !eff.enabled ? ['Email was switched off in SampConnect and is now on.'] : []),
      ...(done.status.lastTest?.ok === false
        ? [`Saved, but the check did not pass: ${done.status.lastTest.message}`]
        : []),
    ];
    return { ...done, message: notes.join(' ') || undefined };
  }

  async test(ctx: MasterContext, { to }: z.infer<typeof EmailTest>) {
    const a = await this.acting.for(ctx);
    const answer = async (ok: boolean, message: string) => ({
      ok,
      message,
      status: await this.status(ctx),
    });
    try {
      const sending = a.use(this.admin).sendTest(a.own, { to }, null);
      sending.catch(() => undefined);
      const d = await Promise.race([sending, later(TEST_MS, null)]);
      if (!d) return answer(false, 'The mail server did not answer in time.');
      const host = (await this.now(ctx)).smtp?.host ?? 'The mail server';
      return answer(
        d.status === 'sent',
        d.status === 'sent' ? `Accepted by ${host}.` : own(d.failureReason),
      );
    } catch (e) {
      if (e instanceof AppError && e.status < 500)
        return answer(false, 'Save the mail settings first.');
      throw e;
    }
  }
}
