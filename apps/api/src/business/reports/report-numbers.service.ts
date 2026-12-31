import { Injectable } from '@nestjs/common';
import {
  LEAD_SOURCES,
  LEAD_SOURCE_LABELS,
  REPORT_METRICS,
  REPORT_METRIC_KEYS,
  REPORT_PARTS,
  REPORT_PART_LABELS,
  REPORT_PART_MODULES,
  addDays,
  currencyDigits,
  dayDiff,
  fromWallClock,
  isTopScore,
  reportRange,
  wallClock,
  type BusinessReport,
  type BusinessWaiting,
  type LeadSource,
  type ReportMetricKey,
  type ReportPart,
  type ReportQuery,
  type ReportSection,
  type ReportSeries,
  type ReportTable,
} from '@sampledge/contracts';
import { TenantDb } from '../../database/tenant-db.js';
import { BusinessAccessService } from '../business-access.service.js';

/** Who looks: managers see everybody by name, others only themselves. */
export interface ReportViewer {
  userId: string;
  manager: boolean;
}
interface Span {
  tenantId: string;
  days: string[];
  tz: string;
  currency: string;
  at: { $gte: Date; $lt: Date };
  viewer: ReportViewer;
  campaignId: string | null;
  channel: ReportQuery['channel'];
  /** The rows of the tables are only worked out for the period itself. */
  tables: boolean;
}
type Values = Partial<Record<ReportMetricKey, number | null>>;
interface Measured {
  values: Values;
  series: { key: ReportMetricKey; label: string; values: number[] }[];
  tables: ReportTable[];
}

const MIN = 60_000;
const MOST_ROWS = 50_000;
const share = (n: number, of: number) => (of ? Math.round((n / of) * 1000) / 10 : null);
/** Half are below it: one forgotten conversation doesn't change it, as it would an average. */
export function median(xs: number[]): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return Math.round((s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2) * 10) / 10;
}
const count = (field: string, ...values: unknown[]) => ({
  $sum: { $cond: [{ $in: [field, values] }, 1, 0] },
});
const has = (field: string) => ({ $sum: { $cond: [{ $gt: [field, null] }, 1, 0] } });

/** Counts the numbers of Business reports from the records (docs/business-reports.md). */
@Injectable()
export class ReportNumbers {
  constructor(
    private readonly db: TenantDb,
    private readonly access: BusinessAccessService,
  ) {}

  async timeZone(tenantId: string): Promise<string> {
    const t = this.db.for(tenantId);
    const [profile, desk] = await Promise.all([
      t.business_profiles.findOne({}, { projection: { timezone: 1 } }),
      t.booking_desks.findOne({}, { projection: { 'settings.timeZone': 1 } }),
    ]);
    const tz = profile?.timezone || desk?.settings.timeZone || 'Asia/Kolkata';
    try {
      new Intl.DateTimeFormat('en', { timeZone: tz });
      return tz;
    } catch {
      return 'Asia/Kolkata';
    }
  }

  /** The parts this workspace has numbers for. */
  async parts(tenantId: string): Promise<ReportPart[]> {
    const on = await this.access.allowed(tenantId);
    return REPORT_PARTS.filter((p) => REPORT_PART_MODULES[p].some((m) => on.includes(m)));
  }

  async build(
    tenantId: string,
    name: string,
    q: ReportQuery,
    viewer: ReportViewer,
  ): Promise<BusinessReport> {
    const t = this.db.for(tenantId);
    const [tz, have, shop] = await Promise.all([
      this.timeZone(tenantId),
      this.parts(tenantId),
      t.shops.findOne({}, { projection: { 'settings.currency': 1 } }),
    ]);
    const range = reportRange(q, wallClock(new Date(), tz).date);
    const currency = shop?.settings.currency ?? 'INR';
    const parts = have.filter((p) => !q.parts.length || q.parts.includes(p));
    const span = (from: string, to: string, tables: boolean): Span => ({
      tenantId,
      tz,
      currency,
      viewer,
      tables,
      campaignId: q.campaignId,
      channel: q.channel,
      days: Array.from({ length: dayDiff(from, to) + 1 }, (_, i) => addDays(from, i)),
      at: {
        $gte: fromWallClock(from, '00:00', tz),
        $lt: fromWallClock(addDays(to, 1), '00:00', tz),
      },
    });
    const now = span(range.from, range.to, true);
    const before = span(range.compareFrom, range.compareTo, false);
    const wanted = (k: string) => !q.metrics.length || q.metrics.includes(k as ReportMetricKey);
    const sections = await Promise.all(
      parts.map(async (part): Promise<ReportSection> => {
        const [a, b] = await Promise.all([this[part](now), this[part](before)]);
        return {
          part,
          label: REPORT_PART_LABELS[part],
          metrics: REPORT_METRIC_KEYS.filter((k) => k in a.values && wanted(k)).map((key) => ({
            key,
            label: REPORT_METRICS[key][1],
            unit: REPORT_METRICS[key][2],
            value: a.values[key] ?? null,
            before: b.values[key] ?? null,
          })),
          series: a.series
            .filter((s) => wanted(s.key))
            .map((s): ReportSeries => {
              const old = b.series.find((x) => x.key === s.key)?.values ?? [];
              return {
                ...s,
                unit: REPORT_METRICS[s.key][2],
                // A month compared with a shorter one: the missing days count nothing.
                before: s.values.map((_, i) => old[i] ?? 0),
              };
            }),
          tables: a.tables.filter((x) => x.rows.length),
        };
      }),
    );
    return {
      name,
      ...range,
      timeZone: tz,
      currency,
      leftOut: await this.otherCurrencies(now, parts),
      days: now.days,
      sections: sections.filter((s) => s.metrics.length || s.tables.length),
      generatedAt: new Date().toISOString(),
    };
  }

