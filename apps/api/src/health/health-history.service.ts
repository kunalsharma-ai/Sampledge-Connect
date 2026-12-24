import {
  Inject,
  Injectable,
  Logger,
  type BeforeApplicationShutdown,
  type OnModuleInit,
} from '@nestjs/common';
import type { Redis } from 'ioredis';
import type { AnyBulkWriteOperation } from 'mongodb';
import {
  HEALTH_RANGE_HOURS,
  PlatformHealthQuerySchema,
  healthStateOf,
  type HealthFigures,
  type HealthModuleId,
  type PlatformHealthHistory,
  type PlatformUsageDay,
} from '@sampledge/contracts';
import { parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { APP_CONFIG, type AppConfig } from '../config/config.js';
import type { HealthDayDoc, HealthHourDoc } from '../database/documents.js';
import { TenantDb } from '../database/tenant-db.js';
import { PlatformAdmins } from '../platform/platform-admins.js';
import { RealtimeGateway } from '../realtime/realtime.gateway.js';
import { REDIS } from '../redis/redis.module.js';
import { drainFailures, giveBackFailures, runJob } from './jobs.js';
import { BUCKETS, Metrics, addTally, emptyTally, type HealthTally } from './metrics.js';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
/** Twice a minute, so every minute an API server is up leaves a mark. */
const SAVE_EVERY_MS = 30_000;
/** The alerts look at the last minutes, so the same counts also go into 5-minute slots. */
export const SLOT_MS = 5 * MINUTE;
const COUNT_EVERY_MS = 5 * MINUTE;
const USAGE_DAYS = 30;
/** Days counted afterwards in one go (the first start fills the last 30 days bit by bit). */
const FILL_PER_PASS = 3;
/** The document that holds what isn't about one part of the app: uptime, jobs, app errors. */
export const PLATFORM = '_platform';

const dayKey = (d: Date) => d.toISOString().slice(0, 10);
const hourStart = (t: number) => new Date(Math.floor(t / HOUR) * HOUR);
/** Our ids begin with the second they were made, so a day is a range of ids (always indexed). */
const idAt = (t: number) =>
  Math.floor(t / 1000)
    .toString(16)
    .padStart(8, '0') + '0'.repeat(16);

/** Time under which `share` of the requests stayed, read from the bands (evenly spread inside one). */
export function percentile(bands: number[], share: number): number | null {
  const total = bands.reduce((a, b) => a + b, 0);
  if (!total) return null;
  let left = total * share;
  for (let i = 0; i < bands.length; i++) {
    const n = bands[i]!;
    if (n && left <= n) {
      const from = i ? BUCKETS[i - 1]! : 0;
      // The last band has no end: all we know is "slower than this".
      const to = BUCKETS[i] ?? from;
      return Math.round((from + (to - from) * (left / n)) * 1000);
    }
    left -= n;
  }
  return Math.round(BUCKETS.at(-1)! * 1000);
}

function figures(t: HealthTally): HealthFigures {
  const timed = t.bands.reduce((a, b) => a + b, 0);
  return {
    requests: t.requests,
    errors: t.errors,
    avgMs: timed ? Math.round(t.ms / timed) : null,
    p95Ms: percentile(t.bands, 0.95),
  };
}

/**
 * System health over time (docs/monitoring.md → System health in the console). Each API server
 * adds what it counted to shared hourly totals, so restarts and several servers don't lose or
 * split the figures. Counts and times only: no people, text or file names.
 */
@Injectable()
export class HealthHistoryService implements OnModuleInit, BeforeApplicationShutdown {
  private readonly log = new Logger('HealthHistory');
  private timers: NodeJS.Timeout[] = [];

  constructor(
    private readonly db: TenantDb,
    @Inject(REDIS) private readonly redis: Redis,
    @Inject(APP_CONFIG) private readonly cfg: AppConfig,
    private readonly metrics: Metrics,
    private readonly gateway: RealtimeGateway,
    private readonly admins: PlatformAdmins,
  ) {}

  onModuleInit() {
    if (this.cfg.NODE_ENV === 'test') return;
    const every = (ms: number, job: string, fn: () => Promise<unknown>) => {
      const t = setInterval(() => void runJob(job, fn), ms);
      t.unref();
      this.timers.push(t);
    };
    every(SAVE_EVERY_MS, 'health.save', () => this.save());
    every(COUNT_EVERY_MS, 'health.count', () => this.countDays());
    void runJob('health.count', () => this.countDays());
  }

  async beforeApplicationShutdown() {
    this.timers.forEach(clearInterval);
    if (this.cfg.NODE_ENV === 'test') return;
    // The last half minute before a restart counts too.
    await this.save().catch((e) => this.log.warn(`last save failed: ${String(e)}`));
  }

  private get hours() {
    return this.db.raw.collection<HealthHourDoc>('platform_health_hours');
  }
  private get days() {
    return this.db.raw.collection<HealthDayDoc>('platform_health_days');
  }

  /** Adds what this server counted to the hour's totals. */
  async save(now = Date.now()): Promise<void> {
    const taken = this.metrics.drain();
    const failures = drainFailures();
    const minute = String(new Date(now).getUTCMinutes());
    const cache = await this.redis.ping().then(
      () => true,
      () => false,
    );
    const totals = (
      at: Date,
      id: (module: string) => string,
    ): AnyBulkWriteOperation<HealthHourDoc>[] => [
      ...[...taken.tallies].map(([module, t]) => ({
        updateOne: {
          filter: { _id: id(module) },
          update: {
            $setOnInsert: { at, module },
            $inc: {
              requests: t.requests,
              errors: t.errors,
              ms: t.ms,
              filesOpened: t.filesOpened,
              ...Object.fromEntries(t.bands.map((n, i) => [`bands.${i}`, n])),
            },
          },
          upsert: true,
        },
      })),
      {
        updateOne: {
          filter: { _id: id(PLATFORM) },
          update: {
            $setOnInsert: { at, module: PLATFORM },
            $set: { [`up.${minute}`]: true, ...(cache ? {} : { [`cacheDown.${minute}`]: true }) },
            $max: { connections: this.gateway.connectedSockets() },
            $inc: {
              // Field names can't hold the dots job names have.
              ...Object.fromEntries(
                [...failures].map(([job, n]) => [`failedJobs.${job.replace(/\./g, ':')}`, n]),
              ),
              ...Object.fromEntries([...taken.appErrors].map(([a, n]) => [`appErrors.${a}`, n])),
            },
          },
          upsert: true,
        },
      },
    ];
    const hour = hourStart(now);
    const slot = new Date(Math.floor(now / SLOT_MS) * SLOT_MS);
    try {
      await this.hours.bulkWrite(
        totals(hour, (m) => `${hour.toISOString().slice(0, 13)}|${m}`),
        { ordered: false },
      );
    } catch (e) {
      // The database is away: keep the counts for the next time.
      this.metrics.giveBack(taken);
      giveBackFailures(failures);
      throw e;
    }
    // Only for the alerts, and gone after a few hours: not worth counting twice when it fails.
    await this.db.raw.collection<HealthHourDoc>('platform_health_recent').bulkWrite(
      totals(slot, (m) => `${slot.toISOString().slice(0, 16)}|${m}`),
      { ordered: false },
    );
  }

  /** Today's figures, yesterday's final ones, and any of the last 30 days nobody counted yet. */
  async countDays(now = Date.now()): Promise<void> {
    // One server at a time is enough.
    const mine = await this.redis.set('health:count', '1', 'PX', COUNT_EVERY_MS - 5000, 'NX');
    if (!mine && this.cfg.NODE_ENV !== 'test') return;
    const today = Math.floor(now / DAY) * DAY;
    await this.countDay(today, now);
    const known = await this.days
      .find({ at: { $gte: new Date(today - USAGE_DAYS * DAY) }, final: true })
      .project<{ _id: string }>({ _id: 1 })
      .toArray();
    const done = new Set(known.map((d) => d._id));
    let filled = 0;
    for (let i = 1; i < USAGE_DAYS && filled < FILL_PER_PASS; i++) {
      const day = today - i * DAY;
      if (done.has(dayKey(new Date(day)))) continue;
      await this.countDay(day, now);
      filled++;
    }
  }

  private async countDay(start: number, now: number) {
    const raw = this.db.raw;
    const consoleId = await this.admins.consoleId();
    const notConsole = { tenantId: { $ne: consoleId } };
    const ids = { $gte: idAt(start), $lt: idAt(start + DAY) };
    const from = new Date(start);
    const isToday = now < start + DAY;
    const people = (since: number) =>
      raw
        .collection('devices')
        .aggregate<{ n: number }>([
          { $match: { ...notConsole, lastSeenAt: { $gte: new Date(since) } } },
          { $group: { _id: { t: '$tenantId', u: '$userId' } } },
          { $count: 'n' },
        ])
        .toArray()
        .then((r) => r[0]?.n ?? 0);
    const count = (name: string, f: object) =>
      raw.collection<{ _id: string }>(name).countDocuments({ ...notConsole, ...f });
    const [messages, calls, rooms, solo, uploads, today, month] = await Promise.all([
      count('messages', { _id: ids, kind: { $ne: 'system' } }),
      count('calls', { startedAt: { $gte: from, $lt: new Date(start + DAY) } }),
      count('game_rooms', { _id: ids }),
      count('game_solo', { _id: ids }),
      raw
        .collection<{ _id: string }>('attachments')
        .aggregate<{ n: number; bytes: number }>([
          { $match: { ...notConsole, _id: ids, status: 'ready' } },
          { $group: { _id: null, n: { $sum: 1 }, bytes: { $sum: '$sizeBytes' } } },
        ])
        .toArray(),
      isToday ? people(start) : 0,
      isToday ? people(now - 30 * DAY) : 0,
    ]);
    await this.days.updateOne(
      { _id: dayKey(from) },
      {
        $set: {
          at: from,
          messages,
          calls,
          games: rooms + solo,
          uploads: uploads[0]?.n ?? 0,
          uploadBytes: uploads[0]?.bytes ?? 0,
          final: !isToday,
        },
        // "Last seen" only knows the present, so people are counted while the day runs.
        ...(isToday ? { $max: { people: today, people30: month } } : {}),
      },
      { upsert: true },
    );
  }

  /** GET /v1/platform/health/history */
  async history(ctx: TenantContext, query: unknown): Promise<PlatformHealthHistory> {
    await this.admins.assert(ctx, 'overview.view');
    const { range } = parse(PlatformHealthQuerySchema, query);
    const now = Date.now();
    const hours = HEALTH_RANGE_HOURS[range];
    const end = hourStart(now).getTime() + HOUR;
    const start = end - hours * HOUR;
    const [rows, first, days] = await Promise.all([
      this.hours.find({ at: { $gte: new Date(start - hours * HOUR) } }).toArray(),
      this.hours
        .find({}, { projection: { at: 1, up: 1 } })
        .sort({ at: 1 })
        .limit(1)
        .toArray(),
      this.usage(now),
    ]);
    const since = first[0]?.at.getTime() ?? null;
    const step = range === '24h' ? HOUR : range === '7d' ? 6 * HOUR : DAY;
    const series = Array.from({ length: Math.ceil((end - start) / step) }, () => emptyTally());
    const totals = emptyTally();
    const earlier = emptyTally();
    const modules = new Map<string, { now: HealthTally; before: HealthTally }>();
    const platform: HealthHourDoc[] = [];
    for (const r of rows) {
      const t = tallyOf(r);
      const at = r.at.getTime();
      if (r.module === PLATFORM) {
        if (at >= start) platform.push(r);
        continue;
      }
      let m = modules.get(r.module);
      if (!m) modules.set(r.module, (m = { now: emptyTally(), before: emptyTally() }));
      if (at < start) {
        addTally(earlier, t);
        addTally(m.before, t);
      } else {
        addTally(totals, t);
        addTally(m.now, t);
        addTally(series[Math.floor((at - start) / step)]!, t);
      }
    }
    // Compare only with a stretch that was recorded in full.
    const comparable = since !== null && since <= start - hours * HOUR;
    const rank = { failing: 0, slow: 1, ok: 2 };
    return {
      range,
      since: since === null ? null : new Date(since).toISOString(),
      totals: figures(totals),
      before: comparable ? figures(earlier) : null,
      series: series.map((t, i) => ({
        at: new Date(start + i * step).toISOString(),
        ...figures(t),
      })),
      modules: [...modules]
        .filter(([, m]) => m.now.requests)
        .map(([id, m]) => {
          const f = figures(m.now);
          return {
            id: id as HealthModuleId,
            ...f,
            state: healthStateOf(f, id),
            before: comparable && m.before.requests ? figures(m.before) : null,
          };
        })
        .sort((a, b) => rank[a.state] - rank[b.state] || b.requests - a.requests),
      availability: availability(platform, start, now),
      failedJobs: sumFields(platform, 'failedJobs')
        .map(([job, failures]) => ({ job: job.replace(/:/g, '.'), failures }))
        .sort((a, b) => b.failures - a.failures),
      appErrors: {
        web: 0,
        phone: 0,
        desktop: 0,
        ...Object.fromEntries(sumFields(platform, 'appErrors')),
      },
      peakConnections: Math.max(0, ...platform.map((p) => p.connections ?? 0)),
      days,
    };
  }

  private async usage(now: number): Promise<PlatformUsageDay[]> {
    const today = Math.floor(now / DAY) * DAY;
    const from = new Date(today - (USAGE_DAYS - 1) * DAY);
    const [rows, opened] = await Promise.all([
      this.days.find({ at: { $gte: from } }).toArray(),
      this.hours
        .aggregate<{ _id: string; n: number }>([
          { $match: { at: { $gte: from }, module: 'files' } },
          {
            $group: {
              _id: { $dateToString: { format: '%Y-%m-%d', date: '$at' } },
              n: { $sum: '$filesOpened' },
            },
          },
        ])
        .toArray(),
    ]);
    const byDay = new Map(rows.map((r) => [r._id, r]));
    const opens = new Map(opened.map((r) => [r._id, r.n]));
    return Array.from({ length: USAGE_DAYS }, (_, i) => {
      const day = dayKey(new Date(from.getTime() + i * DAY));
      const d = byDay.get(day);
      return {
        day,
        people: d?.people ?? null,
        people30: d?.people30 ?? null,
        messages: d?.messages ?? 0,
        calls: d?.calls ?? 0,
        games: d?.games ?? 0,
        uploads: d?.uploads ?? 0,
        uploadBytes: d?.uploadBytes ?? 0,
        filesOpened: opens.get(day) ?? 0,
      };
    });
  }
}

export const tallyOf = (r: HealthHourDoc): HealthTally => ({
  requests: r.requests ?? 0,
  errors: r.errors ?? 0,
  ms: r.ms ?? 0,
  filesOpened: r.filesOpened ?? 0,
  bands: [...BUCKETS.map((_, i) => r.bands?.[i] ?? 0), r.bands?.[BUCKETS.length] ?? 0],
});

export function sumFields(
  rows: HealthHourDoc[],
  field: 'failedJobs' | 'appErrors',
): [string, number][] {
  const sum = new Map<string, number>();
  for (const r of rows)
    for (const [k, n] of Object.entries(r[field] ?? {})) sum.set(k, (sum.get(k) ?? 0) + n);
  return [...sum];
}

/** Minutes with a mark, of the minutes since recording began in this range. */
export function availability(
  rows: Pick<HealthHourDoc, 'at' | 'up' | 'cacheDown'>[],
  start: number,
  now: number,
): PlatformHealthHistory['availability'] {
  const up = new Set<number>();
  let cacheDownMinutes = 0;
  for (const r of rows) {
    for (const m of Object.keys(r.up ?? {})) up.add(r.at.getTime() / MINUTE + Number(m));
    cacheDownMinutes += Object.keys(r.cacheDown ?? {}).length;
  }
  if (!up.size) return { percent: null, downMinutes: 0, cacheDownMinutes };
  const first = Math.max(start / MINUTE, Math.min(...up));
  // The minute that is still running may not have its mark yet.
  const last = Math.floor(now / MINUTE) - 1;
  const passed = Math.max(1, last - first + 1);
  const seen = [...up].filter((m) => m >= first && m <= last).length;
  const down = Math.max(0, passed - Math.max(seen, last < first ? 1 : 0));
  return {
    percent: Math.floor(((passed - down) / passed) * 10_000) / 100,
    downMinutes: down,
    cacheDownMinutes,
  };
}
