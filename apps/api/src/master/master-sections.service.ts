import { Injectable } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import {
  NETWORK_ALERT_LABELS,
  SAFETY_SURFACE_LABELS,
  SECURITY_FINDINGS,
  SECURITY_INCIDENT_STATUS_LABELS,
  SECURITY_LEVEL_INFO,
  SECURITY_RULES,
  THREAT_CATEGORY_LABELS,
  VOICE_STAGE_LABELS,
  healthAlertText,
  isLinkRule,
  partnerAppName,
  type EngagementPersonRow,
  type ModerationReport,
  type SafetyAccountRow,
  type SafetyAppealRow,
  type SafetyCaseSummary,
  type SafetyTerm,
  type SecurityRule,
  type ThreatIncident,
  type VoiceModerationItem,
  type WorldModerationItem,
} from '@sampledge/contracts';
import { WorldModerationService } from '../calendy/world-moderation.service.js';
import { SeasonsService } from '../calendy/seasons.service.js';
import { GameRewardsService } from '../games-hub/game-rewards.service.js';
import { HealthAlertsService } from '../health/health-alerts.service.js';
import { PlatformIntegrationHealthController } from '../integration-hub/integration-hub.controller.js';
import { JourneyPolicyService } from '../journey/journey-policy.service.js';
import { LiveConsoleService } from '../live/live-console.service.js';
import { ModerationService } from '../network/moderation.service.js';
import { NetworkSettingsService } from '../network/network-settings.service.js';
import { PartnerService } from '../partner/partner.service.js';
import { SampAppsService } from '../partner/samp-apps.service.js';
import { ContentPolicyService } from '../posts/content-policy.service.js';
import { SafetyAdminService } from '../safety/safety-admin.service.js';
import { SafetyReports } from '../safety/safety-reports.service.js';
import { SafetyService } from '../safety/safety.service.js';
import { SecurityAdmin } from '../security/security-admin.service.js';
import { PlatformStorageController } from '../storage/storage.controller.js';
import { EngagementAdminService } from '../streaks/engagement-admin.service.js';
import { SystemConfigService } from '../system/system-config.service.js';
import { VoiceIdeasService } from '../voice/voice-ideas.service.js';
import { actingAs } from './acting-as.js';
import type { ListKey } from './manifest.js';
import { MasterOperators, type MasterContext } from './master-operators.js';
import {
  capital,
  facts,
  paged,
  row,
  search,
  table,
  whole,
  type Field,
  type Page,
  type Query,
  type Row,
} from './rows.js';
import {
  ACCOUNT,
  APPEAL,
  CASE,
  CASE_SOURCE,
  CATEGORY,
  EVENT,
  FILE_ACTION,
  GB,
  IDEA,
  LANGUAGE,
  LINK_ACTION,
  PUBLISH,
  REPORT,
  SEVERITY,
  SOUND,
} from './section-words.js';

const words = (v: string) => capital(v.replace(/_/g, ' '));
const onOff = (v: boolean) => (v ? 'On' : 'Off');
const gb = (bytes: number | null) => (bytes === null ? null : Math.round((bytes / GB) * 100) / 100);
const limit = (bytes: number | null) => (bytes === null ? 'no limit' : `${gb(bytes)!} GB`);
const rule = (
  list: ListKey,
  key: string,
  name: string,
  value: string,
  more: Record<string, Field>,
) => row(list, key, name, { key, name, value, ...more });

const caseRow = (c: SafetyCaseSummary) =>
  row('safety-cases', c.caseId, c.caseNo, {
    caseNo: c.caseNo,
    category: CATEGORY[c.category],
    severity: SEVERITY[c.severity],
    priority: capital(c.priority),
    status: CASE[c.status],
    source: CASE_SOURCE[c.source],
    person: c.subject?.name,
    organization: c.subject?.workspace,
    reports: c.reports,
    createdAt: c.createdAt,
    updatedAt: c.updatedAt,
  });
const accountRow = (a: SafetyAccountRow) =>
  row('safety-accounts', `${a.person.tenantId}:${a.person.userId}`, a.person.name, {
    name: a.person.name,
    email: a.person.email,
    organization: a.person.workspace,
    status: ACCOUNT[a.person.status],
    until: a.lock?.until ?? a.restrictions.find((r) => r.until)?.until,
    warnings: a.points,
    suspensions: a.suspensions,
    openCases: a.openCases,
    lastViolationAt: a.lastViolationAt,
    banned: !!a.bannedAt,
    limited: a.restrictions.length > 0,
  });
