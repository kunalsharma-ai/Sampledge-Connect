import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { shownFileName } from '../messages/message.mapper.js';
import { Inject, Injectable, Logger } from '@nestjs/common';
import type { Db } from 'mongodb';
import {
  GuestChatSendSchema,
  guestIdentity,
  type GuestChatResponse,
  GUEST_EARLY_JOIN_MINUTES,
  GUEST_LATE_JOIN_MINUTES,
  GuestLobbyRequestSchema,
  GuestRsvpRequestSchema,
  type GuestAccessProblem,
  type GuestInput,
  type GuestJoinState,
  type GuestMeetingView,
  type Meeting,
  describeRecurrence,
} from '@sampledge/contracts';
import { APP_CONFIG, type AppConfig } from '../config/config.js';
import { assertOrgOpen } from '../common/org-open.js';
import { AppError, forbidden, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import type {
  CallDoc,
  MeetingDoc,
  MeetingGuestDoc,
  MeetingSeriesDoc,
} from '../database/documents.js';
import { MONGO_DB } from '../database/database.module.js';
import { TenantDb, newId } from '../database/tenant-db.js';
import { CallsService } from '../calls/calls.service.js';
import { mailColor } from '../mail/layout.js';
import { MailerService } from '../mail/mailer.service.js';
import { CaptionsService } from '../calls/captions.service.js';
import { MessagesService } from '../messages/messages.service.js';
import { RateLimitService } from '../redis/redis.module.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';
import { buildCalendar, buildIcs, type IcsVEvent } from './ics.js';
import { toRRule } from './recurrence.js';
import { guestEmail, hostBookingEmail, meetingBrand, type GuestEmailKind } from './guest-email.js';
import { BrandingService } from '../branding/branding.service.js';
import { linkSettings } from './guest-access.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { loadWorkingHours } from './working-hours.js';
import { SafetyService } from '../safety/safety.service.js';

/** What a meeting:upsert broadcast needs (MeetingsService owns the mapping). */
type ToMeeting = (m: MeetingDoc) => Meeting;

/**
 * External guests: invites by email (with an .ics calendar invite), personal join links,
 * the public guest page, and the lobby. A link is `<web>/join/<guestId>.<signature>`; the
 * signature is an HMAC over the tenant, meeting, guest and a per-guest nonce, so links can't
 * be guessed or moved to another meeting, and removing a guest kills their link.
 */
const RESPONSE_WORD = {
  accepted: 'accepted',
  tentative: 'answered maybe',
  declined: 'declined',
} as const;

@Injectable()
export class GuestsService {
  private readonly log = new Logger(GuestsService.name);
  private readonly secret: Buffer;
  /** Emails in flight (tests await them with `flush()`). */
  private readonly pending = new Set<Promise<void>>();

  constructor(
    private readonly db: TenantDb,
    @Inject(MONGO_DB) private readonly rawDb: Db,
    private readonly calls: CallsService,
    private readonly mailer: MailerService,
    private readonly messages: MessagesService,
    private readonly rateLimit: RateLimitService,
    private readonly realtime: RealtimePublisher,
    @Inject(APP_CONFIG) private readonly cfg: AppConfig,
    private readonly captions: CaptionsService,
    private readonly notifications: NotificationsService,
    private readonly safety: SafetyService,
  ) {
    // Same secret as signed file links (required in production). Dev without it: links
    // work until the API restarts.
    this.secret = cfg.FILES_URL_SECRET
      ? createHmac('sha256', cfg.FILES_URL_SECRET).update('guest-links').digest()
      : randomBytes(32);
  }

  /**
   * What on this server stops people outside the organization from joining: an address they
   * can't open (unset, localhost, a private network address) or that isn't HTTPS (browsers
   * only give camera and microphone to HTTPS pages), or no call server.
   */
  async accessProblems(tenantId: string): Promise<GuestAccessProblem[]> {
    const out: GuestAccessProblem[] = [];
    const raw = this.cfg.PUBLIC_WEB_URL?.trim();
    const fixAddress =
      'Set PUBLIC_WEB_URL in environment/api.env to the https:// address people open (your domain), then restart the api container.';
    if (!raw)
      out.push({
        code: 'address_missing',
        message:
          'This server doesn’t know its public address, so links point to localhost and nobody outside can open them.',
        fix: fixAddress,
      });
    else {
      let url: URL | null = null;
      try {
        url = new URL(raw);
      } catch {
        url = null;
      }
      if (url && isPrivateHost(url.hostname))
        out.push({
          code: 'address_local',
          message: `Links start with ${url.origin}, which only works inside your own network. People outside can’t open them.`,
          fix: fixAddress,
        });
      else if (url?.protocol === 'http:')
        out.push({
          code: 'address_http',
          message: `Links start with ${url.origin} (not https). Outside browsers block camera and microphone there, so guests can open the page but not talk or be seen.`,
          fix: 'Put HTTPS in front (Nginx Proxy Manager or similar with a certificate) and set PUBLIC_WEB_URL to the https:// address.',
        });
    }
    if (!(await this.calls.engineFor(tenantId).catch(() => null)))
      out.push({
        code: 'no_call_server',
        message: 'No call server is set up, so guests can never get into the call.',
        fix: 'Set up Integrations → Calls (LiveKit) or Calls (Jitsi Meet), then use Test calls.',
      });
    return out;
  }

  /** Whether this organization can send email (its own SMTP, the platform's, or env). */
  emailEnabled(tenantId: string): Promise<boolean> {
    return this.mailer.enabled(tenantId);
  }

  // ---------- links ----------

  /** A recurring meeting's guests get one link for the whole series. */
  private linkKey(m: Pick<MeetingDoc, '_id' | 'series'>) {
    return m.series?.seriesId ?? m._id;
  }

  private signature(tenantId: string, key: string, g: MeetingGuestDoc): string {
    return createHmac('sha256', this.secret)
      .update(`${tenantId}|${key}|${g.guestId}|${g.linkNonce}`)
      .digest('base64url')
      .slice(0, 32);
  }

  token(tenantId: string, m: Pick<MeetingDoc, '_id' | 'series'>, g: MeetingGuestDoc): string {
    return `${g.guestId}.${this.signature(tenantId, this.linkKey(m), g)}`;
  }

  joinUrl(tenantId: string, m: Pick<MeetingDoc, '_id' | 'series'>, g: MeetingGuestDoc): string {
    const base = (this.cfg.PUBLIC_WEB_URL ?? 'http://localhost:3000').replace(/\/+$/, '');
    return `${base}/join/${this.token(tenantId, m, g)}`;
  }

  /** Finds the meeting and guest a link belongs to. Any mismatch is a plain 404. */
  async resolve(token: string): Promise<{ meeting: MeetingDoc; guest: MeetingGuestDoc }> {
    const m = /^([0-9a-f]{24})\.([A-Za-z0-9_-]{32})$/.exec(token ?? '');
    if (!m) throw notFound('Invitation');
    const [, guestId, sig] = m as unknown as [string, string, string];
    const col = this.rawDb.collection<MeetingDoc>('meetings');
    let meeting = await col.findOne({ 'guests.guestId': guestId });
    if (meeting?.series) meeting = await this.currentOccurrence(meeting, guestId);
    const guest = meeting?.guests?.find((g) => g.guestId === guestId);
    if (!meeting || !guest) throw notFound('Invitation');
    const want = Buffer.from(this.signature(meeting.tenantId, this.linkKey(meeting), guest));
    const got = Buffer.from(sig);
    if (want.length !== got.length || !timingSafeEqual(want, got)) throw notFound('Invitation');
    await assertOrgOpen(this.rawDb, meeting.tenantId);
    return { meeting, guest };
  }

  /**
   * The occurrence a series link points at now: the first scheduled one the guest can still
   * join (or that is still ahead), else the last one, so the page can say it has ended.
   */
  private async currentOccurrence(any: MeetingDoc, guestId: string): Promise<MeetingDoc | null> {
    const col = this.rawDb.collection<MeetingDoc>('meetings');
    const base = {
      tenantId: any.tenantId,
      'series.seriesId': any.series!.seriesId,
      'guests.guestId': guestId,
    };
    const lateMs = GUEST_LATE_JOIN_MINUTES * 60_000;
    return (
      (await col.findOne(
        { ...base, status: 'scheduled', endsAt: { $gt: new Date(Date.now() - lateMs) } },
        { sort: { startsAt: 1 } },
      )) ?? (await col.findOne(base, { sort: { startsAt: -1 } }))
    );
  }

  loadSeries(tenantId: string, seriesId: string) {
    return this.db.for(tenantId).meeting_series.findOne({ _id: seriesId });
  }

  // ---------- organizer side ----------

  /**
   * New guest records for a meeting, skipping emails already invited. People who have an
   * account in this organization must be added as attendees instead (they get the meeting
   * in their calendar, chat and reminders).
   */
  async prepare(
    ctx: TenantContext,
    inputs: GuestInput[],
    existing: MeetingGuestDoc[] = [],
  ): Promise<MeetingGuestDoc[]> {
    if (!inputs.length) return [];
    const seen = new Set(existing.map((g) => g.email));
    const fresh: { email: string; name: string }[] = [];
    for (const i of inputs) {
      const email = i.email.trim().toLowerCase();
      if (seen.has(email)) continue;
      seen.add(email);
      fresh.push({ email, name: i.name?.trim() || email.split('@')[0]! });
    }
    if (!fresh.length) return [];
    const members = await this.db
      .for(ctx.tenantId)
      .users.find(
        { email: { $in: fresh.map((f) => f.email) }, status: 'active' },
        { projection: { email: 1 } },
      )
      .toArray();
    if (members.length)
      throw new AppError(
        'VALIDATION_FAILED',
        `${members.map((u) => u.email).join(', ')} ${members.length === 1 ? 'is' : 'are'} in your organization. Add ${members.length === 1 ? 'them' : 'these people'} as attendees instead.`,
      );
    const now = new Date();
    const mailOn = await this.mailer.enabled(ctx.tenantId);
    return fresh.map((f) => ({
      guestId: newId(),
      email: f.email,
      name: f.name,
      response: 'pending',
      linkNonce: randomBytes(12).toString('base64url'),
      invite: { status: mailOn ? 'sending' : 'not_configured', at: null, error: null },
      invitedBy: ctx.userId,
      invitedAt: now,
    }));
  }

  /** The organizer's copy of a guest's link (to paste anywhere when email isn't set up). */
  async link(ctx: TenantContext, meeting: MeetingDoc, guestId: string) {
    if (meeting.organizerId !== ctx.userId)
      throw forbidden('Only the organizer can share guest links');
    const g = meeting.guests?.find((x) => x.guestId === guestId);
    if (!g) throw notFound('Guest');
    return { url: this.joinUrl(ctx.tenantId, meeting, g) };
  }

  /**
   * Emails each guest (asynchronously) and records the outcome on their guest record.
   * Without SMTP, guests are marked `not_configured` and nothing is sent.
   */
  email(
    tenantId: string,
    meeting: MeetingDoc,
    guests: MeetingGuestDoc[],
    kind: GuestEmailKind,
    onUpdated?: () => void,
    scope: 'occurrence' | 'series' = 'series',
  ) {
    if (!guests.length) return;
    const t = this.db.for(tenantId);
    const seriesId = meeting.series?.seriesId;
    const mark = async (guestId: string, invite: MeetingGuestDoc['invite']) => {
      if (kind === 'cancelled-for-you') return; // that guest record is gone
      const set = { $set: { 'guests.$.invite': invite } };
      // A series invite's status shows on every meeting of the series.
      await (
        seriesId && scope === 'series'
          ? Promise.all([
              t.meetings.updateMany(
                { 'series.seriesId': seriesId, 'guests.guestId': guestId },
                set,
              ),
              t.meeting_series.updateOne({ _id: seriesId, 'guests.guestId': guestId }, set),
            ])
          : t.meetings.updateOne({ _id: meeting._id, 'guests.guestId': guestId }, set)
      ).catch(() => undefined);
    };
    const job = (async () => {
      if (!(await this.mailer.enabled(tenantId))) {
        for (const g of guests)
          await mark(g.guestId, { status: 'not_configured', at: null, error: null });
        onUpdated?.();
        return;
      }
      const organizer = await this.organizer(tenantId, meeting);
      for (const g of guests) {
        await mark(g.guestId, { status: 'sending', at: new Date(), error: null });
        try {
          await this.sendOne(tenantId, meeting, g, kind, organizer, scope);
          await mark(g.guestId, { status: 'sent', at: new Date(), error: null });
        } catch (e) {
          await mark(g.guestId, {
            status: 'failed',
            at: new Date(),
            error: e instanceof Error ? e.message : 'Sending failed',
          });
        }
      }
      onUpdated?.();
    })();
    this.track(job);
  }

  /** A reminder email to every guest of the meeting (no calendar file: nothing changed). */
  sendReminder(tenantId: string, meeting: MeetingDoc, minutesBefore: number) {
    const guests = (meeting.guests ?? []).filter((g) => g.email);
    if (!guests.length) return;
    this.track(
      (async () => {
        if (!(await this.mailer.enabled(tenantId))) return;
        const organizer = await this.organizer(tenantId, meeting);
        for (const g of guests) {
          const body = guestEmail('reminder', {
            title: meeting.title,
            agenda: '',
            startsAt: meeting.startsAt,
            endsAt: meeting.endsAt,
            timeZone: meeting.timeZone,
            organizerName: organizer.name,
            organizationName: organizer.organization,
            organizationLogoUrl: organizer.logoUrl,
            color: organizer.color,
            poweredBy: organizer.poweredBy,
            guestName: g.name,
            url: this.joinUrl(tenantId, meeting, g),
            place: placeOf(meeting),
            minutesBefore,
          });
          await this.mailer
            .send(
              tenantId,
              {
                to: { name: g.name, email: g.email },
                subject: body.subject,
                text: body.text,
                html: body.html,
              },
              { category: 'meeting' },
            )
            .catch((e) => this.log.warn(`guest reminder failed: ${String(e)}`));
        }
      })(),
    );
  }

  /** Emails the organizer about a booking made, moved or cancelled from a booking link. */
  emailHost(tenantId: string, meeting: MeetingDoc, kind: 'booked' | 'moved' | 'cancelled') {
    this.track(
      (async () => {
        if (!(await this.mailer.enabled(tenantId))) return;
        const host = await this.db
          .for(tenantId)
          .users.findOne(
            { _id: meeting.organizerId },
            { projection: { displayName: 1, email: 1 } },
          );
        if (!host?.email) return;
        const { hours } = (
          await loadWorkingHours(this.db.for(tenantId), [meeting.organizerId])
        ).get(meeting.organizerId)!;
        // Nothing saved and no zone known: the meeting's own zone.
        const tz = hours.chosen || hours.timeZone !== 'UTC' ? hours.timeZone : meeting.timeZone;
        const base = (this.cfg.PUBLIC_WEB_URL ?? 'http://localhost:3000').replace(/\/+$/, '');
        const organizer = await this.organizer(tenantId, meeting);
        const body = hostBookingEmail(kind, {
          hostName: host.displayName,
          title: meeting.title,
          agenda: meeting.agenda,
          startsAt: meeting.startsAt,
          endsAt: meeting.endsAt,
          timeZone: tz,
          guests: (meeting.guests ?? []).map((g) => `${g.name} <${g.email}>`),
          place: placeOf(meeting),
          url: `${base}/?calendar=${meeting._id}`,
          brand: meetingBrand({
            organizationName: organizer.organization,
            organizationLogoUrl: organizer.logoUrl,
            poweredBy: organizer.poweredBy,
            color: organizer.color,
          }),
        });
        await this.mailer
          .send(
            tenantId,
            {
              to: { name: host.displayName, email: host.email },
              subject: body.subject,
              text: body.text,
              html: body.html,
            },
            { category: 'meeting', userId: meeting.organizerId },
          )
          .catch((e) => this.log.warn(`host booking email failed: ${String(e)}`));
      })(),
    );
  }

  /** Waits for queued emails (tests, and graceful shutdown). */
  async flush(): Promise<void> {
    while (this.pending.size) await Promise.allSettled([...this.pending]);
  }

  track(p: Promise<void>) {
    const job = p.catch((e) => this.log.warn(`guest email job failed: ${String(e)}`));
    this.pending.add(job);
    void job.finally(() => this.pending.delete(job));
  }

  async organizer(tenantId: string, meeting: MeetingDoc) {
    const [user, tenant, from] = await Promise.all([
      this.db
        .for(tenantId)
        .users.findOne({ _id: meeting.organizerId }, { projection: { displayName: 1, email: 1 } }),
      this.db.tenants.findOne({ _id: tenantId }, { projection: { name: 1, branding: 1 } }),
      this.mailer.fromAddress(tenantId),
    ]);
    const logoPath = BrandingService.logoPath(tenant);
    const api = this.cfg.PUBLIC_API_URL?.replace(/\/+$/, '');
    return {
      logoPath,
      logoUrl: logoPath && api ? `${api}${logoPath}` : null,
      color: mailColor(BrandingService.resolve(tenant).primary),
      name: user?.displayName ?? 'The organizer',
      email: user?.email ?? from?.email ?? 'no-reply@localhost',
      organization: tenant?.name ?? 'SampConnect',
      poweredBy: BrandingService.resolve(tenant).hidePoweredBy
        ? null
        : BrandingService.displayName(tenant),
    };
  }

  private async sendOne(
    tenantId: string,
    meeting: MeetingDoc,
    g: MeetingGuestDoc,
    kind: GuestEmailKind,
    organizer: {
      name: string;
      email: string;
      organization: string;
      poweredBy: string | null;
      logoUrl: string | null;
      color: string;
    },
    scope: 'occurrence' | 'series',
  ) {
    const url = this.joinUrl(tenantId, meeting, g);
    const cancel = kind === 'cancelled' || kind === 'cancelled-for-you';
    const series = meeting.series ? await this.loadSeries(tenantId, meeting.series.seriesId) : null;
    const ics = await this.calendar(meeting, series, g, url, organizer, {
      cancel,
      occurrenceOnly: !!series && scope === 'occurrence',
    });
    const body = guestEmail(kind, {
      title: meeting.title,
      agenda: meeting.agenda,
      startsAt: meeting.startsAt,
      endsAt: meeting.endsAt,
      timeZone: meeting.timeZone,
      organizerName: organizer.name,
      organizationName: organizer.organization,
      organizationLogoUrl: organizer.logoUrl,
      color: organizer.color,
      poweredBy: organizer.poweredBy,
      guestName: g.name,
      url,
      recurrence: series ? this.summary(series) : null,
      occurrenceOnly: !!series && scope === 'occurrence',
      place: placeOf(meeting),
    });
    await this.mailer.send(
      tenantId,
      {
        to: { name: g.name, email: g.email },
        subject: body.subject,
        text: body.text,
        html: body.html,
        calendar: { method: cancel ? 'CANCEL' : 'REQUEST', content: ics },
      },
      { category: 'meeting' },
    );
  }

  summary(s: MeetingSeriesDoc) {
    return describeRecurrence(s.recurrence, s.anchorStartsAt.toISOString(), s.timeZone);
  }

  /**
   * The calendar invite for one guest. A plain meeting is one event in UTC. A series is a
   * master event with RRULE (local time + VTIMEZONE), EXDATEs for cancelled meetings and an
   * override for each meeting changed on its own. `occurrenceOnly` sends just one meeting's
   * change (RECURRENCE-ID), which calendars apply to that day only.
   */
  private async calendar(
    m: MeetingDoc,
    series: MeetingSeriesDoc | null,
    g: MeetingGuestDoc,
    url: string,
    organizer: { name: string; email: string },
    opts: { cancel: boolean; occurrenceOnly: boolean },
  ): Promise<string> {
    const common = {
      stamp: new Date(),
      url,
      organizer: { name: organizer.name, email: organizer.email },
      attendee: { name: g.name, email: g.email },
    };
    const event = (x: MeetingDoc | MeetingSeriesDoc, startsAt: Date, endsAt: Date) => ({
      ...common,
      startsAt,
      endsAt,
      title: x.title,
      description: [x.agenda, placeOf(m), `Join: ${url}`].filter(Boolean).join('\n\n'),
      location:
        m.cal?.format === 'in_person'
          ? m.cal.location
          : m.cal?.format === 'external'
            ? m.cal.externalUrl
            : null,
      alarmMinutes: x.remindMinutes[x.remindMinutes.length - 1] ?? null,
    });
    if (!series || !m.series)
      return buildIcs({
        ...event(m, m.startsAt, m.endsAt),
        method: opts.cancel ? 'CANCEL' : 'REQUEST',
        uid: `${m._id}@sampledge-connect`,
        sequence: m.sequence ?? 0,
      });

    const uid = `${series._id}@sampledge-connect`;
    const anchor = series.anchorStartsAt;
    const tz = { timeZone: series.timeZone, tzFrom: anchor };
    if (opts.occurrenceOnly)
      return buildCalendar({
        ...tz,
        method: opts.cancel ? 'CANCEL' : 'REQUEST',
        events: [
          {
            ...event(m, m.startsAt, m.endsAt),
            uid,
            sequence: Math.max(series.sequence, m.sequence ?? 0),
            recurrenceId: m.series.originalStartsAt,
            cancelled: opts.cancel,
          },
        ],
      });

    const occ = await this.db
      .for(m.tenantId)
      .meetings.find(
        { 'series.seriesId': series._id, 'series.originalStartsAt': { $gte: anchor } },
        { sort: { startsAt: 1 } },
      )
      .toArray();
    const master: IcsVEvent = {
      ...event(series, anchor, new Date(anchor.getTime() + series.durationMinutes * 60_000)),
      uid,
      sequence: series.sequence,
      rrule: toRRule(series.recurrence, { startsAt: anchor, timeZone: series.timeZone }),
      exdates: opts.cancel
        ? []
        : occ.filter((o) => o.status === 'cancelled').map((o) => o.series!.originalStartsAt),
    };
    const overrides: IcsVEvent[] = opts.cancel
      ? []
      : occ
          .filter((o) => o.status === 'scheduled' && o.series?.detached)
          .map((o) => ({
            ...event(o, o.startsAt, o.endsAt),
            uid,
            sequence: Math.max(series.sequence, o.sequence ?? 0),
            recurrenceId: o.series!.originalStartsAt,
          }));
    return buildCalendar({
      ...tz,
      tzTo: occ.at(-1)?.endsAt,
      method: opts.cancel ? 'CANCEL' : 'REQUEST',
      events: [master, ...overrides],
    });
  }

  // ---------- the guest's side (public, authenticated by the link) ----------

  window(m: MeetingDoc) {
    return {
      opens: new Date(m.startsAt.getTime() - GUEST_EARLY_JOIN_MINUTES * 60_000),
      closes: new Date(m.endsAt.getTime() + GUEST_LATE_JOIN_MINUTES * 60_000),
    };
  }

  async view(token: string): Promise<GuestMeetingView> {
    const { meeting: m, guest: g } = await this.resolve(token);
    const organizer = await this.organizer(m.tenantId, m);
    const w = this.window(m);
    const series = m.series ? await this.loadSeries(m.tenantId, m.series.seriesId) : null;
    return {
      meetingId: m._id,
      title: m.title,
      agenda: m.agenda,
      startsAt: m.startsAt.toISOString(),
      endsAt: m.endsAt.toISOString(),
      timeZone: m.timeZone,
      media: m.media,
      status: series?.status === 'cancelled' ? 'cancelled' : m.status,
      recurrence: series ? this.summary(series) : null,
      organizerName: organizer.name,
      organizationName: organizer.organization,
      organizationLogo: organizer.logoPath,
      guest: { guestId: g.guestId, name: g.name, email: g.email, response: g.response },
      joinOpensAt: w.opens.toISOString(),
      joinClosesAt: w.closes.toISOString(),
      admission: linkSettings(series ?? m).admission,
      place: placeOf(m),
    };
  }

  async rsvp(token: string, input: unknown, toMeeting: ToMeeting): Promise<GuestMeetingView> {
    const { response } = parse(GuestRsvpRequestSchema, input);
    const { meeting: m, guest: g } = await this.resolve(token);
    if (m.status === 'cancelled') throw new AppError('CONFLICT', 'This meeting was cancelled');
    const t = this.db.for(m.tenantId);
    const set = { $set: { 'guests.$.response': response, updatedAt: new Date() } };
    if (m.series) {
      // A guest answers for the whole series (their calendar holds one recurring event).
      const filter = {
        'series.seriesId': m.series.seriesId,
        'guests.guestId': g.guestId,
        endsAt: { $gt: new Date() },
      };
      await t.meetings.updateMany(filter, set);
      await t.meeting_series.updateOne(
        { _id: m.series.seriesId, 'guests.guestId': g.guestId },
        { $set: { 'guests.$.response': response } },
      );
      const changed = await t.meetings.find(filter, { sort: { startsAt: 1 }, limit: 20 }).toArray();
      for (const x of changed) this.broadcastMeeting(m.tenantId, x, toMeeting);
      if (g.response !== response)
        this.tellOrganizer(
          m,
          `${g.name} (guest) ${RESPONSE_WORD[response]} every meeting`,
          'response',
          g,
        );
      return this.view(token);
    }
    const updated = await t.meetings.findOneAndUpdate(
      { _id: m._id, 'guests.guestId': g.guestId },
      set,
      { returnDocument: 'after' },
    );
    if (updated) this.broadcastMeeting(m.tenantId, updated, toMeeting);
    if (g.response !== response)
      this.tellOrganizer(m, `${g.name} (guest) ${RESPONSE_WORD[response]}`, 'response', g);
    return this.view(token);
  }

  /**
   * The meeting's organizer hears about their guests: an answer (push and Alert, one per
   * guest), or someone waiting in the lobby (push only, it matters for a few minutes).
   */
  private tellOrganizer(
    m: MeetingDoc,
    body: string,
    event: 'response' | 'lobby',
    guest?: Pick<MeetingGuestDoc, 'guestId' | 'name'> | null,
    tag?: string,
  ) {
    const data = {
      type: 'meeting',
      event,
      meetingId: m._id,
      conversationId: m.conversationId,
      startsAt: m.startsAt.toISOString(),
      ...(tag ? { tag } : {}),
    };
    void (
      guest
        ? this.notifications.notifyEvent(m.tenantId, [m.organizerId], {
            kind: 'meeting_response',
            key: `mr:${m._id}:${guest.guestId}`.slice(0, 64),
            actorId: `guest:${guest.guestId}`.slice(0, 64),
            actorName: guest.name,
            meetingId: m._id,
            preview: `${body} · ${m.title}`,
            push: { title: m.title, body, data },
          })
        : this.notifications.pushToUsers(m.tenantId, [m.organizerId], m.title, body, data)
    ).catch((e) => this.log.warn(`organizer push failed for ${m._id}: ${String(e)}`));
  }

  /** The invite as a downloadable .ics (for guests whose email dropped the attachment). */
  async ics(token: string): Promise<{ fileName: string; content: string }> {
    const { meeting: m, guest: g } = await this.resolve(token);
    const organizer = await this.organizer(m.tenantId, m);
    const url = this.joinUrl(m.tenantId, m, g);
    const series = m.series ? await this.loadSeries(m.tenantId, m.series.seriesId) : null;
    const content = await this.calendar(m, series, g, url, organizer, {
      cancel: (series?.status ?? m.status) === 'cancelled',
      occurrenceOnly: false,
    });
    const safe =
      m.title
        .replace(/[^\p{L}\p{N} _-]+/gu, '')
        .trim()
        .slice(0, 60) || 'meeting';
    return { fileName: `${safe}.ics`, content };
  }

  /**
   * Where the guest stands. With `ask`, also puts them in the lobby of the live call (the
   * page calls this with their name when they press Join, then polls without it).
   */
  async lobby(token: string, input?: unknown): Promise<GuestJoinState> {
    const name = input === undefined ? null : parse(GuestLobbyRequestSchema, input).name;
    const { meeting: m, guest: g } = await this.resolve(token);
    const none = (state: GuestJoinState['state'], call: CallDoc | null = null): GuestJoinState => ({
      state,
      callId: call?._id ?? null,
      recording: !!call?.recording,
      join: null,
    });
    if (m.status === 'cancelled') return none('cancelled');
    const now = Date.now();
    const w = this.window(m);
    if (now < w.opens.getTime()) return none('too_early');
    if (now > w.closes.getTime()) return none('ended');
    const access = await this.access(m);

    let call = await this.calls.liveCall(m.tenantId, m.conversationId);
    if (!call) return none('not_started');
    const decided = call.guests?.find((x) => x.guestId === g.guestId);
    if (decided?.state === 'denied') return none('denied', call);
    if (decided)
      return {
        state: 'admitted',
        callId: call._id,
        recording: !!call.recording,
        captions: await this.captions.available(m.tenantId),
        captionsSaved: (await this.captions.saved(m.tenantId)).keep,
        join: await this.calls.guestJoinToken(call, { guestId: g.guestId, name: decided.name }),
      };
    const waiting = call.lobby?.some((l) => l.guestId === g.guestId);
    // Locked: nobody new gets in (people already waiting stay in the lobby).
    if (access.locked && !waiting) return none('locked', call);
    if (!waiting && name === null) return none('ready', call);
    // Someone new knocks: the organizer hears it even with SampConnect in the background.
    if (!waiting && access.admission !== 'auto')
      this.tellOrganizer(
        m,
        `${name ?? g.name} is waiting in the lobby`,
        'lobby',
        null,
        `lobby-${call._id}-${g.guestId}`,
      );
    call = await this.calls.enterLobby(m.tenantId, call, {
      guestId: g.guestId,
      meetingId: m._id,
      name: name ?? call.lobby?.find((l) => l.guestId === g.guestId)?.name ?? g.name,
      email: g.email,
    });
    // "Let guests in automatically": straight from the lobby into the call.
    if (access.admission === 'auto' && !access.locked)
      call = await this.calls.admitFromLobby(m.tenantId, call, g.guestId, m.organizerId);
    // Admitted between our read and the push (or by a racing request).
    const now2 = call.guests?.find((x) => x.guestId === g.guestId);
    if (now2?.state === 'denied') return none('denied', call);
    if (now2)
      return {
        state: 'admitted',
        callId: call._id,
        recording: !!call.recording,
        captions: await this.captions.available(m.tenantId),
        captionsSaved: (await this.captions.saved(m.tenantId)).keep,
        join: await this.calls.guestJoinToken(call, { guestId: g.guestId, name: now2.name }),
      };
    return none('waiting', call);
  }

  /** The meeting's guest access settings (a recurring meeting: its series'). */
  async access(m: MeetingDoc) {
    if (!m.series) return linkSettings(m);
    return linkSettings(await this.loadSeries(m.tenantId, m.series.seriesId));
  }

  /** Lets everyone waiting in the meeting's lobby in (after "Let guests in automatically"). */
  async admitWaiting(tenantId: string, m: MeetingDoc) {
    let call = await this.calls.liveCall(tenantId, m.conversationId);
    for (const l of call?.lobby ?? [])
      if (call) call = await this.calls.admitFromLobby(tenantId, call, l.guestId, m.organizerId);
  }

  /**
   * Jitsi calls: the guest's page says it is still in the call (every 20 s). Answers whether
   * the guest may stay, so a guest whose invite was withdrawn leaves the call.
   */
  async presence(
    token: string,
  ): Promise<{ state: 'in_call' | 'denied' | 'not_admitted' | 'ended' }> {
    const { meeting: m, guest: g } = await this.resolve(token);
    const call = await this.calls.liveCall(m.tenantId, m.conversationId);
    if (!call) return { state: 'ended' };
    const me = call.guests?.find((x) => x.guestId === g.guestId);
    if (!me) return { state: 'not_admitted' };
    if (me.state === 'denied') return { state: 'denied' };
    await this.calls.guestPresence(m.tenantId, call, g.guestId);
    return { state: 'in_call' };
  }

  async leaveLobby(token: string): Promise<void> {
    const { meeting: m, guest: g } = await this.resolve(token);
    const call = await this.calls.liveCall(m.tenantId, m.conversationId);
    if (call) await this.calls.leaveLobby(m.tenantId, call._id, g.guestId);
  }

  // ---------- meeting chat ----------

  /** The live call this guest is admitted to (else a 403 the page shows as "join first"). */
  private async admittedCall(token: string) {
    const { meeting: m, guest: g } = await this.resolve(token);
    const call = await this.calls.liveCall(m.tenantId, m.conversationId);
    const me = call?.guests?.find((x) => x.guestId === g.guestId);
    if (!call || !me || me.state === 'denied') throw forbidden('Join the meeting to use its chat');
    return { meeting: m, guest: g, call, name: me.name };
  }

  /**
   * Meeting chat as a guest sees it: messages since this call started (never the chat's
   * earlier history), text only, attachments by name.
   */
  async chat(token: string): Promise<GuestChatResponse> {
    const { meeting: m, guest: g, call } = await this.admittedCall(token);
    const t = this.db.for(m.tenantId);
    const docs = await t.messages
      .find(
        {
          conversationId: m.conversationId,
          messageType: 'text',
          deletedAt: null,
          createdAt: { $gte: call.startedAt },
        },
        { sort: { serverSequence: -1 }, limit: 200 },
      )
      .toArray();
    docs.reverse();
    const userIds = [
      ...new Set(docs.map((d) => d.senderId).filter((id) => !id.startsWith('guest:'))),
    ];
    const users = userIds.length
      ? await t.users.find({ _id: { $in: userIds } }, { projection: { displayName: 1 } }).toArray()
      : [];
    const names = new Map(users.map((u) => [u._id, u.displayName]));
    const mine = guestIdentity(g.guestId);
    return {
      messages: docs.map((d) => {
        const guest = (d.metadata as { guest?: { name?: string } } | undefined)?.guest;
        return {
          messageId: d._id,
          senderName: guest?.name ?? names.get(d.senderId) ?? 'Someone',
          fromGuest: !!guest,
          mine: d.senderId === mine,
          text: d.content.text,
          attachmentNames: (d.attachments ?? []).map(shownFileName),
          createdAt: d.createdAt.toISOString(),
          editedAt: d.editedAt?.toISOString() ?? null,
        };
      }),
    };
  }

  async sendChat(token: string, input: unknown): Promise<GuestChatResponse> {
    const { text } = parse(GuestChatSendSchema, input);
    const { meeting: m, guest: g, name } = await this.admittedCall(token);
    await this.rateLimit.consume('message_send', `${m.tenantId}:guest:${g.guestId}`);
    await this.safety.checkGuest(m.tenantId, 'meeting_chat', text);
    await this.messages.postGuest(m.tenantId, m.conversationId, { guestId: g.guestId, name }, text);
    return this.chat(token);
  }

  /** A caption clip from an admitted guest (see CaptionsService). */
  async captionClip(token: string, audio: unknown, mimeType: string | undefined) {
    const { meeting: m, guest: g, call, name } = await this.admittedCall(token);
    return this.captions.guest(m.tenantId, g.guestId, audio, mimeType, {
      callId: call._id,
      conversationId: call.conversationId,
      name,
    });
  }

  broadcastMeeting(tenantId: string, m: MeetingDoc, toMeeting: ToMeeting) {
    const dto = toMeeting(m);
    for (const a of m.attendees) this.realtime.toUser(tenantId, a.userId, 'meeting:upsert', dto);
  }
}

/** Where a booked meeting happens, when not only in the SampConnect room. */
export function placeOf(m: Pick<MeetingDoc, 'cal'>): string | null {
  if (m.cal?.format === 'in_person' && m.cal.location) return `In person: ${m.cal.location}`;
  if (m.cal?.format === 'external' && m.cal.externalUrl)
    return `Meeting link: ${m.cal.externalUrl}`;
  return null;
}

/** localhost, loopback, private IPv4 ranges, link-local and .local names. */
export function isPrivateHost(host: string): boolean {
  const h = host.toLowerCase().replace(/^\[|\]$/g, '');
  if (h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local') || h === '::1')
    return true;
  const m = /^(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(h);
  if (!m)
    return h.includes(':') && (h.startsWith('fc') || h.startsWith('fd') || h.startsWith('fe80:'));
  const [a, b] = [Number(m[1]), Number(m[2])];
  return (
    a === 127 ||
    a === 10 ||
    a === 0 ||
    (a === 192 && b === 168) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 169 && b === 254)
  );
}
