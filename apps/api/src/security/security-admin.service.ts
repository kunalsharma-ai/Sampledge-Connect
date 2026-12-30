import { Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import type { Filter } from 'mongodb';
import {
  LINK_REPORT_REASONS,
  MadpLinkPolicySchema,
  SECURITY_FINDINGS,
  SECURITY_LEVEL_INFO,
  SecurityDecisionSchema,
  SecurityIncidentQuerySchema,
  SecurityPolicySchema,
  SecurityReportSchema,
  WorkspaceSecurityPolicySchema,
  WebsiteDecisionSchema,
  platformCan,
  tenantCan,
  type IncidentView,
  type LinkVerdict,
  type MadpLinkPage,
  type MadpLinkPolicy,
  type MadpLinkRecord,
  type MadpSecurity,
  type SecurityPolicy,
  type SecurityIncidentPage,
  type SecurityOverview,
  type ThreatIncident,
} from '@sampledge/contracts';
import { linkHref } from '@sampledge/contracts';
import { AttachmentsService } from '../attachments/attachments.service.js';
import { AuditService } from '../audit/audit.service.js';
import { AppError, forbidden, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { TenantDb } from '../database/tenant-db.js';
import { decryptSecret } from '../integration-settings/cipher.js';
import { NetworkTenant } from '../network/network-tenant.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { PlatformAdmins } from '../platform/platform-admins.js';
import { PlatformAudit } from '../platform/platform-audit.service.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';
import { RateLimitService } from '../redis/redis.module.js';
import { Antivirus } from './antivirus.service.js';
import { Incidents } from './incidents.service.js';
import { Reputation } from './reputation.service.js';
import { SecurityGate, fileKey, linkKey } from './security-gate.service.js';
import { SecuritySettings } from './security-settings.service.js';
import { securityStore, type IncidentDoc } from './store.js';

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const WAITING = ['held', 'escalated'] as const;
const DECIDED = ['released', 'cleared', 'confirmed'] as const;
const VIEWS: Record<Exclude<IncidentView, 'all'>, Filter<IncidentDoc>> = {
  reported: { 'reports.reason': { $in: LINK_REPORT_REASONS.filter((r) => r !== 'mistake') } },
  pending: {
    $or: [
      { status: { $in: [...WAITING] } },
      { 'reports.reason': 'mistake', status: { $nin: [...DECIDED] } },
    ],
  },
  blocked: { status: { $in: ['blocked', 'confirmed'] } },
  mistakes: { $or: [{ 'reports.reason': 'mistake' }, { status: 'released' }] },
};

/** Who acts, and where that is written down. */
interface Actor {
  id: string;
  name: string;
  log(e: {
    action: string;
    incidentId: string;
    tenantId: string | null;
    metadata: Record<string, unknown>;
  }): Promise<unknown>;
}

/** Whose incidents someone sees. `only`: MADP sees the shared network's links, no workspace's. */
type Scope =
  | { kind: 'platform'; decide: boolean; only?: string }
  | { kind: 'workspace'; tenantId: string; decide: boolean; people: string[] | null };

/** Security Command Center: Console, workspace Settings and the person's own list (docs/security.md). */
@Injectable()
export class SecurityAdmin implements OnModuleInit {
  private readonly log = new Logger('SecurityAdmin');
  constructor(
    private readonly db: TenantDb,
    private readonly gate: SecurityGate,
    private readonly incidents: Incidents,
    private readonly settings: SecuritySettings,
    private readonly antivirus: Antivirus,
    private readonly reputation: Reputation,
    private readonly admins: PlatformAdmins,
    private readonly platformAudit: PlatformAudit,
    private readonly audit: AuditService,
    private readonly attachments: AttachmentsService,
    private readonly notifications: NotificationsService,
    private readonly realtime: RealtimePublisher,
    private readonly rateLimit: RateLimitService,
    private readonly network: NetworkTenant,
  ) {}

  private get col() {
    return securityStore(this.db);
  }

  onModuleInit() {
    this.incidents.onNew(
      (i) =>
        void this.alert(i).catch((e: Error) =>
          this.log.warn(`Security alert failed: ${e.message}`),
        ),
    );
  }

  // ─── who sees what ────────────────────────────────────────────────────────

  private async consoleScope(ctx: TenantContext): Promise<Scope> {
    await this.admins.assert(ctx, 'security.review');
    return { kind: 'platform', decide: true };
  }

  private async workspaceScope(ctx: TenantContext): Promise<Scope> {
    if (tenantCan(ctx, 'security.manage'))
      return { kind: 'workspace', tenantId: ctx.tenantId, decide: true, people: null };
    // An admin of chosen teams sees the people in them, and only passes incidents on.
    if (ctx.teams) {
      const groups = await this.db
        .for(ctx.tenantId)
        .member_groups.find({ _id: { $in: ctx.teams.groupIds } }, { projection: { memberIds: 1 } })
        .toArray();
      return {
        kind: 'workspace',
        tenantId: ctx.tenantId,
        decide: false,
        people: [...new Set(groups.flatMap((g) => g.memberIds))],
      };
    }
    if (!tenantCan(ctx, 'security.view')) throw forbidden();
    return { kind: 'workspace', tenantId: ctx.tenantId, decide: false, people: null };
  }

  scope(ctx: TenantContext, where: 'platform' | 'workspace') {
    return where === 'platform' ? this.consoleScope(ctx) : this.workspaceScope(ctx);
  }

  private within(s: Scope): Filter<IncidentDoc> {
    if (s.kind === 'platform') return s.only ? { tenantId: s.only, subject: 'link' } : {};
    return { tenantId: s.tenantId, ...(s.people ? { userId: { $in: s.people } } : {}) };
  }

  // ─── incidents ────────────────────────────────────────────────────────────

  private async actorOf(ctx: TenantContext, s: Scope): Promise<Actor> {
    if (s.kind === 'platform')
      return {
        id: ctx.userId,
        name: 'SampConnect security',
        log: ({ incidentId: _, ...e }) => this.platformAudit.record({ ctx, ...e }),
      };
    const me = await this.db
      .for(ctx.tenantId)
      .users.findOne({ _id: ctx.userId }, { projection: { displayName: 1 } });
    return {
      id: ctx.userId,
      name: me?.displayName ?? 'Security admin',
      log: ({ incidentId, tenantId: _, ...e }) =>
        this.audit.record({
          tenantId: s.tenantId,
          actorId: ctx.userId,
          target: { type: 'security_incident', id: incidentId },
          ...e,
        }),
    };
  }

  async list(ctx: TenantContext, where: 'platform' | 'workspace', query: unknown) {
    return this.listIn(await this.scope(ctx, where), query);
  }
  private async listIn(s: Scope, query: unknown) {
    const q = parse(SecurityIncidentQuerySchema, query);
    const and: Filter<IncidentDoc>[] = [this.within(s)];
    if (q.from) and.push({ at: { $gte: new Date(`${q.from}T00:00:00Z`) } });
    if (q.to) and.push({ at: { $lt: new Date(Date.parse(`${q.to}T00:00:00Z`) + 86_400_000) } });
    if (q.tenantId && s.kind === 'platform') and.push({ tenantId: q.tenantId });
    if (q.userId) and.push({ userId: q.userId });
    if (q.format) and.push({ 'file.format': q.format });
    if (q.category) and.push({ category: q.category });
    if (q.level) and.push({ level: q.level });
    if (q.view && q.view !== 'all') and.push(VIEWS[q.view]);
    // Warnings are for the statistics; the list opens with what was stopped.
    and.push(q.status ? { status: q.status } : { status: { $ne: 'warned' } });
    if (q.subject) and.push({ subject: q.subject });
    if (q.q) {
      const re = new RegExp(escapeRe(q.q), 'i');
      and.push({
        $or: [{ ref: re }, { 'file.name': re }, { 'link.host': re }, { destination: re }],
      });
    }
    const filter = { $and: and };
    const [rows, total] = await Promise.all([
      this.col.incidents
        .find({ $and: [...and, ...(q.before ? [{ _id: { $lt: q.before } }] : [])] })
        .sort({ _id: -1 })
        .limit(q.limit + 1)
        .toArray(),
      this.col.incidents.countDocuments(filter),
    ]);
    const page = rows.slice(0, q.limit);
    const out: SecurityIncidentPage = {
      items: await this.dtos(page, s),
      next: rows.length > q.limit ? page.at(-1)!._id : null,
      total,
    };
    return out;
  }

  private async find(id: string, s: Scope): Promise<IncidentDoc> {
    const i = await this.col.incidents.findOne({ $and: [{ _id: String(id) }, this.within(s)] });
    if (!i) throw notFound('Incident');
    return i;
  }

  async one(ctx: TenantContext, where: 'platform' | 'workspace', id: string) {
    const s = await this.scope(ctx, where);
    return this.oneIn(s, id, await this.actorOf(ctx, s));
  }
  private async oneIn(s: Scope, id: string, who: Actor) {
    const i = await this.find(id, s);
    // Opening a record shows the full address or file name: that is written down.
    await who.log({
      action: 'security.incident_viewed',
      incidentId: i._id,
      tenantId: i.tenantId,
      metadata: { ref: i.ref },
    });
    return (await this.dtos([i], s))[0]!;
  }

  private async dtos(rows: IncidentDoc[], s: Scope): Promise<ThreatIncident[]> {
    const names = await this.names(rows);
    return rows.map((i) => ({
      incidentId: i._id,
      ref: i.ref,
      at: i.at.toISOString(),
      subject: i.subject,
      level: i.level,
      status: i.status,
      category: i.category,
      findings: i.findings,
      workspace: i.tenantId
        ? { id: i.tenantId, name: names.tenants.get(i.tenantId) ?? 'Deleted workspace' }
        : null,
      person: i.userId
        ? { id: i.userId, name: names.users.get(i.userId) ?? 'Deleted account' }
        : null,
      destination: i.destination,
      file: i.file && {
        name: i.file.name,
        sizeBytes: i.file.sizeBytes,
        format: i.file.format,
        sha256: i.file.sha256,
      },
      link: i.link && {
        address: decryptSecret(i.link.sealed),
        host: i.link.host,
        endsAt: i.link.endsAt,
      },
      scanner: i.scanner,
      quarantined: !!i.quarantine,
      quarantineUntil: i.quarantine?.until.toISOString() ?? null,
      reportedBy: i.reportedBy ? (names.users.get(i.reportedBy) ?? 'Someone') : null,
      reports: (i.reports ?? []).map((r) => ({
        at: r.at.toISOString(),
        by: names.users.get(r.by) ?? 'Someone',
        reason: r.reason,
        note: r.note,
      })),
      messageRef: i.messageRef ?? null,
      history: i.history.map((h) => ({ ...h, at: h.at.toISOString() })),
      can: this.powers(i, s),
    }));
  }

  /** Nobody can release malware, not even a Console Admin: only a clean new scan clears it. */
  private powers(i: IncidentDoc, s: Scope): ThreatIncident['can'] {
    const open = !['released', 'cleared', 'confirmed'].includes(i.status);
    const mild = i.level === 'suspicious' || i.level === 'unverified';
    return {
      release: s.decide && open && (mild || (s.kind === 'platform' && i.level === 'high')),
      confirm: s.decide && (open || i.status === 'released'),
      escalate: s.kind === 'workspace' && open && i.status !== 'escalated',
      rescan: s.decide && !!i.quarantine && i.status !== 'released',
    };
  }

  private async names(rows: Pick<IncidentDoc, 'tenantId' | 'userId' | 'reportedBy' | 'reports'>[]) {
    const ids = (f: (r: (typeof rows)[number]) => string | null) => [
      ...new Set(rows.map(f).filter((x): x is string => !!x)),
    ];
    const [tenants, users] = await Promise.all([
      this.db.tenants
        .find({ _id: { $in: ids((r) => r.tenantId) } }, { projection: { name: 1 } })
        .toArray(),
      this.db.raw
        .collection<{ _id: string; displayName: string }>('users')
        .find(
          {
            _id: {
              $in: [
                ...ids((r) => r.userId),
                ...ids((r) => r.reportedBy),
                ...rows.flatMap((r) => (r.reports ?? []).map((x) => x.by)),
              ],
            },
          },
          { projection: { displayName: 1 } },
        )
        .toArray(),
    ]);
    return {
      tenants: new Map(tenants.map((t) => [t._id, t.name])),
      users: new Map(users.map((u) => [u._id, u.displayName])),
    };
  }

  async decide(ctx: TenantContext, where: 'platform' | 'workspace', id: string, body: unknown) {
    const s = await this.scope(ctx, where);
    return this.decideIn(s, id, body, await this.actorOf(ctx, s));
  }
  private async decideIn(s: Scope, id: string, body: unknown, who: Actor) {
    const { action, note } = parse(SecurityDecisionSchema, body);
    const i = await this.find(id, s);
    if (!this.powers(i, s)[action])
      throw forbidden(
        action === 'release' && i.level === 'critical'
          ? 'Malware can’t be released by anyone. Scan it again if you think this is a mistake.'
          : action === 'release' && i.level === 'high'
            ? 'Only SampConnect’s security team can release this. Escalate it instead.'
            : 'You can’t do this here.',
      );
    const at = new Date();
    const by = who.name;
    const move = async (status: IncidentDoc['status'], did: string, more = '') => {
      await this.col.incidents.updateOne(
        { _id: i._id },
        {
          $set: { status },
          $push: {
            history: { at, by, action: did, note: [more, note].filter(Boolean).join(' · ') },
          },
        },
      );
    };
    const rule = async (ruling: 'allow' | 'deny', tenantId: string | null) => {
      const _id = `${tenantId ?? '*'}:${i.key}`;
      await this.col.rulings.replaceOne(
        { _id },
        { key: i.key, tenantId, ruling, upTo: i.level, by: who.id, at, expiresAt: null },
        { upsert: true },
      );
    };

    if (action === 'release') {
      await rule('allow', i.tenantId);
      await move('released', 'Released as a false alarm');
      await this.incidents.drop(i._id);
    } else if (action === 'confirm') {
      await rule('deny', s.kind === 'platform' ? null : i.tenantId);
      // An earlier release of the same thing no longer counts.
      if (s.kind === 'platform' && i.tenantId)
        await this.col.rulings.deleteOne({ _id: `${i.tenantId}:${i.key}`, ruling: 'allow' });
      const recalled = i.file
        ? await this.attachments.recall(
            i.file.sha256,
            i.ref,
            s.kind === 'platform' ? null : i.tenantId,
          )
        : 0;
      await move(
        'confirmed',
        'Confirmed as a threat',
        recalled ? `Taken back from ${recalled} places` : '',
      );
    } else if (action === 'escalate') {
      await move(
        'escalated',
        s.decide
          ? 'Passed on to SampConnect security'
          : 'Passed on to the workspace’s security admins',
      );
      const d = { ...i, status: 'escalated' as const };
      await this.alert(d).catch(() => undefined);
    } else {
      const again = await this.scanAgain(i);
      await move(
        again === 'safe' ? 'cleared' : i.status,
        'Scanned again',
        SECURITY_LEVEL_INFO[again].label,
      );
      if (again === 'safe') await this.incidents.drop(i._id);
    }
    await who.log({
      action: `security.incident_${action}`,
      incidentId: i._id,
      tenantId: i.tenantId,
      metadata: { ref: i.ref, level: i.level, ...(note ? { note } : {}) },
    });
    this.realtime.toPlatform('security:changed', { kind: 'queue' });
    const now = (await this.col.incidents.findOne({ _id: i._id }))!;
    if (now.status !== i.status) await this.tellSender(now);
    return (await this.dtos([now], s))[0]!;
  }

  private async scanAgain(i: IncidentDoc) {
    const level = await this.gate.rescan(
      i.tenantId,
      {
        fileName: i.file!.name,
        mimeType: i.file!.mimeType,
        size: i.file!.sizeBytes,
        sha256: i.file!.sha256,
      },
      { open: () => this.incidents.open(i.quarantine!) },
    );
    if (level === 'pending')
      throw new AppError('SCAN_PENDING', 'The virus scanner doesn’t answer. Try again later.');
    return level;
  }

  // ─── telling people ───────────────────────────────────────────────────────

  private async tellSender(i: IncidentDoc) {
    if (!i.tenantId || !i.userId || !['released', 'cleared', 'confirmed'].includes(i.status))
      return;
    const what = i.subject === 'file' ? `“${i.file!.name}”` : `The link to ${i.link!.host}`;
    const ok = i.status !== 'confirmed';
    const message = ok
      ? `${what} was checked and is fine. You can send it now.`
      : `${what} was confirmed as a threat and stays blocked.`;
    this.realtime.toUser(i.tenantId, i.userId, 'security:changed', {
      kind: ok ? 'released' : 'confirmed',
      message,
    });
    await this.notifications.notifySecurity(i.tenantId, [i.userId], {
      incidentId: i._id,
      headline: ok ? 'Security check finished' : 'Security threat confirmed',
      preview: message,
      admin: false,
    });
  }

  /** The people who decide hear about held files and links, malware, and escalations. */
  private async alert(i: IncidentDoc) {
    if (!i.tenantId) return;
    const t = this.db.for(i.tenantId);
    const rows = await t.memberships
      .find(
        { role: { $in: ['owner', 'admin'] } },
        { projection: { userId: 1, role: 1, adminAccess: 1 } },
      )
      .toArray();
    const people = rows
      .filter(
        (m) =>
          m.role === 'owner' ||
          (m.adminAccess as { permissions?: string[] } | undefined)?.permissions?.includes(
            'security.manage',
          ),
      )
      .map((m) => m.userId);
    for (const u of people)
      this.realtime.toUser(i.tenantId, u, 'security:changed', { kind: 'queue' });
    if (i.level === 'high' && i.status !== 'escalated') return; // blocked by itself, nothing to decide
    const what = i.subject === 'file' ? 'A file' : 'A link';
    await this.notifications.notifySecurity(
      i.tenantId,
      people.filter((u) => u !== i.userId),
      {
        incidentId: i._id,
        headline:
          i.level === 'critical'
            ? 'Malware stopped'
            : i.status === 'escalated'
              ? 'Security incident escalated'
              : `${what} waits for your decision`,
        preview: `${SECURITY_LEVEL_INFO[i.level].label} · ${i.ref}`,
        admin: true,
      },
    );
  }

  // ─── numbers ──────────────────────────────────────────────────────────────

  async overview(ctx: TenantContext, where: 'platform' | 'workspace', query: unknown) {
    const s = await this.scope(ctx, where);
    const n = Number((query as { days?: unknown } | null)?.days);
    const days = [7, 30, 90].includes(n) ? n : 30;
    const since = new Date(Date.now() - (days - 1) * 86_400_000);
    since.setUTCHours(0, 0, 0, 0);
    const mine = this.within(s);
    const recent: Filter<IncidentDoc> = {
      $and: [mine, { at: { $gte: since }, status: { $ne: 'warned' } }],
    };
    const group = (field: string, limit: number) =>
      this.col.incidents
        .aggregate<{ _id: Record<string, string>; n: number }>([
          { $match: recent },
          { $group: { _id: field, n: { $sum: 1 } } },
          { $sort: { n: -1 } },
          { $limit: limit },
        ])
        .toArray();
    const count = (f: Filter<IncidentDoc>) =>
      this.col.incidents.countDocuments({ $and: [mine, f] });
    const inTime = { at: { $gte: since } };
    const [
      daily,
      categories,
      workspaces,
      people,
      malware,
      linksBlocked,
      quarantined,
      waiting,
      pending,
      content,
    ] = await Promise.all([
      this.col.days
        .aggregate<{ _id: string; files: number; links: number; threats: number; failed: number }>([
          {
            $match: {
              day: { $gte: since.toISOString().slice(0, 10) },
              ...(s.kind === 'workspace' ? { tenantId: s.tenantId } : {}),
            },
          },
          {
            $group: {
              _id: '$day',
              files: { $sum: '$files' },
              links: { $sum: '$links' },
              threats: { $sum: '$threats' },
              failed: { $sum: '$failed' },
            },
          },
        ])
        .toArray(),
      group('$category', 12) as unknown as Promise<{ _id: string; n: number }[]>,
      s.kind === 'platform' ? group('$tenantId', 8) : [],
      this.col.incidents
        .aggregate<{ _id: { t: string; u: string }; n: number }>([
          { $match: { $and: [recent, { userId: { $ne: null } }] } },
          { $group: { _id: { t: '$tenantId', u: '$userId' }, n: { $sum: 1 } } },
          { $sort: { n: -1 } },
          { $limit: 8 },
        ])
        .toArray(),
      count({ ...inTime, level: 'critical' }),
      count({ ...inTime, subject: 'link', status: { $ne: 'warned' } }),
      count({ quarantine: { $ne: null } }),
      count({ status: { $in: [...WAITING] } }),
      this.col.pending.countDocuments(s.kind === 'workspace' ? { tenantId: s.tenantId } : {}),
      // The content layer keeps its own records (docs/safety.md).
      this.db.raw.collection('safety_violations').countDocuments({
        at: { $gte: since },
        ...(s.kind === 'workspace' ? { tenantId: s.tenantId } : {}),
      }),
    ]);
    const names = await this.names([
      ...(workspaces as { _id: unknown }[]).map((w) => ({
        tenantId: w._id as string | null,
        userId: null,
        reportedBy: null,
      })),
      ...people.map((p) => ({ tenantId: p._id.t, userId: p._id.u, reportedBy: null })),
    ]);
    const byDay = new Map(daily.map((d) => [d._id, d]));
    const list = Array.from({ length: days }, (_, k) => {
      const day = new Date(since.getTime() + k * 86_400_000).toISOString().slice(0, 10);
      const d = byDay.get(day);
      return { day, files: d?.files ?? 0, links: d?.links ?? 0, threats: d?.threats ?? 0 };
    });
    const out: SecurityOverview = {
      days: list,
      totals: {
        files: list.reduce((a, d) => a + d.files, 0),
        links: list.reduce((a, d) => a + d.links, 0),
        malware,
        linksBlocked,
        content,
        quarantined,
        pending,
        failed: daily.reduce((a, d) => a + (d.failed ?? 0), 0),
        waiting,
      },
      categories: categories.map((c) => ({ category: c._id as never, count: c.n })),
      workspaces: (workspaces as unknown as { _id: string | null; n: number }[])
        .filter((w) => w._id)
        .map((w) => ({
          id: w._id!,
          name: names.tenants.get(w._id!) ?? 'Deleted workspace',
          count: w.n,
        })),
      people: people.map((p) => ({
        id: p._id.u,
        tenantId: p._id.t,
        name: names.users.get(p._id.u) ?? 'Deleted account',
        workspace: names.tenants.get(p._id.t) ?? '',
        count: p.n,
      })),
      antivirus: await this.scannerState(s),
    };
    return out;
  }

  private async scannerState(s: Scope) {
    const st = await this.antivirus.state();
    // Where the scanner runs is nobody's business in a workspace.
    return s.kind === 'platform' ? st : { ...st, host: '', port: 0 };
  }

  // ─── rules ────────────────────────────────────────────────────────────────

  async platformPolicy(ctx: TenantContext) {
    const role = await this.admins.assert(ctx, 'security.review');
    return {
      policy: await this.settings.platform(),
      canManage: platformCan(role, 'security.manage'),
      feeds: this.reputation.feedState,
      antivirus: await this.antivirus.state(),
    };
  }
  async savePlatformPolicy(ctx: TenantContext, body: unknown) {
    await this.admins.assert(ctx, 'security.manage');
    const policy = parse(SecurityPolicySchema, body);
    const before = await this.settings.platform();
    await this.settings.save('platform', policy, ctx.userId);
    const changed = Object.keys(policy).filter(
      (k) => JSON.stringify(policy[k as never]) !== JSON.stringify(before[k as never]),
    );
    await this.platformAudit.record({
      ctx,
      action: 'security.policy_changed',
      tenantId: null,
      metadata: { changed, rules: policy.rules },
    });
    if (changed.includes('feeds')) void this.reputation.loadFeeds().catch(() => undefined);
    if (changed.includes('antivirus')) await this.antivirus.check();
    this.realtime.toPlatform('security:changed', { kind: 'queue' });
    return this.platformPolicy(ctx);
  }
  async checkAntivirus(ctx: TenantContext) {
    await this.admins.assert(ctx, 'security.manage');
    return this.antivirus.check();
  }
  /** Going back to "without a virus scan" is a Console decision that is written down. */
  async requireAntivirus(ctx: TenantContext, body: unknown) {
    await this.admins.assert(ctx, 'security.manage');
    const on = (body as { required?: unknown } | null)?.required;
    if (typeof on !== 'boolean')
      throw new AppError('VALIDATION_FAILED', 'Say required: true or false');
    await this.antivirus.require(on);
    await this.platformAudit.record({
      ctx,
      action: on ? 'security.antivirus_required' : 'security.antivirus_optional',
      tenantId: null,
    });
    return this.antivirus.state();
  }

  async workspacePolicy(ctx: TenantContext) {
    await this.workspaceScope(ctx);
    const [platform, own] = await Promise.all([
      this.settings.platform(),
      this.settings.workspace(ctx.tenantId),
    ]);
    return {
      platformRules: platform.rules,
      policy: own,
      canManage: tenantCan(ctx, 'security.manage'),
    };
  }
  async saveWorkspacePolicy(ctx: TenantContext, body: unknown) {
    if (!tenantCan(ctx, 'security.manage')) throw forbidden();
    const policy = parse(WorkspaceSecurityPolicySchema, body);
    await this.settings.save(ctx.tenantId, policy, ctx.userId);
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: 'security.policy_changed',
      metadata: { rules: policy.rules, blockedDomains: policy.blockedDomains.length },
    });
    return this.workspacePolicy(ctx);
  }

  // ─── MADP: links in the shared network (docs/panel-network.md → Link security) ─

  /** MADP checked who the admin is and what they may do; `by` goes into the log. */
  private async madp(by: string): Promise<{ s: Scope; who: Actor; tenantId: string }> {
    const tenantId = await this.network.id();
    return {
      tenantId,
      s: { kind: 'platform', decide: true, only: tenantId },
      who: {
        id: by,
        name: 'MADP',
        log: (e) =>
          this.audit.record({
            tenantId,
            actorId: null,
            action: e.action.replace(/^security\./, 'panel_network.link_'),
            target: { type: 'security_incident', id: e.incidentId },
            metadata: { ...e.metadata, by },
          }),
      },
    };
  }
  private async madpRecords(items: ThreatIncident[], full: boolean): Promise<MadpLinkRecord[]> {
    const users = items.flatMap((i) => (i.person ? [i.person.id] : []));
    const rows = await this.db.raw
      .collection<{ _id: string; userId: string; mergedInto: string | null }>('panel_people')
      .find({ userId: { $in: users }, mergedInto: null }, { projection: { userId: 1 } })
      .toArray();
    const person = new Map(rows.map((r) => [r.userId, r._id]));
    return items.map((i) => ({
      id: i.incidentId,
      ref: i.ref,
      at: i.at,
      level: i.level,
      status: i.status,
      destination: i.destination,
      reportedBy: i.reportedBy,
      reports: i.reports,
      messageRef: i.messageRef,
      history: i.history,
      website: i.link?.host ?? '',
      endsAt: i.link?.endsAt ?? null,
      address: full ? (i.link?.address ?? null) : null,
      why: i.findings.map((f) => SECURITY_FINDINGS[f].text),
      sender: i.person && { personId: person.get(i.person.id) ?? null, name: i.person.name },
      can: { release: i.can.release, confirm: i.can.confirm },
    }));
  }
  /** The list shows the website; the full address, with what may be personal in it, is opened. */
  async madpList(query: unknown): Promise<MadpLinkPage> {
    const { s } = await this.madp('system');
    const { items, next, total } = await this.listIn(s, query);
    return { items: await this.madpRecords(items, false), next, total };
  }
  async madpOne(id: string, by: string): Promise<MadpLinkRecord> {
    const { s, who } = await this.madp(by);
    return (await this.madpRecords([await this.oneIn(s, id, who)], true))[0]!;
  }
  async madpDecide(id: string, body: unknown, by: string): Promise<MadpLinkRecord> {
    const { s, who } = await this.madp(by);
    return (await this.madpRecords([await this.decideIn(s, id, body, who)], false))[0]!;
  }

  private readonly linkPart = (p: SecurityPolicy): MadpLinkPolicy => {
    const as = (a: SecurityPolicy['rules'][keyof SecurityPolicy['rules']]) =>
      a === 'hold' ? 'warn' : a;
    return {
      links: p.links,
      rules: {
        shortLinks: as(p.rules.shortLinks),
        unreachable: as(p.rules.unreachable),
        newDomains: as(p.rules.newDomains),
        downloads: as(p.rules.downloads),
      },
      trustedDomains: p.trustedDomains,
      blockedDomains: p.blockedDomains,
    };
  };

  async madpOverview(): Promise<MadpSecurity> {
    const { s, tenantId } = await this.madp('system');
    const DAYS = 30;
    const since = new Date(Date.now() - (DAYS - 1) * 86_400_000);
    since.setUTCHours(0, 0, 0, 0);
    const mine = this.within(s);
    const n = (f: Filter<IncidentDoc>) => this.col.incidents.countDocuments({ $and: [mine, f] });
    const at = { at: { $gte: since } };
    const [rows, removed, reported, pending, mistakes, policy] = await Promise.all([
      this.col.days
        .find({ tenantId, day: { $gte: since.toISOString().slice(0, 10) } })
        .sort({ day: 1 })
        .toArray(),
      n({ $and: [at, { level: { $in: ['high', 'critical'] } }] }),
      n({ $and: [at, VIEWS.reported] }),
      n(VIEWS.pending),
      n({ $and: [at, VIEWS.mistakes] }),
      this.settings.platform(),
    ]);
    return {
      days: DAYS,
      checked: rows.reduce((sum, d) => sum + (d.links ?? 0), 0),
      removed,
      reported,
      pending,
      mistakes,
      perDay: rows.map((d) => ({ day: d.day, links: d.links ?? 0, threats: d.threats ?? 0 })),
      policy: this.linkPart(policy),
      lists: policy.feeds
        .filter((f) => f.enabled)
        .map((f) => {
          const st = this.reputation.feedState.find((x) => x.name === f.name);
          return {
            name: f.name,
            entries: st?.entries ?? 0,
            at: st?.at ?? null,
            error: st?.error ?? null,
          };
        }),
    };
  }

  async madpSave(body: unknown, by: string): Promise<MadpSecurity> {
    const patch = parse(MadpLinkPolicySchema, body);
    const before = await this.settings.platform();
    const policy = {
      ...before,
      ...patch,
      rules: { ...before.rules, ...patch.rules },
    };
    // The same website can't be both; the newer decision is in the patch.
    if (patch.blockedDomains && !patch.trustedDomains)
      policy.trustedDomains = before.trustedDomains.filter(
        (d) => !patch.blockedDomains!.includes(d),
      );
    else if (patch.trustedDomains)
      policy.blockedDomains = policy.blockedDomains.filter(
        (d) => !patch.trustedDomains!.includes(d),
      );
    await this.settings.save('platform', parse(SecurityPolicySchema, policy), by);
    await this.audit.record({
      tenantId: await this.network.id(),
      actorId: null,
      action: 'panel_network.link_policy',
      target: null,
      metadata: { changed: Object.keys(patch), by },
    });
    this.realtime.toPlatform('security:changed', { kind: 'queue' });
    return this.madpOverview();
  }

  /** One website from a record: trust it, block it, or leave both lists. */
  async madpWebsite(body: unknown, by: string): Promise<MadpSecurity> {
    const { action, website } = parse(WebsiteDecisionSchema, body);
    const p = await this.settings.platform();
    const without = (l: string[]) => l.filter((d) => d !== website);
    return this.madpSave(
      {
        trustedDomains: [...without(p.trustedDomains), ...(action === 'trust' ? [website] : [])],
        blockedDomains: [...without(p.blockedDomains), ...(action === 'block' ? [website] : [])],
      },
      by,
    );
  }

  // ─── the person's own side ────────────────────────────────────────────────

  async mine(ctx: TenantContext) {
    const rows = await this.col.incidents
      .find({ tenantId: ctx.tenantId, userId: ctx.userId, status: { $ne: 'warned' } })
      .sort({ _id: -1 })
      .limit(50)
      .toArray();
    const none: Scope = { kind: 'workspace', tenantId: ctx.tenantId, decide: false, people: null };
    return {
      items: (await this.dtos(rows, none)).map((i) => ({
        ...i,
        // What the scanners said is for the security admins.
        scanner: null,
        reportedBy: null,
        history: [],
        can: { release: false, confirm: false, escalate: false, rescan: false },
      })),
    };
  }

  /** "This was removed by mistake", by the one whose link it was. It waits in the dashboard. */
  private async mistake(ctx: TenantContext, ref: string, note: string) {
    const report = { at: new Date(), by: ctx.userId, reason: 'mistake' as const, note };
    const i = await this.col.incidents.findOneAndUpdate(
      { ref, tenantId: ctx.tenantId, userId: ctx.userId, subject: 'link' },
      {
        $push: {
          reports: { $each: [report], $slice: -60 },
          history: {
            $each: [{ at: report.at, by: 'Sender', action: 'Said it is a mistake', note }],
            $slice: -60,
          },
        },
      },
    );
    if (!i) throw notFound('Link');
    this.realtime.toPlatform('security:changed', { kind: 'queue' });
    return { ref };
  }

  /** Who wrote the message, only when the one who reports it can read it. */
  private async senderOf(ctx: TenantContext, messageId: string | undefined) {
    if (!messageId) return null;
    const t = this.db.for(ctx.tenantId);
    const m = await t.messages.findOne(
      { _id: messageId },
      { projection: { conversationId: 1, senderId: 1, clientMessageId: 1 } },
    );
    const inIt =
      m &&
      (await t.conversation_members.findOne(
        { conversationId: m.conversationId, userId: ctx.userId },
        { projection: { _id: 1 } },
      ));
    return m && inIt ? m : null;
  }

  async report(ctx: TenantContext, body: unknown) {
    await this.rateLimit.consume('safety_report', `${ctx.tenantId}:${ctx.userId}`);
    const r = parse(SecurityReportSchema, body);
    if ((r.url || r.ref) && !(await this.settings.platform()).links.reports)
      throw forbidden('Reporting links is switched off');
    if (r.ref) return this.mistake(ctx, r.ref, r.note);
    if (!r.attachmentId === !r.url)
      throw new AppError('VALIDATION_FAILED', 'Report a file or a link');
    const base = {
      attachmentId: null,
      level: 'suspicious' as const,
      findings: ['reported' as const],
      scanner: null,
      keepDays: 30,
      reportedBy: ctx.userId,
      conversationId: null,
    };
    let ref: string;
    if (r.attachmentId) {
      const a = await this.attachments.get(ctx, r.attachmentId);
      const i = await this.incidents.record({
        ...base,
        who: { tenantId: ctx.tenantId, userId: a.uploaderId },
        going: 'Reported by a colleague',
        attachmentId: a._id,
        key: fileKey(a.sha256 ?? ''),
        subject: 'file',
        file: {
          name: a.fileName,
          sizeBytes: a.sizeBytes,
          format: a.fileName.split('.').pop()!.toLowerCase().slice(0, 12),
          mimeType: a.mimeType,
          sha256: a.sha256 ?? '',
        },
        bytes: () => this.attachments.openStored(a),
      });
      ref = i.ref;
    } else {
      const url = linkHref(r.url!);
      if (!url) throw new AppError('VALIDATION_FAILED', 'That is not a link');
      const m = await this.senderOf(ctx, r.messageId);
      const i = await this.incidents.record({
        ...base,
        who: { tenantId: ctx.tenantId, userId: m?.senderId ?? null },
        going: m ? 'Reported in a chat' : 'Reported by a person',
        conversationId: m?.conversationId ?? null,
        messageRef: m?.clientMessageId ?? null,
        key: linkKey(url),
        subject: 'link',
        link: { address: url, endsAt: null },
        report: { by: ctx.userId, reason: r.reason, note: r.note },
      });
      ref = i.ref;
    }
    if (r.note)
      await this.col.incidents.updateOne(
        { ref },
        { $push: { history: { at: new Date(), by: 'Reporter', action: 'Said', note: r.note } } },
      );
    return { ref };
  }

  /** What the app asks before it opens a link, and while someone types one. */
  opening(ctx: TenantContext) {
    return this.gate.opening(ctx.tenantId);
  }
  async lookUp(ctx: TenantContext, url: unknown): Promise<LinkVerdict> {
    await this.rateLimit.consume('link_preview', `${ctx.tenantId}:${ctx.userId}`);
    if (typeof url !== 'string' || !url || url.length > 2048)
      throw new AppError('VALIDATION_FAILED', 'Send an address');
    return this.gate.verdict({ tenantId: ctx.tenantId, userId: ctx.userId }, url);
  }
}