const appealRow = (a: SafetyAppealRow) =>
  row('safety-appeals', a.appealId, a.appealNo, {
    appealNo: a.appealNo,
    name: a.person?.name,
    organization: a.person?.workspace,
    about: a.category && CATEGORY[a.category],
    status: APPEAL[a.status],
    decidedBy: a.decidedBy,
    createdAt: a.createdAt,
    updatedAt: a.updatedAt,
    messages: a.thread.length,
  });
const wordRow = (t: SafetyTerm) =>
  row('safety-words', t.id, t.term, {
    term: t.term,
    language: LANGUAGE[t.language],
    category: CATEGORY[t.category],
    severity: SEVERITY[t.severity],
    enabled: t.enabled,
    updatedAt: t.updatedAt,
    exact: t.exact,
    targeted: t.targeted,
    contextSensitive: t.contextSensitive,
    variants: t.variants.join('\n'),
    note: t.note,
  });
const incidentRow = (i: ThreatIncident) =>
  row('security-incidents', i.incidentId, i.ref, {
    ref: i.ref,
    what: i.subject === 'file' ? 'File' : 'Link',
    name: i.file?.name ?? i.link?.host,
    level: SECURITY_LEVEL_INFO[i.level].label,
    status: SECURITY_INCIDENT_STATUS_LABELS[i.status],
    organization: i.workspace?.name,
    person: i.person?.name,
    reports: i.reports.length,
    at: i.at,
    canRelease: i.can.release,
    canConfirm: i.can.confirm,
    canRescan: i.can.rescan,
  });
const reportRow = (r: ModerationReport) =>
  row('network-reports', r.reportId, r.subject?.displayName ?? words(r.targetType), {
    what: words(r.targetType === 'cpost_comment' ? 'comment' : r.targetType),
    about: r.community?.name ?? r.subject?.displayName,
    reason: words(r.reason),
    status: REPORT[r.status],
    reporter: r.reporter?.displayName,
    alsoReported: r.alsoReported,
    createdAt: r.createdAt,
    hasPerson: !!r.subject,
    hasCommunity: !!r.community,
    // People and communities are suspended, not removed.
    removable: r.targetType !== 'user' && r.targetType !== 'community' && r.targetState !== 'removed', // prettier-ignore
  });
const eventRow = ({ event: e, reports }: WorldModerationItem) =>
  row('calendar-events', e.eventId, e.title, {
    title: e.title,
    organizer: e.organizer.name,
    organization: e.organizer.organization,
    nextDate: e.nextDate,
    status: EVENT[e.status],
    reports: reports.length,
    featured: e.featured,
  });
const ideaRow = (i: VoiceModerationItem) =>
  row('ideas', i.idea.ideaId, `${i.ref} ${i.idea.title}`, {
    number: i.ref,
    title: i.idea.title,
    from: i.requesterName,
    status: IDEA[i.state],
    stage: VOICE_STAGE_LABELS[i.idea.stage],
    votes: i.idea.votes,
    reports: i.reports.length,
    createdAt: i.idea.createdAt,
    teamNote: i.idea.teamNote,
  });
const rewardRow = (p: EngagementPersonRow) =>
  row('reward-accounts', `${p.tenantId}:${p.userId}`, p.name, {
    name: p.name,
    detail: p.detail,
    status: p.suspended ? 'Paused' : 'Active',
    streak: p.streak,
    points: p.points,
    why: p.suspended?.reason ?? p.flags.join(', '),
  });

/** SampConnect's desk for ideas: the scope of the request decides who may see it. */
const deskOf = (ctx: MasterContext) => ({ scope: 'platform', ctx, manage: true }) as const;

/** As much of a list as one page of the Console's own would ever show a person. */
const MOST = 500;
async function collect<T>(load: (cursor?: string) => Promise<{ items: T[]; next: string | null }>) {
  const all: T[] = [];
  let cursor: string | undefined;
  do {
    const r = await load(cursor);
    all.push(...r.items);
    cursor = r.next ?? undefined;
  } while (cursor && all.length < MOST);
  return all;
}
const once = (rows: Row[]) => [...new Map(rows.map((r) => [r.id, r])).values()];

type Load = (ctx: MasterContext, q: Query) => Promise<Page | Row[]>;
type One = (ctx: MasterContext, id: string) => Promise<Row | undefined>;
type More = (ctx: MasterContext, id: string) => Promise<unknown[]>;

