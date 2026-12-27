import { Inject, Injectable } from '@nestjs/common';
import type { Db } from 'mongodb';
import {
  WORKPLACE_FEATURE_KEYS,
  type PartnerWorkplaceFeatures,
  type WorkplaceActivity,
  type WorkplaceCall,
  type WorkplaceChat,
  type WorkplaceMeeting,
  type WorkplaceSender,
} from '@sampledge/contracts';
import { mergeFeatures, partnerLinks } from './partner-links.js';
import { SampAppsService } from './samp-apps.service.js';
import { ConversationsService } from '../conversations/conversations.service.js';
import { MONGO_DB } from '../database/database.module.js';
import { TenantDb } from '../database/tenant-db.js';
import { EntitlementsService } from '../entitlements/entitlements.service.js';

/** Chats older than this are not looked at for unread messages (a person reads them in SampConnect itself). */
const CHAT_WINDOW_MS = 30 * 24 * 3600_000;
/** Unread messages counted per chat (shown as 99+ beyond). */
const UNREAD_CAP = 100;
const PREVIEW = 140;
const NOTE = 'Set by SampCrew (workplace switches)';

interface LinkRow {
  userId: string;
  externalUserId: string;
  workplace?: PartnerWorkplaceFeatures | null;
}

/**
 * Workplace mode for partner organizations (docs/sampcrew-partner.md → Workplace mode).
 *
 *  - The partner's switches (chat, voice, video, meetings) become feature rules on the organization or on one person,
 *    so every SampConnect app and session follows them. fullApp decides whether a full (not workplace) launch opens.
 *  - The activity feed tells the partner what is waiting for one person, from verified colleagues only: people the
 *    partner itself linked and who are still active in the organization. It reads the organization's own data only;
 *    the person's SampConnect Network (friends, personal chats, games, posts) is another tenant and is never read.
 */
@Injectable()
export class WorkplaceService {
  constructor(
    @Inject(MONGO_DB) private readonly raw: Db,
    private readonly db: TenantDb,
    private readonly entitlements: EntitlementsService,
    private readonly conversations: ConversationsService,
    private readonly sampApps: SampAppsService,
  ) {}

  private get links() {
    return this.raw.collection<LinkRow & { tenantId: string; module: string }>('identity_links');
  }

  // ─── Switches ────────────────────────────────────────────────────────────

  /**
   * Writes the switches as feature rules: `workspace` for the organization, `member` for one person. Only the keys
   * the switches stand for are touched; any other rule the organization's admins set stays as it is. Turning a switch
   * on removes the partner's "off" (SampConnect's own plan and console rules still apply).
   */
  async applyRules(
    tenantId: string,
    subject: { kind: 'workspace' } | { kind: 'member'; userId: string },
    features: PartnerWorkplaceFeatures,
  ): Promise<boolean> {
    const t = this.db.for(tenantId);
    const filter = {
      subject: subject.kind,
      subjectId: subject.kind === 'member' ? subject.userId : null,
      by: 'workspace' as const,
    };
    const prev = await t.entitlement_overrides.findOne(filter);
    const rules: Record<string, unknown> = { ...((prev?.rules as Record<string, unknown>) ?? {}) };
    for (const [name, keys] of Object.entries(WORKPLACE_FEATURE_KEYS)) {
      const on = features[name as keyof typeof WORKPLACE_FEATURE_KEYS];
      if (on === undefined) continue;
      for (const key of keys) {
        if (on) delete rules[key];
        else rules[key] = { access: 'off', limits: [], allow: null };
      }
    }
    if (JSON.stringify(rules) === JSON.stringify(prev?.rules ?? {})) return false;
    if (Object.keys(rules).length === 0) await t.entitlement_overrides.deleteMany(filter);
    else
      await t.entitlement_overrides.updateOne(
        filter,
        {
          $set: {
            rules,
            note: prev?.note || NOTE,
            updatedAt: new Date(),
            updatedBy: null,
            updatedByName: 'SampCrew',
          },
        },
        { upsert: true },
      );
    await this.entitlements.bump('override', tenantId);
    return true;
  }