  private async otherCurrencies(s: Span, parts: ReportPart[]): Promise<string[]> {
    const t = this.db.for(s.tenantId);
    const [deals, orders] = await Promise.all([
      parts.includes('customers')
        ? t.crm_deals.distinct('currency', { status: 'won', closedAt: s.at })
        : [],
      parts.includes('orders') ? t.shop_orders.distinct('currency', { createdAt: s.at }) : [],
    ]);
    return [...new Set([...deals, ...orders] as string[])].filter((c) => c !== s.currency).sort();
  }

  private byDay(s: Span, rows: { _id: string; n: number }[]) {
    const at = new Map(rows.map((r) => [r._id, r.n]));
    return s.days.map((d) => at.get(d) ?? 0);
  }
  private dayOf(s: Span, field: string) {
    return { $dateToString: { format: '%Y-%m-%d', date: field, timezone: s.tz } };
  }
  /** Names of the team: everybody for managers, only themselves for the others. */
  private async team<T extends { _id: string | null }>(s: Span, rows: T[]) {
    const mine = rows.filter((r) => r._id && (s.viewer.manager || r._id === s.viewer.userId));
    const users = await this.db
      .for(s.tenantId)
      .users.find({ _id: { $in: mine.map((r) => r._id!) } }, { projection: { displayName: 1 } })
      .toArray();
    const name = new Map(users.map((u) => [u._id, u.displayName]));
    return mine
      .flatMap((r) => (name.has(r._id!) ? [{ name: name.get(r._id!)!, row: r }] : []))
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  // ─── customers and sales ────────────────────────────────────────────────

  /** Contacts that bought (an order or a won deal) up to `before`, with how often. */
  private async buyers(s: Span, at: object) {
    const t = this.db.for(s.tenantId);
    const [orders, deals] = await Promise.all([
      t.shop_orders
        .aggregate<{ _id: string; n: number }>([
          { $match: { createdAt: at, status: { $ne: 'cancelled' }, contactId: { $gt: '' } } },
          { $group: { _id: '$contactId', n: { $sum: 1 } } },
        ])
        .toArray(),
      t.crm_deals
        .aggregate<{ _id: string; n: number }>([
          { $match: { closedAt: at, status: 'won', contactId: { $gt: '' } } },
          { $group: { _id: '$contactId', n: { $sum: 1 } } },
        ])
        .toArray(),
    ]);
    const out = new Map<string, number>();
    for (const r of [...orders, ...deals]) out.set(r._id, (out.get(r._id) ?? 0) + r.n);
    return out;
  }

  async customers(s: Span): Promise<Measured> {
    const t = this.db.for(s.tenantId);
    const length = s.at.$lt.getTime() - s.at.$gte.getTime();
    const [added, daily, closed, made, wonDaily, now, everBefore, last] = await Promise.all([
      t.crm_contacts
        .aggregate<{ _id: { source: string; lifecycle: string }; n: number }>([
          { $match: { kind: 'person', createdAt: s.at } },
          { $group: { _id: { source: '$source', lifecycle: '$lifecycle' }, n: { $sum: 1 } } },
        ])
        .toArray(),
      t.crm_contacts
        .aggregate<{ _id: string; n: number }>([
          { $match: { kind: 'person', createdAt: s.at } },
          { $group: { _id: this.dayOf(s, '$createdAt'), n: { $sum: 1 } } },
        ])
        .toArray(),
      t.crm_deals
        .aggregate<{ _id: string | null; won: number; lost: number; value: number }>([
          { $match: { closedAt: s.at, status: { $in: ['won', 'lost'] } } },
          {
            $group: {
              _id: '$ownerId',
              won: count('$status', 'won'),
              lost: count('$status', 'lost'),
              value: {
                $sum: {
                  $cond: [
                    { $and: [{ $eq: ['$status', 'won'] }, { $eq: ['$currency', s.currency] }] },
                    '$value',
                    0,
                  ],
                },
              },
            },
          },
        ])
        .toArray(),
      t.crm_deals.countDocuments({ createdAt: s.at }),
      t.crm_deals
        .aggregate<{ _id: string; n: number }>([
          { $match: { closedAt: s.at, status: 'won', currency: s.currency } },
          { $group: { _id: this.dayOf(s, '$closedAt'), n: { $sum: '$value' } } },
        ])
        .toArray(),
      this.buyers(s, s.at),
      this.buyers(s, { $lt: s.at.$gte }),
      this.buyers(s, { $gte: new Date(s.at.$gte.getTime() - length), $lt: s.at.$gte }),
    ]);
    const sum = (f: (r: (typeof added)[number]) => boolean) =>
      added.filter(f).reduce((n, r) => n + r.n, 0);
    const won = closed.reduce((n, r) => n + r.won, 0);
    const lost = closed.reduce((n, r) => n + r.lost, 0);
    const again = [...now].filter(([id, n]) => n + (everBefore.get(id) ?? 0) >= 2).length;
    const kept = [...last.keys()].filter((id) => now.has(id)).length;
    const tables: ReportTable[] = [];
    if (s.tables) {
      const sources = LEAD_SOURCES.map((x: LeadSource) => {
        const mine = (r: (typeof added)[number]) => r._id.source === x;
        const n = sum(mine);
        return [
          LEAD_SOURCE_LABELS[x],
          n,
          sum((r) => mine(r) && r._id.lifecycle === 'customer'),
        ] as [string, number, number];
      })
        .filter((r) => r[1])
        .sort((a, b) => b[1] - a[1]);
      tables.push({
        key: 'sources',
        title: 'Where new contacts came from',
        hint: null,
        head: ['Source', 'Added', 'Customers now'],
        units: ['count', 'count'],
        rows: sources,
      });
      tables.push({
        key: 'sales_team',
        title: 'Sales team',
        hint: 'Deals closed in this period, by their owner',
        head: ['Person', 'Won', 'Lost', 'Won value'],
        units: ['count', 'count', 'money'],
        rows: (await this.team(s, closed)).map(({ name, row }) => [
          name,
          row.won,
          row.lost,
          row.value,
        ]),
      });
    }
    return {
      values: {
        contacts_added: sum(() => true),
        leads_qualified: sum((r) => ['qualified', 'customer'].includes(r._id.lifecycle)),
        customers_new: sum((r) => r._id.lifecycle === 'customer'),
        customers_repeat: again,
        customers_kept: share(kept, last.size),
        deals_created: made,
        deals_won: won,
        deals_lost: lost,
        deals_win_rate: share(won, won + lost),
        deals_value: closed.reduce((n, r) => n + r.value, 0),
      },
      series: [
        { key: 'contacts_added', label: 'New contacts', values: this.byDay(s, daily) },
        { key: 'deals_value', label: 'Won value', values: this.byDay(s, wonDaily) },
      ],
      tables,
    };
  }

  // ─── orders ─────────────────────────────────────────────────────────────

  async orders(s: Span): Promise<Measured> {
    const t = this.db.for(s.tenantId);
    const match = { currency: s.currency, createdAt: s.at };
    // Prices are kept in paise and cents.
    const unit = 10 ** currencyDigits(s.currency);
    const major = (n: number) => Math.round((n / unit) * 100) / 100;
    const [daily, cancelled, [paid], top] = await Promise.all([
      t.shop_orders
        .aggregate<{ _id: string; n: number; value: number }>([
          { $match: { ...match, status: { $ne: 'cancelled' } } },
          {
            $group: { _id: this.dayOf(s, '$createdAt'), n: { $sum: 1 }, value: { $sum: '$total' } },
          },
        ])
        .toArray(),
      t.shop_orders.countDocuments({ ...match, status: 'cancelled' }),
      t.shop_orders
        .aggregate<{ n: number }>([
          { $match: { currency: s.currency, 'payments.at': s.at } },
          { $unwind: '$payments' },
          { $match: { 'payments.at': s.at } },
          {
            $group: {
              _id: null,
              n: {
                $sum: {
                  $cond: [
                    { $eq: ['$payments.kind', 'refund'] },
                    { $multiply: ['$payments.amount', -1] },
                    '$payments.amount',
                  ],
                },
              },
            },
          },
        ])
        .toArray(),
      s.tables
        ? t.shop_orders
            .aggregate<{ _id: string; qty: number; value: number }>([
              { $match: { ...match, status: { $ne: 'cancelled' } } },
              { $unwind: '$lines' },
              {
                $group: {
                  _id: '$lines.name',
                  qty: { $sum: '$lines.qty' },
                  value: { $sum: { $multiply: ['$lines.qty', '$lines.unit'] } },
                },
              },
              { $sort: { value: -1, _id: 1 } },
              { $limit: 20 },
            ])
            .toArray()
        : [],
    ]);
    const n = daily.reduce((x, r) => x + r.n, 0);
    const value = daily.reduce((x, r) => x + r.value, 0);
    return {
      values: {
        orders_count: n,
        orders_value: major(value),
        orders_paid: major(paid?.n ?? 0),
        orders_average: n ? major(value / n) : null,
        orders_cancelled: cancelled,
      },
      series: [
        {
          key: 'orders_value',
          label: 'Order value',
          values: this.byDay(
            s,
            daily.map((d) => ({ _id: d._id, n: major(d.value) })),
          ),
        },
        { key: 'orders_count', label: 'Orders', values: this.byDay(s, daily) },
      ],
      tables: [
        {
          key: 'products',
          title: 'Products and services',
          hint: 'The 20 with the most order value',
          head: ['Name', 'Sold', 'Value'],
          units: ['count', 'money'],
          rows: top.map((x) => [x._id, x.qty, major(x.value)]),
        },
      ],
    };
  }

  // ─── bookings ───────────────────────────────────────────────────────────

  async bookings(s: Span): Promise<Measured> {
    const t = this.db.for(s.tenantId);
    const steps = {
      done: count('$status', 'completed'),
      missed: count('$status', 'no_show'),
      cancelled: count('$status', 'cancelled'),
    };
    const [made, services, staff] = await Promise.all([
      t.service_bookings
        .aggregate<{ _id: string; n: number }>([
          { $match: { createdAt: s.at } },
          { $group: { _id: this.dayOf(s, '$createdAt'), n: { $sum: 1 } } },
        ])
        .toArray(),
      t.service_bookings
        .aggregate<{ _id: string; n: number; done: number; missed: number; cancelled: number }>([
          { $match: { startsAt: s.at } },
          { $group: { _id: '$serviceName', n: { $sum: 1 }, ...steps } },
          { $sort: { n: -1, _id: 1 } },
        ])
        .toArray(),
      s.tables
        ? t.service_bookings
            .aggregate<{ _id: string | null; n: number; done: number; missed: number }>([
              { $match: { startsAt: s.at, status: { $ne: 'cancelled' } } },
              { $group: { _id: '$staffId', n: { $sum: 1 }, done: steps.done, missed: steps.missed } }, // prettier-ignore
            ])
            .toArray()
        : [],
    ]);
    const sum = (k: 'done' | 'missed' | 'cancelled') => services.reduce((n, r) => n + r[k], 0);
    return {
      values: {
        bookings_made: made.reduce((n, r) => n + r.n, 0),
        bookings_done: sum('done'),
        bookings_no_show: sum('missed'),
        bookings_cancelled: sum('cancelled'),
      },
      series: [{ key: 'bookings_made', label: 'Bookings made', values: this.byDay(s, made) }],
      tables: [
        {
          key: 'services',
          title: 'Services',
          hint: 'By the day of the booking',
          head: ['Service', 'Booked', 'Took place', 'Did not come', 'Cancelled'],
          units: ['count', 'count', 'count', 'count'],
          rows: services.slice(0, 20).map((x) => [x._id, x.n, x.done, x.missed, x.cancelled]),
        },
        {
          key: 'booking_team',
          title: 'Bookings by person',
          hint: null,
          head: ['Person', 'Booked', 'Took place', 'Did not come'],
          units: ['count', 'count', 'count'],
          rows: (await this.team(s, staff)).map(({ name, row }) => [name, row.n, row.done, row.missed]), // prettier-ignore
        },
      ],
    };
  }

  // ─── broadcasts and campaigns ───────────────────────────────────────────

  async messages(s: Span): Promise<Measured> {
    const t = this.db.for(s.tenantId);
    const only = s.campaignId
      ? await t.broadcasts.find({ campaignId: s.campaignId }, { projection: { _id: 1 } }).toArray()
      : null;
    const match = {
      createdAt: s.at,
      ...(only ? { broadcastId: { $in: only.map((b) => b._id) } } : {}),
      ...(s.channel ? { channel: s.channel } : {}),
    };
    type Row = {
      sent: number;
      delivered: number;
      read: number;
      replied: number;
      clicked: number;
      answered: number;
      unsub: number;
      failed: number;
    };
    const sums = {
      sent: count('$status', 'sent', 'delivered', 'read'),
      delivered: count('$status', 'delivered', 'read'),
      read: count('$status', 'read'),
      replied: has('$repliedAt'),
      clicked: has('$clickedAt'),
      answered: has('$answer'),
      unsub: has('$unsubscribedAt'),
      failed: count('$status', 'failed'),
    };
    const [[all], daily, [reminders], started, per] = await Promise.all([
      t.marketing_sends.aggregate<Row>([{ $match: match }, { $group: { _id: null, ...sums } }]).toArray(), // prettier-ignore
      t.marketing_sends
        .aggregate<{ _id: string; n: number }>([
          { $match: { ...match, status: { $in: ['sent', 'delivered', 'read'] } } },
          { $group: { _id: this.dayOf(s, '$createdAt'), n: { $sum: 1 } } },
        ])
        .toArray(),
      t.marketing_sends
        .aggregate<{ sent: number; worked: number }>([
          { $match: { ...match, reminder: { $gt: 0 } } },
          {
            $group: {
              _id: null,
              sent: sums.sent,
              worked: {
                $sum: {
                  $cond: [
                    {
                      $or: [
                        { $gt: ['$repliedAt', null] },
                        { $gt: ['$clickedAt', null] },
                        { $gt: ['$doneAt', null] },
                      ],
                    },
                    1,
                    0,
                  ],
                },
              },
            },
          },
        ])
        .toArray(),
      t.broadcasts.countDocuments({
        startedAt: s.at,
        ...(s.campaignId ? { campaignId: s.campaignId } : {}),
        ...(s.channel ? { 'content.channel': s.channel } : {}),
      }),
      s.tables
        ? t.marketing_sends
            .aggregate<Row & { _id: string | null }>([
              { $match: match },
              { $group: { _id: '$broadcastId', ...sums } },
              { $sort: { sent: -1, _id: 1 } },
              { $limit: 200 },
            ])
            .toArray()
        : [],
    ]);
    const a = all ?? { sent: 0, delivered: 0, read: 0, replied: 0, clicked: 0, answered: 0, unsub: 0, failed: 0 }; // prettier-ignore
    const tables: ReportTable[] = [];
    if (s.tables && per.length) {
      const ids = per.map((r) => r._id).filter((x): x is string => !!x);
      const docs = await t.broadcasts
        .find({ _id: { $in: ids } }, { projection: { name: 1, campaignId: 1 } })
        .toArray();
      const camps = await t.marketing_campaigns
        .find(
          { _id: { $in: docs.map((d) => d.campaignId).filter((x): x is string => !!x) } },
          { projection: { name: 1 } },
        )
        .toArray();
      const doc = new Map(docs.map((d) => [d._id, d]));
      const row = (name: string, r: Row) => [
        name,
        r.sent,
        share(r.delivered, r.sent),
        share(r.read, r.sent),
        share(r.replied, r.sent),
        share(r.clicked, r.sent),
      ];
      const head = ['Sent', 'Delivered', 'Read', 'Replied', 'Opened a link'];
      const units = ['count', 'percent', 'percent', 'percent', 'percent'] as const;
      tables.push({
        key: 'campaigns',
        title: 'Campaigns',
        hint: 'All broadcasts of a campaign together',
        head: ['Campaign', ...head],
        units: [...units],
        rows: camps.map((c) => {
          const mine = per.filter((r) => r._id && doc.get(r._id)?.campaignId === c._id);
          const add = (k: keyof Row) => mine.reduce((n, r) => n + r[k], 0);
          return row(c.name, {
            sent: add('sent'),
            delivered: add('delivered'),
            read: add('read'),
            replied: add('replied'),
            clicked: add('clicked'),
            answered: 0,
            unsub: 0,
            failed: 0,
          });
        }),
      });
      tables.push({
        key: 'broadcasts',
        title: 'Broadcasts',
        hint: 'The 20 with the most messages',
        head: ['Broadcast', ...head],
        units: [...units],
        rows: per
          .slice(0, 20)
          .map((r) => row(r._id ? (doc.get(r._id)?.name ?? 'Deleted') : 'Messages of Automation', r)), // prettier-ignore
      });
    }
    return {
      values: {
        broadcasts_started: started,
        messages_sent: a.sent,
        messages_delivered: share(a.delivered, a.sent),
        messages_read: share(a.read, a.sent),
        messages_replied: share(a.replied, a.sent),
        messages_clicked: share(a.clicked, a.sent),
        messages_answered: share(a.answered, a.sent),
        messages_unsubscribed: share(a.unsub, a.sent),
        messages_failed: a.failed,
        reminders_sent: reminders?.sent ?? 0,
        reminders_worked: share(reminders?.worked ?? 0, reminders?.sent ?? 0),
      },
      series: [{ key: 'messages_sent', label: 'Messages sent', values: this.byDay(s, daily) }],
      tables,
    };
  }

  // ─── conversations and support ──────────────────────────────────────────

  // ─── loyalty and feedback ───────────────────────────────────────────────

  async loyalty(s: Span): Promise<Measured> {
    const t = this.db.for(s.tenantId);
    // Given back, ended and corrected points are no reward and no purchase.
    const [joined, entries, rewards, friends, asked, answers] = await Promise.all([
      t.loyalty_members.countDocuments({ joinedAt: s.at }),
      t.loyalty_entries
        .aggregate<{ _id: string; given: number; used: number }>([
          { $match: { at: s.at, kind: { $nin: ['back', 'ended'] } } },
          {
            $group: {
              _id: this.dayOf(s, '$at'),
              given: { $sum: { $cond: [{ $eq: ['$kind', 'reward'] }, 0, '$points'] } },
              used: { $sum: { $cond: [{ $eq: ['$kind', 'reward'] }, '$points', 0] } },
            },
          },
        ])
        .toArray(),
      t.loyalty_claims
        .find(
          { at: s.at, state: { $ne: 'cancelled' } },
          { projection: { name: 1, points: 1 }, limit: MOST_ROWS },
        )
        .toArray(),
      t.loyalty_entries.countDocuments({ at: s.at, kind: 'referral' }),
      t.business_feedback
        .find({ sentAt: s.at }, { projection: { answeredAt: 1 }, limit: MOST_ROWS })
        .toArray(),
      t.business_feedback
        .find(
          { answeredAt: s.at },
          {
            projection: { question: 1, score: 1, low: 1, answeredAt: 1, about: 1, staffId: 1 },
            limit: MOST_ROWS,
          },
        )
        .toArray(),
    ]);
    const csat = answers.filter((a) => a.question === 'csat');
    const nps = answers.filter((a) => a.question === 'nps');
    const good = (xs: typeof answers) =>
      share(xs.filter((a) => isTopScore('csat', a.score ?? 0)).length, xs.length);
    const top = nps.filter((a) => isTopScore('nps', a.score ?? 0)).length;
    const low = nps.filter((a) => a.low).length;
    const day = (d: Date) => wallClock(d, s.tz).date;
    const tables: ReportTable[] = [];
    if (s.tables) {
      const names = [...new Set(rewards.map((r) => r.name))].sort();
      tables.push({
        key: 'rewards',
        title: 'Rewards',
        hint: null,
        head: ['Reward', 'Taken', 'Points used'],
        units: ['count', 'count'],
        rows: names.map((x) => {
          const mine = rewards.filter((r) => r.name === x);
          return [x, mine.length, mine.reduce((n, r) => n + r.points, 0)];
        }),
      });
      const staff = [...new Set(answers.map((a) => a.staffId).filter((x): x is string => !!x))];
      tables.push({
        key: 'feedback_team',
        title: 'Feedback by person',
        hint: 'After bookings and conversations they looked after',
        head: ['Person', 'Answers', 'Satisfied', 'Low scores'],
        units: ['count', 'percent', 'count'],
        rows: (
          await this.team(
            s,
            staff.map((_id) => ({ _id })),
          )
        ).map(({ name, row }) => {
          const mine = answers.filter((a) => a.staffId === row._id);
          return [
            name,
            mine.length,
            good(mine.filter((a) => a.question === 'csat')),
            mine.filter((a) => a.low).length,
          ];
        }),
      });
    }
    const days = new Map<string, number>();
    for (const a of answers) days.set(day(a.answeredAt!), (days.get(day(a.answeredAt!)) ?? 0) + 1);
    return {
      values: {
        members_new: joined,
        points_given: entries.reduce((n, r) => n + r.given, 0),
        points_used: -entries.reduce((n, r) => n + r.used, 0) || 0,
        rewards_taken: rewards.length,
        friends_brought: friends,
        feedback_answers: answers.length,
        feedback_rate: share(asked.filter((a) => a.answeredAt).length, asked.length),
        feedback_csat: good(csat),
        feedback_nps: nps.length ? Math.round(((top - low) / nps.length) * 100) : null,
      },
      series: [
        {
          key: 'points_given',
          label: 'Points collected',
          values: this.byDay(
            s,
            entries.map((r) => ({ _id: r._id, n: r.given })),
          ),
        },
        {
          key: 'feedback_answers',
          label: 'Feedback answers',
          values: this.byDay(
            s,
            [...days].map(([_id, n]) => ({ _id, n })),
          ),
        },
      ],
      tables,
    };
  }

  async support(s: Span): Promise<Measured> {
    const on = await this.access.allowed(s.tenantId);
    const all = await Promise.all([
      on.includes('inbox') ? this.chats(s) : null,
      on.includes('support') ? this.tickets(s) : null,
    ]);
    const have = all.filter((m) => m !== null);
    return {
      values: Object.assign({}, ...have.map((m) => m.values)) as Measured['values'],
      series: have.flatMap((m) => m.series),
      tables: have.flatMap((m) => m.tables),
    };
  }

  private async tickets(s: Span): Promise<Measured> {
    const rows = await this.db
      .for(s.tenantId)
      .support_tickets.find(
        { $or: [{ createdAt: s.at }, { firstReplyAt: s.at }, { solvedAt: s.at }] },
        { limit: MOST_ROWS },
      )
      .toArray();
    const inside = (d: Date | null) => !!d && d >= s.at.$gte && d < s.at.$lt;
    const made = rows.filter((r) => inside(r.createdAt));
    const answered = rows.filter((r) => inside(r.firstReplyAt));
    const solved = rows.filter((r) => inside(r.solvedAt));
    const time = (list: typeof rows) =>
      median(list.map((r) => (r.solvedAt!.getTime() - r.createdAt.getTime()) / MIN));
    const inTime = (list: typeof rows) =>
      share(list.filter((r) => r.firstReplyAt! <= r.firstDueAt).length, list.length);
    const perDay = new Map<string, number>();
    for (const r of made) {
      const d = wallClock(r.createdAt, s.tz).date;
      perDay.set(d, (perDay.get(d) ?? 0) + 1);
    }
    const people = [...new Set(rows.map((r) => r.assigneeId))].map((id) => ({ _id: id }));
    const desk = s.tables ? await this.db.for(s.tenantId).support_desks.findOne({}) : null;
    return {
      values: {
        tickets_new: made.length,
        tickets_in_time: inTime(answered),
        tickets_solved: solved.length,
        tickets_solve_time: time(solved),
        tickets_reopened: made.filter((r) => r.reopened).length,
      },
      series: [
        {
          key: 'tickets_new',
          label: 'New tickets',
          values: s.days.map((d) => perDay.get(d) ?? 0),
        },
      ],
      tables: s.tables
        ? [
            {
              key: 'tickets_team',
              title: 'Tickets by person',
              hint: 'Time to solve: half were faster',
              head: ['Person', 'Solved', 'Answered in time', 'Time to solve'],
              units: ['count', 'percent', 'minutes'],
              rows: (await this.team(s, people)).map(({ name, row }) => {
                const of = (list: typeof rows) => list.filter((r) => r.assigneeId === row._id);
                return [name, of(solved).length, inTime(of(answered)), time(of(solved))];
              }),
            },
            {
              key: 'tickets_categories',
              title: 'Tickets by category',
              hint: null,
              head: ['Category', 'New', 'Solved'],
              units: ['count', 'count'],
              rows: [...(desk?.settings.categories ?? []), { id: null, name: 'Without a category' }]
                .map((c) => [
                  c.name,
                  made.filter((r) => r.categoryId === c.id).length,
                  solved.filter((r) => r.categoryId === c.id).length,
                ])
                .filter((r) => r[1] || r[2]),
            },
          ]
        : [],
    };
  }

  private async chats(s: Span): Promise<Measured> {
    const t = this.db.for(s.tenantId);
    const [rows, bots, replies] = await Promise.all([
      t.external_conversations
        .find(
          { $or: [{ createdAt: s.at }, { firstResponseAt: s.at }, { resolvedAt: s.at }] },
          {
            projection: {
              createdAt: 1,
              firstResponseAt: 1,
              firstResponseMet: 1,
              resolvedAt: 1,
              assigneeId: 1,
              escalation: 1,
            },
            limit: MOST_ROWS,
          },
        )
        .toArray(),
      t.chatbot_sessions
        .aggregate<{ _id: string; n: number }>([
          // Only the ones somebody answered: opening the chat is no conversation.
          { $match: { startedAt: s.at, conversationId: { $gt: '' } } },
          { $group: { _id: '$outcome', n: { $sum: 1 } } },
        ])
        .toArray(),
      s.tables
        ? t.external_messages
            .aggregate<{ _id: string; n: number }>([
              { $match: { createdAt: s.at, direction: 'outbound', authorId: { $gt: '' } } },
              { $group: { _id: '$authorId', n: { $sum: 1 } } },
            ])
            .toArray()
        : [],
    ]);
    const inside = (d: Date | null | undefined) => !!d && d >= s.at.$gte && d < s.at.$lt;
    const minutes = (from: Date, to: Date) => (to.getTime() - from.getTime()) / MIN;
    const made = rows.filter((r) => inside(r.createdAt));
    const answered = rows.filter((r) => inside(r.firstResponseAt));
    const solved = rows.filter((r) => inside(r.resolvedAt));
    const perDay = new Map<string, number>();
    for (const r of made) {
      const d = wallClock(r.createdAt, s.tz).date;
      perDay.set(d, (perDay.get(d) ?? 0) + 1);
    }
    const bot = (o: string) => bots.find((b) => b._id === o)?.n ?? 0;
    const chats = bots.reduce((n, b) => n + b.n, 0);
    const ended = chats - bot('open');
    const people = [
      ...new Set([...rows.map((r) => r.assigneeId), ...replies.map((r) => r._id)]),
    ].map((id) => ({ _id: id }));
    return {
      values: {
        chats_new: made.length,
        chats_first_reply: median(answered.map((r) => minutes(r.createdAt, r.firstResponseAt!))),
        chats_in_time: share(answered.filter((r) => r.firstResponseMet).length, answered.length),
        chats_solved: solved.length,
        chats_solve_time: median(solved.map((r) => minutes(r.createdAt, r.resolvedAt!))),
        chats_escalated: made.filter((r) => r.escalation).length,
        bot_chats: chats,
        bot_solved: share(bot('solved'), ended),
        bot_human: share(bot('human'), ended),
      },
      series: [
        {
          key: 'chats_new',
          label: 'New conversations',
          values: s.days.map((d) => perDay.get(d) ?? 0),
        },
      ],
      tables: s.tables
        ? [
            {
              key: 'support_team',
              title: 'Support team',
              hint: 'First reply: half were faster',
              head: ['Person', 'Messages sent', 'Solved', 'First reply'],
              units: ['count', 'count', 'minutes'],
              rows: (await this.team(s, people)).map(({ name, row }) => [
                name,
                replies.find((r) => r._id === row._id)?.n ?? 0,
                solved.filter((r) => r.assigneeId === row._id).length,
                median(
                  answered
                    .filter((r) => r.assigneeId === row._id)
                    .map((r) => minutes(r.createdAt, r.firstResponseAt!)),
                ),
              ]),
            },
          ]
        : [],
    };
  }

  // ─── what waits now ─────────────────────────────────────────────────────

  async waiting(tenantId: string): Promise<BusinessWaiting[]> {
    const t = this.db.for(tenantId);
    const on = await this.access.allowed(tenantId);
    const tz = await this.timeZone(tenantId);
    const now = new Date();
    const today = wallClock(now, tz).date;
    const alive = { status: { $in: ['open', 'pending', 'snoozed'] as ('open' | 'pending' | 'snoozed')[] } }; // prettier-ignore
    const rows: (false | Promise<BusinessWaiting>)[] = [
      on.includes('inbox') &&
        t.external_conversations
          .countDocuments({ ...alive, slaDueAt: { $lte: now } })
          .then((count) => ({
            key: 'chats_late' as const,
            label: 'Conversations waiting too long',
            count,
            section: 'business-inbox',
            urgent: true,
          })),
      on.includes('inbox') &&
        t.external_conversations
          .countDocuments({ ...alive, slaDueAt: { $gt: now } })
          .then((count) => ({
            key: 'chats_waiting' as const,
            label: 'Conversations to answer',
            count,
            section: 'business-inbox',
            urgent: false,
          })),
      on.includes('orders') &&
        t.shop_orders.countDocuments({ status: 'new' }).then((count) => ({
          key: 'orders_new' as const,
          label: 'New orders to accept',
          count,
          section: 'orders',
          urgent: true,
        })),
      on.includes('orders') &&
        t.shop_orders
          .countDocuments({ status: 'completed', $expr: { $lt: ['$paid', '$total'] } })
          .then((count) => ({
            key: 'orders_unpaid' as const,
            label: 'Finished orders not paid yet',
            count,
            section: 'orders',
            urgent: false,
          })),
      on.includes('bookings') &&
        t.service_bookings
          .countDocuments({ status: 'pending', startsAt: { $gt: now } })
          .then((count) => ({
            key: 'bookings_pending' as const,
            label: 'Bookings to confirm',
            count,
            section: 'bookings',
            urgent: true,
          })),
      on.includes('bookings') &&
        t.service_bookings
          .countDocuments({
            status: 'confirmed',
            startsAt: {
              $gte: fromWallClock(today, '00:00', tz),
              $lt: fromWallClock(addDays(today, 1), '00:00', tz),
            },
          })
          .then((count) => ({
            key: 'bookings_today' as const,
            label: 'Bookings today',
            count,
            section: 'bookings',
            urgent: false,
          })),
      on.includes('crm') &&
        t.crm_activities
          .countDocuments({ kind: 'follow_up', done: false, dueAt: { $lt: now } })
          .then((count) => ({
            key: 'follow_ups_late' as const,
            label: 'Late follow-ups',
            count,
            section: 'crm',
            urgent: true,
          })),
      on.includes('broadcasts') &&
        t.broadcasts.countDocuments({ status: 'pending_approval' }).then((count) => ({
          key: 'broadcasts_approve' as const,
          label: 'Broadcasts to approve',
          count,
          section: 'broadcasts',
          urgent: false,
        })),
      on.includes('support') &&
        t.support_tickets
          .countDocuments({
            status: { $in: ['new', 'open'] },
            $or: [{ replyDueAt: { $lt: now, $ne: null } }, { dueAt: { $lt: now } }],
          } as never)
          .then((count) => ({
            key: 'tickets_late' as const,
            label: 'Late tickets',
            count,
            section: 'support-desk',
            urgent: true,
          })),
      on.includes('loyalty') &&
        t.business_feedback
          .countDocuments({ answeredAt: { $gt: new Date(0) }, low: true, done: null })
          .then((count) => ({
            key: 'feedback_low' as const,
            label: 'Customers who were not happy',
            count,
            section: 'loyalty',
            urgent: true,
          })),
    ];
    return (await Promise.all(rows.filter((x): x is Promise<BusinessWaiting> => !!x))).filter(
      (x) => x.count,
    );
  }
}