/**
 * The sections of SampConnect's Console beside organizations, people, plans and support, read from
 * the services behind the same screens (docs/master-console.md). Nothing here writes: where the
 * Console notes down that somebody opened a text, a file or an address, this leaves it out.
 */
@Injectable()
export class MasterSections {
  constructor(
    private readonly operators: MasterOperators,
    private readonly refs: ModuleRef,
  ) {}

  private use<T extends object>(type: abstract new (...args: never[]) => T): T {
    const acting = actingAs({ operators: this.operators, consoleId: '', name: '' });
    return acting.use(this.refs.get<T>(type as never, { strict: false }));
  }
  /** Some of these services look at the Console's own space. */
  private async inside(ctx: MasterContext): Promise<MasterContext> {
    return { ...ctx, tenantId: (await this.operators.consoleId()) ?? '' };
  }

  async list(resource: string, asked: MasterContext, q: Query): Promise<Page | undefined> {
    const load = this.loads[resource];
    if (!load) return undefined;
    const r = await load(await this.inside(asked), q);
    return Array.isArray(r) ? whole(r, q) : r;
  }

  async one(resource: string, asked: MasterContext, id: string): Promise<Row | undefined> {
    const ctx = await this.inside(asked);
    const one = this.ones[resource];
    if (one) return one(ctx, id);
    const rows = await this.loads[resource]?.(ctx, { limit: 100 });
    return Array.isArray(rows) ? rows.find((r) => r.id === id) : undefined;
  }

  async details(resource: string, asked: MasterContext, id: string) {
    return this.more[resource]?.(await this.inside(asked), id);
  }