  /** Keeps the person's own switches on their link (for the full-app check) and writes their rules. */
  async applyPerson(
    tenantId: string,
    module: string,
    externalUserId: string,
    userId: string,
    features: PartnerWorkplaceFeatures,
    /** The company's apps: what they allow this person together counts (docs/company-chat.md). */
    apps: string[],
  ) {
    await this.links.updateOne(
      { tenantId, module, externalUserId },
      { $set: { workplace: features } },
    );
    const links = await this.links
      .find({ tenantId, userId, module: { $in: apps } }, { projection: { workplace: 1 } })
      .toArray();
    await this.applyRules(
      tenantId,
      { kind: 'member', userId },
      links.length > 1 ? mergeFeatures(links.map((l) => l.workplace)) : features,
    );
  }

  /** May this person open the whole app from the partner? Both the organization and the person must allow it. */
  async fullAllowed(tenantId: string, module: string, externalUserId: string): Promise<boolean> {
    const [orgs, link] = await Promise.all([
      partnerLinks(this.raw, tenantId),
      this.links.findOne({ tenantId, module, externalUserId }, { projection: { workplace: 1 } }),
    ]);
    const org = orgs.find((o) => o.product === module);
    return org?.workplace?.fullApp !== false && link?.workplace?.fullApp !== false;
  }

  // ─── Activity ────────────────────────────────────────────────────────────

  /**
   * People the partner linked who are still active, by SampConnect user id. Only they count as colleagues: an
   * organization member the partner never linked, a guest or a deactivated account is left out.
   */
  private async colleagues(
    tenantId: string,
    module: string,
  ): Promise<Map<string, WorkplaceSender>> {
    const links = await this.links
      .find({ tenantId, module }, { projection: { userId: 1, externalUserId: 1 } })
      .toArray();
    const ext = new Map(links.map((l) => [l.userId, l.externalUserId]));
    const users = await this.db
      .for(tenantId)
      .users.find(
        { _id: { $in: [...ext.keys()] }, status: 'active' },
        { projection: { displayName: 1, hold: 1 } },
      )
      .toArray();
    const memberships = await this.db
      .for(tenantId)
      .memberships.find(
        { userId: { $in: users.map((u) => u._id) }, role: { $ne: 'guest' } },
        { projection: { userId: 1 } },
      )
      .toArray();
    const members = new Set(memberships.map((m) => m.userId));
    const out = new Map<string, WorkplaceSender>();
    for (const u of users)
      if (members.has(u._id) && !u.hold)
        out.set(u._id, { externalUserId: ext.get(u._id)!, name: u.displayName });
    return out;
  }

