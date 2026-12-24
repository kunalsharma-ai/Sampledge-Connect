import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import type { Db } from 'mongodb';
import type { Redis } from 'ioredis';
import {
  GUEST_CODE_LENGTH,
  GUEST_CODE_MINUTES,
  OpenInviteCodeRequestSchema,
  OpenInviteJoinRequestSchema,
  UpdateMeetingGuestLinkSchema,
  type MeetingGuestLink,
  type OpenInviteCodeResponse,
  type OpenInviteJoinResponse,
  type OpenInviteView,
} from '@sampledge/contracts';
import { APP_CONFIG, type AppConfig } from '../config/config.js';
import { assertOrgOpen } from '../common/org-open.js';
import { AppError, forbidden, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import type {
  MeetingDoc,
  MeetingGuestDoc,
  MeetingGuestLinkDoc,
  MeetingSeriesDoc,
} from '../database/documents.js';
import { MONGO_DB } from '../database/database.module.js';
import { TenantDb } from '../database/tenant-db.js';
import { MailerService } from '../mail/mailer.service.js';
import { REDIS, RateLimitService } from '../redis/redis.module.js';
import { GuestsService } from './guests.service.js';
import { MeetingsService } from './meetings.service.js';
import { guestCodeEmail } from './guest-email.js';
import { linkSettings, type LinkSettings } from './guest-access.js';

/** Wrong codes allowed before the code is dropped and a new one must be asked for. */
const MAX_CODE_TRIES = 5;

interface Resolved {
  /** Meeting id (one-off) or series id: what the link is signed over. */
  key: string;
  tenantId: string;
  /** The meeting the link points at now (a series: the next one that can still be joined). */
  meeting: MeetingDoc;
  series: MeetingSeriesDoc | null;
  settings: LinkSettings;
}

/**
 * A meeting's "anyone with the link" guest link: `<web>/join/m/<key>.<signature>`. The
 * signature is an HMAC over the tenant, the meeting (or series) and a nonce, so the link can't
 * be guessed and making a new one kills the old. Opening it, a person outside the organization
 * gives their name and email, proves the email with a one-time code (when verification is on
 * and email is set up) and becomes a normal guest of the meeting with their own personal link
 * (`/join/<token>`): lobby, admission by someone in the call, then the call.
 */
@Injectable()
export class GuestLinksService {
  private readonly secret: Buffer;

  constructor(
    private readonly db: TenantDb,
    @Inject(MONGO_DB) private readonly rawDb: Db,
    @Inject(REDIS) private readonly redis: Redis,
    private readonly rateLimit: RateLimitService,
    private readonly mailer: MailerService,
    private readonly guests: GuestsService,
    private readonly meetings: MeetingsService,
    @Inject(APP_CONFIG) private readonly cfg: AppConfig,
  ) {
    this.secret = cfg.FILES_URL_SECRET
      ? createHmac('sha256', cfg.FILES_URL_SECRET).update('meeting-guest-links').digest()
      : randomBytes(32);
  }

  private signature(tenantId: string, key: string, nonce: string) {
    return createHmac('sha256', this.secret)
      .update(`open|${tenantId}|${key}|${nonce}`)
      .digest('base64url')
      .slice(0, 32);
  }

  private url(tenantId: string, key: string, nonce: string) {
    const base = (this.cfg.PUBLIC_WEB_URL ?? 'http://localhost:3000').replace(/\/+$/, '');
    return `${base}/join/m/${key}.${this.signature(tenantId, key, nonce)}`;
  }

  settingsOf(doc: { guestLink?: MeetingGuestLinkDoc } | null | undefined): LinkSettings {
    return linkSettings(doc);
  }

  // ---------- organizer and attendees ----------

  private async owner(ctx: TenantContext, meetingId: string) {
    const m = await this.meetings.load(ctx, meetingId);
    const series = m.series ? await this.guests.loadSeries(ctx.tenantId, m.series.seriesId) : null;
    return { m, series, key: series?._id ?? m._id, settings: this.settingsOf(series ?? m) };
  }

  async get(ctx: TenantContext, meetingId: string): Promise<MeetingGuestLink> {
    const { m, key, settings } = await this.owner(ctx, meetingId);
    const canManage = m.organizerId === ctx.userId;
    if (!canManage && !settings.enabled)
      throw forbidden('The organizer turned off the guest link for this meeting');
    return {
      url: this.url(ctx.tenantId, key, settings.nonce),
      enabled: settings.enabled,
      verifyEmail: settings.verifyEmail,
      emailEnabled: await this.mailer.enabled(ctx.tenantId),
      canManage,
      admission: settings.admission,
      passcode: settings.passcode,
      locked: settings.locked,
      problems: await this.guests.accessProblems(ctx.tenantId),
    };
  }

  async update(ctx: TenantContext, meetingId: string, input: unknown): Promise<MeetingGuestLink> {
    const req = parse(UpdateMeetingGuestLinkSchema, input);
    const { m, series, settings } = await this.owner(ctx, meetingId);
    if (m.organizerId !== ctx.userId)
      throw forbidden('Only the organizer can change the guest link');
    const next: MeetingGuestLinkDoc = {
      nonce: req.reset ? randomBytes(9).toString('base64url') : settings.nonce,
      enabled: req.enabled ?? settings.enabled,
      verifyEmail: req.verifyEmail ?? settings.verifyEmail,
      admission: req.admission ?? settings.admission,
      passcode: req.passcode === undefined ? settings.passcode : req.passcode,
      locked: req.locked ?? settings.locked,
      updatedAt: new Date(),
    };
    const t = this.db.for(ctx.tenantId);
    if (series)
      await t.meeting_series.updateOne({ _id: series._id }, { $set: { guestLink: next } });
    else await t.meetings.updateOne({ _id: m._id }, { $set: { guestLink: next } });
    // Unlocking or letting guests in automatically: people already waiting go in now.
    if (next.admission === 'auto' && !next.locked)
      await this.guests.admitWaiting(ctx.tenantId, m).catch(() => undefined);
    // Every device of everyone in the meeting refreshes it (meeting:upsert).
    this.meetings.broadcast(ctx.tenantId, m);
    return this.get(ctx, meetingId);
  }

  // ---------- the public side ----------

  private async resolve(token: string): Promise<Resolved> {
    const match = /^([0-9a-f]{24})\.([A-Za-z0-9_-]{32})$/.exec(token ?? '');
    if (!match) throw notFound('Meeting link');
    const [, key, sig] = match as unknown as [string, string, string];
    let meeting = await this.rawDb.collection<MeetingDoc>('meetings').findOne({ _id: key });
    let series: MeetingSeriesDoc | null = null;
    if (meeting?.series) throw notFound('Meeting link'); // occurrences are linked by series
    if (!meeting) {
      series = await this.rawDb
        .collection<MeetingSeriesDoc>('meeting_series')
        .findOne({ _id: key });
      if (!series) throw notFound('Meeting link');
      meeting = await this.occurrence(series);
      if (!meeting) throw notFound('Meeting link');
    }
    const tenantId = meeting.tenantId;
    const settings = this.settingsOf(series ?? meeting);
    const want = Buffer.from(this.signature(tenantId, key, settings.nonce));
    const got = Buffer.from(sig);
    if (want.length !== got.length || !timingSafeEqual(want, got) || !settings.enabled)
      throw notFound('Meeting link');
    await assertOrgOpen(this.rawDb, tenantId);
    return { key, tenantId, meeting, series, settings };
  }

  /** The meeting of a series a link opens now: the next one still joinable, else the last. */
  private async occurrence(s: MeetingSeriesDoc) {
    const col = this.rawDb.collection<MeetingDoc>('meetings');
    const base = { tenantId: s.tenantId, 'series.seriesId': s._id };
    const late = new Date(Date.now() - 120 * 60_000);
    return (
      (await col.findOne(
        { ...base, status: 'scheduled', endsAt: { $gt: late } },
        { sort: { startsAt: 1 } },
      )) ?? (await col.findOne(base, { sort: { startsAt: -1 } }))
    );
  }

  /** Verification is on and this server can actually email the code. */
  private async verifying(r: Resolved) {
    return r.settings.verifyEmail && (await this.mailer.enabled(r.tenantId));
  }

  async view(token: string): Promise<OpenInviteView> {
    const r = await this.resolve(token);
    const m = r.meeting;
    const organizer = await this.guests.organizer(r.tenantId, m);
    const w = this.guests.window(m);
    return {
      title: m.title,
      agenda: m.agenda,
      startsAt: m.startsAt.toISOString(),
      endsAt: m.endsAt.toISOString(),
      timeZone: m.timeZone,
      media: m.media,
      status: r.series?.status === 'cancelled' ? 'cancelled' : m.status,
      recurrence: r.series ? this.guests.summary(r.series) : null,
      organizerName: organizer.name,
      organizationName: organizer.organization,
      organizationLogo: organizer.logoPath,
      verifyEmail: await this.verifying(r),
      passcodeRequired: !!r.settings.passcode,
      locked: r.settings.locked,
      admission: r.settings.admission,
      joinOpensAt: w.opens.toISOString(),
      joinClosesAt: w.closes.toISOString(),
    };
  }

  /** Refuses links that can't take new guests now, and people who have an account here. */
  private async assertOpen(r: Resolved, email: string) {
    if (r.meeting.status === 'cancelled' || r.series?.status === 'cancelled')
      throw new AppError('CONFLICT', 'This meeting was cancelled');
    if (r.settings.locked)
      throw new AppError(
        'CONFLICT',
        'The host locked this meeting, so nobody new can join right now. Ask them to unlock it.',
      );
    if (Date.now() > this.guests.window(r.meeting).closes.getTime())
      throw new AppError('CONFLICT', 'This meeting has ended');
    const member = await this.db
      .for(r.tenantId)
      .users.findOne({ email, status: 'active' }, { projection: { _id: 1 } });
    if (member)
      throw new AppError(
        'CONFLICT',
        'This email has an account in this organization. Sign in to SampConnect and join from your calendar.',
      );
  }

  /** Checks the meeting passcode (when there is one). Wrong tries are limited per IP. */
  private async checkPasscode(r: Resolved, given: string | undefined, ip: string) {
    const want = r.settings.passcode;
    if (!want) return;
    if (!given?.trim()) throw new AppError('VALIDATION_FAILED', 'Enter the meeting passcode');
    const a = Buffer.from(this.hash(given.trim().toUpperCase()));
    const b = Buffer.from(this.hash(want.toUpperCase()));
    if (timingSafeEqual(a, b)) return;
    await this.rateLimit.consume('guest_passcode', `${r.key}:${ip}`);
    throw new AppError(
      'VALIDATION_FAILED',
      "That passcode isn't right. Check the invitation or ask the host.",
    );
  }

  private codeKey(r: Resolved, email: string) {
    return `guestcode:${r.key}:${email}`;
  }

  private hash(code: string) {
    return createHash('sha256').update(code).digest('hex');
  }

  async sendCode(token: string, input: unknown, ip: string): Promise<OpenInviteCodeResponse> {
    const { name, email, passcode } = parse(OpenInviteCodeRequestSchema, input);
    const r = await this.resolve(token);
    if (!(await this.verifying(r)))
      throw new AppError('CONFLICT', 'No code is needed for this meeting');
    await this.assertOpen(r, email);
    await this.checkPasscode(r, passcode, ip);
    await this.rateLimit.consume('guest_code_ip', ip);
    await this.rateLimit.consume('guest_code_email', `${r.key}:${email}`);
    const code = String(randomInt(0, 10 ** GUEST_CODE_LENGTH)).padStart(GUEST_CODE_LENGTH, '0');
    await this.redis.set(
      this.codeKey(r, email),
      JSON.stringify({ h: this.hash(code), tries: 0 }),
      'EX',
      GUEST_CODE_MINUTES * 60,
    );
    const organizer = await this.guests.organizer(r.tenantId, r.meeting);
    const body = guestCodeEmail({
      code,
      minutes: GUEST_CODE_MINUTES,
      guestName: name,
      title: r.meeting.title,
      organizationName: organizer.organization,
      organizationLogoUrl: organizer.logoUrl,
      color: organizer.color,
      poweredBy: organizer.poweredBy,
    });
    try {
      await this.mailer.send(r.tenantId, { to: { name, email }, ...body }, { category: 'meeting' });
    } catch {
      await this.redis.del(this.codeKey(r, email));
      throw new AppError('UNAVAILABLE', "We couldn't send the code. Try again in a moment.");
    }
    return { sent: true, expiresInMinutes: GUEST_CODE_MINUTES };
  }

  /** Checks (and uses up) the emailed code. Too many wrong tries drop it. */
  private async checkCode(r: Resolved, email: string, code: string | undefined) {
    if (!code) throw new AppError('VALIDATION_FAILED', 'Enter the code we emailed you');
    const k = this.codeKey(r, email);
    const raw = await this.redis.get(k);
    if (!raw) throw new AppError('VALIDATION_FAILED', 'That code has expired. Ask for a new one.');
    const saved = JSON.parse(raw) as { h: string; tries: number };
    const ok = timingSafeEqual(Buffer.from(saved.h), Buffer.from(this.hash(code)));
    if (!ok) {
      if (saved.tries + 1 >= MAX_CODE_TRIES) await this.redis.del(k);
      else await this.redis.set(k, JSON.stringify({ ...saved, tries: saved.tries + 1 }), 'KEEPTTL');
      throw new AppError(
        'VALIDATION_FAILED',
        saved.tries + 1 >= MAX_CODE_TRIES
          ? 'Too many wrong codes. Ask for a new one.'
          : "That code isn't right. Check the email and try again.",
      );
    }
    await this.redis.del(k);
  }

  async join(token: string, input: unknown, ip: string): Promise<OpenInviteJoinResponse> {
    const { name, email, code, passcode } = parse(OpenInviteJoinRequestSchema, input);
    await this.rateLimit.consume('guest_code_ip', ip);
    const r = await this.resolve(token);
    await this.assertOpen(r, email);
    await this.checkPasscode(r, passcode, ip);
    const verified = await this.verifying(r);
    if (verified) await this.checkCode(r, email, code);

    const existing = (r.series?.guests ?? r.meeting.guests ?? []).find((g) => g.email === email);
    if (existing && !verified && (existing.via ?? 'invite') === 'invite')
      throw new AppError(
        'CONFLICT',
        'This email was invited personally. Open the link in your invitation email to join.',
      );
    if (!existing) {
      const ctx = await this.meetings.systemContext(r.tenantId, r.meeting.organizerId);
      await this.meetings.update(ctx, r.meeting._id, {
        addGuests: [{ email, name }],
        ...(r.series ? { scope: 'series' } : {}),
      });
    }
    return this.finish(r, email, name, verified);
  }

  /** Marks the guest as joined through the link and hands back their personal link. */
  private async finish(r: Resolved, email: string, name: string, verified: boolean) {
    const t = this.db.for(r.tenantId);
    const fresh = r.series
      ? await t.meeting_series.findOne({ _id: r.series._id })
      : await t.meetings.findOne({ _id: r.meeting._id });
    const g = fresh?.guests?.find((x) => x.guestId && x.email === email);
    if (!fresh || !g) throw new AppError('INTERNAL', "Couldn't add you to the meeting");
    const set = {
      'guests.$.name': name,
      'guests.$.via': g.via ?? 'link',
      ...(verified ? { 'guests.$.emailVerified': true } : {}),
    };
    if (r.series) {
      await t.meeting_series.updateOne(
        { _id: r.series._id, 'guests.guestId': g.guestId },
        { $set: set },
      );
      await t.meetings.updateMany(
        { 'series.seriesId': r.series._id, 'guests.guestId': g.guestId },
        { $set: set },
      );
      // A meeting of the series that has already started isn't "upcoming", so a series change
      // skips it: add the guest to it too, or they could not join today's meeting.
      const now = await this.occurrence(r.series);
      if (now && !now.guests?.some((x) => x.guestId === g.guestId)) {
        const copy: MeetingGuestDoc = { ...g, name, via: g.via ?? 'link', emailVerified: verified };
        await t.meetings.updateOne({ _id: now._id }, { $push: { guests: copy } });
      }
    } else {
      await t.meetings.updateOne(
        { _id: r.meeting._id, 'guests.guestId': g.guestId },
        { $set: set },
      );
    }
    const meeting = (await t.meetings.findOne({ _id: r.meeting._id })) ?? r.meeting;
    this.meetings.broadcast(r.tenantId, meeting);
    const token = this.guests.token(r.tenantId, meeting, g);
    return { token, url: this.guests.joinUrl(r.tenantId, meeting, g) };
  }
}