  private readonly loads: Partial<Record<string, Load>> = {
    'safety-cases': (ctx, q) =>
      paged(
        q,
        50,
        (n) => this.use(SafetyAdminService).cases(ctx, { status: 'all', q: search(q), page: n }),
        caseRow,
      ),
    'safety-accounts': (ctx, q) =>
      paged(
        q,
        50,
        (n) => this.use(SafetyAdminService).accounts(ctx, { q: search(q), page: n }),
        accountRow,
      ),
    'safety-appeals': async (ctx) =>
      (await this.use(SafetyAdminService).appeals(ctx, 'all')).map(appealRow),
    'safety-violations': (ctx, q) =>
      paged(
        q,
        50,
        (n) => this.use(SafetyReports).violations(ctx, { q: search(q), page: n }),
        (v) =>
          row('safety-violations', v.id, v.person.name, {
            at: v.at,
            name: v.person.name,
            organization: v.person.workspace,
            category: CATEGORY[v.category],
            severity: SEVERITY[v.severity],
            place: SAFETY_SURFACE_LABELS[v.surface],
            counted: v.strike,
            caseNo: v.caseNo,
          }),
      ),
    'safety-words': (ctx, q) =>
      paged(
        q,
        50,
        (n) => this.use(SafetyAdminService).terms(ctx, { q: search(q), page: n, pageSize: 50 }),
        wordRow,
      ),
    'safety-exceptions': async (ctx) =>
      (await this.use(SafetyAdminService).allowList(ctx)).map((a) =>
        row('safety-exceptions', a.id, a.phrase, {
          phrase: a.phrase,
          language: LANGUAGE[a.language],
          note: a.note,
          updatedBy: a.updatedBy,
          updatedAt: a.updatedAt,
        }),
      ),
    'safety-rules': (ctx) => this.safetyRules(ctx),
    'security-incidents': async (ctx, q) => {
      const r = await this.use(SecurityAdmin).list(ctx, 'platform', {
        q: search(q),
        before: q.after,
        limit: q.limit,
      });
      return { items: r.items.map(incidentRow), next: r.next, total: r.total };
    },
    'security-rules': (ctx) => this.securityRules(ctx),
    'network-reports': async (ctx) => {
      const service = this.use(ModerationService);
      const all = await Promise.all(
        (['open', 'actioned', 'dismissed'] as const).map((status) =>
          service.platformQueue(ctx, { status }),
        ),
      );
      return all.flatMap((r) => r.reports.map(reportRow));
    },
    'network-suspensions': async (ctx) => {
      const s = await this.use(ModerationService).suspensions(ctx);
      return [
        ...s.users.map((u) =>
          row('network-suspensions', `user:${u.person.userId}`, u.person.displayName, {
            name: u.person.displayName,
            kind: 'Person',
            address: `@${u.person.handle}`,
            reason: u.reason,
            suspendedAt: u.suspendedAt,
          }),
        ),
        ...s.communities.map((c) =>
          row('network-suspensions', `community:${c.communityId}`, c.name, {
            name: c.name,
            kind: 'Community',
            address: c.slug,
            reason: c.reason,
            suspendedAt: c.suspendedAt,
          }),
        ),
      ];
    },
    'network-alerts': async (ctx) =>
      (await this.use(NetworkSettingsService).alerts(ctx)).map((a) =>
        row('network-alerts', a.id, a.person.displayName, {
          name: a.person.displayName,
          address: `@${a.person.handle}`,
          what: NETWORK_ALERT_LABELS[a.kind],
          count: a.count,
          lastAt: a.lastAt,
          pausedUntil: a.pausedUntil,
          userId: a.person.userId,
        }),
      ),
    'network-rules': (ctx) => this.networkRules(ctx),
    'live-broadcasts': async (ctx) =>
      (await this.use(LiveConsoleService).view(ctx)).now.map((l) =>
        row('live-broadcasts', l.liveId, l.title, {
          title: l.title,
          host: l.host.displayName,
          address: `@${l.host.handle}`,
          audience: words(l.audience),
          viewers: l.viewers,
          openReports: l.openReports,
          startedAt: l.startedAt,
          hostId: l.host.userId,
        }),
      ),
    'live-suspensions': async (ctx) =>
      (await this.use(LiveConsoleService).view(ctx)).suspended.map((s) =>
        row('live-suspensions', s.person.userId, s.person.displayName, {
          name: s.person.displayName,
          address: `@${s.person.handle}`,
          reason: s.reason,
          by: s.byName,
          at: s.at,
        }),
      ),
    'calendar-events': async (ctx) => {
      const service = this.use(WorldModerationService);
      const all = await Promise.all(
        ['review', 'reported', 'live', 'closed'].map((status) =>
          collect((cursor) => service.list(ctx, { status, cursor })),
        ),
      );
      return once(all.flat().map(eventRow));
    },
    'streak-requests': async (ctx) =>
      (await this.use(EngagementAdminService).view(ctx)).requests.map((r) =>
        row('streak-requests', r.id, r.person.name, {
          name: r.person.name,
          detail: r.person.detail,
          streak: r.title,
          days: r.length,
          lostDay: r.lostDay,
          at: r.at,
        }),
      ),
    'reward-accounts': async (ctx, q) => {
      const rows = (await this.use(EngagementAdminService).people(ctx, search(q) ?? '')).map(
        rewardRow,
      );
      // The service has searched already, also by email address.
      return whole(rows, { ...q, q: undefined });
    },
    'achievement-reports': async (ctx) =>
      (await this.use(EngagementAdminService).reports(ctx)).map((r) =>
        row('achievement-reports', r.id, r.person.name, {
          person: r.person.name,
          what: r.target === 'post' ? 'Achievement' : 'Comment',
          text: r.text,
          reason: words(r.reports[0]?.reason ?? ''),
          reports: r.reports.length,
          status: r.hidden ? 'Hidden' : 'Open',
          at: r.at,
        }),
      ),
    'content-rules': (ctx) => this.contentRules(ctx),
    ideas: async (ctx) => {
      const service = this.use(VoiceIdeasService);
      const all = await Promise.all(
        ['review', 'reported', 'live', 'hidden'].map((view) =>
          collect((cursor) => service.moderation(deskOf(ctx), { view, cursor })),
        ),
      );
      return once(all.flat().map(ideaRow));
    },
    'connected-apps': async (ctx) =>
      (await this.use(SampAppsService).list(ctx)).map((a) =>
        row('connected-apps', a.key, a.name, {
          name: a.name,
          key: a.key,
          color: a.colors[0],
          sound: SOUND[a.sound],
          builtIn: a.builtIn,
          removable: a.removable,
        }),
      ),
    'app-connections': async (ctx) =>
      (await this.use(PartnerService).list(ctx)).map((p) =>
        row('app-connections', p.partnerId, p.name, {
          name: p.name,
          app: partnerAppName(p.product),
          status: p.revokedAt ? 'Turned off' : 'Active',
          organizations: p.orgCount,
          people: p.peopleCount,
          createdAt: p.createdAt,
          lastUsedAt: p.lastUsedAt,
        }),
      ),
    'workspace-integrations': async (ctx) =>
      (await this.use(PlatformIntegrationHealthController).list(ctx)).workspaces.map((w) => {
        const count = (s: string) => w.integrations.filter((i) => i.status === s).length;
        return row('workspace-integrations', w.tenantId, w.name, {
          name: w.name,
          connected: count('connected'),
          pending: count('pending'),
          failed: count('failed'),
        });
      }),
    'health-alerts': async (ctx) => {
      const v = await this.use(HealthAlertsService).view(ctx);
      return [...v.open, ...v.past].map((a) =>
        row('health-alerts', a.id, healthAlertText(a), {
          problem: healthAlertText(a),
          status: a.open ? 'Open' : 'Over',
          takenBy: a.takenBy?.name,
          startedAt: a.startedAt,
          endedAt: a.endedAt,
        }),
      );
    },
    'setting-versions': async (ctx) =>
      (await this.use(SystemConfigService).view(ctx)).versions.map((v) =>
        row('setting-versions', v.id, v.name, {
          name: v.name,
          kind: v.reason === 'manual' ? 'By hand' : 'Automatically',
          by: v.byName,
          at: v.at,
        }),
      ),
  };

