import {
  Inject,
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import type { Db } from 'mongodb';
import type { Redis } from 'ioredis';
import ical, { type VEvent } from 'node-ical';
import {
  CALENDAR_FEED_LABELS,
  CALENDAR_FEED_REFRESH_MINUTES,
  ConnectCalendarSchema,
  MAX_CALENDAR_FEEDS,
  feedIntegrationId,
  type ConnectedCalendar,
} from '@sampledge/contracts';
import { APP_CONFIG, type AppConfig } from '../config/config.js';
import { AppError, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import type { CalendarBlockDoc, CalendarFeedDoc } from '../database/documents.js';
import { MONGO_DB } from '../database/database.module.js';
import { TenantDb, newId } from '../database/tenant-db.js';
import { decryptSecret, encryptSecret } from '../integration-settings/cipher.js';
import { REDIS } from '../redis/redis.module.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';
import { CalendarBus } from './calendar-bus.js';
import { IntegrationAccessService } from '../integration-hub/integration-access.service.js';
import { runJob } from '../health/jobs.js';
import { AppSwitches } from '../system/app-switches.service.js';

const DAY = 86_400_000;
/** Busy times are read from a day back to this far ahead. */
const AHEAD_DAYS = 180;
const MAX_BYTES = 5 * 1024 * 1024;
const MAX_EVENTS = 5000;
const FETCH_TIMEOUT_MS = 15_000;

export interface BusyInterval {
  start: Date;
  end: Date;
  allDay: boolean;
}

/**
 * Busy times in an iCalendar file between `from` and `to`: repeats expanded (with their
 * exceptions), cancelled and "free" (TRANSP:TRANSPARENT) events skipped. Time zones,
 * Windows zone names (Outlook) included, are handled by node-ical.
 */
export function busyFromIcs(text: string, from: Date, to: Date): BusyInterval[] {
  const data = ical.sync.parseICS(text);
  const out: BusyInterval[] = [];
  for (const item of Object.values(data)) {
    if (!item || item.type !== 'VEVENT') continue;
    const ev = item as VEvent;
    if (ev.recurrenceid) continue; // applied through the master's expansion
    if (String(ev.status ?? '').toUpperCase() === 'CANCELLED') continue;
    if (String(ev.transparency ?? '').toUpperCase() === 'TRANSPARENT') continue;
    const instances = ical.expandRecurringEvent(ev, { from, to });
    for (const i of instances) {
      const start = new Date(i.start as unknown as Date);
      const end = new Date(i.end as unknown as Date);
      if (!(end > start) || end <= from || start >= to) continue;
      out.push({ start, end, allDay: !!i.isFullDay });
      if (out.length >= MAX_EVENTS) return out;
    }
  }
  return out.sort((a, b) => a.start.getTime() - b.start.getTime());
}

/** Private, loopback, link-local and metadata addresses: never fetched (SSRF). */
export function isPrivateAddress(ip: string): boolean {
  if (isIP(ip) === 4) {
    const [a, b] = ip.split('.').map(Number) as [number, number];
    return (
      a === 10 ||
      a === 127 ||
      a === 0 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 100 && b >= 64 && b <= 127) ||
      a >= 224
    );
  }
  const v = ip.toLowerCase();
  if (v.startsWith('::ffff:')) return isPrivateAddress(v.slice(7));
  return (
    v === '::1' || v === '::' || v.startsWith('fe80:') || v.startsWith('fc') || v.startsWith('fd')
  );
}

function hint(url: string) {
  try {
    const u = new URL(url);
    return `${u.host}/…${url.slice(-4)}`;
  } catch {
    return '…';
  }
}

/**
 * Outside calendars (Google, Outlook, Apple) read through their private iCal address. Each
 * busy time becomes a calendar block (source `feed`), so it closes slots on booking links, in
 * "find a time" and in SampForce, and shows in the person's own calendar as "Busy".
 */
@Injectable()
export class CalendarFeedsService implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger(CalendarFeedsService.name);
  private timer: NodeJS.Timeout | null = null;
  /** Tests swap in their own fetcher. */
  fetcher: (url: string) => Promise<string> = (url) => this.fetchIcs(url);

  constructor(
    private readonly db: TenantDb,
    @Inject(MONGO_DB) private readonly rawDb: Db,
    @Inject(REDIS) private readonly redis: Redis,
    @Inject(APP_CONFIG) private readonly cfg: AppConfig,
    private readonly realtime: RealtimePublisher,
    private readonly bus: CalendarBus,
    private readonly access: IntegrationAccessService,
    private readonly switches: AppSwitches,
  ) {}

  /** Outside calendars are integrations too: only people the admin allowed may use them. */
  private async allowed(tenantId: string, userId: string, provider: CalendarFeedDoc['provider']) {
    return this.access.canUse(tenantId, userId, feedIntegrationId(provider), 'busy');
  }

  onModuleInit() {
    if (this.cfg.NODE_ENV === 'test') return;
    this.timer = setInterval(() => void runJob('calendar.sweep', () => this.sweep()), 60_000);
    this.timer.unref?.();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  private dto(f: CalendarFeedDoc): ConnectedCalendar {
    return {
      feedId: f._id,
      provider: f.provider,
      name: f.name || CALENDAR_FEED_LABELS[f.provider],
      addressHint: f.addressHint,
      status: f.status,
      error: f.error,
      lastSyncAt: f.lastSyncAt?.toISOString() ?? null,
      busyCount: f.busyCount,
      createdAt: f.createdAt.toISOString(),
    };
  }

  async list(ctx: TenantContext): Promise<ConnectedCalendar[]> {
    const feeds = await this.db
      .for(ctx.tenantId)
      .calendar_feeds.find({ userId: ctx.userId }, { sort: { createdAt: 1 } })
      .toArray();
    return feeds.map((f) => this.dto(f));
  }

  async add(ctx: TenantContext, input: unknown): Promise<ConnectedCalendar> {
    const req = parse(ConnectCalendarSchema, input);
    this.switches.assertIntegration(feedIntegrationId(req.provider));
    if (!(await this.allowed(ctx.tenantId, ctx.userId, req.provider)))
      throw new AppError(
        'FORBIDDEN',
        `Your admin hasn’t given you ${CALENDAR_FEED_LABELS[req.provider]} in SampConnect. Ask them to add you in Integrations.`,
        { reason: 'integration_access' },
      );
    const t = this.db.for(ctx.tenantId);
    if ((await t.calendar_feeds.countDocuments({ userId: ctx.userId })) >= MAX_CALENDAR_FEEDS)
      throw new AppError('VALIDATION_FAILED', `Connect at most ${MAX_CALENDAR_FEEDS} calendars`);
    // Read it once now, so a wrong address is reported straight away.
    const text = await this.fetcher(req.url).catch((e: Error) => {
      throw new AppError('VALIDATION_FAILED', e.message);
    });
    if (!/BEGIN:VCALENDAR/i.test(text))
      throw new AppError(
        'VALIDATION_FAILED',
        'That address does not return a calendar. Copy the secret iCal (ICS) address.',
      );
    const doc = await t.calendar_feeds.insertOne({
      userId: ctx.userId,
      provider: req.provider,
      name: req.name,
      url: encryptSecret(req.url),
      addressHint: hint(req.url),
      status: 'pending',
      error: null,
      lastSyncAt: null,
      nextSyncAt: new Date(),
      busyCount: 0,
      createdAt: new Date(),
    });
    return this.dto(await this.apply(doc, text));
  }

  async remove(ctx: TenantContext, id: string) {
    const t = this.db.for(ctx.tenantId);
    const f = await t.calendar_feeds.findOne({ _id: id, userId: ctx.userId });
    if (!f) throw notFound('Calendar');
    await t.calendar_blocks.deleteMany({ feedId: id });
    await t.calendar_feeds.deleteMany({ _id: id });
    this.changed(f);
    return { deleted: true as const };
  }

  async refresh(ctx: TenantContext, id: string): Promise<ConnectedCalendar> {
    const f = await this.db
      .for(ctx.tenantId)
      .calendar_feeds.findOne({ _id: id, userId: ctx.userId });
    if (!f) throw notFound('Calendar');
    return this.dto(await this.sync(f));
  }

  /** Reads every feed that is due. One replica at a time. */
  async sweep(now = new Date()) {
    const ok = await this.redis.set('lock:calendar:feeds', '1', 'PX', 55_000, 'NX');
    if (ok !== 'OK') return 0;
    const due = await this.rawDb
      .collection<CalendarFeedDoc>('calendar_feeds')
      .find({ nextSyncAt: { $lte: now } })
      .limit(50)
      .toArray();
    for (const f of due) await this.sync(f).catch(() => undefined);
    return due.length;
  }

  async sync(f: CalendarFeedDoc): Promise<CalendarFeedDoc> {
    // Not read while the switch is off; the busy times known so far stay.
    if (this.switches.integrationOff(feedIntegrationId(f.provider))) return f;
    if (!(await this.allowed(f.tenantId, f.userId, f.provider))) {
      // Access removed: its busy times stop counting at once; the link stays until they remove it.
      const removed = await this.db.for(f.tenantId).calendar_blocks.deleteMany({ feedId: f._id });
      if (removed.deletedCount) this.changed(f);
      return this.fail(
        f,
        `Paused: your admin removed your access to ${CALENDAR_FEED_LABELS[f.provider]}.`,
      );
    }
    let text: string;
    try {
      text = await this.fetcher(decryptSecret(f.url));
    } catch (e) {
      return this.fail(f, e instanceof Error ? e.message : 'Could not read the calendar');
    }
    return this.apply(f, text);
  }

  /** Replaces the feed's busy blocks with what the file holds now. */
  private async apply(f: CalendarFeedDoc, text: string): Promise<CalendarFeedDoc> {
    let busy: BusyInterval[];
    const now = Date.now();
    try {
      busy = busyFromIcs(text, new Date(now - DAY), new Date(now + AHEAD_DAYS * DAY));
    } catch {
      return this.fail(f, 'The calendar file could not be read');
    }
    const t = this.db.for(f.tenantId);
    const label = `Busy (${f.name || CALENDAR_FEED_LABELS[f.provider]})`.slice(0, 300);
    const at = new Date();
    const blocks: Omit<CalendarBlockDoc, 'tenantId'>[] = busy.map((b) => ({
      _id: newId(),
      userId: f.userId,
      startsAt: b.start,
      endsAt: b.end,
      allDay: b.allDay,
      title: label,
      source: 'feed',
      sampforceBlockId: null,
      feedId: f._id,
      createdBy: f.userId,
      createdAt: at,
      updatedAt: at,
    }));
    const before = await t.calendar_blocks
      .find({ feedId: f._id }, { projection: { startsAt: 1, endsAt: 1 } })
      .toArray();
    const same =
      before.length === blocks.length &&
      before
        .map((b) => `${b.startsAt.getTime()}-${b.endsAt.getTime()}`)
        .sort()
        .join() ===
        blocks
          .map((b) => `${b.startsAt.getTime()}-${b.endsAt.getTime()}`)
          .sort()
          .join();
    if (!same) {
      await t.calendar_blocks.deleteMany({ feedId: f._id });
      if (blocks.length) await t.calendar_blocks.insertMany(blocks as CalendarBlockDoc[]);
    }
    const updated = await t.calendar_feeds.findOneAndUpdate(
      { _id: f._id },
      {
        $set: {
          status: 'ok',
          error: null,
          lastSyncAt: at,
          nextSyncAt: new Date(at.getTime() + CALENDAR_FEED_REFRESH_MINUTES * 60_000),
          busyCount: blocks.length,
        },
      },
      { returnDocument: 'after' },
    );
    if (!same || f.status !== 'ok') this.changed(f);
    return updated ?? f;
  }

  /** Keeps the last busy times (better than showing the time as free) and says what failed. */
  private async fail(f: CalendarFeedDoc, error: string): Promise<CalendarFeedDoc> {
    const updated = await this.db.for(f.tenantId).calendar_feeds.findOneAndUpdate(
      { _id: f._id },
      {
        $set: {
          status: 'error',
          error: error.slice(0, 300),
          nextSyncAt: new Date(Date.now() + CALENDAR_FEED_REFRESH_MINUTES * 60_000),
        },
      },
      { returnDocument: 'after' },
    );
    if (f.status !== 'error') this.changed(f);
    this.log.warn(`calendar feed ${f._id}: ${error}`);
    return updated ?? f;
  }

  private changed(f: CalendarFeedDoc) {
    this.realtime.toUser(f.tenantId, f.userId, 'calendar:changed', { area: 'blocks' });
    this.realtime.toUser(f.tenantId, f.userId, 'meetings:changed', { area: 'working_hours' });
    this.bus.busyChanged(f.tenantId, [f.userId]);
  }

  /** HTTPS GET with public addresses only, 3 redirects, a size cap and a timeout. */
  private async fetchIcs(raw: string): Promise<string> {
    let url = raw;
    for (let hop = 0; hop < 4; hop++) {
      const u = new URL(url);
      if (u.protocol !== 'https:') throw new Error('Use an https:// calendar address');
      const host = u.hostname.replace(/^\[|\]$/g, '');
      const addrs = isIP(host)
        ? [{ address: host }]
        : await lookup(host, { all: true }).catch(() => {
            throw new Error(`Could not find ${host}`);
          });
      if (addrs.some((a) => isPrivateAddress(a.address)))
        throw new Error('That address points to a private network');
      const ctl = new AbortController();
      const timer = setTimeout(() => ctl.abort(), FETCH_TIMEOUT_MS);
      try {
        const res = await fetch(url, {
          redirect: 'manual',
          signal: ctl.signal,
          headers: { Accept: 'text/calendar, */*', 'User-Agent': 'SampConnect-Calendar/1.0' },
        });
        if (res.status >= 300 && res.status < 400 && res.headers.get('location')) {
          url = new URL(res.headers.get('location')!, url).toString();
          continue;
        }
        if (res.status === 401 || res.status === 403 || res.status === 404)
          throw new Error(
            'The calendar address was refused. Copy the secret address again (it may have been reset).',
          );
        if (!res.ok) throw new Error(`The calendar server answered ${res.status}`);
        const reader = res.body?.getReader();
        if (!reader) return '';
        const chunks: Uint8Array[] = [];
        let size = 0;
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          size += value.length;
          if (size > MAX_BYTES) {
            await reader.cancel();
            throw new Error('The calendar is larger than 5 MB');
          }
          chunks.push(value);
        }
        return Buffer.concat(chunks).toString('utf8');
      } catch (e) {
        if ((e as Error).name === 'AbortError')
          throw new Error('The calendar did not answer in time');
        throw e;
      } finally {
        clearTimeout(timer);
      }
    }
    throw new Error('Too many redirects');
  }
}
