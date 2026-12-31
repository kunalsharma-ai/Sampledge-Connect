import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationShutdown,
  type OnModuleInit,
} from '@nestjs/common';
import argon2 from 'argon2';
import { randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { MongoServerError, type Filter } from 'mongodb';
import type { Redis } from 'ioredis';
import { ZodError, z } from 'zod';
import {
  AcceptTermsSchema,
  AccountPageQuerySchema,
  AccountPairSchema,
  MergeAccountsSchema,
  SamePersonCodeSchema,
  UndoMergeSchema,
  AnswerKnocksSchema,
  PanelBasicsPushSchema,
  DEFAULT_APPEARANCE,
  DEFAULT_NETWORK_PRIVACY,
  DeleteMyConnectSchema,
  PANEL_MAX_FILE_BYTES,
  PANEL_STATES,
  PanelIdSchema,
  PanelLaunchSchema,
  PanelPersonSchema,
  ProvisionPeopleSchema,
  SAM_TERMS_VERSION,
  notificationRule,
  SuspendPanelPersonSchema,
  UpdatePanelNetworkSettingsSchema,
  UpsertPanelSchema,
  type AccountMergePage,
  type AccountPairPreview,
  type AccountTwinPage,
  type SamePersonSent,
  type MyConnect,
  type PanelBasicsAnswer,
  type PanelBasicsWanted,
  type PanelCountryChecks,
  type PanelKnock,
  type PanelLaunchTicket,
  type PanelNetworkCounts,
  type PanelNetworkSettings,
  type PanelPerson,
  type PanelState,
  type PanelView,
  type Place,
  type ProvisionOutcome,
  type ProvisionResult,
} from '@sampledge/contracts';
import { AppError, forbidden, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { APP_CONFIG, type AppConfig } from '../config/config.js';
import { newId } from '../database/tenant-db.js';
import { AuditService } from '../audit/audit.service.js';
import { ARGON2_OPTIONS } from '../auth/auth.service.js';
import { SessionService } from '../auth/session.service.js';
import { sniff } from '../directory/profile.controller.js';
import { hashKey } from '../integrations/signing.js';
import { NetworkService, colorFor } from '../network/network.service.js';
import { NetworkTenant } from '../network/network-tenant.js';
import { NetworkGate } from '../network/network-gate.js';
import { DiscoveryIndexer } from '../network/discovery-index.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';
import { REDIS, RateLimitService } from '../redis/redis.module.js';
import { PanelAccess, sectionsFor } from './panel-access.js';
import { NO_CLOSED_TEENS, PanelStore, type PanelDoc, type PanelPersonDoc } from './panel-store.js';
import { ProfileIdentityService } from '../directory/profile-identity.service.js';
import { EmailKeys } from '../network/email-keys.service.js';
import { AccountMerge, type MergeBy } from '../network/account-merge.service.js';
import { AccountMailService } from '../mail/account-mail.service.js';
import { verificationCodeMail } from '../mail/account-mail.js';
import { MailerService } from '../mail/mailer.service.js';
import {
  maskEmail,
  newOneTimeCode,
  oneTimeCodeHash,
  sameOneTimeHash,
} from '../auth/one-time-code.js';
import { AccountManagementService } from '../workspace-admins/account-management.service.js';
import { PanelGrievanceService } from './panel-grievance.service.js';
import { countryOfIp } from './ip-country.js';
import { PanelSupportService } from './panel-support.service.js';

const DAY_MS = 86_400_000;
const LAUNCH_TTL_S = 60;
const CHECKS_PAGE = 50;
const SAME_PERSON_MINUTES = 15;
const PageQuerySchema = z.object({ page: z.coerce.number().int().min(1).max(100_000).default(1) });
/** After this long MADP looks again at somebody it left out. */
const KNOCK_AGAIN_MS = 5 * 60_000;
const PANEL_KEY_PREFIX = 'scpn_';

/** The facts a state follows from. Kept pure so every rule can be tested on its own. */
export type StateFacts = Pick<
  PanelPersonDoc,
  | 'audience'
  | 'active'
  | 'noticeAt'
  | 'optedOutAt'
  | 'guardianConsentAt'
  | 'teenAccess'
  | 'joinedAt'
  | 'leftAt'
  | 'suspended'
  | 'mergedInto'
  | 'deletedAt'
  | 'twin'
> & {
  /** On at least one enabled panel that may list adults by notice. */
  noticePanel: boolean;
  accounts: number;
};

export function stateOf(f: StateFacts, noticeDays: number, now = Date.now()): PanelState {
  // Teens only where MADP switched them on, whatever a parent said (Kunal, 29 Dec 2026).
  if (f.audience === 'teen' && !f.teenAccess) return 'off';
  if (!f.active || f.mergedInto || f.deletedAt || f.accounts === 0) return 'off';
  if (f.suspended) return 'suspended';
  if (f.audience === 'teen') return f.guardianConsentAt ? 'teen' : 'guardian';
  const out = Math.max(f.leftAt?.getTime() ?? 0, f.optedOutAt?.getTime() ?? 0);
  if (f.joinedAt && f.joinedAt.getTime() > out) return 'listed';
  if (out) return 'left';
  // Not a second account beside their own: they come in with a code (samePerson).
  if (f.twin) return 'waiting';
  if (f.noticePanel && f.noticeAt && f.noticeAt.getTime() + noticeDays * DAY_MS <= now)
    return 'listed';
  return 'waiting';
}

const date = (s: string | null) => (s ? new Date(s) : null);
const sameTime = (a: Date | null, b: Date | null) =>
  (a?.getTime() ?? null) === (b?.getTime() ?? null);
type Where = { country?: string | null; city?: string | null; region?: string | null } | null;
const samePlace = (a: Where | undefined, b: Where | undefined) =>
  (a?.country ?? null) === (b?.country ?? null) &&
  (a?.city ?? null) === (b?.city ?? null) &&
  (a?.region ?? null) === (b?.region ?? null);
const photoId = (p: PanelPersonDoc['photo']) => (p ? `${p.panel}:${p.path}` : null);

/**
 * Connect for the members of MADP's panels (docs/panel-network.md): MADP hands over its people,
 * each gets exactly one account, and the panels open it with a one-use code. MADP also holds the
 * settings, the panels' keys and suspensions, so there is no second place to administer.
 */
@Injectable()
export class PanelNetworkService implements OnModuleInit, OnApplicationShutdown {
  private readonly log = new Logger('PanelNetwork');
  private timer: NodeJS.Timeout | null = null;
  private lockedPassword: Promise<string> | null = null;

  constructor(
    @Inject(APP_CONFIG) private readonly cfg: AppConfig,
    @Inject(REDIS) private readonly redis: Redis,
    private readonly store: PanelStore,
    private readonly access: PanelAccess,
    private readonly identity: ProfileIdentityService,
    private readonly tenant: NetworkTenant,
    private readonly network: NetworkService,
    private readonly gate: NetworkGate,
    private readonly indexer: DiscoveryIndexer,
    private readonly sessions: SessionService,
    private readonly realtime: RealtimePublisher,
    private readonly audit: AuditService,
    private readonly rateLimit: RateLimitService,
    private readonly support: PanelSupportService,
    private readonly grievances: PanelGrievanceService,
    private readonly accounts: AccountManagementService,
    private readonly emails: EmailKeys,
    private readonly merger: AccountMerge,
    private readonly mailer: MailerService,
    private readonly mails: AccountMailService,
  ) {}

  onModuleInit() {
    if (this.cfg.NODE_ENV === 'test') return;
    // Notice periods end by themselves.
    this.timer = setInterval(() => {
      if (!this.access.on) return;
      void this.recalculate({ state: 'waiting' })
        .catch((e) => this.log.warn(`recalculate: ${String(e)}`))
        .then(() => this.copyPhotos())
        .then(() => this.finishDeletions())
        .catch((e) => this.log.warn(`hourly: ${String(e)}`));
    }, 60 * 60_000);
    this.timer.unref();
  }
  onApplicationShutdown() {
    if (this.timer) clearInterval(this.timer);
  }

  // ─── who is calling ─────────────────────────────────────────────────────────

  private async bearer(header: string | undefined): Promise<string> {
    if (!this.access.on && !(await this.access.refresh())) throw notFound('Page');
    if (!header?.startsWith('Bearer ')) throw new AppError('UNAUTHENTICATED', 'Missing key');
    return header.slice(7).trim();
  }

  /** MADP itself. */
  async assertMadp(header: string | undefined): Promise<void> {
    const given = hashKey(await this.bearer(header));
    const is = (hash: string) =>
      hash.length === given.length && timingSafeEqual(Buffer.from(given), Buffer.from(hash));
    if (this.cfg.PANEL_NETWORK_KEY && is(hashKey(this.cfg.PANEL_NETWORK_KEY))) return;
    const link = await this.store.link.findOne({ _id: 'link' });
    if (!link?.keyHash || !is(link.keyHash)) throw new AppError('UNAUTHENTICATED', 'Wrong key');
    if (!link.lastUsedAt || Date.now() - link.lastUsedAt.getTime() > 60_000)
      await this.store.link.updateOne(
        { _id: 'link', keyHash: link.keyHash },
        { $set: { lastUsedAt: new Date() } },
      );
  }

  /** A panel's own server. MADP's key is not a panel's key. */
  async panelOf(header: string | undefined): Promise<PanelDoc> {
    const key = await this.bearer(header);
    const panel = key.startsWith(PANEL_KEY_PREFIX)
      ? await this.store.panels.findOne({ keyHash: hashKey(key) })
      : null;
    if (!panel) throw new AppError('UNAUTHENTICATED', 'Wrong key');
    if (!panel.enabled) throw forbidden('SampConnect is switched off for this panel');
    if (!panel.lastUsedAt || Date.now() - panel.lastUsedAt.getTime() > 60_000)
      void this.store.panels.updateOne({ _id: panel._id }, { $set: { lastUsedAt: new Date() } });
    return panel;
  }

  private async record(
    by: string,
    action: string,
    target: { type: string; id: string } | null,
    metadata: Record<string, unknown> = {},
  ) {
    await this.audit.record({
      tenantId: await this.tenant.id(),
      actorId: null,
      action,
      target,
      metadata: { ...metadata, by },
    });
  }

  // ─── settings and panels ────────────────────────────────────────────────────

  settings(): Promise<PanelNetworkSettings> {
    return this.store.settings();
  }

  async updateSettings(body: unknown, by: string): Promise<PanelNetworkSettings> {
    const patch = parse(UpdatePanelNetworkSettingsSchema, body);
    const before = await this.store.settings();
    const after = await this.store.saveSettings(patch as Partial<PanelNetworkSettings>);
    this.access.forget();
    await this.record(by, 'panel_network.settings', null, { changed: Object.keys(patch) });
    // Off means nobody sees members any more, wherever people are found; on brings them back.
    if (before.enabled !== after.enabled) {
      const net = await this.tenant.scoped();
      await net.network_profiles.updateMany(
        after.enabled
          ? { 'panel.state': 'listed', accountOff: true }
          : { 'panel.state': 'listed', suspendedAt: null },
        {
          $set: after.enabled
            ? { suspendedAt: null, accountOff: false }
            : { suspendedAt: new Date(), accountOff: true },
        },
      );
      this.gate.forget();
    }
    if (before.enabled && !after.enabled) await this.closeAll();
    if (before.noticeDays !== after.noticeDays) await this.recalculate({});
    return after;
  }

  /** Connect was switched off: open screens lose their live connection now, not in a minute. */
  private async closeAll() {
    const tenantId = await this.tenant.id();
    for await (const p of this.store.people.find(
      { state: 'listed' },
      { projection: { userId: 1 } },
    ))
      this.realtime.toUser(tenantId, p.userId, 'session:expired', { reason: 'revoked' });
  }

  private view(p: PanelDoc): PanelView {
    return {
      panel: p._id,
      name: p.name,
      origins: p.origins,
      enabled: p.enabled,
      listing: p.listing,
      keyPrefix: p.keyPrefix,
      lastUsedAt: p.lastUsedAt?.toISOString() ?? null,
    };
  }

  async panels(): Promise<PanelView[]> {
    return (await this.store.panels.find({}, { sort: { _id: 1 } }).toArray()).map((p) =>
      this.view(p),
    );
  }

  async upsertPanel(id: string, body: unknown, by: string): Promise<PanelView> {
    const panel = parse(PanelIdSchema, id);
    const req = parse(UpsertPanelSchema, body);
    const now = new Date();
    const before = await this.store.panels.findOne({ _id: panel });
    const doc = await this.store.panels.findOneAndUpdate(
      { _id: panel },
      {
        $set: { ...req, updatedAt: now },
        $setOnInsert: { keyHash: null, keyPrefix: null, lastUsedAt: null, createdAt: now },
      },
      { upsert: true, returnDocument: 'after' },
    );
    await this.record(by, 'panel_network.panel', { type: 'panel', id: panel }, { ...req });
    // Who may be listed by notice depends on it.
    if (before && (before.listing !== req.listing || before.enabled !== req.enabled))
      await this.recalculate({});
    return this.view(doc!);
  }

  /** A new key for the panel's server; the old one stops at once. Shown this one time. */
  async renewPanelKey(id: string, by: string): Promise<{ key: string }> {
    const key = `${PANEL_KEY_PREFIX}${randomBytes(32).toString('base64url')}`;
    const res = await this.store.panels.updateOne(
      { _id: id },
      { $set: { keyHash: hashKey(key), keyPrefix: key.slice(0, 11), updatedAt: new Date() } },
    );
    if (!res.matchedCount) throw notFound('Panel');
    await this.record(by, 'panel_network.panel_key', { type: 'panel', id });
    return { key };
  }

  /** Addresses that may show Connect inside their page. */
  async origins(): Promise<string[]> {
    if (!this.access.on) return [];
    const rows = await this.store.panels.find({ enabled: true }).toArray();
    return [...new Set(rows.flatMap((r) => r.origins))].sort();
  }

  // ─── people ─────────────────────────────────────────────────────────────────

  /**
   * MADP hands over up to 200 people. Safe to repeat: the same person gives the same account, and
   * a run that was cut short is finished by the next one. Each row has its own result, so MADP can
   * retry only what failed.
   */
  async provision(body: unknown, by: string): Promise<ProvisionResult> {
    const { people, dryRun } = parse(ProvisionPeopleSchema, body);
    const settings = await this.store.settings();
    const panels = new Map((await this.store.panels.find({}).toArray()).map((p) => [p._id, p]));
    const outcomes: ProvisionOutcome[] = [];
    for (const row of people) {
      const claimed = (row as { personId?: unknown } | null)?.personId;
      const personId = typeof claimed === 'string' ? claimed.slice(0, 128) : null;
      try {
        const person = parse(PanelPersonSchema, row);
        for (const a of person.accounts)
          if (!panels.has(a.panel))
            throw new AppError('VALIDATION_FAILED', `Unknown panel "${a.panel}"`);
        outcomes.push(await this.provisionOne(person, panels, settings, dryRun));
      } catch (e) {
        const known = e instanceof AppError || e instanceof ZodError;
        if (!known) this.log.error(`provision: ${e instanceof Error ? e.stack : String(e)}`);
        outcomes.push({
          personId,
          result: 'failed',
          state: null,
          movedFrom: [],
          error:
            e instanceof ZodError
              ? e.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')
              : known
                ? (e as Error).message
                : 'Something went wrong here. Try this person again.',
        });
      }
    }
    if (!dryRun) {
      const count = (r: ProvisionOutcome['result']) =>
        outcomes.filter((o) => o.result === r).length;
      await this.record(by, 'panel_network.provision', null, {
        created: count('created'),
        updated: count('updated'),
        unchanged: count('unchanged'),
        failed: count('failed'),
      });
      if (this.cfg.NODE_ENV !== 'test') void this.copyPhotos();
    }
    return { dryRun, outcomes };
  }

  private async provisionOne(
    p: PanelPerson,
    panels: Map<string, PanelDoc>,
    settings: PanelNetworkSettings,
    dryRun: boolean,
  ): Promise<ProvisionOutcome> {
    const now = new Date();
    const ids = [...new Set(p.accounts.map((a) => `${a.panel}:${a.externalUserId}`))];
    const sources = p.mergedFrom.filter((id) => id !== p.personId);
    const [row, held, mine, merged] = await Promise.all([
      this.store.people.findOne({ _id: p.personId }),
      this.store.accounts.find({ _id: { $in: ids } }).toArray(),
      this.store.accounts.find({ personId: p.personId }).toArray(),
      sources.length ? this.store.people.find({ _id: { $in: sources } }).toArray() : [],
    ]);
    const movedFrom = [
      ...new Set(held.filter((a) => a.personId !== p.personId).map((a) => a.personId)),
    ];
    // MADP merged somebody who already has an account into a person who has none: it is theirs now.
    const alive = merged.find((m) => !m.deletedAt) ?? null;
    const gone = row ? (row.deletedAt && !alive ? row : null) : alive ? null : (merged[0] ?? null);
    if (gone) return this.keepDeleted(p, gone, movedFrom, dryRun);
    const found = row?.deletedAt ? null : row;
    const carried = found ? null : alive;
    const before = found ?? carried;
    const teen = p.audience === 'teen';
    // No account is made for a teen while teens are off. One from before is only closed.
    if (teen && !p.teenAccess && !before)
      return { personId: p.personId, result: 'unchanged', state: null, movedFrom, error: null };
    const facts = {
      displayName: p.displayName,
      audience: p.audience,
      teenAccess: teen && p.teenAccess,
      active: p.active,
      noticeAt: date(p.noticeAt),
      optedOutAt: date(p.optedOutAt),
      guardianConsentAt: date(p.guardianConsentAt),
      groups: [...new Set(p.groups)].sort(),
      host: p.host,
      // A teen's city or photo never comes here.
      place: teen || !(p.place?.country || p.place?.city) ? null : p.place,
      photo: teen ? null : p.photo,
      mergedInto: null,
    };
    const grownUp = !teen && before?.audience === 'teen';
    const newPhoto = photoId(before?.photo) !== photoId(facts.photo);
    const state = stateOf(
      {
        ...facts,
        joinedAt: before?.joinedAt ?? null,
        leftAt: before?.leftAt ?? null,
        suspended: before?.suspended ?? null,
        twin: before?.twin ?? null,
        noticePanel: p.accounts.some((a) => this.byNotice(panels.get(a.panel))),
        accounts: ids.length,
      },
      settings.noticeDays,
      now.getTime(),
    );
    const same =
      !!found &&
      found.state === state &&
      found.displayName === facts.displayName &&
      found.audience === facts.audience &&
      found.active === facts.active &&
      !!found.teenAccess === facts.teenAccess &&
      found.mergedInto === null &&
      sameTime(found.noticeAt, facts.noticeAt) &&
      sameTime(found.optedOutAt, facts.optedOutAt) &&
      sameTime(found.guardianConsentAt, facts.guardianConsentAt) &&
      found.groups.join() === facts.groups.join() &&
      !!found.host === facts.host &&
      samePlace(found.place, facts.place) &&
      !newPhoto &&
      mine.length === ids.length &&
      mine.every((a) => ids.includes(a._id)) &&
      (!p.emailKeys ||
        (found.emailKeys ?? []).join() === [...new Set(p.emailKeys)].sort().join()) &&
      merged.every((m) => m.mergedInto === p.personId);
    const outcome: ProvisionOutcome = {
      personId: p.personId,
      result: before ? (same ? 'unchanged' : 'updated') : 'created',
      state,
      movedFrom,
      error: null,
    };
    if (dryRun) return outcome;
    // They deleted one of two accounts that turned out to be one person: the other one goes on.
    if (row && !found) await this.store.people.deleteOne({ _id: row._id });

    // The row first: its id is the person, so two runs at once still give one account.
    const doc = (await this.store.people.findOneAndUpdate(
      { _id: p.personId },
      {
        $set: {
          ...facts,
          // Now 18: what they agreed to as a teen does not count.
          ...(grownUp ? { terms: null } : {}),
          ...(newPhoto ? { photoDue: true, photoTries: 0 } : {}),
          updatedAt: now,
        },
        $setOnInsert: {
          userId: carried?.userId ?? newId(),
          joinedAt: carried?.joinedAt ?? null,
          leftAt: carried?.leftAt ?? null,
          suspended: carried?.suspended ?? null,
          ...(grownUp ? {} : { terms: carried?.terms ?? null }),
          state: carried?.state ?? 'off',
          photoKey: carried?.photoKey ?? null,
          createdAt: now,
        },
      },
      { upsert: true, returnDocument: 'after' },
    ))!;
    for (const a of p.accounts)
      await this.store.accounts.updateOne(
        { _id: `${a.panel}:${a.externalUserId}` },
        {
          $set: { personId: p.personId },
          $setOnInsert: { panel: a.panel, externalUserId: a.externalUserId, linkedAt: now },
        },
        { upsert: true },
      );
    const { deletedCount: closed } = await this.store.accounts.deleteMany({
      personId: p.personId,
      _id: { $nin: ids },
    });
    // MADP opens SampConnect from another panel now: the screens the old one opened end.
    if (closed)
      await this.sessions.revokePanelSessions(await this.tenant.id(), doc.userId, 'panel_network');
    for (const m of merged) {
      // Carried over: the old row only pointed to the same account.
      if (m.userId === doc.userId) await this.store.people.deleteOne({ _id: m._id });
      else {
        await this.store.people.updateOne({ _id: m._id }, { $set: { mergedInto: p.personId } });
        // What they did with the account that closes now is kept for joining the two.
        if (!teen && m.audience !== 'teen') await this.emails.noteTwin(m.userId, doc.userId);
      }
    }
    if (!doc.own) {
      await this.ensureAccount(doc);
      await this.takeOver(doc, before);
    }
    if (p.emailKeys) await this.takeEmails(doc, p.emailKeys);
    await this.settle(doc, panels, settings);
    await this.store.knocks.deleteMany({ _id: { $in: ids } });
    for (const id of new Set([...movedFrom, ...merged.map((m) => m._id)])) {
      const other = await this.store.people.findOne({ _id: id });
      if (other) await this.settle(other, panels, settings);
    }
    return { ...outcome, state: (await this.store.people.findOne({ _id: doc._id }))!.state };
  }

  /**
   * The mailboxes their panels checked belong to this account from now on. When somebody has an account
   * of their own with one of them, no second one opens: they join the two themselves (samePerson).
   */
  private async takeEmails(doc: PanelPersonDoc, given: string[]): Promise<void> {
    const keys = [...new Set(given)].sort();
    for (const old of doc.emailKeys ?? [])
      if (!keys.includes(old) && !doc.own) await this.emails.release(doc.userId, { key: old });
    let twin: string | null = null;
    for (const key of keys) {
      const other = await this.emails.claim(key, doc.userId, 'panel');
      if (!other) continue;
      await this.emails.noteTwin(other.userId, doc.userId);
      // Two panel accounts are for MADP to join; a teen is never asked.
      if (other.source !== 'panel' && doc.audience === 'adult') twin ??= other.userId;
    }
    doc.emailKeys = keys;
    doc.twin = twin;
    await this.store.people.updateOne({ _id: doc._id }, { $set: { emailKeys: keys, twin } });
  }

  /** The other account, while it is still there. */
  private async twinOf(doc: PanelPersonDoc): Promise<string | null> {
    if (!doc.twin || doc.own) return null;
    const net = await this.tenant.scoped();
    const u = await net.users.findOne({ _id: doc.twin });
    if (u && !u.deletedAt && !u.mergedInto) return doc.twin;
    await this.takeEmails(doc, doc.emailKeys ?? []);
    return doc.twin ?? null;
  }

  private samePersonKey = (userId: string) => `same-person:${userId}`;

  /** A code to the address of their other account: only who reads that mailbox can join the two. */
  async samePersonCode(ctx: TenantContext): Promise<SamePersonSent> {
    const doc = await this.store.people.findOne({ userId: ctx.userId, mergedInto: null });
    const other = doc && (await this.twinOf(doc));
    if (!doc || !other) throw notFound('Account');
    await this.rateLimit.consume('register_ip', `same-person:${ctx.userId}`);
    const net = await this.tenant.scoped();
    const [user, profile] = await Promise.all([
      net.users.findOne({ _id: other }),
      net.network_profiles.findOne({ userId: other }),
    ]);
    const email = profile?.email ?? user!.email;
    if (!(await this.mailer.enabled(null)))
      throw new AppError('UNAVAILABLE', 'Email isn’t set up here, so no code can be sent');
    const code = newOneTimeCode();
    await this.redis.set(
      this.samePersonKey(ctx.userId),
      JSON.stringify({ other, hash: oneTimeCodeHash(`${ctx.userId}:${other}`, code), tries: 0 }),
      'EX',
      SAME_PERSON_MINUTES * 60,
    );
    await this.mailer.send(
      null,
      verificationCodeMail({
        to: { name: user!.displayName, email },
        brand: await this.mails.brand(null),
        code,
        minutes: SAME_PERSON_MINUTES,
      }),
      { category: 'email_verification' },
    );
    return { email: maskEmail(email), minutes: SAME_PERSON_MINUTES };
  }

  /** The code is right: both accounts are one, the person is in, and the panel opens the kept one. */
  async samePersonJoin(ctx: TenantContext, body: unknown): Promise<PanelLaunchTicket> {
    const { code } = parse(SamePersonCodeSchema, body);
    const key = this.samePersonKey(ctx.userId);
    const raw = await this.redis.getdel(key);
    const sent = raw ? (JSON.parse(raw) as { other: string; hash: string; tries: number }) : null;
    if (!sent) throw new AppError('VALIDATION_FAILED', 'This code is over. Ask for a new one.');
    if (!sameOneTimeHash(sent.hash, oneTimeCodeHash(`${ctx.userId}:${sent.other}`, code))) {
      if (sent.tries < 4)
        await this.redis.set(
          key,
          JSON.stringify({ ...sent, tries: sent.tries + 1 }),
          'EX',
          SAME_PERSON_MINUTES * 60,
        );
      throw new AppError('VALIDATION_FAILED', 'That code isn’t right');
    }
    const doc = await this.store.people.findOne({ userId: ctx.userId, mergedInto: null });
    if (!doc || (await this.twinOf(doc)) !== sent.other) throw notFound('Account');
    if (doc.terms?.version !== SAM_TERMS_VERSION)
      throw new AppError('FORBIDDEN', 'Read and accept the SAM Network Terms first', {
        reason: 'terms',
      });
    await this.joinAccounts(
      ctx.userId,
      sent.other,
      { kind: 'member', id: ctx.userId },
      'The member showed with a code that both accounts are theirs',
    );
    await this.change(doc._id, { joinedAt: new Date() }, 'self', 'join');
    return this.ticket(sent.other, {});
  }

  /** Joins two accounts and puts the persons of MADP behind the kept one right. */
  async joinAccounts(a: string, b: string, by: MergeBy, reason: string) {
    const record = await this.merger.merge(a, b, by, reason);
    await this.settleUsers([record.keepUserId]);
    return record;
  }
  async splitAccounts(id: string, by: MergeBy, body: unknown) {
    const { reason } = parse(UndoMergeSchema, body);
    const record = await this.merger.undo(id, by, reason);
    await this.settleUsers([record.keepUserId, record.fromUserId]);
    return record;
  }
  private async settleUsers(userIds: string[]) {
    const net = await this.tenant.scoped();
    for (const doc of await this.store.people.find({ userId: { $in: userIds } }).toArray()) {
      const p = await net.network_profiles.findOne({ userId: doc.userId });
      const own = !!p && !p.panel;
      const twin = own ? null : (doc.twin ?? null);
      await this.store.people.updateOne({ _id: doc._id }, { $set: { own, twin } });
      await this.settle({ ...doc, own, twin });
    }
  }

  // ─── the same mailbox twice, for MADP ───────────────────────────────────────

  /** What MADP makes the same keys with, so no address ever leaves it. */
  async emailSalt(): Promise<{ salt: string }> {
    return { salt: await this.emails.salt() };
  }

  async twins(query: unknown): Promise<AccountTwinPage> {
    const { page } = parse(AccountPageQuerySchema, query);
    const { total, rows } = await this.emails.twinPage(page, CHECKS_PAGE);
    const ids = rows.flatMap((r) => r.users);
    const net = await this.tenant.scoped();
    const [profiles, people] = await Promise.all([
      net.network_profiles.find({ userId: { $in: ids } }).toArray(),
      this.store.people.find({ userId: { $in: ids } }).toArray(),
    ]);
    const of = (id: string) => profiles.find((p) => p.userId === id);
    const kind = (id: string) => {
      const p = of(id);
      return p?.kind === 'work' ? 'work' : p?.panel ? 'panel' : 'signup';
    };
    return {
      total,
      page,
      pageSize: CHECKS_PAGE,
      twins: rows.map((r) => {
        const each = <T>(f: (id: string) => T) => [f(r.users[0]), f(r.users[1])] as [T, T];
        const email = r.users.map((id) => of(id)?.email).find(Boolean);
        return {
          id: r._id,
          userIds: r.users,
          names: each((id) => of(id)?.displayName ?? 'Member'),
          kinds: each(kind),
          personIds: each((id) => people.find((p) => p.userId === id)?._id ?? null),
          email: email ? maskEmail(email) : null,
          at: r.at.toISOString(),
        };
      }),
    };
  }
  async mergePreview(query: unknown): Promise<AccountPairPreview> {
    const { a, b } = parse(AccountPairSchema, query);
    await this.assertTwins(a, b);
    const preview = await this.merger.preview(a, b, 'admin');
    const people = await this.store.people.find({ userId: { $in: [a, b] } }).toArray();
    const personsOf = (userId: string) =>
      people.filter((p) => p.userId === userId && !p.mergedInto).map((p) => p._id);
    return {
      ...preview,
      keepPersonIds: personsOf(preview.keep.userId),
      fromPersonIds: personsOf(preview.from.userId),
    };
  }
  async mergeByAdmin(body: unknown, by: string) {
    const { a, b, reason } = parse(MergeAccountsSchema, body);
    await this.assertTwins(a, b);
    return this.joinAccounts(a, b, { kind: 'admin', id: by }, reason);
  }
  async merges(query: unknown): Promise<AccountMergePage> {
    const { page } = parse(AccountPageQuerySchema, query);
    return { page, pageSize: CHECKS_PAGE, ...(await this.merger.records(page, CHECKS_PAGE)) };
  }
  /** Only two accounts with one mailbox, or of one person in MADP: never any two. */
  private async assertTwins(a: string, b: string) {
    if (!(await this.emails.areTwins(a, b)))
      throw new AppError('CONFLICT', 'These two accounts don’t have the same email', {
        reason: 'not_twins',
      });
  }

  /**
   * Members who agreed to the terms and are in. Nobody else's answers come here: MADP makes accounts
   * for people who never opened SampConnect, and their basic profile stays where it is.
   */
  private readonly inside: Filter<PanelPersonDoc> = {
    state: 'listed',
    audience: 'adult',
    'terms.version': { $type: 'string' },
  };

  async basicsWanted(): Promise<PanelBasicsWanted> {
    const rows = await this.store.people
      .find({ ...this.inside, basicsAt: null }, { projection: { _id: 1 } })
      .limit(200)
      .toArray();
    return { personIds: rows.map((r) => r._id) };
  }

  async takeBasics(body: unknown): Promise<PanelBasicsAnswer> {
    const { people } = parse(PanelBasicsPushSchema, body);
    const inside = new Map(
      (
        await this.store.people
          .find({ ...this.inside, _id: { $in: people.map((p) => p.personId) } })
          .toArray()
      ).map((d) => [d._id, d]),
    );
    const outcomes: PanelBasicsAnswer['outcomes'] = [];
    for (const p of people) {
      const doc = inside.get(p.personId);
      if (!doc) {
        outcomes.push({ personId: p.personId, result: 'not_joined' });
        continue;
      }
      // Who agreed to earlier terms was told that only they see these lines: nothing opens by itself
      // until they agreed to the current ones (agree() asks MADP for the answers again).
      const current = doc.terms?.version === SAM_TERMS_VERSION;
      const fields = current
        ? p.fields
        : Object.fromEntries(
            Object.entries(p.fields).map(([id, f]) => [id, { ...f, open: undefined }]),
          );
      const result = await this.identity.takePanel(doc.userId, fields);
      await this.store.people.updateOne({ _id: doc._id }, { $set: { basicsAt: new Date() } });
      outcomes.push({ personId: p.personId, result });
    }
    return { outcomes };
  }

  /** They deleted their account here: MADP's list never brings it back. */
  private async keepDeleted(
    p: PanelPerson,
    gone: PanelPersonDoc,
    movedFrom: string[],
    dryRun: boolean,
  ): Promise<ProvisionOutcome> {
    if (!dryRun) {
      if (gone._id !== p.personId) {
        await this.store.people.updateOne(
          { _id: p.personId },
          { $setOnInsert: { ...gone, _id: p.personId } },
          { upsert: true },
        );
        await this.store.people.deleteOne({ _id: gone._id });
      }
      for (const a of p.accounts)
        await this.store.accounts.updateOne(
          { _id: `${a.panel}:${a.externalUserId}` },
          {
            $set: { personId: p.personId },
            $setOnInsert: {
              panel: a.panel,
              externalUserId: a.externalUserId,
              linkedAt: new Date(),
            },
          },
          { upsert: true },
        );
    }
    return { personId: p.personId, result: 'unchanged', state: 'off', movedFrom, error: null };
  }

  /**
   * The profile starts as it is on the panel: name, city and country (and the photo, see copyPhotos).
   * Something new on the panel is taken over too, but only while the person has not changed it here.
   */
  private async takeOver(doc: PanelPersonDoc, before: PanelPersonDoc | null): Promise<void> {
    const net = await this.tenant.scoped();
    const { userId } = doc;
    const [user, profile] = await Promise.all([
      net.users.findOne({ _id: userId }),
      net.network_profiles.findOne({ userId }),
    ]);
    if (!user || !profile) return;
    const set: Record<string, unknown> = {};
    if (before && before.displayName !== doc.displayName) {
      if (profile.displayName === before.displayName) {
        await net.network_profiles.updateOne(
          { userId },
          { $set: { displayName: doc.displayName, updatedAt: new Date() } },
        );
        set.displayName = doc.displayName;
      }
    }
    const now = (user.profileSections as { place?: Place | null } | undefined)?.place ?? null;
    if (samePlace(now, before?.place) && !samePlace(now, doc.place))
      set['profileSections.place'] = doc.place ? { ...doc.place, region: null } : null;
    if (!Object.keys(set).length) return;
    await net.users.updateOne({ _id: userId }, { $set: set });
    await this.indexer.reindex(userId);
  }

  private copying: Promise<number> | null = null;

  /**
   * Copies the profile photos that are new on a panel, for people the Network shows. One run at a time;
   * a photo that can't be read is tried again with the hourly round, five times in all.
   */
  copyPhotos(): Promise<number> {
    this.copying ??= this.copyDue().finally(() => (this.copying = null));
    return this.copying;
  }

  private async copyDue(): Promise<number> {
    const panels = new Map((await this.store.panels.find({}).toArray()).map((p) => [p._id, p]));
    let copied = 0;
    let after = '';
    for (;;) {
      const due = await this.store.people
        .find({
          photoDue: true,
          own: { $ne: true },
          _id: { $gt: after },
          $or: [{ state: 'listed' }, { photo: null }],
        })
        .sort({ _id: 1 })
        .limit(8)
        .toArray();
      if (!due.length) return copied;
      after = due.at(-1)!._id;
      const done = await Promise.all(
        due.map((d) =>
          this.copyPhoto(d, panels).catch((e) => {
            this.log.warn(`photo: ${String(e)}`);
            return false;
          }),
        ),
      );
      copied += done.filter(Boolean).length;
    }
  }

  private async copyPhoto(doc: PanelPersonDoc, panels: Map<string, PanelDoc>): Promise<boolean> {
    const net = await this.tenant.scoped();
    const { userId, photo } = doc;
    // Only while the row still asks for this photo: MADP may have sent another one meanwhile.
    const finish = (set: Partial<PanelPersonDoc>) =>
      this.store.people.updateOne({ _id: doc._id, photo: photo ?? null }, { $set: set });
    const user = await net.users.findOne({ _id: userId }, { projection: { avatarKey: 1 } });
    // Their own photo here, or ours taken away by them: theirs to decide.
    if (!user || (user.avatarKey ?? null) !== (doc.photoKey ?? null)) {
      await finish({ photoDue: false });
      return false;
    }
    let key: string | null = null;
    if (photo) {
      const image = await this.readPhoto(panels.get(photo.panel), photo.path);
      if (!image) {
        const photoTries = (doc.photoTries ?? 0) + 1;
        await finish({ photoTries, photoDue: photoTries < 5 });
        return false;
      }
      key = randomBytes(16).toString('hex');
      await net.user_avatars.insertOne({
        _id: key,
        userId,
        ...image,
        size: image.data.length,
        createdAt: new Date(),
      });
    }
    const res = await net.users.updateOne(
      { _id: userId, avatarKey: user.avatarKey ?? null },
      { $set: { avatarKey: key } },
    );
    if (!res.matchedCount) {
      // They chose a photo at this very moment.
      if (key) await net.user_avatars.deleteMany({ _id: key });
      return false;
    }
    if (user.avatarKey) await net.user_avatars.deleteMany({ _id: user.avatarKey });
    await this.store.people.updateOne({ _id: doc._id }, { $set: { photoKey: key } });
    await finish({ photoDue: false });
    await this.network.syncAvatar(await this.tenant.id(), userId);
    return !!key;
  }

  /** From the panel's own site only: MADP registered that address, and a redirect is not followed. */
  private async readPhoto(panel: PanelDoc | undefined, path: string) {
    const origin = panel?.enabled ? panel.origins[0] : undefined;
    if (!origin) return null;
    try {
      const res = await fetch(new URL(path, origin), {
        redirect: 'error',
        signal: AbortSignal.timeout(8000),
      });
      if (!res.ok || !res.body) return null;
      const parts: Uint8Array[] = [];
      let size = 0;
      for await (const part of res.body as unknown as AsyncIterable<Uint8Array>) {
        size += part.length;
        if (size > PANEL_MAX_FILE_BYTES) return null;
        parts.push(part);
      }
      const data = Buffer.concat(parts);
      const mimeType = sniff(data);
      return mimeType ? { data, mimeType } : null;
    } catch {
      return null;
    }
  }

  private byNotice(p: PanelDoc | undefined): boolean {
    return !!p && p.enabled && p.listing === 'notice';
  }

  /**
   * The account behind a person: a user, a membership and a hidden profile. No e-mail address, no
   * phone number and no password exist here, so there is nothing to sign in with except a panel.
   */
  private async ensureAccount(doc: PanelPersonDoc): Promise<void> {
    const net = await this.tenant.scoped();
    const { workspaceId } = await this.tenant.get();
    const { userId } = doc;
    const now = new Date();
    const already = (e: unknown) => {
      if (!(e instanceof MongoServerError && e.code === 11000)) throw e;
    };
    if (!(await net.users.findOne({ _id: userId }, { projection: { _id: 1 } }))) {
      // One hash of a secret nobody keeps, for all of them: hashing thousands would take minutes.
      this.lockedPassword ??= argon2.hash(randomBytes(32).toString('base64url'), ARGON2_OPTIONS);
      await net.users
        .insertOne({
          _id: userId,
          email: `${randomUUID()}@panel.invalid`,
          passwordHash: await this.lockedPassword,
          passwordUnset: true,
          displayName: doc.displayName,
          title: null,
          // Light or dark as the member's device has it, until they choose.
          appearance: { ...DEFAULT_APPEARANCE, mode: 'system' },
          status: 'active',
          createdAt: now,
        })
        .catch(already);
    }
    if (!(await net.memberships.findOne({ userId }, { projection: { _id: 1 } })))
      await net.memberships
        .insertOne({ userId, workspaceId, role: 'guest', createdAt: now })
        .catch(already);
    if (await net.network_profiles.findOne({ userId }, { projection: { _id: 1 } })) return;
    await net.network_profiles
      .insertOne({
        userId,
        handle: await this.network.uniqueHandle(net, doc.displayName),
        displayName: doc.displayName,
        headline: '',
        bio: '',
        kind: 'personal',
        homeTenantId: null,
        homeUserId: null,
        organizationName: null,
        email: null,
        emailDomain: null,
        phone: null,
        privacy: { ...DEFAULT_NETWORK_PRIVACY, findableByEmail: false, showOrganization: false },
        avatarColor: colorFor(userId),
        createdAt: now,
        updatedAt: now,
        // Hidden until settle() decides.
        suspendedAt: now,
        suspendedReason: '',
        accountOff: true,
        panel: { state: 'off', audience: doc.audience, groups: [] },
      })
      .catch(already);
    await this.indexer.reindex(userId);
  }

  /** Works out the person's state and makes the account match it. */
  private async settle(
    doc: PanelPersonDoc,
    panels?: Map<string, PanelDoc>,
    settings?: PanelNetworkSettings,
  ): Promise<PanelState> {
    const all =
      panels ?? new Map((await this.store.panels.find({}).toArray()).map((p) => [p._id, p]));
    const rules = settings ?? (await this.store.settings());
    const accounts = await this.store.accounts.find({ personId: doc._id }).toArray();
    const state = stateOf(
      {
        ...doc,
        accounts: accounts.length,
        noticePanel: accounts.some((a) => this.byNotice(all.get(a.panel))),
      },
      rules.noticeDays,
    );
    if (doc.own) return this.settleOwn(doc, state);
    const net = await this.tenant.scoped();
    const profile = await net.network_profiles.findOne({ userId: doc.userId });
    if (!profile) return state;
    const listed = state === 'listed';
    const listedAt = profile.panel?.listedAt ?? (listed ? new Date() : null);
    // A suspension by SampConnect's own safety rules stays: only `accountOff` is ours to lift.
    const bySafety = !!profile.suspendedAt && !profile.accountOff;
    await net.network_profiles.updateOne(
      { userId: doc.userId },
      {
        $set: {
          panel: {
            state,
            audience: doc.audience,
            teenAccess: doc.teenAccess === true,
            groups: doc.groups,
            terms: doc.terms?.version ?? null,
            listedAt,
          },
          // New in the Network from the day they are listed, not from the day MADP made the account.
          ...(listedAt && !profile.panel?.listedAt ? { 'directory.since': listedAt } : {}),
          ...(bySafety
            ? {}
            : listed && rules.enabled
              ? { suspendedAt: null, accountOff: false }
              : { suspendedAt: profile.suspendedAt ?? new Date(), accountOff: true }),
        },
      },
    );
    if (doc.state !== state)
      await this.store.people.updateOne(
        { _id: doc._id },
        { $set: { state, updatedAt: new Date() } },
      );
    this.gate.forget(doc.userId);
    const was = profile.panel?.state;
    if (was === state) return state;
    // Closed, or moved to the teen side: every open screen starts again. Someone who only left the
    // Network stays signed in, to find the way back.
    if (!listed && state !== 'waiting' && state !== 'left') {
      const { tenantId } = await this.tenant.get();
      await this.sessions.revokeAllForUser(tenantId, doc.userId, 'panel_network');
      this.realtime.toUser(tenantId, doc.userId, 'session:expired', { reason: 'revoked' });
    }
    if (was === 'listed' || listed) await this.tellConnections(doc.userId);
    return state;
  }

  /**
   * An account they made themselves: closing it on a panel closes only what a panel opened. A
   * suspension by MADP counts everywhere.
   */
  private async settleOwn(doc: PanelPersonDoc, state: PanelState): Promise<PanelState> {
    if (doc.state !== state)
      await this.store.people.updateOne(
        { _id: doc._id },
        { $set: { state, updatedAt: new Date() } },
      );
    const net = await this.tenant.scoped();
    const { tenantId } = await this.tenant.get();
    if (state === 'suspended')
      await net.network_profiles.updateOne(
        { userId: doc.userId, suspendedAt: { $not: { $type: 'date' } } } as never,
        { $set: { suspendedAt: new Date(), suspendedReason: '', accountOff: true } },
      );
    else if (doc.state === 'suspended')
      await net.network_profiles.updateOne(
        { userId: doc.userId, accountOff: true },
        { $set: { suspendedAt: null, accountOff: false } },
      );
    this.gate.forget(doc.userId);
    if (state === 'suspended')
      await this.sessions.revokeAllForUser(tenantId, doc.userId, 'panel_network');
    else if (!['listed', 'waiting', 'left'].includes(state))
      await this.sessions.revokePanelSessions(tenantId, doc.userId, 'panel_network');
    return state;
  }

  private async tellConnections(userId: string) {
    const net = await this.tenant.scoped();
    const rows = await net.network_connections
      .find({ userId }, { projection: { otherUserId: 1 } })
      .toArray();
    await this.network.changed([userId, ...rows.map((r) => r.otherUserId)], {
      scope: 'connections',
    });
  }

  /** Works the states out again (a notice period ended, a panel or a rule changed). */
  async recalculate(filter: { state?: PanelState }): Promise<number> {
    const settings = await this.store.settings();
    const panels = new Map((await this.store.panels.find({}).toArray()).map((p) => [p._id, p]));
    let changed = 0;
    for await (const doc of this.store.people.find(filter))
      if ((await this.settle(doc, panels, settings)) !== doc.state) changed++;
    return changed;
  }

  async counts(): Promise<PanelNetworkCounts> {
    const [states, panels, matched] = await Promise.all([
      this.store.people
        .aggregate<{ _id: PanelState; n: number }>([
          { $match: NO_CLOSED_TEENS },
          { $group: { _id: '$state', n: { $sum: 1 } } },
        ])
        .toArray(),
      this.store.accounts
        .aggregate<{ _id: string; n: number }>([{ $group: { _id: '$panel', n: { $sum: 1 } } }])
        .toArray(),
      this.store.accounts
        .aggregate<{ n: number }>([
          { $group: { _id: '$personId', panels: { $addToSet: '$panel' } } },
          { $match: { 'panels.1': { $exists: true } } },
          { $count: 'n' },
        ])
        .toArray(),
    ]);
    const byState = Object.fromEntries(
      PANEL_STATES.map((s) => [s, states.find((x) => x._id === s)?.n ?? 0]),
    ) as Record<PanelState, number>;
    return {
      people: states.reduce((a, x) => a + x.n, 0),
      byState,
      matched: matched[0]?.n ?? 0,
      accountsByPanel: Object.fromEntries(panels.map((x) => [x._id, x.n])),
    };
  }

  async suspend(personId: string, body: unknown, by: string): Promise<{ state: PanelState }> {
    const { reason } = parse(SuspendPanelPersonSchema, body);
    return this.change(personId, { suspended: { at: new Date(), reason, by } }, by, 'suspend');
  }
  async restore(personId: string, by: string): Promise<{ state: PanelState }> {
    return this.change(personId, { suspended: null }, by, 'restore');
  }

  private async change(
    personId: string,
    set: Partial<PanelPersonDoc>,
    by: string,
    action: string,
  ): Promise<{ state: PanelState }> {
    const doc = await this.store.people.findOneAndUpdate(
      { _id: personId },
      { $set: { ...set, updatedAt: new Date() } },
      { returnDocument: 'after' },
    );
    if (!doc) throw notFound('Person');
    const state = await this.settle(doc);
    await this.record(by, `panel_network.${action}`, { type: 'person', id: personId });
    return { state };
  }

  // ─── opening Connect ────────────────────────────────────────────────────────

  /** The panel's server asks for its signed-in member; the browser opens the address within a minute. */
  async launch(panel: PanelDoc, body: unknown): Promise<PanelLaunchTicket> {
    const req = parse(PanelLaunchSchema, body);
    await this.rateLimit.consume('module_api', `panel:${panel._id}`);
    if (!(await this.access.settings()).enabled) throw forbidden('SampConnect is closed right now');
    const account = await this.store.accounts.findOne({
      _id: `${panel._id}:${req.externalUserId}`,
    });
    let person = account && (await this.store.people.findOne({ _id: account.personId }));
    if (person?.deletedAt) {
      if (!req.startAgain)
        throw new AppError('FORBIDDEN', 'This SampConnect account was deleted', {
          reason: 'deleted',
        });
      // Nothing of the old account is left: MADP makes a new one, as for anybody at the door.
      if (!person.erasedAt) await this.erase(person);
      await this.store.accounts.deleteMany({ personId: person._id });
      await this.store.people.deleteOne({ _id: person._id });
      await this.record(`panel:${panel._id}`, 'panel_network.start_again', {
        type: 'person',
        id: person._id,
      });
      person = null;
    }
    if (!person)
      throw new AppError('NOT_FOUND', 'This account is still being prepared for SampConnect', {
        reason: (await this.knock(panel._id, req.externalUserId, 'missing')) ?? 'not_ready',
      });
    if (person.audience === 'teen' && !person.teenAccess)
      throw new AppError('FORBIDDEN', 'SampConnect is not open for this account', {
        reason: 'off',
      });
    if (person.state === 'guardian') await this.knock(panel._id, req.externalUserId, 'guardian');
    if (['off', 'guardian', 'suspended'].includes(person.state))
      throw new AppError('FORBIDDEN', 'SampConnect is not open for this account', {
        reason: person.state,
      });
    const agreed = req.terms && new Date(req.terms.acceptedAt);
    if (
      agreed &&
      req.terms!.version === SAM_TERMS_VERSION &&
      person.terms?.version !== SAM_TERMS_VERSION &&
      agreed.getTime() < Date.now() + DAY_MS
    )
      await this.agree(person._id, agreed, panel._id);
    if (await this.joinsByOpening(panel, person._id, account!.openedAt)) {
      await this.change(person._id, { joinedAt: new Date() }, 'self', 'join');
      if (this.cfg.NODE_ENV !== 'test') void this.copyPhotos();
    }
    await this.store.accounts.updateOne({ _id: account!._id }, { $set: { openedAt: new Date() } });
    return this.ticket(person.userId, req);
  }

  /** A one-use address; the browser swaps it for a session within a minute. */
  private async ticket(
    userId: string,
    req: { deviceName?: string; section?: string; open?: string | null },
  ): Promise<PanelLaunchTicket> {
    const tenantId = await this.tenant.id();
    const code = randomBytes(32).toString('base64url');
    // Read by LaunchController.exchange. The device list says "Connect", never which panel.
    await this.redis.set(
      `launch:x:${code}`,
      JSON.stringify({
        tenantId,
        userId,
        module: 'connect',
        context: 'panel',
        deviceName: req.deviceName ?? 'SampConnect',
      }),
      'EX',
      LAUNCH_TTL_S,
    );
    const hash = new URLSearchParams({
      code,
      u: userId,
      connect: '1',
      ...(req.section ? { s: req.section } : {}),
      ...(req.open ? { o: req.open } : {}),
    });
    return {
      code,
      url: `${this.network.webBase}/launch#${hash.toString()}`,
      expiresAt: new Date(Date.now() + LAUNCH_TTL_S * 1000).toISOString(),
    };
  }

  /**
   * Agreed to the terms when they signed up on a panel that lists its members: opening SampConnect
   * from there for the first time is their Join (Kunal, 30 December 2026). On a `join` panel it never
   * is, and who came in before without joining, or left, is asked.
   */
  private async joinsByOpening(panel: PanelDoc, personId: string, openedAt?: Date) {
    if (openedAt || !this.byNotice(panel)) return false;
    const p = await this.store.people.findOne({ _id: personId });
    return (
      !p?.twin &&
      p?.state === 'waiting' &&
      p.terms?.version === SAM_TERMS_VERSION &&
      p.terms.via === panel._id
    );
  }

  /** Keeps that somebody stands at the door, for MADP. Returns why MADP left them out, if it said so. */
  private async knock(panel: string, externalUserId: string, state: PanelKnock['state']) {
    const id = `${panel}:${externalUserId}`;
    const now = new Date();
    const had = await this.store.knocks.findOne({ _id: id });
    const fresh =
      !!had?.answer &&
      had.state === state &&
      now.getTime() - (had.answeredAt?.getTime() ?? 0) < KNOCK_AGAIN_MS;
    if (fresh) return had!.answer;
    await this.store.knocks.updateOne(
      { _id: id },
      { $set: { panel, externalUserId, state, at: now, answer: null, answeredAt: null } },
      { upsert: true },
    );
    return null;
  }

  /** Who waits at the door, the longest first. */
  async knocks(): Promise<{ knocks: PanelKnock[] }> {
    const rows = await this.store.knocks
      .find({ answer: null }, { sort: { at: 1 }, limit: 100 })
      .toArray();
    return {
      knocks: rows.map((r) => ({
        panel: r.panel,
        externalUserId: r.externalUserId,
        state: r.state,
        at: r.at.toISOString(),
      })),
    };
  }

  /** MADP looked and makes no account: the member is told instead of waiting for nothing. */
  async answerKnocks(body: unknown): Promise<{ answered: number }> {
    const { answers } = parse(AnswerKnocksSchema, body);
    const now = new Date();
    const r = await this.store.knocks.bulkWrite(
      answers.map((a) => ({
        updateOne: {
          filter: { _id: `${a.panel}:${a.externalUserId}` },
          update: { $set: { answer: a.reason, answeredAt: now } },
        },
      })),
    );
    return { answered: r.matchedCount };
  }

  // ─── the member ─────────────────────────────────────────────────────────────

  async me(ctx: TenantContext): Promise<MyConnect> {
    const [settings, m] = await Promise.all([this.access.settings(), this.access.memberIn(ctx)]);
    if (!m) throw notFound('Person');
    const person = await this.store.people.findOne({ userId: ctx.userId, mergedInto: null });
    const accounts = person
      ? await this.store.accounts.find({ personId: person._id }).toArray()
      : [];
    const news = await this.grievances.waitingFor(accounts.map((a) => a._id));
    const sections = sectionsFor(settings, m);
    const messaging = settings.messaging && sections.includes('messages');
    const surveys = notificationRule(settings.notifications, 'surveys');
    return {
      state: m.state,
      audience: m.audience,
      sections,
      messaging,
      maxFileBytes: settings.maxFileBytes,
      terms: {
        accepted: m.terms,
        version: SAM_TERMS_VERSION,
        at: m.terms ? (person?.terms?.at.toISOString() ?? null) : null,
      },
      complaintNews: news?.count ?? 0,
      surveyNews: {
        on: surveys.on,
        sound: surveys.sound,
        perDay: surveys.perDay ?? settings.notifications.softPerDay,
        allPerDay: settings.notifications.softPerDay,
      },
      ...(person?.twin && m.state !== 'listed' ? { samePerson: true } : {}),
    };
  }

  /** Notes the country somebody comes in from, at most once a day while it stays the same. */
  async cameFrom(userId: string, ip: string | undefined): Promise<void> {
    const code = await countryOfIp(ip);
    if (!code) return;
    await this.store.people.updateOne(
      {
        userId,
        mergedInto: null,
        audience: 'adult',
        $or: [
          { 'seenCountry.code': { $ne: code } },
          { 'seenCountry.at': { $lt: new Date(Date.now() - DAY_MS) } },
        ],
      },
      { $set: { seenCountry: { code, at: new Date() } } },
    );
  }
  /** For MADP: who came in from another country than the profile on their panel says. */
  async countryChecks(query: unknown): Promise<PanelCountryChecks> {
    const { page } = parse(PageQuerySchema, query);
    const where: Filter<PanelPersonDoc> = {
      mergedInto: null,
      deletedAt: null,
      audience: 'adult',
      'seenCountry.code': { $exists: true },
      $expr: { $ne: ['$seenCountry.code', '$place.country'] },
    };
    const [total, rows] = await Promise.all([
      this.store.people.countDocuments(where),
      this.store.people
        .find(where, { projection: { place: 1, seenCountry: 1 } })
        .sort({ 'seenCountry.at': -1, _id: 1 })
        .skip((page - 1) * CHECKS_PAGE)
        .limit(CHECKS_PAGE)
        .toArray(),
    ]);
    return {
      total,
      page,
      pageSize: CHECKS_PAGE,
      items: rows.map((r) => ({
        personId: r._id,
        profile: r.place?.country ?? null,
        seen: r.seenCountry!.code,
        at: r.seenCountry!.at.toISOString(),
      })),
    };
  }

  async join(ctx: TenantContext): Promise<MyConnect> {
    return this.mine(ctx, 'join');
  }
  /** Out of the Network at once. Messages and connections are kept for a possible return. */
  async leave(ctx: TenantContext): Promise<MyConnect> {
    return this.mine(ctx, 'leave');
  }

  private async mine(ctx: TenantContext, what: 'join' | 'leave'): Promise<MyConnect> {
    const doc = await this.store.people.findOne({ userId: ctx.userId, mergedInto: null });
    if (!doc) throw notFound('Person');
    if (!['listed', 'waiting', 'left'].includes(doc.state))
      throw forbidden('SampConnect is not open for this account');
    if (what === 'join' && doc.terms?.version !== SAM_TERMS_VERSION)
      throw new AppError('FORBIDDEN', 'Read and accept the SampConnect Terms first', {
        reason: 'terms',
      });
    if (what === 'join' && (await this.twinOf(doc)))
      throw new AppError('FORBIDDEN', 'You already have a SampConnect account with this email', {
        reason: 'same_person',
      });
    const now = new Date();
    await this.change(doc._id, what === 'join' ? { joinedAt: now } : { leftAt: now }, 'self', what);
    // Listed from now on, so the photo of their panel profile can come too.
    if (what === 'join' && this.cfg.NODE_ENV !== 'test') void this.copyPhotos();
    return this.me(ctx);
  }
  /**
   * The terms of the network, agreed to here. Nothing but the Support Team was open before. With
   * `join` the person pressed "Agree and join": they are listed at once. Who left is not taken back.
   */
  async acceptTerms(ctx: TenantContext, body: unknown): Promise<MyConnect> {
    const { version, join } = parse(AcceptTermsSchema, body);
    if (version !== SAM_TERMS_VERSION)
      throw new AppError('CONFLICT', 'The terms changed. Please read them again.', {
        reason: 'terms_changed',
      });
    const doc = await this.store.people.findOne({ userId: ctx.userId, mergedInto: null });
    if (!doc) throw notFound('Person');
    // A parent or guardian agrees for a teen, on the panel's own page. It arrives with the launch.
    if (doc.audience === 'teen')
      throw new AppError('FORBIDDEN', 'Your parent or guardian agrees to the terms for you', {
        reason: 'guardian',
      });
    if (doc.terms?.version !== version) await this.agree(doc._id, new Date(), 'sampconnect');
    // With an account of their own, the code to it comes next (samePersonCode).
    if (join && doc.state === 'waiting' && !(await this.twinOf(doc))) return this.mine(ctx, 'join');
    return this.me(ctx);
  }

  private async agree(personId: string, at: Date, via: string): Promise<void> {
    await this.change(
      personId,
      { terms: { version: SAM_TERMS_VERSION, at, via } },
      via === 'sampconnect' ? 'self' : `panel:${via}`,
      'terms_accepted',
    );
    await this.store.people.updateOne({ _id: personId }, { $set: { basicsAt: null } });
  }

  /**
   * Deletes this account for good: profile, connections, requests and activity. Messages stay with
   * the people who got them, from a "Deleted user". The panel account is not touched, and nobody but
   * the person can start again.
   */
  async deleteMine(ctx: TenantContext, body: unknown): Promise<{ deleted: true }> {
    parse(DeleteMyConnectSchema, body);
    const doc = await this.store.people.findOne({ userId: ctx.userId, mergedInto: null });
    if (!doc) throw notFound('Person');
    if (['off', 'suspended'].includes(doc.state))
      throw forbidden('SampConnect is not open for this account');
    // It is more than the panel's: their own sign-in, and maybe their work account.
    if (doc.own)
      throw new AppError(
        'CONFLICT',
        'This is also your own SampConnect account. Sign in to the SampConnect app to delete it, or leave here.',
        { reason: 'own_account' },
      );
    if (await this.accounts.memberOnHold(doc.userId))
      throw new AppError(
        'CONFLICT',
        'This account can’t be deleted right now. Write to your Support Team or the Grievance Officer.',
        { reason: 'legal_hold' },
      );
    // Closed first: from here on nobody finds them, whatever happens to the rest.
    await this.change(
      doc._id,
      {
        deletedAt: new Date(),
        erasedAt: null,
        displayName: 'Deleted member',
        place: null,
        photo: null,
        photoKey: null,
        photoDue: false,
        basicsAt: null,
      },
      'self',
      'deleted',
    );
    await this.erase(doc);
    return { deleted: true };
  }

  private async erase(doc: PanelPersonDoc): Promise<void> {
    await this.accounts.eraseMember(doc.userId);
    await this.store.forgetOldContent(doc.userId);
    this.access.forget(doc.userId);
    await this.store.people.updateOne({ _id: doc._id }, { $set: { erasedAt: new Date() } });
  }

  /** Deletions that a restart cut short. */
  async finishDeletions(): Promise<void> {
    const rows = await this.store.people
      .find({ deletedAt: { $type: 'date' }, erasedAt: null } as never, { limit: 100 })
      .toArray();
    for (const r of rows)
      await this.erase(r).catch((e) => this.log.warn(`delete ${r._id}: ${String(e)}`));
  }
}