  private readonly ones: Partial<Record<string, One>> = {
    'safety-cases': async (ctx, id) => caseRow(await this.use(SafetyAdminService).caseDetail(ctx, id)), // prettier-ignore
    'safety-accounts': async (ctx, id) => accountRow(await this.account(ctx, id)),
    'safety-words': async (ctx, id) => {
      const t = await this.use(SafetyService).collections.terms.findOne({
        _id: id,
        tenantId: null,
      });
      if (!t) return undefined;
      const r = await this.use(SafetyAdminService).terms(ctx, {
        q: t.term,
        language: t.language,
        pageSize: 200,
      });
      const mine = r.items.find((x) => x.id === id);
      return mine && wordRow(mine);
    },
    'security-incidents': async (ctx, id) => {
      const i = await this.incident(ctx, id);
      return i && incidentRow(i);
    },
    'reward-accounts': async (ctx, id) => {
      const [tenantId, userId] = id.split(':');
      if (!tenantId || !userId) return undefined;
      return rewardRow(await this.use(EngagementAdminService).person(ctx, tenantId, userId));
    },
  };

  private account(ctx: MasterContext, id: string) {
    const [tenantId = '', userId = ''] = id.split(':');
    return this.use(SafetyAdminService).accountDetail(ctx, tenantId, userId);
  }

  /** From the list: asking for one record would note down that its address was looked at. */
  private async incident(ctx: MasterContext, id: string): Promise<ThreatIncident | undefined> {
    // The list goes back from an id; the character after it makes the record itself the first.
    const r = await this.use(SecurityAdmin).list(ctx, 'platform', { before: `${id}~`, limit: 1 });
    return r.items.find((i) => i.incidentId === id);
  }

