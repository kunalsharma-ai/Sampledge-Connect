import { Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import {
  SafetyNoticeActionSchema,
  SafetyPrivacyPatchSchema,
  reportReasonFor,
  type MySafety,
  type SafetyBlockedPerson,
  type SafetyCategory,
  type SafetyHiddenKind,
  type SafetyMyReport,
  type SafetyNotice,
  type SafetyNoticeLook,
  type SafetyNoticeResult,
  type SafetyPrivacy,
  type SafetySettings,
} from '@sampledge/contracts';
import { AppError, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import type { UserDoc } from '../database/documents.js';
import { TenantDb, newId } from '../database/tenant-db.js';
import { ContactRules } from '../network/contact-rules.js';
import { LinkedIdentity, type Identity } from '../network/linked-identity.js';
import { NetworkService } from '../network/network.service.js';
import { NetworkTenant } from '../network/network-tenant.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';
import { OPEN_CASE, SafetyService, type HiddenContent } from './safety.service.js';
import { caseRef, type SafetyIncidentDoc } from './store.js';

const DAY = 86_400_000;
const SHOWN = 50;
const PUSH = {
  title: 'Your Safety Matters',
  body: 'SampConnect hid something before it reached you. Open the app to choose what to do.',
};

const kindOf = (mimeType: string | null): SafetyHiddenKind =>
  !mimeType
    ? 'text'
    : mimeType.startsWith('image/')
      ? 'image'
      : mimeType.startsWith('video/')
        ? 'video'
        : mimeType.startsWith('audio/')
          ? 'audio'
          : 'file';

const LOOKS: Partial<Record<SafetyCategory, SafetyNoticeLook>> = {
  violence_threats: 'alert',
  extremism: 'alert',
  child_safety: 'alert',
  trafficking: 'alert',
  sexual_explicit: 'glass',
  sexual_solicitation: 'glass',
  non_consensual_intimate: 'glass',
  fraud_scams: 'card',
  spam: 'card',
  prohibited_goods: 'card',
};
const lookOf = (s: SafetySettings, i: SafetyIncidentDoc): SafetyNoticeLook =>
  s.protection.look !== 'auto'
    ? s.protection.look
    : i.hidden !== 'text'
      ? 'scan'
      : (LOOKS[i.category] ?? 'shield');

const pictureOf = (u: UserDoc | undefined) =>
  u?.avatarKey ? `/v1/avatars/${u.tenantId}/${u.avatarKey}` : (u?.linkedAvatarUrl ?? null);

/**
 * "Your Safety Matters" (docs/safety.md): what the people a hidden message was meant for are told,
 * and what they can do about the sender. The hidden content itself is never here: an incident
 * keeps who, where, the category and the kind of content, nothing else.
 */
@Injectable()
export class SafetyProtectionService implements OnModuleInit {
  private readonly log = new Logger('SafetyProtection');

  constructor(
    private readonly db: TenantDb,
    private readonly safety: SafetyService,
    private readonly contacts: ContactRules,
    private readonly linked: LinkedIdentity,
    private readonly network: NetworkService,
    private readonly networkTenant: NetworkTenant,
    private readonly notifications: NotificationsService,
    private readonly realtime: RealtimePublisher,
  ) {}

  private get incidents() {
    return this.safety.collections.incidents;
  }

  onModuleInit() {
    this.safety.onHidden({
      hidden: (h) => {
        void this.hidden(h).catch((e: unknown) =>
          this.log.error(`Telling the recipients failed: ${(e as Error).message}`),
        );
      },
      takenBack: (violationId) => this.takenBack(violationId),
    });
  }

  // ─── something was hidden ──────────────────────────────────────────────────

  /** Who it was meant for. Nobody for posts and statuses that are for everyone. */
  private async recipients(h: HiddenContent) {
    const t = this.db.for(h.who.tenantId);
    let conversationId = h.input.conversationId ?? null;
    let mimeType: string | null = null;
    if (h.input.media) {
      const a = await t.attachments.findOne(
        { _id: h.input.media.attachmentId },
        { projection: { conversationId: 1, mimeType: 1 } },
      );
      conversationId = a?.conversationId ?? null;
      mimeType = a?.mimeType ?? null;
    }
    const c =
      conversationId && !conversationId.includes(':')
        ? await t.conversations.findOne({ _id: conversationId }, { projection: { kind: 1 } })
        : null;
    const ids = c
      ? c.kind === 'personal'
        ? []
        : (
            await t.conversation_members
              .find({ conversationId: c._id }, { projection: { userId: 1 } })
              .toArray()
          ).map((m) => m.userId)
      : (h.input.to ?? []);
    return {
      conversationId: c?._id ?? null,
      direct: !c || c.kind === 'dm',
      hidden: kindOf(mimeType),
      ids: [...new Set(ids)].filter((id) => id && id !== h.who.userId),
    };
  }

  private async hidden(h: HiddenContent): Promise<void> {
    const { settings } = await this.safety.settings();
    const p = settings.protection;
    if (!p.enabled) return;
    const { tenantId, userId: senderId } = h.who;
    const r = await this.recipients(h);
    // They already hear nothing from this person.
    const blockers = await this.contacts.blockersOf(tenantId, senderId, r.ids);
    const ids = r.ids.filter((id) => !blockers.has(id));
    if (!ids.length || ids.length > p.maxRecipients) return;
    const now = new Date();
    const again = await this.incidents.findOneAndUpdate(
      {
        tenantId,
        senderId,
        conversationId: r.conversationId,
        withdrawn: false,
        at: { $gt: new Date(now.getTime() - p.repeatMinutes * 60_000) },
        // Comments have no chat: the same person it was meant for.
        ...(r.conversationId ? {} : { 'to.userId': ids[0] }),
      },
      {
        $inc: { count: 1 },
        $set: { at: now, ...(h.caseNo ? { caseNo: h.caseNo } : {}) },
        $max: { severity: h.severity },
        $push: { violations: h.violationId },
      },
      { returnDocument: 'after' },
    );
    if (again)
      this.tell(
        tenantId,
        again.to.filter((x) => x.state === 'new').map((x) => x.userId),
      );
    else {
      const doc: SafetyIncidentDoc = {
        _id: newId(),
        reference: caseRef('SI'),
        tenantId,
        senderId,
        conversationId: r.conversationId,
        direct: r.direct,
        surface: h.input.surface,
        category: h.category,
        severity: h.severity,
        hidden: r.hidden,
        violations: [h.violationId],
        caseNo: h.caseNo,
        count: 1,
        to: ids.map((userId) => ({ userId, state: 'new', blocked: false, reported: null })),
        withdrawn: false,
        createdAt: now,
        at: now,
      };
      await this.incidents.insertOne(doc);
      this.tell(tenantId, ids);
      const quiet = new Set(
        (
          await this.contacts.privacies
            .find({ _id: { $in: ids.map((id) => `${tenantId}:${id}`) }, noticePush: false })
            .toArray()
        ).map((x) => x.userId),
      );
      const bell = (to: string[], push: boolean) =>
        this.notifications.notifyEvent(tenantId, to, {
          kind: 'safety_notice',
          key: `notice:${doc._id}`,
          actorId: senderId,
          preview: PUSH.body,
          push: push
            ? { ...PUSH, data: { type: 'safety', kind: 'safety_notice', noticeId: doc._id } }
            : null,
        });
      await Promise.all([
        bell(
          ids.filter((id) => !quiet.has(id)),
          true,
        ),
        bell([...quiet], false),
      ]);
    }
    if (r.direct) await this.targeting(h, ids[0]!, settings);
  }

  /** The same person again and again against one other person: moderators look at once. */
  private async targeting(h: HiddenContent, victim: string, s: SafetySettings) {
    const p = s.protection;
    const [sum] = await this.incidents
      .aggregate<{ n: number }>([
        {
          $match: {
            tenantId: h.who.tenantId,
            'to.userId': victim,
            senderId: h.who.userId,
            direct: true,
            withdrawn: false,
            at: { $gte: new Date(Date.now() - p.targetingDays * DAY) },
          },
        },
        { $group: { _id: null, n: { $sum: '$count' } } },
      ])
      .toArray();
    if ((sum?.n ?? 0) < p.targetingCount) return;
    await this.safety.openCase({
      source: 'targeting',
      priority: h.severity >= 4 ? 'urgent' : 'high',
      result: null,
      category: h.category,
      severity: Math.max(3, h.severity) as SafetyIncidentDoc['severity'],
      subject: h.who,
      surface: h.input.surface,
      text: null,
      files: [],
      target: { type: 'profile', id: victim },
      targetKey: `targeting:${h.who.tenantId}:${h.who.userId}:${victim}`,
      details: `${sum!.n} hidden attempts against the same person within ${p.targetingDays} days.`,
    });
  }

  /** A reviewer decided that it was fine after all: the notice goes away everywhere. */
  private async takenBack(violationId: string) {
    const doc = await this.incidents.findOneAndUpdate(
      { violations: violationId },
      { $pull: { violations: violationId }, $inc: { count: -1 } },
      { returnDocument: 'after' },
    );
    if (!doc) return;
    if (!doc.violations.length) {
      await this.incidents.updateOne({ _id: doc._id }, { $set: { withdrawn: true } });
      await this.db
        .for(doc.tenantId)
        .notifications.deleteMany({ messageId: { $in: keysOf(doc._id) } });
    }
    this.tell(
      doc.tenantId,
      doc.to.map((x) => x.userId),
    );
  }

  private tell(tenantId: string, ids: string[]) {
    for (const id of ids) this.realtime.toUser(tenantId, id, 'safety:changed', { kind: 'notice' });
  }

  // ─── the notices of one person ─────────────────────────────────────────────

  /** The person's own accounts (work and personal), the one they are in first. */
  private async mine(who: Identity): Promise<Identity[]> {
    const ids = await this.linked.of(who);
    return [...ids].sort((a) => (a.tenantId === who.tenantId ? -1 : 1));
  }

  async notices(who: Identity, onlyNew = false): Promise<SafetyNotice[]> {
    const ids = await this.mine(who);
    const docs = await this.incidents
      .find({
        $or: ids.map((i) => ({
          tenantId: i.tenantId,
          to: {
            $elemMatch: { userId: i.userId, ...(onlyNew ? { state: 'new' as const } : {}) },
          },
        })),
        withdrawn: false,
      })
      .sort({ at: -1 })
      .limit(SHOWN)
      .toArray();
    return this.views(ids, docs);
  }

  private async views(ids: Identity[], docs: SafetyIncidentDoc[]): Promise<SafetyNotice[]> {
    if (!docs.length) return [];
    const { settings } = await this.safety.settings();
    const out = new Map<string, SafetyNotice>();
    for (const me of ids) {
      const rows = docs.filter((d) => d.tenantId === me.tenantId);
      if (!rows.length) continue;
      const t = this.db.for(me.tenantId);
      const [users, chats, before] = await Promise.all([
        t.users.find({ _id: { $in: [...new Set(rows.map((d) => d.senderId))] } }).toArray(),
        t.conversations
          .find({ _id: { $in: rows.flatMap((d) => (d.conversationId ? [d.conversationId] : [])) } })
          .toArray(),
        this.incidents
          .aggregate<{ _id: string; n: number }>([
            { $match: { tenantId: me.tenantId, 'to.userId': me.userId, withdrawn: false } },
            { $group: { _id: '$senderId', n: { $sum: 1 } } },
          ])
          .toArray(),
      ]);
      for (const d of rows) {
        const u = users.find((x) => x._id === d.senderId);
        const c = chats.find((x) => x._id === d.conversationId);
        const own = d.to.find((x) => x.userId === me.userId)!;
        const group = c && c.kind !== 'dm' ? c : null;
        out.set(d._id, {
          id: d._id,
          reference: d.reference,
          at: d.at.toISOString(),
          sender: {
            userId: d.senderId,
            name: u?.displayName ?? 'Someone',
            avatarUrl: pictureOf(u),
          },
          group: group ? { conversationId: group._id, name: group.name ?? 'Group' } : null,
          surface: d.surface,
          category: d.category,
          severity: d.severity,
          hidden: d.hidden,
          count: d.count,
          repeated: d.count > 1 || (before.find((b) => b._id === d.senderId)?.n ?? 0) > 1,
          look: lookOf(settings, d),
          title: settings.protection.title,
          text: settings.protection.text,
          state: own.state,
          blocked: own.blocked,
          reported: !!own.reported,
          canTellAdmins: !!group && settings.protection.groupAdmins,
        });
      }
    }
    return docs.flatMap((d) => out.get(d._id) ?? []);
  }

  async act(ctx: TenantContext, id: string, input: unknown): Promise<SafetyNoticeResult> {
    const req = parse(SafetyNoticeActionSchema, input);
    const ids = await this.mine(ctx);
    const doc = await this.incidents.findOne({
      _id: id,
      $or: ids.map((i) => ({ tenantId: i.tenantId, 'to.userId': i.userId })),
    });
    const me = doc && ids.find((i) => i.tenantId === doc.tenantId);
    if (!doc || !me) throw notFound('Notice');
    const own = doc.to.find((x) => x.userId === me.userId)!;
    let caseNo = own.reported;
    if (req.action === 'block' || req.action === 'block_report') await this.block(me, doc.senderId);
    if ((req.action === 'report' || req.action === 'block_report') && !caseNo) {
      caseNo = await this.safety.reportHidden({
        reporter: me,
        subject: { tenantId: doc.tenantId, userId: doc.senderId },
        reason: req.reason ?? reportReasonFor(doc.category),
        details: req.details,
        reference: doc.reference,
        violationId: doc.violations.at(-1) ?? null,
        caseNo: doc.caseNo,
        surface: doc.surface,
        category: doc.category,
        severity: doc.severity,
      });
      await this.incidents.updateOne({ _id: doc._id }, { $set: { caseNo } });
      if (req.tellAdmins) await this.tellAdmins(doc, me.userId);
    }
    await this.incidents.updateOne(
      { _id: doc._id },
      {
        $set: {
          'to.$[me].state': 'seen',
          ...(caseNo ? { 'to.$[me].reported': caseNo } : {}),
        },
      },
      { arrayFilters: [{ 'me.userId': me.userId }] },
    );
    const now = new Date();
    await this.db
      .for(me.tenantId)
      .notifications.updateMany(
        { userId: me.userId, messageId: `notice:${doc._id}`, readAt: null },
        { $set: { readAt: now } },
      );
    for (const i of ids)
      this.realtime.toUser(i.tenantId, i.userId, 'safety:changed', { kind: 'notice' });
    const fresh = (await this.incidents.findOne({ _id: doc._id }))!;
    return { notice: (await this.views([me], [fresh]))[0]!, caseNo };
  }

  /** The admins of the group hear that a member asked them to look, never which member. */
  private async tellAdmins(doc: SafetyIncidentDoc, reporterId: string) {
    const { settings } = await this.safety.settings();
    if (!doc.conversationId || doc.direct || !settings.protection.groupAdmins) return;
    const t = this.db.for(doc.tenantId);
    const [admins, c] = await Promise.all([
      t.conversation_members
        .find({ conversationId: doc.conversationId, role: { $in: ['owner', 'moderator'] } })
        .toArray(),
      t.conversations.findOne({ _id: doc.conversationId }, { projection: { name: 1 } }),
    ]);
    const to = admins.map((a) => a.userId).filter((id) => id !== doc.senderId && id !== reporterId);
    const body = `SampConnect hid something this person tried to send in ${c?.name ?? 'your group'}. A member asked the group’s admins to look.`;
    await this.notifications.notifyEvent(doc.tenantId, to, {
      kind: 'safety_notice',
      key: `notice-admin:${doc._id}`,
      actorId: doc.senderId,
      conversationId: doc.conversationId,
      preview: body,
      push: {
        title: PUSH.title,
        body,
        data: { type: 'safety', kind: 'safety_notice', conversationId: doc.conversationId },
      },
    });
  }

  // ─── personal blocks ───────────────────────────────────────────────────────

  /**
   * Blocks someone for this person only, at once, wherever both have an account: in the
   * organization and in the personal network.
   */
  async block(who: Identity, otherId: string): Promise<void> {
    if (otherId === who.userId) throw new AppError('VALIDATION_FAILED', "You can't block yourself");
    const t = this.db.for(who.tenantId);
    if (!(await t.users.findOne({ _id: otherId }, { projection: { _id: 1 } })))
      throw notFound('Person');
    const net = await this.networkTenant.id();
    const pairs = await this.pairs(who, otherId);
    const inNetwork = pairs.find((p) => p.tenantId === net);
    if (inNetwork) await this.network.block(asCtx(inNetwork), inNetwork.other);
    for (const p of pairs.filter((x) => x.tenantId !== net))
      await this.db.for(p.tenantId).network_blocks.updateOne(
        { userId: p.userId, blockedUserId: p.other },
        {
          $setOnInsert: {
            userId: p.userId,
            blockedUserId: p.other,
            createdAt: new Date(),
            ...(inNetwork ? { mirror: true } : {}),
          } as never,
        },
        { upsert: true },
      );
    for (const p of pairs)
      await this.incidents.updateMany(
        { tenantId: p.tenantId, senderId: p.other, 'to.userId': p.userId },
        { $set: { 'to.$[me].blocked': true, 'to.$[me].state': 'seen' } },
        { arrayFilters: [{ 'me.userId': p.userId }] },
      );
    await this.changed(who);
  }

  async unblock(who: Identity, otherId: string): Promise<void> {
    const net = await this.networkTenant.id();
    // The list is of both accounts, so the other person may be known by either id.
    for (const me of await this.mine(who))
      for (const p of await this.pairs(me, otherId)) {
        if (p.tenantId === net) await this.network.unblock(asCtx(p), p.other);
        else
          await this.db
            .for(p.tenantId)
            .network_blocks.deleteMany({ userId: p.userId, blockedUserId: p.other });
        await this.incidents.updateMany(
          { tenantId: p.tenantId, senderId: p.other, 'to.userId': p.userId },
          { $set: { 'to.$[me].blocked': false } },
          { arrayFilters: [{ 'me.userId': p.userId }] },
        );
      }
    await this.changed(who);
  }

  /** The same two people in every space both are in. */
  private async pairs(who: Identity, otherId: string) {
    const [mine, theirs] = await Promise.all([
      this.linked.of(who),
      this.linked.of({ tenantId: who.tenantId, userId: otherId }),
    ]);
    return mine.flatMap((m) => {
      const o = theirs.find((x) => x.tenantId === m.tenantId);
      return o ? [{ ...m, other: o.userId }] : [];
    });
  }

  async blocks(who: Identity): Promise<SafetyBlockedPerson[]> {
    const out: SafetyBlockedPerson[] = [];
    const seen = new Set<string>();
    for (const me of await this.mine(who)) {
      const t = this.db.for(me.tenantId);
      const rows = await t.network_blocks
        .find({ userId: me.userId }, { sort: { createdAt: -1 }, limit: 500 })
        .toArray();
      const users = await t.users
        .find({ _id: { $in: rows.map((r) => r.blockedUserId) } })
        .toArray();
      for (const r of rows) {
        if (seen.has(r.blockedUserId)) continue;
        const same = await this.linked.of({ tenantId: me.tenantId, userId: r.blockedUserId });
        for (const x of same) seen.add(x.userId);
        const u = users.find((x) => x._id === r.blockedUserId);
        out.push({
          userId: r.blockedUserId,
          ids: same.map((x) => x.userId),
          name: u?.displayName ?? 'Closed account',
          avatarUrl: pictureOf(u),
          title: u?.headline ?? u?.title ?? null,
          at: r.createdAt.toISOString(),
        });
      }
    }
    return out;
  }

  private async changed(who: Identity) {
    for (const i of await this.linked.of(who)) {
      this.realtime.toUser(i.tenantId, i.userId, 'safety:changed', { kind: 'privacy' });
      this.realtime.toUser(i.tenantId, i.userId, 'safety:changed', { kind: 'notice' });
    }
  }

  // ─── My Safety & Privacy ───────────────────────────────────────────────────

  async mySafety(who: Identity): Promise<MySafety> {
    const [notices, blocked, reports, privacy] = await Promise.all([
      this.notices(who),
      this.blocks(who),
      this.reports(who),
      this.contacts.privacy(who),
    ]);
    return { notices, blocked, reports, privacy };
  }

  /** Reports this person sent. What was decided about the other account stays private. */
  private async reports(who: Identity): Promise<SafetyMyReport[]> {
    const ids = await this.linked.of(who);
    const mine = ids.map((i) => ({ tenantId: i.tenantId, userId: i.userId }));
    const cases = await this.safety.collections.cases
      .find({ reporters: { $elemMatch: { $or: mine } } })
      .sort({ createdAt: -1 })
      .limit(SHOWN)
      .toArray();
    return Promise.all(
      cases.map(async (c) => ({
        caseNo: c.caseNo,
        at: (
          c.reporters.find((r) => ids.some((i) => i.userId === r.userId))?.at ?? c.createdAt
        ).toISOString(),
        category: c.category,
        about: c.subject
          ? {
              userId: c.subject.userId,
              name: (await this.safety.personOf(c.subject)).name,
            }
          : null,
        state:
          c.status === 'open' ? 'received' : OPEN_CASE.includes(c.status) ? 'checking' : 'closed',
      })),
    );
  }

  async setPrivacy(who: Identity, input: unknown): Promise<SafetyPrivacy> {
    const patch = parse(SafetyPrivacyPatchSchema, input);
    for (const i of await this.linked.of(who))
      await this.contacts.privacies.updateOne(
        { _id: `${i.tenantId}:${i.userId}` },
        { $set: { ...patch, tenantId: i.tenantId, userId: i.userId, updatedAt: new Date() } },
        { upsert: true },
      );
    await this.changed(who);
    return this.contacts.privacy(who);
  }
}

const keysOf = (id: string) => [`notice:${id}`, `notice-admin:${id}`];
/** The network service only reads who is asking. */
const asCtx = (i: Identity) => ({ tenantId: i.tenantId, userId: i.userId }) as TenantContext;