  async activity(
    tenantId: string,
    module: string,
    userId: string,
    opts: { preview: boolean },
  ): Promise<WorkplaceActivity> {
    const t = this.db.for(tenantId);
    const now = new Date();
    const verified = await this.colleagues(tenantId, module);
    verified.delete(userId);
    const senders = [...verified.keys()];

    // Chats: the person's own memberships in the organization's direct chats, groups and channels.
    const mine = await t.conversation_members.find({ userId }).toArray();
    const memberOf = new Map(mine.map((m) => [m.conversationId, m]));
    const convs = await t.conversations
      .find({
        _id: { $in: [...memberOf.keys()] },
        kind: { $in: ['dm', 'group', 'channel_public', 'channel_private'] },
        archivedAt: null,
        lastMessageAt: { $gte: new Date(now.getTime() - CHAT_WINDOW_MS) },
      } as never)
      .toArray();
    // Another app's chats (and SampConnect-only ones) are not this app's to announce (docs/app-chats.md).
    const viaApp = (await this.sampApps.exists(module)) ? module : undefined;
    const hidden = await Promise.all(
      convs.map((c) => this.conversations.hiddenHere({ tenantId, viaApp }, c)),
    );
    const workChats = convs.filter(
      (c, i) =>
        !hidden[i] && !c.deletedAt && !c.communityId && !c.gameId && !c.gameRoomId && !c.socialOf,
    );
    const receipts = await t.message_receipts
      .find({ userId, conversationId: { $in: workChats.map((c) => c._id) } })
      .toArray();
    const readUpTo = new Map(receipts.map((r) => [r.conversationId, r.readUpTo]));
    const chats: WorkplaceChat[] = [];
    let unread = 0;
    for (const c of workChats) {
      const m = memberOf.get(c._id)!;
      let cursor = readUpTo.get(c._id) ?? 0;
      if (m.unreadFrom) cursor = Math.min(cursor, m.unreadFrom - 1);
      cursor = Math.max(cursor, m.clearedThrough ?? 0);
      if (c.lastChangeSequence <= cursor) continue;
      const msgs = await t.messages
        .find(
          {
            conversationId: c._id,
            serverSequence: { $gt: cursor },
            senderId: { $in: senders },
            deletedAt: null,
            messageType: { $ne: 'system' },
          },
          {
            projection: {
              senderId: 1,
              createdAt: 1,
              content: 1,
              attachments: 1,
              serverSequence: 1,
            },
            sort: { serverSequence: -1 },
            limit: UNREAD_CAP,
          },
        )
        .toArray();
      if (!msgs.length) continue;
      const last = msgs[0]!;
      const muted = m.notifyLevel === 'none';
      const mentioned = msgs.some((x) => x.content?.mentions?.includes(userId));
      if (!muted) unread += msgs.length;
      const text = (last.content?.text ?? '').replace(/\s+/g, ' ').trim();
      const files = last.attachments?.length ?? 0;
      chats.push({
        conversationId: c._id,
        kind: c.kind === 'dm' ? 'direct' : c.kind === 'group' ? 'group' : 'channel',
        name: c.kind === 'dm' ? null : c.name,
        unread: msgs.length,
        muted,
        mentioned,
        last: {
          messageId: last._id,
          sender: verified.get(last.senderId)!,
          at: last.createdAt.toISOString(),
          // Disappearing chats never show a preview outside SampConnect.
          preview:
            opts.preview && !c.disappearingSeconds
              ? text
                ? text.slice(0, PREVIEW)
                : files
                  ? files === 1
                    ? 'Sent a file'
                    : `Sent ${files} files`
                  : null
              : null,
        },
      });
    }
    chats.sort((a, b) => b.last.at.localeCompare(a.last.at));

    // Calls ringing for this person now, started by a colleague.
    const live = await t.calls
      .find({
        status: 'live',
        startedBy: { $in: senders },
        participants: { $elemMatch: { userId, state: 'ringing' } },
      } as never)
      .toArray();
    const calls: WorkplaceCall[] = [];
    for (const call of live) {
      const p = call.participants.find((x) => x.userId === userId);
      if (!p || (p.ringUntil && p.ringUntil < now)) continue;
      const conv =
        convs.find((c) => c._id === call.conversationId) ??
        (await t.conversations.findOne({ _id: call.conversationId }));
      if (conv && (await this.conversations.hiddenHere({ tenantId, viaApp }, conv))) continue;
      calls.push({
        callId: call._id,
        conversationId: call.conversationId,
        media: call.media,
        caller: verified.get(call.startedBy)!,
        startedAt: call.startedAt.toISOString(),
        group: !!conv && conv.kind !== 'dm',
      });
    }

    // Meetings a colleague invited this person to: unanswered, in the next 24 hours, or changed in the last day.
    const soon = new Date(now.getTime() + 24 * 3600_000);
    const dayAgo = new Date(now.getTime() - 24 * 3600_000);
    const rows = await t.meetings
      .find({
        organizerId: { $in: senders },
        'attendees.userId': userId,
        endsAt: { $gte: now },
        $or: [
          { status: 'scheduled', startsAt: { $lte: soon } },
          { status: 'scheduled', attendees: { $elemMatch: { userId, response: 'pending' } } },
          { updatedAt: { $gte: dayAgo } },
        ],
      } as never)
      .sort({ startsAt: 1 })
      .limit(50)
      .toArray();
    const meetings: WorkplaceMeeting[] = rows.map((m) => ({
      meetingId: m._id,
      title: m.title,
      startsAt: m.startsAt.toISOString(),
      endsAt: m.endsAt.toISOString(),
      organizer: verified.get(m.organizerId)!,
      response: m.attendees.find((a) => a.userId === userId)?.response ?? 'pending',
      status: m.status,
      changedAt: (m.updatedAt ?? m.createdAt).toISOString(),
    }));

    return { generatedAt: now.toISOString(), unread, chats, calls, meetings };
  }
}