  private readonly more: Partial<Record<string, More>> = {
    'safety-cases': async (ctx, id) => {
      const c = await this.use(SafetyAdminService).caseDetail(ctx, id);
      return [
        facts('About', [
          ['Email of the person', c.subject?.email],
          ['Account now', c.subject && ACCOUNT[c.subject.status], 'status'],
          ['Where', c.surface && SAFETY_SURFACE_LABELS[c.surface]],
          ['Reported by', c.reporter?.name],
          ['Reason given', c.reason && words(c.reason)],
          ['What they wrote', c.details],
          ['What was found', c.matches.map((m) => m.label).join(', ')],
          ['File', c.files.map((f) => `${f.name} (${f.type})`).join(', ')],
          ['The text is kept', c.evidenceKept, 'boolean'],
          ['Kept for legal reasons', c.legalHold, 'boolean'],
        ]),
        table(
          'History',
          { at: ['When', 'date'], by: ['Who'], what: ['What'], note: ['Note'] },
          c.history.map((h) => ({ at: h.at, by: h.by, what: words(h.action), note: h.note })),
        ),
      ];
    },
    'safety-accounts': async (ctx, id) => {
      const a = await this.account(ctx, id);
      return [
        facts('Account', [
          ['Department', a.department],
          ['Violations', a.violations, 'number'],
          ['Blocked for good', a.bannedAt, 'date'],
          ['Blocked by', a.bannedBy],
          ['Suspended for', a.lock && CATEGORY[a.lock.category]],
          ['Waits for a decision', a.lock?.needsApproval, 'boolean'],
        ]),
        table(
          'Cases',
          { no: ['Case'], about: ['About'], status: ['Status', 'status'], at: ['Opened', 'date'] },
          a.cases.map((c) => ({
            no: c.caseNo,
            about: CATEGORY[c.category],
            status: CASE[c.status],
            at: c.createdAt,
          })),
        ),
        table(
          'History',
          { at: ['When', 'date'], by: ['Who'], what: ['What'], note: ['Note'], no: ['Case'] },
          a.history.map((h) => ({
            at: h.at,
            by: h.by,
            what: words(h.action.replace(/^safety\./, '')),
            note: h.note,
            no: h.caseNo,
          })),
        ),
      ];
    },
    'safety-appeals': async (ctx, id) => {
      const a = (await this.use(SafetyAdminService).appeals(ctx, 'all')).find(
        (x) => x.appealId === id,
      );
      if (!a) return [];
      return [
        facts('About', [
          ['Email', a.person?.email],
          ['Account when they wrote', ACCOUNT[a.enforcement], 'status'],
          ['Case', a.caseNo],
          ['Decided', a.decidedAt, 'date'],
          ['Answer', a.decisionNote],
        ]),
        {
          kind: 'messages',
          title: 'Conversation',
          messages: a.thread.slice(-300).map((m) => ({
            who: m.from === 'person' ? (a.person?.name ?? 'The person') : 'SampConnect',
            at: m.at,
            text: m.text,
            note: m.files.length ? `${m.files.length} files, in SampConnect's Console` : undefined,
          })),
        },
      ];
    },
    'security-incidents': async (ctx, id) => {
      const i = await this.incident(ctx, id);
      if (!i) return [];
      return [
        facts('About', [
          ['Kind', THREAT_CATEGORY_LABELS[i.category]],
          ['Found', i.findings.map((f) => SECURITY_FINDINGS[f]).join(', ')],
          ['Going to', i.destination],
          ['File type', i.file?.format],
          ['Size (KB)', i.file && Math.ceil(i.file.sizeBytes / 1024), 'number'],
          ['Virus scan', i.scanner && `${i.scanner.name}: ${i.scanner.result}`],
          ['Kept apart until', i.quarantineUntil, 'date'],
          ['Reported by', i.reportedBy],
        ]),
        table(
          'History',
          { at: ['When', 'date'], by: ['Who'], what: ['What'], note: ['Note'] },
          i.history.map((h) => ({ at: h.at, by: h.by, what: h.action, note: h.note })),
        ),
      ];
    },
    'network-reports': async (ctx, id) => {
      const service = this.use(ModerationService);
      for (const status of ['open', 'actioned', 'dismissed']) {
        const r = (await service.platformQueue(ctx, { status })).reports.find(
          (x) => x.reportId === id,
        );
        if (r)
          return [
            facts('What was reported', [
              ['As it was then', r.snapshot],
              ['Now', words(r.targetState), 'status'],
              ['Person', r.subject && `${r.subject.displayName} (@${r.subject.handle})`],
              ['Community', r.community?.name],
              ['What the reporter wrote', r.details],
            ]),
            facts('Decision', [
              ['What', r.resolution && words(r.resolution.action)],
              ['By', r.resolution?.by],
              ['When', r.resolution?.at, 'date'],
              ['Note', r.resolution?.note],
            ]),
          ];
      }
      return [];
    },
    'calendar-events': async (ctx, id) => {
      const service = this.use(WorldModerationService);
      for (const status of ['review', 'reported', 'live', 'closed']) {
        const found = (await collect((cursor) => service.list(ctx, { status, cursor }))).find(
          (x) => x.event.eventId === id,
        );
        if (found) {
          const { event: e, reports } = found;
          return [
            facts('Event', [
              ['Description', e.description],
              ['Place', [e.location, e.city].filter(Boolean).join(', ')],
              ['Countries', e.countries.join(', ')],
              ['Going', e.counts.going, 'number'],
              ['Interested', e.counts.interested, 'number'],
              ['Reason', e.note],
            ]),
            table(
              'Reports',
              { reason: ['Reason'], at: ['When', 'date'] },
              reports.map((r) => ({ reason: words(r.reason), at: r.at })),
            ),
          ];
        }
      }
      return [];
    },
    ideas: async (ctx, id) => {
      const service = this.use(VoiceIdeasService);
      for (const view of ['review', 'live', 'hidden']) {
        const i = (
          await collect((cursor) => service.moderation(deskOf(ctx), { view, cursor }))
        ).find((x) => x.idea.ideaId === id);
        if (i)
          return [
            facts('Idea', [
              ['Description', i.idea.description],
              ['Shown without a name', i.idea.authorName === null, 'boolean'],
              ['What the team says', i.idea.teamNote],
              ['Followers', i.idea.followers, 'number'],
              ['Comments', i.idea.comments, 'number'],
            ]),
            table(
              'Reports',
              { reason: ['Reason'], comment: ['Comment'] },
              i.reports.map((r) => ({ reason: words(r.reason), comment: r.comment?.text })),
            ),
          ];
      }
      return [];
    },
    'workspace-integrations': async (ctx, id) => {
      const all = await this.use(PlatformIntegrationHealthController).list(ctx);
      const w = all.workspaces.find((x) => x.tenantId === id);
      if (!w) return [];
      return [
        table(
          'Integrations',
          {
            name: ['Integration'],
            status: ['Status', 'status'],
            text: ['What it says'],
            people: ['People with it', 'number'],
            at: ['Last sync', 'date'],
          },
          w.integrations.map((i) => ({
            name: i.name,
            status: words(i.status),
            text: i.statusText,
            people: i.assignedCount,
            at: i.lastSync?.at,
          })),
        ),
      ];
    },
  };

  // ─── rules ────────────────────────────────────────────────────────────────

  private async safetyRules(ctx: MasterContext) {
    const { settings: s } = await this.use(SafetyAdminService).getSettings(ctx);
    const e = s.enforcement;
    return [
      rule('safety-rules', 'checks', 'Checking what people write', onOff(s.enabled), {
        enabled: s.enabled,
      }),
      rule(
        'safety-rules',
        'enforcement',
        'Warnings and suspensions',
        `${e.warnings} warnings, then ${e.suspendHours} hours, then ${e.repeatSuspendHours} hours`,
        {
          automatic: e.automatic,
          warnings: e.warnings,
          suspendHours: e.suspendHours,
          repeatSuspendHours: e.repeatSuspendHours,
          reviewAfterSuspensions: e.reviewAfterSuspensions,
          windowDays: e.windowDays,
          approve: e.restore === 'console',
          criticalLock: e.criticalLock,
          appeals: e.appeals,
        },
      ),
      rule(
        'safety-rules',
        'retention',
        'How long records are kept',
        `Texts ${s.retention.evidenceDays} days, records ${s.retention.recordsDays} days`,
        { evidenceDays: s.retention.evidenceDays, recordsDays: s.retention.recordsDays },
      ),
    ];
  }

  private async securityRules(ctx: MasterContext) {
    const { policy: p, antivirus } = await this.use(SecurityAdmin).platformPolicy(ctx);
    const scanner = antivirus.online ? 'Working' : 'Not reachable';
    return [
      rule('security-rules', 'links', 'Links', p.links.scan ? 'Checked' : 'Not checked', {
        ...p.links,
      }),
      ...(Object.keys(SECURITY_RULES) as SecurityRule[]).map((r) =>
        rule(
          'security-rules',
          `rule.${r}`,
          SECURITY_RULES[r].label,
          (isLinkRule(r) ? LINK_ACTION : FILE_ACTION)[p.rules[r]],
          { kind: isLinkRule(r) ? 'link' : 'file' },
        ),
      ),
      rule('security-rules', 'blocked', 'Blocked websites', `${p.blockedDomains.length} websites`, {
        domains: p.blockedDomains.join('\n').slice(0, 4000),
      }),
      rule('security-rules', 'trusted', 'Trusted websites', `${p.trustedDomains.length} websites`, {
        domains: p.trustedDomains.join('\n').slice(0, 4000),
      }),
      rule('security-rules', 'antivirus', 'Virus scan', `${scanner}${antivirus.required ? ', every file needs it' : ''}`, {}), // prettier-ignore
    ];
  }

  private async networkRules(ctx: MasterContext) {
    const { settings: s } = await this.use(NetworkSettingsService).view(ctx);
    return [
      rule('network-rules', 'section', 'Network section', s.enabled ? `On, called ${s.name}` : 'Off', { enabled: s.enabled, title: s.name }), // prettier-ignore
      rule(
        'network-rules',
        'weekly',
        'Connection requests a week',
        s.weekly.on ? String(s.weekly.limit) : 'No limit',
        { on: s.weekly.on, limit: s.weekly.limit },
      ),
      rule(
        'network-rules',
        'spam',
        'Against unwanted requests',
        s.antiSpam.on ? `At most ${s.antiSpam.perHour} an hour` : 'Off',
        { ...s.antiSpam },
      ),
    ];
  }

  private async contentRules(ctx: MasterContext) {
    const [{ policy: posts }, live, { policy: cal }, { policy: seasons }, games, streaks, journey] =
      await Promise.all([
        this.use(ContentPolicyService).view(ctx),
        this.use(LiveConsoleService).view(ctx),
        this.use(WorldModerationService).overview(ctx),
        this.use(SeasonsService).view(ctx),
        this.use(GameRewardsService).view(ctx),
        this.use(EngagementAdminService).view(ctx),
        this.use(JourneyPolicyService).view(ctx),
      ]);
    const storage = await this.use(PlatformStorageController).defaults(ctx);
    const l = live.settings;
    const g = games.current.config;
    const e = streaks.config;
    const j = journey.policy;
    const one = (key: string, name: string, value: string, more: Record<string, Field>) =>
      rule('content-rules', key, name, value, more);
    return [
      one(
        'storage',
        'Storage',
        `Organizations ${limit(storage.workspaceBytes)}, personal accounts ${limit(storage.personalBytes)}`,
        { workspaceGb: gb(storage.workspaceBytes), personalGb: gb(storage.personalBytes) },
      ),
      one(
        'posts',
        'Posts',
        `${posts.limits.text} characters, ${posts.limits.media} pictures, videos up to ${posts.fileMb.video} MB`,
        {
          text: posts.limits.text,
          articleText: posts.limits.articleText,
          media: posts.limits.media,
          hashtags: posts.limits.hashtags,
          imageMb: posts.fileMb.image,
          videoMb: posts.fileMb.video,
          audioMb: posts.fileMb.audio,
          documentMb: posts.fileMb.document,
          scheduling: posts.scheduling.enabled,
          stories: posts.storiesFromPosts,
        },
      ),
      one(
        'live',
        'Going live',
        l.enabled
          ? `${l.maxConcurrent} at the same time, ${l.maxViewers} viewers, ${l.maxMinutes} minutes`
          : 'Off',
        {
          enabled: l.enabled,
          maxConcurrent: l.maxConcurrent,
          maxViewers: l.maxViewers,
          maxMinutes: l.maxMinutes,
          maxQuality: l.maxQuality,
          maxGuests: l.maxGuests,
          publicAllowed: l.publicAllowed,
          recording: l.recording,
          keepRecordingDays: l.keepRecordingDays,
          keepCommentsDays: l.keepCommentsDays,
        },
      ),
      one(
        'calendar',
        'Public events',
        `Admins: ${PUBLISH[cal.admins]}. Members: ${PUBLISH[cal.members]}. Personal accounts: ${PUBLISH[cal.personal]}.`,
        {
          admins: PUBLISH[cal.admins],
          members: PUBLISH[cal.members],
          personal: PUBLISH[cal.personal],
          perDay: cal.perDay,
          publicComments: cal.publicComments,
          holidays: cal.holidays,
        },
      ),
      one(
        'seasons',
        'Themes for occasions',
        seasons.enabled
          ? `From ${seasons.daysBefore} days before to ${seasons.daysAfter} days after`
          : 'Off',
        {
          enabled: seasons.enabled,
          daysBefore: seasons.daysBefore,
          daysAfter: seasons.daysAfter,
        },
      ),
      one(
        'games',
        'Rewards for games',
        g.defaults.enabled ? `At most ${g.dailyCap} a day and ${g.weeklyCap} a week` : 'Off',
        { enabled: g.defaults.enabled, dailyCap: g.dailyCap, weeklyCap: g.weeklyCap },
      ),
      one(
        'streaks',
        'Streaks and points',
        e.enabled ? `At most ${e.points.dailyCap} points a day` : 'Off',
        {
          enabled: e.enabled,
          overallNeeds: e.overallNeeds,
          dailyCap: e.points.dailyCap,
          weekCap: e.points.weekCap,
          monthCap: e.points.monthCap,
          freeze: e.freeze.enabled,
          recovery: e.recovery.enabled,
          redeem: e.points.redeem,
        },
      ),
      one(
        'journey',
        'My Journey',
        `${j.standard.habits} habits and ${j.standard.goals} goals, with Plus ${j.plus.habits} and ${j.plus.goals}`,
        {
          habits: j.standard.habits,
          goals: j.standard.goals,
          plusHabits: j.plus.habits,
          plusGoals: j.plus.goals,
          protection: j.protection,
          dayPoints: j.dayPoints,
        },
      ),
    ];
  }
}
